const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");
const { authorize } = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");
const { PERMISSIONS } = require("../config/roles");
const {
    createUserSchema,
    updateUserRoleSchema,
    updateUserStatusSchema,
    resetPasswordSchema,
    listUsersQuerySchema,
    userIdParamSchema,
} = require("../validators/userValidator");
const {
    listUsersController,
    getUserController,
    createUserController,
    changeUserRoleController,
    changeUserStatusController,
    resetUserPasswordController,
    getUserRoleHistoryController,
} = require("../controllers/userController");

router.use("/users", authenticateToken);

router.get(
    "/users",
    authorize(PERMISSIONS.USERS_VIEW),
    validate(listUsersQuerySchema, "query"),
    listUsersController
);

router.get(
    "/users/:id",
    authorize(PERMISSIONS.USERS_VIEW),
    validate(userIdParamSchema, "params"),
    getUserController
);

router.get(
    "/users/:id/role-history",
    authorize(PERMISSIONS.USERS_VIEW),
    validate(userIdParamSchema, "params"),
    getUserRoleHistoryController
);

router.post(
    "/users",
    authorize(PERMISSIONS.USERS_MANAGE),
    validate(createUserSchema),
    createUserController
);

router.patch(
    "/users/:id/role",
    authorize(PERMISSIONS.USERS_MANAGE),
    validate(userIdParamSchema, "params"),
    validate(updateUserRoleSchema),
    changeUserRoleController
);

router.patch(
    "/users/:id/status",
    authorize(PERMISSIONS.USERS_MANAGE),
    validate(userIdParamSchema, "params"),
    validate(updateUserStatusSchema),
    changeUserStatusController
);

router.post(
    "/users/:id/reset-password",
    authorize(PERMISSIONS.USERS_MANAGE),
    validate(userIdParamSchema, "params"),
    validate(resetPasswordSchema),
    resetUserPasswordController
);

module.exports = router;
