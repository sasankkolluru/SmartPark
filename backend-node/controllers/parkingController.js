const ParkingSlot = require('../models/ParkingSlot');

exports.initializeSlots = async (req, res) => {
  try {
    const existing = await ParkingSlot.countDocuments();
    if (existing > 0) {
      return res.status(400).json({ message: 'Slots already initialized' });
    }

    const zones = ['A', 'B', 'C', 'D'];
    const slotsToInsert = [];

    zones.forEach(zone => {
      for (let i = 1; i <= 50; i++) {
        // Mock 12 slots per zone as offline
        const isOfflineSlot = (i > 38);
        slotsToInsert.push({
          zone,
          number: i,
          status: isOfflineSlot ? 'Offline' : 'Available',
          isOfflineSlot,
        });
      }
    });

    await ParkingSlot.insertMany(slotsToInsert);
    res.status(201).json({ message: '200 slots initialized successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

exports.getSlots = async (req, res) => {
  try {
    const slots = await ParkingSlot.find();
    res.json(slots);
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};
