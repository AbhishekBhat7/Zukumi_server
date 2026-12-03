const express = require("express");
const router = express.Router();

// ============================================
// ACKNOWLEDGEMENT API (open - no token / fingerprint)
// Simple in-memory store: data is lost when the server restarts.
// ============================================

const MAX_HISTORY = 100;
const acks = []; // newest first

// Accept plain text / form bodies too (IoT devices often can't send JSON)
router.use(
    "/ack",
    express.text({ type: ["text/*"], limit: "100kb" }),
    express.urlencoded({ extended: false, limit: "100kb" })
);

// POST /api/ack  -> push any data
router.post("/ack", (req, res) => {
    const body = req.body;
    const isEmpty =
        body === undefined ||
        body === null ||
        (typeof body === "string" && body.trim() === "") ||
        (typeof body === "object" && Object.keys(body).length === 0);

    if (isEmpty) {
        return res.status(400).json({ success: false, message: "Request body is empty" });
    }

    const deviceId =
        (typeof body === "object" && (body.deviceId || body.device_id)) ||
        req.query.deviceId ||
        null;

    const ack = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        deviceId,
        data: body,
        receivedAt: new Date().toISOString(),
    };

    acks.unshift(ack);
    if (acks.length > MAX_HISTORY) acks.length = MAX_HISTORY;

    res.status(201).json({ success: true, message: "Acknowledgement received", data: ack });
});

// GET /api/ack/latest?deviceId=xyz  -> most recent ack
router.get("/ack/latest", (req, res) => {
    const { deviceId } = req.query;
    const ack = deviceId ? acks.find((a) => a.deviceId === deviceId) : acks[0];

    if (!ack) {
        return res.status(404).json({ success: false, message: "No acknowledgement found" });
    }
    res.json({ success: true, data: ack });
});

// GET /api/ack?deviceId=xyz&limit=20  -> list of acks (newest first)
router.get("/ack", (req, res) => {
    const { deviceId } = req.query;
    const limit = Math.min(parseInt(req.query.limit || "20", 10) || 20, MAX_HISTORY);
    const list = (deviceId ? acks.filter((a) => a.deviceId === deviceId) : acks).slice(0, limit);

    res.json({ success: true, count: list.length, data: list });
});

// DELETE /api/ack  -> clear all stored acks
router.delete("/ack", (req, res) => {
    acks.length = 0;
    res.json({ success: true, message: "All acknowledgements cleared" });
});

module.exports = router;
