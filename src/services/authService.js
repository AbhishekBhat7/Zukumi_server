const pool = require("../config/db");
const { withTransaction } = require("../config/db");
const AppError = require("../utils/appError");
const { hashPassword, comparePassword, DUMMY_HASH } = require("../utils/password");
const {
    ACCESS_TOKEN_EXPIRY,
    generateAccessToken,
    generateRefreshToken,
    hashRefreshToken,
    refreshTokenExpiryDate,
} = require("../utils/authJwt");
const { findAuthUserById, revokeAllSessions } = require("./userService");

const MAX_ACTIVE_DEVICES = parseInt(process.env.MAX_ACTIVE_DEVICES || "3", 10);
const MAX_FAILED_LOGINS = parseInt(process.env.MAX_FAILED_LOGINS || "5", 10);
const LOCKOUT_MINUTES = parseInt(process.env.LOCKOUT_MINUTES || "15", 10);

/**
 * Creates a refresh token row + signed access token for a device.
 * `user` must contain user_id, role_code and token_version.
 */
const issueTokens = async (client, user, deviceId) => {
    const refreshToken = generateRefreshToken();

    await client.query(
        `
        INSERT INTO refresh_tokens (user_id, device_id, token_hash, expires_at)
        VALUES ($1, $2, $3, $4)
        `,
        [user.user_id, deviceId, hashRefreshToken(refreshToken), refreshTokenExpiryDate()]
    );

    return {
        tokenType: "Bearer",
        accessToken: generateAccessToken(user, deviceId),
        expiresIn: ACCESS_TOKEN_EXPIRY,
        refreshToken,
        deviceId: Number(deviceId),
    };
};

const authUserResponse = (user) => ({
    id: Number(user.user_id),
    fullName: user.full_name,
    email: user.email,
    role: user.role_code,
    roleName: user.role_name,
    permissions: user.permissions,
    mustChangePassword: user.must_change_password,
});

/**
 * Registers / reuses the device, revokes its old refresh tokens and
 * issues a new token pair.
 */
const createUserSession = async (client, user, fingerprint, deviceInfo) => {
    const existing = await client.query(
        `SELECT device_id FROM user_devices WHERE user_id = $1 AND device_fingerprint = $2`,
        [user.user_id, fingerprint]
    );

    let deviceId = existing.rows[0]?.device_id;

    if (!deviceId) {
        const activeDevices = await client.query(
            `
            SELECT COUNT(DISTINCT device_id)::INT AS count
            FROM refresh_tokens
            WHERE user_id = $1 AND revoked = FALSE AND expires_at > NOW()
            `,
            [user.user_id]
        );

        if (activeDevices.rows[0].count >= MAX_ACTIVE_DEVICES) {
            throw new AppError(
                `Maximum ${MAX_ACTIVE_DEVICES} devices allowed. Log out from another device first.`,
                403,
                "DEVICE_LIMIT_REACHED"
            );
        }

        const inserted = await client.query(
            `
            INSERT INTO user_devices
                (user_id, device_fingerprint, device_name, platform, browser, ip_address)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (user_id, device_fingerprint)
                DO UPDATE SET last_active_at = NOW()
            RETURNING device_id
            `,
            [
                user.user_id,
                fingerprint,
                deviceInfo.device_name,
                deviceInfo.platform,
                deviceInfo.browser,
                deviceInfo.ip_address,
            ]
        );
        deviceId = inserted.rows[0].device_id;
    } else {
        await client.query(
            `UPDATE user_devices SET last_active_at = NOW(), ip_address = $1 WHERE device_id = $2`,
            [deviceInfo.ip_address, deviceId]
        );
    }

    // One active refresh token per device
    await client.query(
        `
        UPDATE refresh_tokens SET revoked = TRUE
        WHERE user_id = $1 AND device_id = $2 AND revoked = FALSE
        `,
        [user.user_id, deviceId]
    );

    await client.query(
        `
        UPDATE users
        SET last_login_at = NOW(), failed_login_attempts = 0, locked_until = NULL
        WHERE user_id = $1
        `,
        [user.user_id]
    );

    return issueTokens(client, user, deviceId);
};

const registerFailedLogin = async (userId) => {
    // Atomic: lock the account after MAX_FAILED_LOGINS wrong passwords
    await pool.query(
        `
        UPDATE users
        SET failed_login_attempts = CASE
                WHEN failed_login_attempts + 1 >= $2 THEN 0
                ELSE failed_login_attempts + 1
            END,
            locked_until = CASE
                WHEN failed_login_attempts + 1 >= $2 THEN NOW() + make_interval(mins => $3)
                ELSE locked_until
            END
        WHERE user_id = $1
        `,
        [userId, MAX_FAILED_LOGINS, LOCKOUT_MINUTES]
    );
};

/**
 * LOGIN (email + password, no OTP)
 */
