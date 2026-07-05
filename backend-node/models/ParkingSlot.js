const mongoose = require('mongoose');

const parkingSlotSchema = new mongoose.Schema({
  zone: {
    type: String,
    enum: ['A', 'B', 'C', 'D'],
    required: true,
  },
  number: {
    type: Number,
    required: true,
  },
  status: {
    type: String,
    enum: ['Available', 'Reserved', 'Occupied', 'Offline'],
    default: 'Available',
  },
  isOfflineSlot: {
    type: Boolean,
    default: false, // 50 offline slots managed by admin only
  }
}, { timestamps: true });

module.exports = mongoose.model('ParkingSlot', parkingSlotSchema);
