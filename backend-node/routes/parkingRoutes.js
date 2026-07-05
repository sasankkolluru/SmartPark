const express = require('express');
const router = express.Router();
const parkingController = require('../controllers/parkingController');

router.post('/init', parkingController.initializeSlots);
router.get('/', parkingController.getSlots);

module.exports = router;
