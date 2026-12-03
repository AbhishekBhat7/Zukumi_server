const userService = require("../services/userService");

const listUsersController = async (req, res) => {
    const result = await userService.listUsers(req.validatedQuery);

    return res.status(200).json({
        success: true,
        data: result.users,
        pagination: result.pagination,
    });
};

const getUserController = async (req, res) => {
    const user = await userService.getUserById(req.params.id);

    return res.status(200).json({ success: true, data: user });
};

const createUserController = async (req, res) => {
    const user = await userService.createUser(req.user, req.body);

    return res.status(201).json({
        success: true,
        message: "User created. They must change the password on first login.",
        data: user,
    });
};

const changeUserRoleController = async (req, res) => {
    const user = await userService.changeUserRole(req.user, req.params.id, req.body.role);

    return res.status(200).json({
        success: true,
        message: "Role updated",
        data: user,
    });
};

const changeUserStatusController = async (req, res) => {
    const user = await userService.changeUserStatus(req.user, req.params.id, req.body.status);

    return res.status(200).json({
        success: true,
        message: req.body.status === "suspended" ? "User suspended" : "User re-activated",
        data: user,
    });
};

const resetUserPasswordController = async (req, res) => {
    const user = await userService.resetUserPassword(req.user, req.params.id, req.body.password);

    return res.status(200).json({
        success: true,
        message: "Password reset. The user must change it on next login.",
        data: user,
    });
};

const getUserRoleHistoryController = async (req, res) => {
    const history = await userService.getUserRoleHistory(req.params.id);

    return res.status(200).json({ success: true, data: history });
};

module.exports = {
    listUsersController,
    getUserController,
    createUserController,
    changeUserRoleController,
    changeUserStatusController,
    resetUserPasswordController,
    getUserRoleHistoryController,
};
