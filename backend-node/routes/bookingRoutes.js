const express = require('express');
const router = express.Router();
const bc = require('../controllers/bookingController');
const auth = require('../middleware/authMiddleware');

router.post('/', auth, bc.createBooking);
router.post('/:bookingId/end', auth, bc.endSession);
router.put('/:bookingId/pay', auth, bc.markPaymentDone);          // admin confirms payment
router.put('/:bookingId/status', auth, bc.updatePaymentStatus);   // admin edits payment status
router.get('/user/:userId', auth, bc.getUserBookings);
router.get('/active/:userId', auth, bc.getActiveBooking);
router.get('/admin/all', auth, bc.getAllBookings);
router.get('/admin/users', auth, bc.getAllUsers);

module.exports = router;
