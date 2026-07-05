const Booking = require('../models/Booking');
const ParkingSlot = require('../models/ParkingSlot');
const User = require('../models/User');
const axios = require('axios');
const { sendInvoiceEmail } = require('../utils/invoiceService');
const QRCode = require('qrcode');

// ─── Create Booking (multi-step, with AI verification data) ─────────────────
exports.createBooking = async (req, res) => {
  const io = req.app.get('io');
  try {
    const {
      slotId, userId, amount,
      idProofType, idProofImage, idNameExtracted, idVerified,
      vehiclePhoto, plateExtracted, vehicleVerified,
    } = req.body;

    // Atomic slot lock
    const slot = await ParkingSlot.findOneAndUpdate(
      { _id: slotId, status: 'Available' },
      { status: 'Reserved' },
      { new: true }
    );
    if (!slot) return res.status(400).json({ message: 'Slot just got taken! Please pick another.' });
    io.emit('slot_updated', { _id: slot._id.toString(), status: 'Reserved' });

    const user = await User.findById(userId);
    const startTime = new Date();
    const endTime = new Date(startTime.getTime() + 3 * 60 * 60 * 1000);

    const booking = new Booking({
      user: userId, slot: slotId,
      startTime, endTime,
      baseAmount: 50, finalAmount: 50,
      paymentStatus: 'Pending', status: 'Active',
      idProofType, idProofImage, idNameExtracted, idVerified,
      vehiclePhoto, plateExtracted, vehicleVerified,
    });
    await booking.save();

    // Mark slot Occupied
    slot.status = 'Occupied';
    if (vehiclePhoto) slot.vehiclePhoto = vehiclePhoto;
    await slot.save();
    io.emit('slot_updated', { _id: slot._id.toString(), status: 'Occupied', vehiclePhoto });

    // Generate booking QR via Python
    let qrCode = '';
    try {
      const qrRes = await axios.post(`${process.env.PYTHON_SERVICE_URL}/generate-qr`, {
        booking_id: booking._id.toString(),
        user_name: user?.fullName || 'Guest',
        email: user?.email || '',
        phone: user?.phoneNumber || '',
        vehicle_number: user?.vehicleNumber || '',
        vehicle_type: user?.vehicleType || '',
        zone: slot.zone,
        slot_number: slot.number.toString(),
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        amount: '50',
        status: 'Active',
      }, { timeout: 5000 });
      qrCode = qrRes.data.qr_code_base64;
      booking.qrToken = qrCode;
      await booking.save();
    } catch (e) {
      console.warn('QR generation warning:', e.message);
    }

    res.status(201).json({ message: 'Booking confirmed!', booking, qrCode });
  } catch (err) {
    console.error('Booking error:', err);
    res.status(500).json({ message: 'Server error during booking' });
  }
};

