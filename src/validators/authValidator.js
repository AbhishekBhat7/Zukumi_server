const Joi = require("joi");

// At least 8 chars with a letter and a number
const passwordRule = Joi.string()
    .min(8)
    .max(128)
    .pattern(/[A-Za-z]/, "letter")
    .pattern(/\d/, "number")
    .messages({
        "string.pattern.name": "password must contain at least one {#name}",
    });

const loginSchema = Joi.object({
    email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).required(),
    password: Joi.string().max(128).required(),
});

const refreshSchema = Joi.object({
    refreshToken: Joi.string().hex().length(128).required(),
});

const changePasswordSchema = Joi.object({
    currentPassword: Joi.string().max(128).required(),
    newPassword: passwordRule
        .invalid(Joi.ref("currentPassword"))
        .required()
        .messages({ "any.invalid": "newPassword must be different from currentPassword" }),
});

module.exports = {
    passwordRule,
    loginSchema,
    refreshSchema,
    changePasswordSchema,
};
