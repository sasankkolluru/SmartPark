const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  slot: { type: mongoose.Schema.Types.ObjectId, ref: 'ParkingSlot', required: true },

  // Time tracking
  startTime:  { type: Date, required: true },
  endTime:    { type: Date, required: true },   // scheduled expiry (3hrs)
  exitTime:   { type: Date },                   // actual exit time

  // Financials
  baseAmount:   { type: Number, default: 50 },
  finalAmount:  { type: Number, default: 0  },
  overtimeHours:{ type: Number, default: 0  },
  overtimeCharge:{ type: Number, default: 0 },

  // Payment
  paymentStatus: { type: String, enum: ['Pending', 'Paid', 'Failed'], default: 'Pending' },
  paymentMethod: { type: String, default: 'UPI' },
  paymentMarkedByAdmin: { type: Boolean, default: false },

  // Booking Status
  status: { type: String, enum: ['Active', 'Completed', 'Cancelled', 'Expired'], default: 'Active' },

  // AI Verification
  idProofType:   { type: String },              // 'Aadhaar' | 'PAN' | 'Driving License'
  idProofImage:  { type: String },              // base64
  idNameExtracted:{ type: String },             // name extracted by AI
  idVerified:    { type: Boolean, default: false },

  vehiclePhoto:  { type: String },              // base64 car/bike image
  plateExtracted:{ type: String },              // number plate read by AI
  vehicleVerified:{ type: Boolean, default: false },

  // QR & Invoice
  qrToken:       { type: String },
  invoiceSent:   { type: Boolean, default: false },

}, { timestamps: true });

module.exports = mongoose.model('Booking', bookingSchema);
