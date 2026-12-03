/**
 * Error carrying an HTTP status code.
 * Thrown from services, turned into a JSON response by errorHandler.
 */
class AppError extends Error {
    constructor(message, statusCode = 400, code) {
        super(message);
        this.statusCode = statusCode;
        if (code) this.code = code;
    }
}

module.exports = AppError;
