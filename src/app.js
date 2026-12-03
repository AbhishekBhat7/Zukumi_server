const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const routes = require("./routes");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");

const app = express();

// ============================================
// MIDDLEWARE
// ============================================
app.set("trust proxy", parseInt(process.env.TRUST_PROXY || "1", 10)); // behind nginx / Passenger
app.use(helmet());
app.use(
    cors({
        origin: process.env.CORS_ORIGINS
            ? process.env.CORS_ORIGINS.split(",").map((o) => o.trim())
            : true,
        allowedHeaders: ["Content-Type", "Authorization", "device-fingerprint"],
    })
);
app.use(express.json({ limit: "100kb" }));

// ============================================
// ROUTES
// ============================================
app.get("/", (req, res) => {
    res.send("Welcome to the Zukumi API");
});

app.get("/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api", routes);

// ============================================
// 404 + GLOBAL ERROR HANDLER
// ============================================
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
