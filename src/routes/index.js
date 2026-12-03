const express = require("express");
const router = express.Router();

router.use(require("./ackRoute")); // open IoT acknowledgement API (no auth)
router.use(require("./authRoute"));
router.use(require("./userRoute"));
router.use(require("./roleRoute"));

module.exports = router;
