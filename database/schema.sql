-- =====================================================================
-- ZUKUMI - AUTH & ROLE SCHEMA
-- Safe to run multiple times (npm run db:migrate)
-- Roles / permissions live in the DB so new roles can be added or
-- changed later without a code deploy.
-- =====================================================================

-- ---------------------------------------------------------------------
-- ROLES
-- level: used for hierarchy checks. A user can only create / modify
-- users whose role level is LOWER than their own (super_admin excepted).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    role_id      SERIAL PRIMARY KEY,
    role_code    VARCHAR(50)  UNIQUE NOT NULL
                 CHECK (role_code ~ '^[a-z][a-z0-9_]*$'),
    role_name    VARCHAR(100) NOT NULL,
    description  TEXT,
    level        INT NOT NULL CHECK (level BETWEEN 1 AND 100),
    is_system    BOOLEAN NOT NULL DEFAULT FALSE,   -- built-in roles cannot be deleted
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ DEFAULT NOW(),
    updated_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- PERMISSIONS (what an API route checks)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permissions (
    permission_id   SERIAL PRIMARY KEY,
    permission_code VARCHAR(100) UNIQUE NOT NULL,
    description     TEXT
);

CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       INT NOT NULL REFERENCES roles(role_id) ON DELETE CASCADE,
    permission_id INT NOT NULL REFERENCES permissions(permission_id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, permission_id)
);

-- ---------------------------------------------------------------------
-- USERS
-- token_version: bumped on logout-all / password change so every
-- outstanding access token is rejected immediately.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    user_id               BIGSERIAL PRIMARY KEY,
    full_name             VARCHAR(150) NOT NULL,
    email                 VARCHAR(255) UNIQUE NOT NULL,      -- stored lower-case
    phone                 VARCHAR(20) UNIQUE,
    password_hash         TEXT NOT NULL,
    role_id               INT NOT NULL REFERENCES roles(role_id),
    account_status        VARCHAR(20) NOT NULL DEFAULT 'active'
                          CHECK (account_status IN ('active', 'suspended', 'deleted')),
    must_change_password  BOOLEAN NOT NULL DEFAULT TRUE,
    token_version         INT NOT NULL DEFAULT 0,
    failed_login_attempts INT NOT NULL DEFAULT 0,
    locked_until          TIMESTAMPTZ,
    last_login_at         TIMESTAMPTZ,
    created_by            BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at            TIMESTAMPTZ DEFAULT NOW(),
    updated_at            TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);