const login = async (email, password, fingerprint, deviceInfo) => {
    const result = await pool.query(
        `SELECT user_id, password_hash, locked_until FROM users WHERE email = $1`,
        [email]
    );

    const record = result.rows[0];

    if (!record) {
        // Same work as a real check so timing does not reveal valid emails
        await comparePassword(password, DUMMY_HASH);
        throw new AppError("Invalid email or password", 401);
    }

    if (record.locked_until && new Date(record.locked_until) > new Date()) {
        throw new AppError(
            "Account temporarily locked due to too many failed attempts. Try again later.",
            423,
            "ACCOUNT_LOCKED"
        );
    }

    const validPassword = await comparePassword(password, record.password_hash);

    if (!validPassword) {
        await registerFailedLogin(record.user_id);
        throw new AppError("Invalid email or password", 401);
    }

    // Status is only revealed once the password is correct
    const user = await findAuthUserById(record.user_id);

    if (user.account_status !== "active") {
        throw new AppError("Your account is not active. Contact your administrator.", 403, "ACCOUNT_INACTIVE");
    }

    if (!user.role_active) {
        throw new AppError("Your role has been disabled. Contact your administrator.", 403, "ROLE_INACTIVE");
    }

    const tokens = await withTransaction((client) =>
        createUserSession(client, user, fingerprint, deviceInfo)
    );

    return {
        ...tokens,
        user: authUserResponse(user),
    };
};

/**
 * REFRESH - rotates the refresh token.
 * Re-using an already rotated token revokes every session of that device
 * (sign that the token was stolen).
 */
const refreshAccessToken = async (refreshToken) => {
    const tokenHash = hashRefreshToken(refreshToken);

    const outcome = await withTransaction(async (client) => {
        const tokenResult = await client.query(
            `SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
            [tokenHash]
        );

        const token = tokenResult.rows[0];

        if (!token) {
            return { error: new AppError("Invalid refresh token", 401) };
        }

        if (token.revoked) {
            await client.query(
                `
                UPDATE refresh_tokens SET revoked = TRUE
                WHERE user_id = $1 AND device_id = $2 AND revoked = FALSE
                `,
                [token.user_id, token.device_id]
            );
            // Commit the revocation, then report the error
            return {
                error: new AppError(
                    "Refresh token already used. Please log in again.",
                    401,
                    "TOKEN_REUSED"
                ),
            };
        }

        if (new Date(token.expires_at) < new Date()) {
            return { error: new AppError("Refresh token expired", 401) };
        }

        const user = await findAuthUserById(token.user_id, client);

        if (!user || user.account_status !== "active" || !user.role_active) {
            return { error: new AppError("Account is not active", 401) };
        }

        await client.query(
            `UPDATE refresh_tokens SET revoked = TRUE WHERE token_id = $1`,
            [token.token_id]
        );

        await client.query(
            `UPDATE user_devices SET last_active_at = NOW() WHERE device_id = $1`,
            [token.device_id]
        );

        const tokens = await issueTokens(client, user, token.device_id);
        return { tokens, user };
    });

    if (outcome.error) throw outcome.error;

    return {
        ...outcome.tokens,
        user: authUserResponse(outcome.user),
    };
};

/**
 * LOGOUT CURRENT DEVICE (device comes from the verified access token)
 */
const logout = async (userId, deviceId) => {
    await pool.query(
        `
        UPDATE refresh_tokens SET revoked = TRUE
        WHERE user_id = $1 AND device_id = $2 AND revoked = FALSE
        `,
        [userId, deviceId]
    );
};

/**
 * LOGOUT ALL DEVICES - also invalidates every access token immediately
 */
const logoutAllDevices = async (userId) => {
    await withTransaction(async (client) => {
        await revokeAllSessions(client, userId);
        await client.query(
            `UPDATE users SET token_version = token_version + 1 WHERE user_id = $1`,
            [userId]
        );
    });
};

/**
 * CHANGE OWN PASSWORD
 * Logs out every other device and returns a fresh token pair for this one.
 */
const changePassword = async (authUser, currentPassword, newPassword) => {
    const result = await pool.query(
        `SELECT password_hash FROM users WHERE user_id = $1`,
        [authUser.userId]
    );

    const validPassword = await comparePassword(currentPassword, result.rows[0].password_hash);

    if (!validPassword) {
        throw new AppError("Current password is incorrect", 400);
    }

    const passwordHash = await hashPassword(newPassword);

    const tokens = await withTransaction(async (client) => {
        await client.query(
            `
            UPDATE users
            SET password_hash = $1,
                must_change_password = FALSE,
                token_version = token_version + 1,
                updated_at = NOW()
            WHERE user_id = $2
            `,
            [passwordHash, authUser.userId]
        );

        await revokeAllSessions(client, authUser.userId);

        const user = await findAuthUserById(authUser.userId, client);
        return issueTokens(client, user, authUser.deviceId);
    });

    return tokens;
};

/**
 * Active sessions (devices) of the current user
 */
const listMyDevices = async (userId, currentDeviceId) => {
    const result = await pool.query(
        `
        SELECT d.device_id, d.device_name, d.platform, d.browser,
               d.ip_address, d.last_active_at
        FROM user_devices d
        WHERE d.user_id = $1
          AND EXISTS (
              SELECT 1 FROM refresh_tokens t
              WHERE t.device_id = d.device_id AND t.revoked = FALSE AND t.expires_at > NOW()
          )
        ORDER BY d.last_active_at DESC
        `,
        [userId]
    );

    return result.rows.map((d) => ({
        deviceId: Number(d.device_id),
        deviceName: d.device_name,
        platform: d.platform,
        browser: d.browser,
        ipAddress: d.ip_address,
        lastActiveAt: d.last_active_at,
        current: Number(d.device_id) === Number(currentDeviceId),
    }));
};

module.exports = {
    login,
    refreshAccessToken,
    logout,
    logoutAllDevices,
    changePassword,
    listMyDevices,
};
