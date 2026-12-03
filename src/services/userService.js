const pool = require("../config/db");
const { withTransaction } = require("../config/db");
const AppError = require("../utils/appError");
const { hashPassword } = require("../utils/password");
const { ROLES } = require("../config/roles");

const PUBLIC_USER_COLUMNS = `
    u.user_id, u.full_name, u.email, u.phone, u.account_status,
    u.must_change_password, u.last_login_at, u.created_at, u.updated_at,
    r.role_code, r.role_name, r.level
`;

/**
 * Shape returned to API clients (never includes password_hash etc.)
 */
const toPublicUser = (row) => ({
    id: Number(row.user_id),
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role_code,
    roleName: row.role_name,
    status: row.account_status,
    mustChangePassword: row.must_change_password,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
});

/**
 * Loads user + role + permissions in one query.
 * Used by the auth middleware on every request.
 */
const findAuthUserById = async (userId, db = pool) => {
    const result = await db.query(
        `
        SELECT
            u.user_id, u.full_name, u.email, u.account_status,
            u.token_version, u.must_change_password,
            r.role_code, r.role_name, r.level, r.is_active AS role_active,
            COALESCE(
                array_agg(p.permission_code ORDER BY p.permission_code)
                    FILTER (WHERE p.permission_code IS NOT NULL),
                '{}'
            ) AS permissions
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        LEFT JOIN role_permissions rp ON rp.role_id = r.role_id
        LEFT JOIN permissions p ON p.permission_id = rp.permission_id
        WHERE u.user_id = $1
        GROUP BY u.user_id, r.role_id
        `,
        [userId]
    );

    return result.rows[0] || null;
};

const getRoleByCode = async (roleCode, db = pool) => {
    const result = await db.query(
        `SELECT * FROM roles WHERE role_code = $1`,
        [roleCode]
    );
    return result.rows[0] || null;
};

/**
 * Hierarchy rule: you can only manage users / assign roles whose level is
 * LOWER than your own. Super admin can manage everyone.
 */
const canManageLevel = (actor, level) =>
    actor.role === ROLES.SUPER_ADMIN || level < actor.roleLevel;

const assertCanManageLevel = (actor, level, message) => {
    if (!canManageLevel(actor, level)) {
        throw new AppError(message, 403);
    }
};

const assertNotSelf = (actor, userId, message) => {
    if (Number(actor.userId) === Number(userId)) {
        throw new AppError(message, 400);
    }
};

/**
 * Locks and returns the target user (inside a transaction).
 */
const getTargetUserForUpdate = async (client, userId) => {
    const result = await client.query(
        `
        SELECT u.*, r.role_code, r.level
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        WHERE u.user_id = $1
        FOR UPDATE OF u
        `,
        [userId]
    );

    const user = result.rows[0];
    if (!user || user.account_status === "deleted") {
        throw new AppError("User not found", 404);
    }
    return user;
};

const revokeAllSessions = async (client, userId) => {
    await client.query(
        `UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1 AND revoked = FALSE`,
        [userId]
    );
};

/**
 * LIST USERS (paginated, filterable)
 */
const listUsers = async ({ role, status, search, page, limit }) => {
    const conditions = [];
    const params = [];

    if (status) {
        params.push(status);
        conditions.push(`u.account_status = $${params.length}`);
    } else {
        conditions.push(`u.account_status <> 'deleted'`);
    }

    if (role) {
        params.push(role);
        conditions.push(`r.role_code = $${params.length}`);
    }

    if (search) {
        params.push(`%${search}%`);
        conditions.push(
            `(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`
        );
    }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const countResult = await pool.query(
        `SELECT COUNT(*)::INT AS total FROM users u JOIN roles r ON r.role_id = u.role_id ${where}`,
        params
    );

    params.push(limit, (page - 1) * limit);

    const result = await pool.query(
        `
        SELECT ${PUBLIC_USER_COLUMNS}
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        ${where}
        ORDER BY r.level DESC, u.full_name ASC
        LIMIT $${params.length - 1} OFFSET $${params.length}
        `,
        params
    );

    return {
        users: result.rows.map(toPublicUser),
        pagination: {
            page,
            limit,
            total: countResult.rows[0].total,
        },
    };
};

const getUserById = async (userId) => {
    const result = await pool.query(
        `
        SELECT ${PUBLIC_USER_COLUMNS}
        FROM users u
        JOIN roles r ON r.role_id = u.role_id
        WHERE u.user_id = $1 AND u.account_status <> 'deleted'
        `,
        [userId]
    );

    if (result.rows.length === 0) {
        throw new AppError("User not found", 404);
    }
    return toPublicUser(result.rows[0]);
};

/**
 * CREATE USER (no public signup - users are created by someone with
 * users.manage). The given password is temporary; the user must change
 * it on first login.
 */