-- Every role change is recorded
CREATE TABLE IF NOT EXISTS user_role_history (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    old_role_id  INT REFERENCES roles(role_id),
    new_role_id  INT NOT NULL REFERENCES roles(role_id),
    changed_by   BIGINT REFERENCES users(user_id) ON DELETE SET NULL,
    changed_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- DEVICES & REFRESH TOKENS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_devices (
    device_id          BIGSERIAL PRIMARY KEY,
    user_id            BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    device_fingerprint VARCHAR(255) NOT NULL,
    device_name        VARCHAR(255),
    platform           VARCHAR(100),
    browser            VARCHAR(100),
    ip_address         INET,
    last_active_at     TIMESTAMPTZ DEFAULT NOW(),
    created_at         TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, device_fingerprint)
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_id    BIGSERIAL PRIMARY KEY,
    user_id     BIGINT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    device_id   BIGINT NOT NULL REFERENCES user_devices(device_id) ON DELETE CASCADE,
    token_hash  TEXT UNIQUE NOT NULL,            -- sha256 of the raw token
    expires_at  TIMESTAMPTZ NOT NULL,
    revoked     BOOLEAN NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_device
    ON refresh_tokens(user_id, device_id) WHERE revoked = FALSE;

-- =====================================================================
-- SEED: built-in roles
-- =====================================================================
INSERT INTO roles (role_code, role_name, description, level, is_system) VALUES
    ('super_admin',     'Super Admin',     'Platform owner. Manages organisations, admins and roles.', 100, TRUE),
    ('admin',           'Admin',           'Everything in this company.',                               80, TRUE),
    ('factory_manager', 'Factory Manager', 'Runs one site: floor, reports, roster, designs, approvals.', 60, TRUE),
    ('technician',      'Technician',      'Looms, health, diagnostics and tickets.',                   40, TRUE),
    ('operator',        'Operator',        'Phone view of own looms and shift.',                        20, TRUE),
    ('viewer',          'Viewer',          'Reads reports and the floor. Cannot change anything.',      10, TRUE)
ON CONFLICT (role_code) DO NOTHING;

-- =====================================================================
-- SEED: permissions
-- =====================================================================
INSERT INTO permissions (permission_code, description) VALUES
    ('floor.view',            'View floor and machines'),
    ('reports.view',          'View reports and analytics'),
    ('reports.export',        'Export reports'),
    ('alerts.acknowledge',    'Acknowledge alerts'),
    ('alert_rules.manage',    'Create / edit alert rules'),
    ('machines.manage',       'Add looms, lines and sites'),
    ('audit.view',            'View the audit log'),
    ('jobs.view',             'View jobs'),
    ('jobs.manage',           'Create / edit jobs'),
    ('roster.manage',         'Manage roster and panel PINs'),
    ('stop_reasons.manage',   'Enter / edit stop reasons'),
    ('designs.manage',        'Upload and approve designs'),
    ('users.view',            'List and view users'),
    ('users.manage',          'Create users, change roles, suspend, reset passwords'),
    ('roles.manage',          'Create / edit roles and their permissions')
ON CONFLICT (permission_code) DO NOTHING;

-- =====================================================================
-- SEED: default role -> permission matrix (from the product prototype)
-- Seeded only on the first run, so edits made through the API are kept.
-- =====================================================================
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM (VALUES
    ('super_admin', 'floor.view'), ('super_admin', 'reports.view'), ('super_admin', 'reports.export'),
    ('super_admin', 'alerts.acknowledge'), ('super_admin', 'machines.manage'), ('super_admin', 'audit.view'),
    ('super_admin', 'users.view'), ('super_admin', 'users.manage'), ('super_admin', 'roles.manage'),

    ('admin', 'floor.view'), ('admin', 'reports.view'), ('admin', 'reports.export'),
    ('admin', 'alerts.acknowledge'), ('admin', 'alert_rules.manage'), ('admin', 'machines.manage'),
    ('admin', 'audit.view'), ('admin', 'jobs.view'), ('admin', 'jobs.manage'), ('admin', 'roster.manage'),
    ('admin', 'stop_reasons.manage'), ('admin', 'designs.manage'), ('admin', 'users.view'), ('admin', 'users.manage'),

    ('factory_manager', 'floor.view'), ('factory_manager', 'reports.view'), ('factory_manager', 'reports.export'),
    ('factory_manager', 'alerts.acknowledge'), ('factory_manager', 'alert_rules.manage'),
    ('factory_manager', 'machines.manage'), ('factory_manager', 'audit.view'), ('factory_manager', 'jobs.view'),
    ('factory_manager', 'jobs.manage'), ('factory_manager', 'roster.manage'), ('factory_manager', 'stop_reasons.manage'),
    ('factory_manager', 'designs.manage'), ('factory_manager', 'users.view'), ('factory_manager', 'users.manage'),

    ('technician', 'floor.view'), ('technician', 'reports.view'), ('technician', 'alerts.acknowledge'),
    ('technician', 'stop_reasons.manage'),

    ('operator', 'floor.view'), ('operator', 'reports.view'), ('operator', 'alerts.acknowledge'),
    ('operator', 'jobs.view'), ('operator', 'stop_reasons.manage'),

    ('viewer', 'floor.view'), ('viewer', 'reports.view'), ('viewer', 'jobs.view')
) AS m(role_code, permission_code)
JOIN roles r       ON r.role_code = m.role_code
JOIN permissions p ON p.permission_code = m.permission_code
WHERE NOT EXISTS (SELECT 1 FROM role_permissions)   -- first run only
ON CONFLICT DO NOTHING;
