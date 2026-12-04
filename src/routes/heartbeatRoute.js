const express = require("express");
const router = express.Router();

// ============================================
// HEARTBEAT API (open - no token / fingerprint)
// IoT device pushes its full status; other devices read it back.
// Simple in-memory store: data is lost when the server restarts.
// ============================================

const MAX_HISTORY = 100;
const heartbeats = []; // newest first

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// POST /api/heartbeat?deviceId=loom-1  -> push heartbeat
// Body: { "status": { state, since_s, ppm, mode, body:{...}, border:{...}, ... } }
router.post("/heartbeat", (req, res) => {
    const payload = req.body;

    if (!isPlainObject(payload) || !isPlainObject(payload.status)) {
        return res.status(400).json({
            success: false,
            message: "Body must be JSON with a 'status' object",
        });
    }

    const deviceId = payload.deviceId || req.query.deviceId || null;

    const heartbeat = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        deviceId,
        status: payload.status,
        receivedAt: new Date().toISOString(),
    };

    heartbeats.unshift(heartbeat);
    if (heartbeats.length > MAX_HISTORY) heartbeats.length = MAX_HISTORY;

    res.status(201).json({ success: true, message: "Heartbeat received", data: heartbeat });
});

// GET /api/heartbeat/latest?deviceId=loom-1  -> most recent heartbeat
router.get("/heartbeat/latest", (req, res) => {
    const { deviceId } = req.query;
    const hb = deviceId ? heartbeats.find((h) => h.deviceId === deviceId) : heartbeats[0];

    if (!hb) {
        return res.status(404).json({ success: false, message: "No heartbeat found" });
    }
    res.json({ success: true, data: hb });
});

// GET /api/heartbeat?deviceId=loom-1&limit=20  -> history (newest first)
router.get("/heartbeat", (req, res) => {
    const { deviceId } = req.query;
    const limit = Math.min(parseInt(req.query.limit || "20", 10) || 20, MAX_HISTORY);
    const list = (deviceId ? heartbeats.filter((h) => h.deviceId === deviceId) : heartbeats).slice(0, limit);

    res.json({ success: true, count: list.length, data: list });
});

// DELETE /api/heartbeat  -> clear all stored heartbeats
router.delete("/heartbeat", (req, res) => {
    heartbeats.length = 0;
    res.json({ success: true, message: "All heartbeats cleared" });
});

module.exports = router;