// ─── End Session (User requests exit) ───────────────────────────────────────
exports.endSession = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const booking = await Booking.findById(bookingId).populate('slot').populate('user');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.status !== 'Active') return res.status(400).json({ message: 'Booking already ended' });

    const exitTime = new Date();
    const durationMs = exitTime - booking.startTime;
    const durationHrs = durationMs / (1000 * 60 * 60);

    // Calculate amount: ₹50 for first 3hrs, ₹100/hr overtime
    let finalAmount = 50;
    let overtimeHours = 0;
    let overtimeCharge = 0;
    if (durationHrs > 3) {
      overtimeHours = Math.ceil(durationHrs - 3);
      overtimeCharge = overtimeHours * 100;
      finalAmount = 50 + overtimeCharge;
    }

    booking.exitTime = exitTime;
    booking.finalAmount = finalAmount;
    booking.overtimeHours = overtimeHours;
    booking.overtimeCharge = overtimeCharge;
    booking.status = 'Completed';
    await booking.save();

    const slot = await ParkingSlot.findById(booking.slot._id || booking.slot);
    if (slot) {
      slot.status = 'Available';
      slot.vehiclePhoto = undefined;
      await slot.save();
      const io = req.app.get('io');
      io.emit('slot_updated', { _id: slot._id.toString(), status: 'Available' });
    }

    // Generate UPI payment QR
    const upiId = process.env.UPI_ID || 'smartpark@upi';
    const upiName = encodeURIComponent(process.env.UPI_NAME || 'SmartPark Pro');
    const upiUrl = `upi://pay?pa=${upiId}&pn=${upiName}&am=${finalAmount}&cu=INR&tn=Parking+${booking._id.toString().slice(-6)}`;

    let upiQRBase64 = '';
    try {
      upiQRBase64 = await QRCode.toDataURL(upiUrl, { width: 300, margin: 2 });
    } catch (e) { console.warn('UPI QR gen failed:', e.message); }

    // Emit to admin dashboard
    const io = req.app.get('io');
    io.emit('session_ended', { bookingId: booking._id, userId: booking.user._id, finalAmount });

    res.json({
      message: 'Session ended. Please pay to exit.',
      booking,
      finalAmount,
      overtimeHours,
      upiId,
      upiQRBase64,
      durationFormatted: formatDuration(durationMs),
    });
  } catch (err) {
    console.error('End session error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Admin: Mark Payment Done & Open Gate ────────────────────────────────────
exports.markPaymentDone = async (req, res) => {
  const io = req.app.get('io');
  try {
    const { bookingId } = req.params;
    const booking = await Booking.findById(bookingId).populate('slot').populate('user');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.paymentStatus === 'Paid') return res.status(400).json({ message: 'Payment already marked as paid.' });

    booking.paymentStatus = 'Paid';
    booking.paymentMarkedByAdmin = true;
    booking.status = 'Completed'; // ensure status is completed
    await booking.save();

    // Free the parking slot
    const slot = await ParkingSlot.findById(booking.slot._id || booking.slot);
    if (slot) {
      slot.status = 'Available';
      slot.vehiclePhoto = undefined;
      await slot.save();
      io.emit('slot_updated', { _id: slot._id.toString(), status: 'Available' });
    }

    // Emit payment confirmed to user's browser in real-time
    io.emit('payment_confirmed', { bookingId: booking._id, userId: booking.user._id || booking.user });

    // Send Invoice to USER and CC to ADMIN
    booking.invoiceSent = true;
    await booking.save();
    setImmediate(() => sendInvoiceEmail(
      booking,
      booking.user,
      booking.slot,
      process.env.GMAIL_USER  // admin also receives copy
    ));

    res.json({ message: 'Payment confirmed. Gate opened. Invoice sent to user and admin.', booking });
  } catch (err) {
    console.error('Mark payment error:', err);
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Admin: Manually Update Payment Status ───────────────────────────────────
exports.updatePaymentStatus = async (req, res) => {
  try {
    const { bookingId } = req.params;
    const { paymentStatus } = req.body;
    if (!['Pending', 'Paid', 'Failed'].includes(paymentStatus))
      return res.status(400).json({ message: 'Invalid payment status' });
    const booking = await Booking.findByIdAndUpdate(
      bookingId,
      { paymentStatus },
      { new: true }
    ).populate('slot').populate('user');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    res.json({ message: `Payment status updated to ${paymentStatus}`, booking });
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Get User Bookings ────────────────────────────────────────────────────────
exports.getUserBookings = async (req, res) => {
  try {
    const bookings = await Booking.find({ user: req.params.userId })
      .populate('slot').sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Get Active Booking for User ─────────────────────────────────────────────
exports.getActiveBooking = async (req, res) => {
  try {
    const booking = await Booking.findOne({ user: req.params.userId, status: 'Active' })
      .populate('slot');
    res.json(booking || null);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Admin: All Bookings ─────────────────────────────────────────────────────
exports.getAllBookings = async (req, res) => {
  try {
    const bookings = await Booking.find()
      .populate('user', 'fullName email phoneNumber vehicleNumber vehicleType')
      .populate('slot')
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Admin: All Users ────────────────────────────────────────────────────────
exports.getAllUsers = async (req, res) => {
  try {
    const User = require('../models/User');
    const users = await User.find({}, '-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    res.status(500).json({ message: 'Server error' });
  }
};

function formatDuration(ms) {
  const totalMinutes = Math.floor(ms / 60000);
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}
