/**
 * Creates the first super admin (there is no public signup).
 *   SUPER_ADMIN_EMAIL=... SUPER_ADMIN_PASSWORD=... SUPER_ADMIN_NAME=... npm run db:seed-admin
 * The password must be changed on first login.
 */
require("dotenv").config();
const pool = require("../src/config/db");
const { hashPassword } = require("../src/utils/password");
const { createUserSchema } = require("../src/validators/userValidator");

(async () => {
    const { error, value } = createUserSchema.validate({
        fullName: process.env.SUPER_ADMIN_NAME || "Super Admin",
        email: process.env.SUPER_ADMIN_EMAIL,
        password: process.env.SUPER_ADMIN_PASSWORD,
        role: "super_admin",
    });

    if (error) {
        console.error("✗", error.details[0].message, "(set SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD)");
        process.exitCode = 1;
        return pool.end();
    }

    try {
        const result = await pool.query(
            `
            INSERT INTO users (full_name, email, password_hash, role_id, must_change_password)
            SELECT $1, $2, $3, role_id, TRUE FROM roles WHERE role_code = 'super_admin'
            ON CONFLICT (email) DO NOTHING
            RETURNING user_id
            `,
            [value.fullName, value.email, await hashPassword(value.password)]
        );

        if (result.rows.length) {
            await pool.query(
                `INSERT INTO user_role_history (user_id, new_role_id)
                 SELECT $1, role_id FROM roles WHERE role_code = 'super_admin'`,
                [result.rows[0].user_id]
            );
            console.log(`✓ Super admin created: ${value.email}`);
        } else {
            console.log(`• User ${value.email} already exists - nothing changed`);
        }
    } catch (err) {
        console.error("✗ Seeding failed:", err.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
})();
