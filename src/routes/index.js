const express = require("express");
const router = express.Router();

router.use(require("./ackRoute")); // open IoT acknowledgement API (no auth)
router.use(require("./heartbeatRoute")); // open IoT heartbeat API (no auth)
router.use(require("./productionRoute")); // open IoT production API (no auth)
router.use(require("./authRoute"));
router.use(require("./userRoute"));
router.use(require("./roleRoute"));

module.exports = router;
