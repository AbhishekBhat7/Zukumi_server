require("dotenv").config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    console.error("JWT_SECRET must be set and at least 32 characters long");
    process.exit(1);
}

const http = require("http");
const app = require("./src/app");
const pool = require("./src/config/db");

const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

pool.query("SELECT 1")
    .then(() => console.log("✓ Connected to PostgreSQL"))
    .catch((err) => console.error("✗ PostgreSQL connection failed:", err.message));

server.listen(PORT, () => {
    console.log(`✓ Zukumi server started on port ${PORT}`);
});

module.exports = server;
