const express = require("express");
const ctrl = require("../controllers/hold.controller");

const router = express.Router();

router.post("/holds", ctrl.createHold);

module.exports = router;