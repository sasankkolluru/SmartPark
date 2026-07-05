require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'] }
});

app.use(cors());
app.use(express.json({ limit: '20mb' })); // large base64 images
app.use(express.urlencoded({ extended: true, limit: '20mb' }));
app.set('io', io);

// DB
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('MongoDB connected successfully'))
  .catch(err => console.error('MongoDB error:', err));

// Seed admin user on start
async function seedAdmin() {
  const User = require('./models/User');
  const bcrypt = require('bcryptjs');
  const existing = await User.findOne({ email: 'admin@smartpark.com' });
  if (!existing) {
    const hashed = await bcrypt.hash('Admin@2026', 10);
    await User.create({
      fullName: 'SmartPark Admin',
      email: 'admin@smartpark.com',
      password: hashed,
      phoneNumber: '9000000000',
      vehicleNumber: 'ADMIN001',
      vehicleType: 'Car',
      role: 'Admin',
      isVerified: true,
    });
    console.log('Admin seeded → admin@smartpark.com / Admin@2026');
  }
}
mongoose.connection.once('open', seedAdmin);

// Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/parking', require('./routes/parkingRoutes'));
app.use('/api/bookings', require('./routes/bookingRoutes'));
app.use('/api/ai', require('./routes/aiRoutes'));

app.get('/', (req, res) => res.json({ message: 'SmartPark Pro API is running' }));

// Sockets
io.on('connection', socket => {
  console.log('User connected:', socket.id);
  socket.on('disconnect', () => console.log('User disconnected:', socket.id));
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
