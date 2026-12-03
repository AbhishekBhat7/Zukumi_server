const notFoundHandler = (req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found",
        path: req.path,
        method: req.method,
    });
};

// Express 5 forwards rejected promises from async handlers here
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
    // Malformed JSON body
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ success: false, message: "Invalid JSON body" });
    }

    // Postgres unique violation
    if (err.code === "23505") {
        return res.status(409).json({
            success: false,
            message: "A record with these details already exists",
        });
    }

    const statusCode = err.statusCode || 500;

    if (statusCode >= 500) {
        console.error("=== SERVER ERROR ===");
        console.error("Path:", req.method, req.path);
        console.error(err.stack);
    }

    res.status(statusCode).json({
        success: false,
        ...(err.code && typeof err.code === "string" && statusCode < 500 ? { code: err.code } : {}),
        message: statusCode >= 500 && process.env.NODE_ENV === "production"
            ? "Internal server error"
            : err.message,
    });
};

module.exports = { notFoundHandler, errorHandler };
