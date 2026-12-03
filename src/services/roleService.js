const pool = require("../config/db");
const { withTransaction } = require("../config/db");
const AppError = require("../utils/appError");
const { ROLES } = require("../config/roles");

const isSuperAdmin = (actor) => actor.role === ROLES.SUPER_ADMIN;

const toPublicRole = (row) => ({
    id: row.role_id,
    roleCode: row.role_code,
    roleName: row.role_name,
    description: row.description,
    level: row.level,
    isSystem: row.is_system,
    isActive: row.is_active,
    userCount: row.user_count,
    permissions: row.permissions,
});

const ROLE_SELECT = `
    SELECT r.*,
           (SELECT COUNT(*)::INT FROM users u
             WHERE u.role_id = r.role_id AND u.account_status <> 'deleted') AS user_count,
           COALESCE(
               (SELECT array_agg(p.permission_code ORDER BY p.permission_code)
                  FROM role_permissions rp
                  JOIN permissions p ON p.permission_id = rp.permission_id
                 WHERE rp.role_id = r.role_id),
               '{}'
           ) AS permissions
    FROM roles r
`;

const listRoles = async () => {
    const result = await pool.query(`${ROLE_SELECT} ORDER BY r.level DESC, r.role_name`);
    return result.rows.map(toPublicRole);
};

const getRole = async (roleCode, db = pool) => {
    const result = await db.query(`${ROLE_SELECT} WHERE r.role_code = $1`, [roleCode]);
    if (result.rows.length === 0) {
        throw new AppError(`Role '${roleCode}' not found`, 404);
    }
    return toPublicRole(result.rows[0]);
};

const listPermissions = async () => {
    const result = await pool.query(
        `SELECT permission_code, description FROM permissions ORDER BY permission_code`
    );
    return result.rows.map((p) => ({ code: p.permission_code, description: p.description }));
};

/**
 * Guards shared by every role mutation:
 *  - super_admin role is locked (prevents locking everyone out)
 *  - you can only edit roles BELOW your own level
 */
const assertCanEditRole = (actor, role) => {
    if (role.roleCode === ROLES.SUPER_ADMIN) {
        throw new AppError("The super_admin role cannot be modified", 403);
    }
    if (!isSuperAdmin(actor) && role.level >= actor.roleLevel) {
        throw new AppError("You can only modify roles below your own level", 403);
    }
};

const assertCanUseLevel = (actor, level) => {
    if (!isSuperAdmin(actor) && level >= actor.roleLevel) {
        throw new AppError(`Role level must be lower than your own (${actor.roleLevel})`, 403);
    }
};

/**
 * Validates permission codes and returns their ids.
 * Non super-admins cannot grant permissions they don't hold themselves.
 */
const resolvePermissionIds = async (client, actor, codes) => {
    if (codes.length === 0) return [];

    const result = await client.query(
        `SELECT permission_id, permission_code FROM permissions WHERE permission_code = ANY($1)`,
        [codes]
    );

    const found = new Set(result.rows.map((r) => r.permission_code));
    const unknown = codes.filter((c) => !found.has(c));
    if (unknown.length) {
        throw new AppError(`Unknown permission(s): ${unknown.join(", ")}`, 400);
    }

    if (!isSuperAdmin(actor)) {
        const own = new Set(actor.permissions);
        const notHeld = codes.filter((c) => !own.has(c));
        if (notHeld.length) {
            throw new AppError(
                `You cannot grant permissions you do not have: ${notHeld.join(", ")}`,
                403
            );
        }
    }

    return result.rows.map((r) => r.permission_id);
};

const replaceRolePermissions = async (client, roleId, permissionIds) => {
    await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [roleId]);

    if (permissionIds.length) {
        await client.query(
            `
            INSERT INTO role_permissions (role_id, permission_id)
            SELECT $1, UNNEST($2::INT[])
            `,
            [roleId, permissionIds]
        );
    }
};

/**
 * CREATE A NEW ROLE (e.g. "quality_inspector")
 */
const createRole = async (actor, { roleCode, roleName, description, level, permissions }) => {
    assertCanUseLevel(actor, level);

    await withTransaction(async (client) => {
        const permissionIds = await resolvePermissionIds(client, actor, permissions);

        const inserted = await client.query(
            `
            INSERT INTO roles (role_code, role_name, description, level, is_system)
            VALUES ($1, $2, $3, $4, FALSE)
            RETURNING role_id
            `,
            [roleCode, roleName, description || null, level]
        );

        await replaceRolePermissions(client, inserted.rows[0].role_id, permissionIds);
    });

    return getRole(roleCode);
};

/**
 * UPDATE ROLE DETAILS (name / description / level / active)
 */
const updateRole = async (actor, roleCode, changes) => {
    const role = await getRole(roleCode);
    assertCanEditRole(actor, role);

    if (changes.level !== undefined) {
        assertCanUseLevel(actor, changes.level);
    }

    const fields = {
        role_name: changes.roleName,
        description: changes.description,
        level: changes.level,
        is_active: changes.isActive,
    };

    const sets = [];
    const params = [];
    for (const [column, value] of Object.entries(fields)) {
        if (value !== undefined) {
            params.push(value === "" ? null : value);
            sets.push(`${column} = $${params.length}`);
        }
    }

    params.push(roleCode);
    await pool.query(
        `UPDATE roles SET ${sets.join(", ")}, updated_at = NOW() WHERE role_code = $${params.length}`,
        params
    );

    return getRole(roleCode);
};

/**
 * REPLACE THE PERMISSIONS OF A ROLE
 * Applies to every user with that role on their next request.
 */
const setRolePermissions = async (actor, roleCode, permissions) => {
    const role = await getRole(roleCode);
    assertCanEditRole(actor, role);

    await withTransaction(async (client) => {
        const permissionIds = await resolvePermissionIds(client, actor, permissions);
        await replaceRolePermissions(client, role.id, permissionIds);
        await client.query(`UPDATE roles SET updated_at = NOW() WHERE role_id = $1`, [role.id]);
    });

    return getRole(roleCode);
};

/**
 * DELETE A CUSTOM ROLE (only when no user has it)
 */
const deleteRole = async (actor, roleCode) => {
    const role = await getRole(roleCode);
    assertCanEditRole(actor, role);

    if (role.isSystem) {
        throw new AppError("Built-in roles cannot be deleted. Deactivate it instead.", 400);
    }

    const inUse = await pool.query(
        `
        SELECT 1 FROM users WHERE role_id = $1
        UNION ALL
        SELECT 1 FROM user_role_history WHERE old_role_id = $1 OR new_role_id = $1
        LIMIT 1
        `,
        [role.id]
    );

    if (role.userCount > 0) {
        throw new AppError("Role is assigned to users. Move them to another role first.", 409);
    }

    if (inUse.rows.length > 0) {
        throw new AppError("Role has history and cannot be deleted. Deactivate it instead.", 409);
    }

    await pool.query(`DELETE FROM roles WHERE role_id = $1`, [role.id]);
};

module.exports = {
    listRoles,
    getRole,
    listPermissions,
    createRole,
    updateRole,
    setRolePermissions,
    deleteRole,
};
