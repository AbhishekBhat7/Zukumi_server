const express = require("express");
const router = express.Router();

// ============================================
// PRODUCTION API (open - no token / fingerprint)
// IoT device pushes production counters; other devices read them back.
// Simple in-memory store: data is lost when the server restarts.
// ============================================

const MAX_HISTORY = 100;
const productions = []; // newest first

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// POST /api/production?deviceId=loom-1  -> push production report
// Body: { seq, type: "production", ts, up_ms, picks:{...}, repeats:{...}, time_s:{...}, ... }
router.post("/production", (req, res) => {
    const payload = req.body;

    if (!isPlainObject(payload) || Object.keys(payload).length === 0) {
        return res.status(400).json({ success: false, message: "Body must be a non-empty JSON object" });
    }
    if (payload.type !== undefined && payload.type !== "production") {
        return res.status(400).json({ success: false, message: "'type' must be 'production'" });
    }

    const deviceId = payload.deviceId || req.query.deviceId || null;

    // Device may resend the same report after a failed send - don't store it twice
    if (payload.seq !== undefined) {
        const existing = productions.find((p) => p.deviceId === deviceId && p.data.seq === payload.seq);
        if (existing) {
            return res.status(200).json({ success: true, message: "Duplicate seq, already stored", data: existing });
        }
    }

    const production = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        deviceId,
        data: payload,
        receivedAt: new Date().toISOString(),
    };

    productions.unshift(production);
    if (productions.length > MAX_HISTORY) productions.length = MAX_HISTORY;

    res.status(201).json({ success: true, message: "Production data received", data: production });
});

// GET /api/production/latest?deviceId=loom-1  -> most recent report
router.get("/production/latest", (req, res) => {
    const { deviceId } = req.query;
    const p = deviceId ? productions.find((x) => x.deviceId === deviceId) : productions[0];

    if (!p) {
        return res.status(404).json({ success: false, message: "No production data found" });
    }
    res.json({ success: true, data: p });
});

// GET /api/production?deviceId=loom-1&limit=20  -> history (newest first)
router.get("/production", (req, res) => {
    const { deviceId } = req.query;
    const limit = Math.min(parseInt(req.query.limit || "20", 10) || 20, MAX_HISTORY);
    const list = (deviceId ? productions.filter((p) => p.deviceId === deviceId) : productions).slice(0, limit);

    res.json({ success: true, count: list.length, data: list });
});

// DELETE /api/production  -> clear all stored reports
router.delete("/production", (req, res) => {
    productions.length = 0;
    res.json({ success: true, message: "All production data cleared" });
});

module.exports = router;