const createUser = async (actor, { fullName, email, phone, role, password }) => {
    const targetRole = await getRoleByCode(role);

    if (!targetRole || !targetRole.is_active) {
        throw new AppError(`Role '${role}' does not exist or is inactive`, 400);
    }

    assertCanManageLevel(
        actor,
        targetRole.level,
        `You cannot create a user with the role '${targetRole.role_name}'`
    );

    const passwordHash = await hashPassword(password);

    const userId = await withTransaction(async (client) => {
        const inserted = await client.query(
            `
            INSERT INTO users
                (full_name, email, phone, password_hash, role_id, must_change_password, created_by)
            VALUES ($1, $2, $3, $4, $5, TRUE, $6)
            RETURNING user_id
            `,
            [fullName, email, phone || null, passwordHash, targetRole.role_id, actor.userId]
        );

        const newUserId = inserted.rows[0].user_id;

        await client.query(
            `
            INSERT INTO user_role_history (user_id, old_role_id, new_role_id, changed_by)
            VALUES ($1, NULL, $2, $3)
            `,
            [newUserId, targetRole.role_id, actor.userId]
        );

        return newUserId;
    });

    return getUserById(userId);
};

/**
 * CHANGE A USER'S ROLE
 * Takes effect on the user's next request (middleware reads role live).
 */
const changeUserRole = async (actor, userId, roleCode) => {
    assertNotSelf(actor, userId, "You cannot change your own role");

    const newRole = await getRoleByCode(roleCode);
    if (!newRole || !newRole.is_active) {
        throw new AppError(`Role '${roleCode}' does not exist or is inactive`, 400);
    }

    await withTransaction(async (client) => {
        const target = await getTargetUserForUpdate(client, userId);

        assertCanManageLevel(actor, target.level, "You cannot change the role of this user");
        assertCanManageLevel(
            actor,
            newRole.level,
            `You cannot assign the role '${newRole.role_name}'`
        );

        if (target.role_id === newRole.role_id) return;

        await client.query(
            `UPDATE users SET role_id = $1, updated_at = NOW() WHERE user_id = $2`,
            [newRole.role_id, userId]
        );

        await client.query(
            `
            INSERT INTO user_role_history (user_id, old_role_id, new_role_id, changed_by)
            VALUES ($1, $2, $3, $4)
            `,
            [userId, target.role_id, newRole.role_id, actor.userId]
        );
    });

    return getUserById(userId);
};

/**
 * SUSPEND / RE-ACTIVATE A USER
 */
const changeUserStatus = async (actor, userId, status) => {
    assertNotSelf(actor, userId, "You cannot change your own status");

    await withTransaction(async (client) => {
        const target = await getTargetUserForUpdate(client, userId);

        assertCanManageLevel(actor, target.level, "You cannot change the status of this user");

        await client.query(
            `
            UPDATE users
            SET account_status = $1::VARCHAR,
                token_version = token_version + CASE WHEN $1::VARCHAR = 'suspended' THEN 1 ELSE 0 END,
                updated_at = NOW()
            WHERE user_id = $2
            `,
            [status, userId]
        );

        if (status === "suspended") {
            await revokeAllSessions(client, userId);
        }
    });

    return getUserById(userId);
};

/**
 * ADMIN PASSWORD RESET (replaces OTP / email reset)
 * Sets a temporary password, logs the user out everywhere and forces a
 * password change on next login.
 */
const resetUserPassword = async (actor, userId, password) => {
    assertNotSelf(actor, userId, "Use change-password to change your own password");

    const passwordHash = await hashPassword(password);

    await withTransaction(async (client) => {
        const target = await getTargetUserForUpdate(client, userId);

        assertCanManageLevel(actor, target.level, "You cannot reset the password of this user");

        await client.query(
            `
            UPDATE users
            SET password_hash = $1,
                must_change_password = TRUE,
                token_version = token_version + 1,
                failed_login_attempts = 0,
                locked_until = NULL,
                updated_at = NOW()
            WHERE user_id = $2
            `,
            [passwordHash, userId]
        );

        await revokeAllSessions(client, userId);
    });

    return getUserById(userId);
};

const getUserRoleHistory = async (userId) => {
    await getUserById(userId); // 404 if missing

    const result = await pool.query(
        `
        SELECT h.changed_at,
               old_r.role_code AS old_role,
               new_r.role_code AS new_role,
               cb.full_name    AS changed_by
        FROM user_role_history h
        LEFT JOIN roles old_r ON old_r.role_id = h.old_role_id
        JOIN roles new_r      ON new_r.role_id = h.new_role_id
        LEFT JOIN users cb    ON cb.user_id = h.changed_by
        WHERE h.user_id = $1
        ORDER BY h.changed_at DESC, h.id DESC
        `,
        [userId]
    );

    return result.rows.map((row) => ({
        oldRole: row.old_role,
        newRole: row.new_role,
        changedBy: row.changed_by,
        changedAt: row.changed_at,
    }));
};

module.exports = {
    toPublicUser,
    findAuthUserById,
    getRoleByCode,
    canManageLevel,
    revokeAllSessions,
    listUsers,
    getUserById,
    createUser,
    changeUserRole,
    changeUserStatus,
    resetUserPassword,
    getUserRoleHistory,
};
