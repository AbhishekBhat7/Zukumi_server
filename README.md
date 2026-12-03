# Zukumi Server

Node.js (Express 5) + PostgreSQL backend. Login is email + password with role-based access (no OTP).

## Setup

```bash
npm install
cp .env.example .env              # fill in DB_* and JWT_SECRET
npm run db:migrate                # creates tables + seeds roles/permissions (safe to re-run)
SUPER_ADMIN_EMAIL=you@company.com SUPER_ADMIN_PASSWORD=TempPass123 npm run db:seed-admin
npm run dev
```

There is no public signup. The super admin logs in, changes the temporary password, and then creates the other users.

## Structure

```
src/
  config/       db.js (pool + withTransaction), roles.js (role & permission code constants)
  routes/       authRoute, userRoute, roleRoute
  controllers/  HTTP in/out only
  services/     business logic + SQL
  middleware/   authMiddleware (JWT), roleMiddleware (authorize / requireRole), validate (Joi), errorHandler, rateLimiter
  validators/   Joi schemas
  utils/        authJwt, password, device, appError
database/schema.sql
scripts/        migrate.js, seedSuperAdmin.js
```

## Roles

| Role | Code | Level |
|---|---|---|
| Super Admin | `super_admin` | 100 |
| Admin | `admin` | 80 |
| Factory Manager | `factory_manager` | 60 |
| Technician | `technician` | 40 |
| Operator | `operator` | 20 |
| Viewer | `viewer` | 10 |

- Roles, permissions and the role-to-permission mapping are stored in the database (`roles`, `permissions`, `role_permissions`), not in code.
- **Hierarchy:** you can only create or modify users, and assign roles, whose level is lower than yours. `super_admin` can manage everyone.
- **Changes apply right away.** On every request the auth middleware reads the user's current role and permissions from the DB. A role change, a permission change or a suspension takes effect on the user's next request. Users don't need to log in again.
- New roles (for example `quality_inspector`) can be created with `POST /api/roles` without a deploy.

## Protecting a new route

Check a **permission**, not a role name. A permission check keeps working when new roles are added.

```js
const authenticateToken = require("../middleware/authMiddleware");
const { authorize, requireRole } = require("../middleware/roleMiddleware");
const { PERMISSIONS } = require("../config/roles");

router.get("/reports", authenticateToken, authorize(PERMISSIONS.REPORTS_VIEW), handler);
router.post("/designs/:id/approve", authenticateToken, authorize(PERMISSIONS.DESIGNS_MANAGE), handler);
router.get("/x", authenticateToken, authorize("a.view", "b.view", { any: true }), handler); // either one
router.get("/platform", authenticateToken, requireRole("super_admin"), handler);           // only when truly role-specific
```

To add a new permission:
1. Add it to the `permissions` INSERT in `database/schema.sql` and to `PERMISSIONS` in `src/config/roles.js`.
2. Run `npm run db:migrate`.
3. Grant it to roles with `PUT /api/roles/:roleCode/permissions`.

Inside a handler, `req.user` contains `{ userId, fullName, email, role, roleName, roleLevel, permissions, mustChangePassword, deviceId }`.

## Auth flow

1. `POST /api/auth/login` with `{ email, password }` and the header `device-fingerprint: <stable id per device>`. It returns `accessToken` (JWT, 30 min), `refreshToken` and `user` (including `permissions`).
2. Send `Authorization: Bearer <accessToken>` on every call.
3. When you get a 401, call `POST /api/auth/refresh` with `{ refreshToken }`. Refresh tokens rotate: each one works once. Re-using an old one revokes that device's session (`code: TOKEN_REUSED`).
4. If `user.mustChangePassword` is true, every business route returns `403 PASSWORD_CHANGE_REQUIRED` until `POST /api/auth/change-password` is called.

Security behaviour:
- 5 wrong passwords lock the account for 15 min (returns 423).
- A user can be logged in on at most 3 devices at once.
- Login and refresh are rate limited.
- Refresh tokens are stored as sha256 hashes.
- Logout-all and password change kill every access token immediately (`token_version`).

## API

Full request and response details for each endpoint are in [API_DOCUMENTATION.md](API_DOCUMENTATION.md).

All responses have the shape `{ success, message?, data?, code? }`.

| Method | Path | Access |
|---|---|---|
| POST | `/api/auth/login` | public |
| POST | `/api/auth/refresh` | public |
| GET | `/api/auth/me` | logged in |
| GET | `/api/auth/devices` | logged in |
| POST | `/api/auth/change-password` | logged in |
| POST | `/api/auth/logout` | logged in (current device) |
| POST | `/api/auth/logout-all` | logged in |
| GET | `/api/users?role=&status=&search=&page=&limit=` | `users.view` |
| GET | `/api/users/:id` | `users.view` |
| GET | `/api/users/:id/role-history` | `users.view` |
| POST | `/api/users` `{fullName, email, phone?, role, password}` | `users.manage` |
| PATCH | `/api/users/:id/role` `{role}` | `users.manage` |
| PATCH | `/api/users/:id/status` `{status: active\|suspended}` | `users.manage` |
| POST | `/api/users/:id/reset-password` `{password}` | `users.manage` |
| GET | `/api/roles`, `/api/roles/:roleCode` | `users.manage` or `roles.manage` |
| GET | `/api/permissions` | `roles.manage` |
| POST | `/api/roles` `{roleCode, roleName, level, description?, permissions[]}` | `roles.manage` |
| PATCH | `/api/roles/:roleCode` `{roleName?, description?, level?, isActive?}` | `roles.manage` |
| PUT | `/api/roles/:roleCode/permissions` `{permissions[]}` | `roles.manage` |
| DELETE | `/api/roles/:roleCode` (custom roles that were never used) | `roles.manage` |

Password reset has no OTP or email step. A manager calls `reset-password` to set a temporary password, and the user has to change it at their next login.
