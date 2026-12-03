const { verifyToken } = require("../utils/authJwt");
const { findAuthUserById } = require("../services/userService");

/**
 * Verifies the Bearer access token and loads the CURRENT user, role and
 * permissions from the DB into req.user.
 *
 * Because role/permissions are read live, changing a user's role (or a
 * role's permissions) takes effect on the very next request.
 */
const authenticateToken = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith("Bearer ")) {
        return res.status(401).json({
            success: false,
            message: "Missing access token",
        });
    }

    let decoded;
    try {
        decoded = verifyToken(authHeader.split(" ")[1]);
    } catch (err) {
        return res.status(401).json({
            success: false,
            message: err.name === "TokenExpiredError"
                ? "Access token expired"
                : "Invalid access token",
        });
    }

    const user = await findAuthUserById(decoded.userId);

    if (!user || user.account_status !== "active") {
        return res.status(401).json({
            success: false,
            message: "Account is not active",
        });
    }

    // Logout-all / password change bumps token_version
    if (user.token_version !== decoded.tv) {
        return res.status(401).json({
            success: false,
            message: "Session has been revoked, please log in again",
        });
    }

    if (!user.role_active) {
        return res.status(403).json({
            success: false,
            message: "Your role has been disabled, contact your administrator",
        });
    }

    req.user = {
        userId: user.user_id,
        fullName: user.full_name,
        email: user.email,
        role: user.role_code,
        roleName: user.role_name,
        roleLevel: user.level,
        permissions: user.permissions,
        mustChangePassword: user.must_change_password,
        deviceId: decoded.deviceId,
    };

    next();
};

module.exports = authenticateToken;
