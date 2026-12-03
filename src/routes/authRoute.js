const express = require("express");
const router = express.Router();

const authenticateToken = require("../middleware/authMiddleware");
const validate = require("../middleware/validate");
const { authLimiter } = require("../middleware/rateLimiter");
const {
    loginSchema,
    refreshSchema,
    changePasswordSchema,
} = require("../validators/authValidator");
const {
    loginController,
    refreshTokenController,
    logoutController,
    logoutAllDevicesController,
    meController,
    myDevicesController,
    changePasswordController,
} = require("../controllers/authController");

// Public
router.post("/auth/login", authLimiter, validate(loginSchema), loginController);
router.post("/auth/refresh", authLimiter, validate(refreshSchema), refreshTokenController);

// Logged in (allowed even while a password change is pending)
router.get("/auth/me", authenticateToken, meController);
router.get("/auth/devices", authenticateToken, myDevicesController);
router.post("/auth/logout", authenticateToken, logoutController);
router.post("/auth/logout-all", authenticateToken, logoutAllDevicesController);
router.post(
    "/auth/change-password",
    authLimiter,
    authenticateToken,
    validate(changePasswordSchema),
    changePasswordController
);

module.exports = router;
