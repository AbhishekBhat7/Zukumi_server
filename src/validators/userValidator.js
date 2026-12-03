const Joi = require("joi");
const { passwordRule } = require("./authValidator");

const roleCode = Joi.string().trim().lowercase().pattern(/^[a-z][a-z0-9_]*$/).max(50);

const createUserSchema = Joi.object({
    fullName: Joi.string().trim().min(2).max(150).required(),
    email: Joi.string().trim().lowercase().email({ tlds: { allow: false } }).required(),
    phone: Joi.string().trim().pattern(/^\+?[0-9]{7,15}$/).allow(null),
    role: roleCode.required(),
    // Temporary password - user is forced to change it on first login
    password: passwordRule.required(),
});

const updateUserRoleSchema = Joi.object({
    role: roleCode.required(),
});

const updateUserStatusSchema = Joi.object({
    status: Joi.string().valid("active", "suspended").required(),
});

const resetPasswordSchema = Joi.object({
    password: passwordRule.required(),
});

const listUsersQuerySchema = Joi.object({
    role: roleCode,
    status: Joi.string().valid("active", "suspended", "deleted"),
    search: Joi.string().trim().max(100),
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(20),
});

const userIdParamSchema = Joi.object({
    id: Joi.number().integer().positive().required(),
});

module.exports = {
    createUserSchema,
    updateUserRoleSchema,
    updateUserStatusSchema,
    resetPasswordSchema,
    listUsersQuerySchema,
    userIdParamSchema,
};
