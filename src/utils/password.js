const bcrypt = require("bcrypt");

const SALT_ROUNDS = 12;

const hashPassword = (password) => bcrypt.hash(password, SALT_ROUNDS);

const comparePassword = (password, hash) => bcrypt.compare(password, hash);

// Used when the email does not exist so the response time is the same
// as a wrong password (prevents finding valid emails by timing).
const DUMMY_HASH = bcrypt.hashSync("zukumi-timing-safe-dummy", SALT_ROUNDS);

module.exports = { hashPassword, comparePassword, DUMMY_HASH };
