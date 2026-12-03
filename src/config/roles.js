/**
 * Codes of the built-in roles (seeded in database/schema.sql).
 * Roles themselves live in the DB - use these constants only where code
 * needs to refer to a specific built-in role.
 */
const ROLES = Object.freeze({
    SUPER_ADMIN: "super_admin",
    ADMIN: "admin",
    FACTORY_MANAGER: "factory_manager",
    TECHNICIAN: "technician",
    OPERATOR: "operator",
    VIEWER: "viewer",
});

/**
 * Permission codes checked by routes (seeded in database/schema.sql).
 */
const PERMISSIONS = Object.freeze({
    FLOOR_VIEW: "floor.view",
    REPORTS_VIEW: "reports.view",
    REPORTS_EXPORT: "reports.export",
    ALERTS_ACKNOWLEDGE: "alerts.acknowledge",
    ALERT_RULES_MANAGE: "alert_rules.manage",
    MACHINES_MANAGE: "machines.manage",
    AUDIT_VIEW: "audit.view",
    JOBS_VIEW: "jobs.view",
    JOBS_MANAGE: "jobs.manage",
    ROSTER_MANAGE: "roster.manage",
    STOP_REASONS_MANAGE: "stop_reasons.manage",
    DESIGNS_MANAGE: "designs.manage",
    USERS_VIEW: "users.view",
    USERS_MANAGE: "users.manage",
    ROLES_MANAGE: "roles.manage",
});

module.exports = { ROLES, PERMISSIONS };
