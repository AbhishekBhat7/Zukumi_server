/**
 * Authorization helpers. Use AFTER authenticateToken.
 *
 *   router.get("/reports", authenticateToken, authorize("reports.view"), handler)
 *   router.post("/x", authenticateToken, authorize("a", "b", { any: true }), handler)
 *   router.get("/platform", authenticateToken, requireRole("super_admin"), handler)
 *
 * Prefer authorize() (permission based) - it keeps working when new roles
 * are created from the API. requireRole() hard-codes role codes.
 */

const blockIfPasswordChangePending = (req, res) => {
    if (req.user.mustChangePassword) {
        res.status(403).json({
            success: false,
            code: "PASSWORD_CHANGE_REQUIRED",
            message: "You must change your password before continuing",
        });
        return true;
    }
    return false;
};

const authorize = (...args) => {
    const options = typeof args[args.length - 1] === "object" ? args.pop() : {};
    const required = args;

    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: "Not authenticated" });
        }

        if (blockIfPasswordChangePending(req, res)) return;

        const granted = new Set(req.user.permissions);
        const allowed = options.any
            ? required.some((p) => granted.has(p))
            : required.every((p) => granted.has(p));

        if (!allowed) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to perform this action",
            });
        }

        next();
    };
};

const requireRole = (...roleCodes) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: "Not authenticated" });
        }

        if (blockIfPasswordChangePending(req, res)) return;

        if (!roleCodes.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Your role is not allowed to access this resource",
            });
        }

        next();
    };
};

module.exports = { authorize, requireRole };
