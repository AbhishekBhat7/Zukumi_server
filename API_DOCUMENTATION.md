# Zukumi API Documentation

- **Base URL (local):** `http://localhost:3000/api`
- **Content type:** every request body is JSON. Send `Content-Type: application/json`.
- **Unknown fields** in a body are ignored.

---

## Contents

1. [Conventions](#1-conventions)
   - [Response format](#response-format)
   - [Headers](#headers)
   - [Status codes](#status-codes)
   - [Error codes](#error-codes-code-field)
   - [Validation rules used below](#validation-rules-used-below)
2. [Roles & permissions](#2-roles--permissions)
3. [Auth APIs](#3-auth-apis)
   - [Login](#31-login)
   - [Refresh token](#32-refresh-token)
   - [Get current user](#33-get-current-user)
   - [List my devices](#34-list-my-devices)
   - [Change password](#35-change-password)
   - [Logout (this device)](#36-logout-this-device)
   - [Logout all devices](#37-logout-all-devices)
4. [User management APIs](#4-user-management-apis)
   - [List users](#41-list-users)
   - [Get user](#42-get-user)
   - [Create user](#43-create-user)
   - [Change user role](#44-change-user-role)
   - [Suspend / re-activate user](#45-suspend--re-activate-user)
   - [Reset user password](#46-reset-user-password)
   - [User role history](#47-user-role-history)
5. [Role management APIs](#5-role-management-apis)
   - [List roles](#51-list-roles)
   - [Get role](#52-get-role)
   - [List permissions](#53-list-permissions)
   - [Create role](#54-create-role)
   - [Update role](#55-update-role)
   - [Set role permissions](#56-set-role-permissions)
   - [Delete role](#57-delete-role)
6. [Typical frontend flow](#6-typical-frontend-flow)

---

## 1. Conventions

### Response format

Every response has this shape:

```json
{
  "success": true,
  "message": "Human readable message (optional)",
  "data": { },
  "code": "MACHINE_READABLE_CODE (errors only, optional)"
}
```

For an error, `success` is `false`. Show `message` to the user. Use `code` when the app has to react to a specific error, for example to redirect to the change-password screen.

### Headers

| Header | When | Value |
|---|---|---|
| `Content-Type` | Every request with a body | `application/json` |
| `Authorization` | Every protected API | `Bearer <accessToken>` |
| `device-fingerprint` | **Login only** (required) | A stable ID for this device or browser, max 255 characters. Generate it once, for example with a UUID, store it in localStorage or secure storage, and send the same value every time. |

### Status codes

| Status | Meaning |
|---|---|
| 200 / 201 | Success / Created |
| 400 | Validation failed or bad input. `message` names the field. |
| 401 | Not logged in, wrong credentials, or an invalid, expired or revoked token |
| 403 | Logged in, but not allowed (missing permission, role hierarchy, password change pending) |
| 404 | Not found |
| 409 | Duplicate, for example the email already exists |
| 423 | Account temporarily locked |
| 429 | Too many requests (rate limited). Retry later. |
| 500 | Server error |

### Error codes (`code` field)

| Code | Status | What the app should do |
|---|---|---|
| `PASSWORD_CHANGE_REQUIRED` | 403 | Redirect to the change-password screen. |
| `ACCOUNT_LOCKED` | 423 | Show "Too many attempts, try again in 15 minutes". |
| `ACCOUNT_INACTIVE` | 403 | The account is suspended. Tell the user to contact their admin. |
| `ROLE_INACTIVE` | 403 | The user's role is disabled. Tell the user to contact their admin. |
| `DEVICE_LIMIT_REACHED` | 403 | The user is already logged in on 3 devices. They must log out from one first. |
| `TOKEN_REUSED` | 401 | A refresh token was used twice. Clear the stored tokens and go to the login screen. |

### Validation rules used below

| Rule | Details |
|---|---|
| **password** | 8–128 characters, at least one letter and at least one number |
| **email** | Valid email. Case-insensitive: it is stored in lower case. |
| **phone** | Optional. 7–15 digits, optional leading `+`, for example `+919876543210` |
| **role code** | lower_snake_case, for example `factory_manager` |

---

## 2. Roles & permissions

### Built-in roles

| Role code | Name | Level |
|---|---|---|
| `super_admin` | Super Admin | 100 |
| `admin` | Admin | 80 |
| `factory_manager` | Factory Manager | 60 |
| `technician` | Technician | 40 |
| `operator` | Operator | 20 |
| `viewer` | Viewer | 10 |

### Hierarchy rule

A user can only create or manage users, and assign roles, whose level is **lower** than their own. `super_admin` can manage everyone.

For example, a Factory Manager (level 60) can manage technicians, operators and viewers, but not admins.

### Default permissions

| Permission | SA | AD | FM | TE | OP | VI |
|---|---|---|---|---|---|---|
| `floor.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `reports.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `reports.export` | ✓ | ✓ | ✓ | | | |
| `alerts.acknowledge` | ✓ | ✓ | ✓ | ✓ | ✓ | |
| `alert_rules.manage` | | ✓ | ✓ | | | |
| `machines.manage` | ✓ | ✓ | ✓ | | | |
| `audit.view` | ✓ | ✓ | ✓ | | | |
| `jobs.view` | | ✓ | ✓ | | ✓ | ✓ |
| `jobs.manage` | | ✓ | ✓ | | | |
| `roster.manage` | | ✓ | ✓ | | | |
| `stop_reasons.manage` | | ✓ | ✓ | ✓ | ✓ | |
| `designs.manage` | | ✓ | ✓ | | | |
| `users.view` | ✓ | ✓ | ✓ | | | |
| `users.manage` | ✓ | ✓ | ✓ | | | |
| `roles.manage` | ✓ | | | | | |

These are the starting defaults. They can be changed at runtime through the [Role management APIs](#5-role-management-apis).

> **Frontend tip:** show or hide menus and buttons based on `user.permissions` from login or `/auth/me`, **not** on the role name. When new roles are created later, the UI keeps working without changes.

---

## 3. Auth APIs

### 3.1 Login

`POST /api/auth/login` · **Access:** public

Logs the user in with email and password and returns the tokens and the user's role and permissions.

**Headers:** `device-fingerprint` (required)

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | string | ✓ | |
| `password` | string | ✓ | |

```json
{
  "email": "fm@zukumi.com",
  "password": "MyPass123"
}
```

**Success: 200**

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "tokenType": "Bearer",
    "accessToken": "eyJhbGciOi...",
    "expiresIn": "30m",
    "refreshToken": "9f2c...128 hex chars",
    "deviceId": 4,
    "user": {
      "id": 3,
      "fullName": "Farah Khan",
      "email": "fm@zukumi.com",
      "role": "factory_manager",
      "roleName": "Factory Manager",
      "permissions": ["alerts.acknowledge", "floor.view", "reports.view", "..."],
      "mustChangePassword": false
    }
  }
}
```

If `user.mustChangePassword` is `true`, the message is `"Login successful. Please change your password."`. Send the user to the change-password screen ([3.5](#35-change-password)).

**Errors**

| Status | When |
|---|---|
| 400 | `device-fingerprint` header missing, or a body field is invalid |
| 401 | `Invalid email or password` |
| 403 | `ACCOUNT_INACTIVE`, `ROLE_INACTIVE`, `DEVICE_LIMIT_REACHED` |
| 423 | `ACCOUNT_LOCKED`: 5 wrong passwords lock the account for 15 minutes |
| 429 | Rate limited |

---

### 3.2 Refresh token

`POST /api/auth/refresh` · **Access:** public

Gets a new access token when the current one has expired (any API returns 401). It also returns a **new refresh token**. Always replace the stored refresh token, because each refresh token works only once.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `refreshToken` | string | ✓ | The 128-character hex token from login or the last refresh |

```json
{ "refreshToken": "9f2c..." }
```

**Success: 200.** The response has the same `data` shape as [Login](#31-login): new `accessToken`, new `refreshToken` and `user`.

**Errors:** 401 for an invalid, expired or revoked token, `TOKEN_REUSED`, or an inactive account. On any 401 from this endpoint, clear the tokens and go to the login screen.

---

### 3.3 Get current user

`GET /api/auth/me` · **Access:** logged in (works even when a password change is pending)

Returns the current user with their **live** role and permissions. Call it when the app starts or the page reloads.

**Body:** none

**Success: 200**

```json
{
  "success": true,
  "data": {
    "userId": 3,
    "fullName": "Farah Khan",
    "email": "fm@zukumi.com",
    "role": "factory_manager",
    "roleName": "Factory Manager",
    "roleLevel": 60,
    "permissions": ["alerts.acknowledge", "floor.view", "..."],
    "mustChangePassword": false,
    "deviceId": 4
  }
}
```

---

### 3.4 List my devices

`GET /api/auth/devices` · **Access:** logged in

Lists the devices where the user is currently logged in. Use it for an "active sessions" screen.

**Body:** none

**Success: 200**

```json
{
  "success": true,
  "data": [
    {
      "deviceId": 4,
      "deviceName": "Unknown Device",
      "platform": "Mac OS",
      "browser": "Chrome",
      "ipAddress": "10.20.1.10",
      "lastActiveAt": "2026-12-02T09:15:00.000Z",
      "current": true
    }
  ]
}
```

---

### 3.5 Change password

`POST /api/auth/change-password` · **Access:** logged in (works even when a password change is pending)

Changes the user's own password. This is required on first login and after an admin reset. **All other devices are logged out**, and this device gets new tokens.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `currentPassword` | string | ✓ | The current or temporary password |
| `newPassword` | string | ✓ | Must follow the [password rule](#validation-rules-used-below) and differ from `currentPassword` |

```json
{
  "currentPassword": "Temp12345",
  "newPassword": "MyNewPass456"
}
```

**Success: 200**

```json
{
  "success": true,
  "message": "Password changed. Other devices have been logged out.",
  "data": {
    "tokenType": "Bearer",
    "accessToken": "eyJ...",
    "expiresIn": "30m",
    "refreshToken": "ab12...",
    "deviceId": 4
  }
}
```

> ⚠️ Replace **both** stored tokens with these. The old access token stops working immediately.

**Errors:** 400 (`Current password is incorrect`, or a validation error).

---

### 3.6 Logout (this device)

`POST /api/auth/logout` · **Access:** logged in

Logs out the current device by revoking its refresh token. Delete the stored tokens on the client too.

**Body:** none

**Success: 200** with `{ "success": true, "message": "Logged out successfully" }`

---

### 3.7 Logout all devices

`POST /api/auth/logout-all` · **Access:** logged in

Logs the user out everywhere. Every access token and refresh token stops working immediately.

**Body:** none

**Success: 200** with `{ "success": true, "message": "Logged out from all devices" }`

---

## 4. User management APIs

There is no public signup. Users are created by someone with `users.manage`.

All of these APIs need `Authorization: Bearer <token>`. They return `403 PASSWORD_CHANGE_REQUIRED` if the caller hasn't changed their temporary password yet.

### User object

These APIs return users in this shape:

```json
{
  "id": 5,
  "fullName": "Tara Singh",
  "email": "tech@zukumi.com",
  "phone": "+919876543210",
  "role": "technician",
  "roleName": "Technician",
  "status": "active",
  "mustChangePassword": true,
  "lastLoginAt": null,
  "createdAt": "2026-12-02T09:00:00.000Z"
}
```

`status` is one of `active`, `suspended` or `deleted`.

---

### 4.1 List users

`GET /api/users` · **Permission:** `users.view`

Lists users with filters and pagination, for the users table screen. Deleted users are hidden unless you pass `status=deleted`.

**Query parameters** (all optional)

| Param | Type | Notes |
|---|---|---|
| `role` | string | Role code, for example `technician` |
| `status` | string | `active`, `suspended` or `deleted` |
| `search` | string | Matches name or email (partial match, case-insensitive) |
| `page` | number | Default `1` |
| `limit` | number | Default `20`, max `100` |

Example: `GET /api/users?role=operator&status=active&search=rao&page=1&limit=20`

**Success: 200**

```json
{
  "success": true,
  "data": [ { "...User object..." } ],
  "pagination": { "page": 1, "limit": 20, "total": 42 }
}
```

---

### 4.2 Get user

`GET /api/users/:id` · **Permission:** `users.view`

Returns one user's details.

**Success: 200** with `data`: the [User object](#user-object).

**Errors:** 400 (id is not a number), 404.

---

### 4.3 Create user

`POST /api/users` · **Permission:** `users.manage`

Creates a new user with a role. The password you set is **temporary**: the user must change it at first login. Share it with them yourself; no email or OTP is sent.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `fullName` | string | ✓ | 2–150 characters |
| `email` | string | ✓ | Must be unique |
| `phone` | string | | Must be unique. See the [phone rule](#validation-rules-used-below). |
| `role` | string | ✓ | Role code. It must exist, be active, and be **below your level**. |
| `password` | string | ✓ | Temporary password. See the [password rule](#validation-rules-used-below). |

```json
{
  "fullName": "Tara Singh",
  "email": "tech@zukumi.com",
  "phone": "+919876543210",
  "role": "technician",
  "password": "Temp12345"
}
```

**Success: 201**

```json
{
  "success": true,
  "message": "User created. They must change the password on first login.",
  "data": { "...User object..." }
}
```

**Errors**

| Status | When |
|---|---|
| 400 | Validation error, or the role doesn't exist or is inactive |
| 403 | You can't assign that role (hierarchy) |
| 409 | The email or phone already exists |

---

### 4.4 Change user role

`PATCH /api/users/:id/role` · **Permission:** `users.manage`

Moves a user to a different role. **It takes effect on the user's next request**; they don't need to log in again. Every change is saved in the role history.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `role` | string | ✓ | The new role code |

```json
{ "role": "operator" }
```

**Success: 200** with `{ "message": "Role updated", "data": { ...User object... } }`

**Errors**

| Status | When |
|---|---|
| 400 | Trying to change your own role, or the role doesn't exist |
| 403 | The target user, or the new role, is at or above your level |
| 404 | User not found |

---

### 4.5 Suspend / re-activate user

`PATCH /api/users/:id/status` · **Permission:** `users.manage`

Blocks or unblocks a user. Suspending logs them out of every device immediately.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `status` | string | ✓ | `suspended` or `active` |

```json
{ "status": "suspended" }
```

**Success: 200.** The message is `"User suspended"` or `"User re-activated"`, and `data` is the User object.

**Errors**

| Status | When |
|---|---|
| 400 | Trying to change your own status |
| 403 | Hierarchy |
| 404 | User not found |

---

### 4.6 Reset user password

`POST /api/users/:id/reset-password` · **Permission:** `users.manage`

Use this when a user forgets their password. It sets a new temporary password, logs the user out everywhere, unlocks a locked account, and forces a password change at next login.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `password` | string | ✓ | New temporary password. See the [password rule](#validation-rules-used-below). |

```json
{ "password": "Reset1234" }
```

**Success: 200** with `{ "message": "Password reset. The user must change it on next login.", "data": { ...User object... } }`

**Errors**

| Status | When |
|---|---|
| 400 | Trying to reset your own password. Use [3.5 Change password](#35-change-password) instead. |
| 403 | Hierarchy |
| 404 | User not found |

---

### 4.7 User role history

`GET /api/users/:id/role-history` · **Permission:** `users.view`

Shows the audit trail of a user's role changes, newest first.

**Success: 200**

```json
{
  "success": true,
  "data": [
    { "oldRole": "technician", "newRole": "operator", "changedBy": "Farah Khan", "changedAt": "2026-12-02T10:00:00.000Z" },
    { "oldRole": null, "newRole": "technician", "changedBy": "Farah Khan", "changedAt": "2026-12-01T09:00:00.000Z" }
  ]
}
```

`oldRole: null` means this was the role the user was created with.

---

## 5. Role management APIs

Use these to change what roles can do, or to add new roles later without a code change.

### Rules

- The `super_admin` role can't be modified.
- You can only edit roles **below your own level**, and new roles must have a level from 1 to 99.
- Unless you are a super admin, you can't grant a permission you don't have yourself.

### Role object

These APIs return roles in this shape:

```json
{
  "id": 7,
  "roleCode": "quality_inspector",
  "roleName": "Quality Inspector",
  "description": "Checks fabric quality",
  "level": 30,
  "isSystem": false,
  "isActive": true,
  "userCount": 4,
  "permissions": ["floor.view", "reports.view"]
}
```

`isSystem` is `true` for built-in roles, which can't be deleted.

---

### 5.1 List roles

`GET /api/roles` · **Permission:** `users.manage` **or** `roles.manage`

Lists all roles with their permissions and user counts. Use it to fill the "assign role" dropdown and the roles screen.

> In the dropdown, show only roles with `isActive: true` and `level` **lower** than the current user's `roleLevel` from `/auth/me`. Super admins can assign any role.

**Success: 200** with `data`: an array of [Role objects](#role-object), highest level first.

---

### 5.2 Get role

`GET /api/roles/:roleCode` · **Permission:** `users.manage` **or** `roles.manage`

Returns one role. Example: `GET /api/roles/technician`

**Success: 200** with `data`: the [Role object](#role-object). **Errors:** 404.

---

### 5.3 List permissions

`GET /api/permissions` · **Permission:** `roles.manage`

Lists every available permission. Use it to show checkboxes on the role editor screen.

**Success: 200**

```json
{
  "success": true,
  "data": [
    { "code": "alerts.acknowledge", "description": "Acknowledge alerts" },
    { "code": "floor.view", "description": "View floor and machines" }
  ]
}
```

---

### 5.4 Create role

`POST /api/roles` · **Permission:** `roles.manage`

Creates a new role.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `roleCode` | string | ✓ | Unique, lower_snake_case, max 50 characters. **Can't be changed later.** |
| `roleName` | string | ✓ | Display name, 2–100 characters |
| `description` | string | | Max 500 characters |
| `level` | number | ✓ | 1–99 and lower than your own level. It decides who can manage users with this role. |
| `permissions` | string[] | | Permission codes. Defaults to `[]`. |

```json
{
  "roleCode": "quality_inspector",
  "roleName": "Quality Inspector",
  "description": "Checks fabric quality",
  "level": 30,
  "permissions": ["floor.view", "reports.view"]
}
```

**Success: 201** with `{ "message": "Role created", "data": { ...Role object... } }`

**Errors**

| Status | When |
|---|---|
| 400 | Validation error or unknown permission |
| 403 | Level too high, or granting a permission you don't have |
| 409 | `roleCode` already exists |

---

### 5.5 Update role

`PATCH /api/roles/:roleCode` · **Permission:** `roles.manage`

Edits a role's name, description, level, or active state. Send at least one field.

> Deactivating a role (`isActive: false`) blocks **every user with that role** immediately (`ROLE_INACTIVE`).

**Body** (all fields optional)

| Field | Type | Notes |
|---|---|---|
| `roleName` | string | 2–100 characters |
| `description` | string | Max 500 characters. Send `""` or `null` to clear it. |
| `level` | number | 1–99 and below your own level |
| `isActive` | boolean | |

```json
{ "roleName": "QC Inspector", "isActive": true }
```

**Success: 200** with `{ "message": "Role updated", "data": { ...Role object... } }`

**Errors:** 400, 403 (`super_admin` role, or hierarchy), 404.

---

### 5.6 Set role permissions

`PUT /api/roles/:roleCode/permissions` · **Permission:** `roles.manage`

**Replaces** the full permission list of a role. Send the complete list, not just the additions. Every user with this role gets the new permissions on their next request.

**Body**

| Field | Type | Required | Notes |
|---|---|---|---|
| `permissions` | string[] | ✓ | The complete list. Send `[]` to remove all permissions. |

```json
{ "permissions": ["floor.view", "reports.view", "reports.export"] }
```

**Success: 200** with `{ "message": "Role permissions updated", "data": { ...Role object... } }`

**Errors:** 400 (unknown permission), 403 (`super_admin` role, hierarchy, or a permission you don't have), 404.

---

### 5.7 Delete role

`DELETE /api/roles/:roleCode` · **Permission:** `roles.manage`

Deletes a custom role. This only works if the role has **never** been assigned to anyone. Otherwise deactivate it with [5.5 Update role](#55-update-role).

**Body:** none

**Success: 200** with `{ "success": true, "message": "Role deleted" }`

**Errors**

| Status | When |
|---|---|
| 400 | Built-in role |
| 403 | Hierarchy |
| 404 | Role not found |
| 409 | The role has users or role history |

---

## 6. Typical frontend flow

1. **First run.** Generate a `device-fingerprint` (a UUID) once and store it.
2. **Login.** Call `POST /auth/login`, then store `accessToken`, `refreshToken` and `user`.
3. **Password change.** If `user.mustChangePassword` is true, send the user to the change-password screen and call `POST /auth/change-password`. Replace both stored tokens with the ones it returns.
4. **Every API call.** Send `Authorization: Bearer <accessToken>`.
5. **On a 401:**
   1. Call `POST /auth/refresh` **once**, store the new pair, and retry the original request.
   2. If the refresh also fails, clear the storage and go to the login screen.
   3. If several requests fail at once, make sure only **one** refresh call is made, because each refresh token works once.
6. **On `403 PASSWORD_CHANGE_REQUIRED`.** Go to the change-password screen.
7. **On app start or reload.** Call `GET /auth/me` to get fresh permissions, then build the menus from `permissions`.
8. **Logout.** Call `POST /auth/logout`, then clear the storage.
