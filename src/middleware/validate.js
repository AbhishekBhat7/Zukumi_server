/**
 * Joi validation middleware.
 * Replaces req[source] with the validated (trimmed / lower-cased) value.
 */
const validate = (schema, source = "body") => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[source] ?? {}, {
            abortEarly: true,
            stripUnknown: true,
        });

        if (error) {
            return res.status(400).json({
                success: false,
                message: error.details[0].message,
            });
        }

        // req.query is a getter in Express 5, so store validated query separately
        if (source === "query") {
            req.validatedQuery = value;
        } else {
            req[source] = value;
        }
        next();
    };
};

module.exports = validate;
