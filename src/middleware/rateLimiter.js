const rateLimit = require("express-rate-limit");

// Brute-force protection for login / refresh
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: parseInt(process.env.AUTH_RATE_LIMIT || "20", 10),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many attempts, please try again later",
    },
});

module.exports = { authLimiter };
