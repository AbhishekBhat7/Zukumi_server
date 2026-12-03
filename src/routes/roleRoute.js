const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");
const { authorize } = require("../middleware/roleMiddleware");
const validate = require("../middleware/validate");
const { PERMISSIONS } = require("../config/roles");
const {
    createRoleSchema,
    updateRoleSchema,
    setRolePermissionsSchema,
    roleCodeParamSchema,
} = require("../validators/roleValidator");
const {
    listRolesController,
    getRoleController,
    listPermissionsController,
    createRoleController,
    updateRoleController,
    setRolePermissionsController,
    deleteRoleController,
} = require("../controllers/roleController");

router.use(["/roles", "/permissions"], authenticateToken);

// Anyone who manages users needs the role list for the "assign role" dropdown
router.get(
    "/roles",
    authorize(PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE, { any: true }),
    listRolesController
);

router.get(
    "/roles/:roleCode",
    authorize(PERMISSIONS.USERS_MANAGE, PERMISSIONS.ROLES_MANAGE, { any: true }),
    validate(roleCodeParamSchema, "params"),
    getRoleController
);

router.get("/permissions", authorize(PERMISSIONS.ROLES_MANAGE), listPermissionsController);

router.post(
    "/roles",
    authorize(PERMISSIONS.ROLES_MANAGE),
    validate(createRoleSchema),
    createRoleController
);

router.patch(
    "/roles/:roleCode",
    authorize(PERMISSIONS.ROLES_MANAGE),
    validate(roleCodeParamSchema, "params"),
    validate(updateRoleSchema),
    updateRoleController
);

router.put(
    "/roles/:roleCode/permissions",
    authorize(PERMISSIONS.ROLES_MANAGE),
    validate(roleCodeParamSchema, "params"),
    validate(setRolePermissionsSchema),
    setRolePermissionsController
);

router.delete(
    "/roles/:roleCode",
    authorize(PERMISSIONS.ROLES_MANAGE),
    validate(roleCodeParamSchema, "params"),
    deleteRoleController
);

module.exports = router;
