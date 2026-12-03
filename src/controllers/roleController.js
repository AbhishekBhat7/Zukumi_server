const roleService = require("../services/roleService");

const listRolesController = async (req, res) => {
    const roles = await roleService.listRoles();
    return res.status(200).json({ success: true, data: roles });
};

const getRoleController = async (req, res) => {
    const role = await roleService.getRole(req.params.roleCode);
    return res.status(200).json({ success: true, data: role });
};

const listPermissionsController = async (req, res) => {
    const permissions = await roleService.listPermissions();
    return res.status(200).json({ success: true, data: permissions });
};

const createRoleController = async (req, res) => {
    const role = await roleService.createRole(req.user, req.body);
    return res.status(201).json({ success: true, message: "Role created", data: role });
};

const updateRoleController = async (req, res) => {
    const role = await roleService.updateRole(req.user, req.params.roleCode, req.body);
    return res.status(200).json({ success: true, message: "Role updated", data: role });
};

const setRolePermissionsController = async (req, res) => {
    const role = await roleService.setRolePermissions(
        req.user,
        req.params.roleCode,
        req.body.permissions
    );
    return res.status(200).json({ success: true, message: "Role permissions updated", data: role });
};

const deleteRoleController = async (req, res) => {
    await roleService.deleteRole(req.user, req.params.roleCode);
    return res.status(200).json({ success: true, message: "Role deleted" });
};

module.exports = {
    listRolesController,
    getRoleController,
    listPermissionsController,
    createRoleController,
    updateRoleController,
    setRolePermissionsController,
    deleteRoleController,
};
