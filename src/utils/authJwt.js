const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const ACCESS_TOKEN_EXPIRY = process.env.ACCESS_TOKEN_EXPIRY || "30m";

const REFRESH_TOKEN_VALIDITY_DAYS = parseInt(
    process.env.REFRESH_TOKEN_VALIDITY_DAYS || "30",
    10
);

/**
 * Access token payload is kept small. Role & permissions are NOT trusted
 * from the token - the middleware reloads them from the DB on every
 * request so a role change applies immediately.
 */
const generateAccessToken = (user, deviceId) => {
    return jwt.sign(
        {
            userId: user.user_id,
            role: user.role_code,
            deviceId,
            tv: user.token_version,
        },
        process.env.JWT_SECRET,
        {
            expiresIn: ACCESS_TOKEN_EXPIRY,
            algorithm: "HS256",
        }
    );
};

const generateRefreshToken = () => {
    return crypto.randomBytes(64).toString("hex");
};

const hashRefreshToken = (refreshToken) => {
    return crypto.createHash("sha256").update(refreshToken).digest("hex");
};

const refreshTokenExpiryDate = () => {
    return new Date(Date.now() + REFRESH_TOKEN_VALIDITY_DAYS * 24 * 60 * 60 * 1000);
};

// Throws on invalid / expired token
const verifyToken = (token) => {
    return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
};

module.exports = {
    ACCESS_TOKEN_EXPIRY,
    REFRESH_TOKEN_VALIDITY_DAYS,
    generateAccessToken,
    generateRefreshToken,
    hashRefreshToken,
    refreshTokenExpiryDate,
    verifyToken,
};
