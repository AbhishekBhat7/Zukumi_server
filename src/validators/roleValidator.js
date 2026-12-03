const Joi = require("joi");

const permissionList = Joi.array()
    .items(Joi.string().trim().max(100))
    .unique();

const createRoleSchema = Joi.object({
    roleCode: Joi.string().trim().lowercase().pattern(/^[a-z][a-z0-9_]*$/).max(50).required()
        .messages({ "string.pattern.base": "roleCode must be lower_snake_case (e.g. quality_inspector)" }),
    roleName: Joi.string().trim().min(2).max(100).required(),
    description: Joi.string().trim().max(500).allow("", null),
    level: Joi.number().integer().min(1).max(99).required(),
    permissions: permissionList.default([]),
});

const updateRoleSchema = Joi.object({
    roleName: Joi.string().trim().min(2).max(100),
    description: Joi.string().trim().max(500).allow("", null),
    level: Joi.number().integer().min(1).max(99),
    isActive: Joi.boolean(),
}).min(1);

const setRolePermissionsSchema = Joi.object({
    permissions: permissionList.required(),
});

const roleCodeParamSchema = Joi.object({
    roleCode: Joi.string().trim().lowercase().pattern(/^[a-z][a-z0-9_]*$/).max(50).required(),
});

module.exports = {
    createRoleSchema,
    updateRoleSchema,
    setRolePermissionsSchema,
    roleCodeParamSchema,
};
