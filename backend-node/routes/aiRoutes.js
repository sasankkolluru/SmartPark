const express = require('express');
const router = express.Router();
const { verifyID, verifyPlate } = require('../controllers/aiController');
const auth = require('../middleware/authMiddleware');

router.post('/verify-id',    auth, verifyID);
router.post('/verify-plate', auth, verifyPlate);

module.exports = router;
