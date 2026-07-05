const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');

// ─── Nodemailer Transporter (Real Gmail SMTP) ───────────────────────────────
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

// ─── In-memory OTP store (with expiry) ──────────────────────────────────────
const otpStore = {}; // { email: { otp, expiresAt } }

// ─── Send OTP Email (Real) ───────────────────────────────────────────────────
async function sendOTPEmail(email, otp, fullName) {
  const mailOptions = {
    from: `"SmartPark Pro" <${process.env.GMAIL_USER}>`,
    to: email,
    subject: '🔐 Your SmartPark Pro OTP - Email Verification',
    html: `
      <!DOCTYPE html>
      <html>
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#0f172a;font-family:'Segoe UI',Arial,sans-serif;">
        <div style="max-width:520px;margin:40px auto;background:#1e293b;border-radius:16px;overflow:hidden;border:1px solid #334155;">
          
          <!-- Header -->
          <div style="background:linear-gradient(135deg,#1d4ed8,#2563eb);padding:32px 40px;text-align:center;">
            <div style="font-size:32px;margin-bottom:8px;">🛡️</div>
            <h1 style="margin:0;color:#fff;font-size:24px;font-weight:700;letter-spacing:-0.5px;">SmartPark Pro</h1>
            <p style="margin:6px 0 0;color:#bfdbfe;font-size:14px;">AI Powered Smart Parking System</p>
          </div>

          <!-- Body -->
          <div style="padding:36px 40px;">
            <p style="margin:0 0 8px;color:#94a3b8;font-size:14px;">Hello,</p>
            <h2 style="margin:0 0 20px;color:#f1f5f9;font-size:20px;font-weight:600;">Hi ${fullName} 👋</h2>
            <p style="color:#94a3b8;font-size:15px;line-height:1.6;margin:0 0 28px;">
              Your One-Time Password (OTP) for SmartPark Pro email verification is:
            </p>

            <!-- OTP Box -->
            <div style="background:#0f172a;border:2px solid #3b82f6;border-radius:12px;padding:28px;text-align:center;margin-bottom:28px;">
              <div style="font-size:42px;font-weight:800;letter-spacing:12px;color:#3b82f6;font-family:monospace;">${otp}</div>
              <p style="margin:12px 0 0;color:#64748b;font-size:13px;">Valid for <strong style="color:#f59e0b;">10 minutes</strong> only</p>
            </div>

            <div style="background:#1d4ed820;border-left:3px solid #3b82f6;border-radius:4px;padding:14px 16px;margin-bottom:24px;">
              <p style="margin:0;color:#93c5fd;font-size:13px;">⚠️ Do not share this OTP with anyone. SmartPark Pro will never ask for your OTP.</p>
            </div>

            <p style="color:#64748b;font-size:13px;margin:0;">If you did not register on SmartPark Pro, please ignore this email.</p>
          </div>

          <!-- Footer -->
          <div style="background:#0f172a;padding:20px 40px;text-align:center;border-top:1px solid #1e293b;">
            <p style="margin:0;color:#475569;font-size:12px;">© 2026 SmartPark Pro · AI Powered Parking Management</p>
          </div>

        </div>
      </body>
      </html>
    `,
  };

  await transporter.sendMail(mailOptions);
}

// ─── Send Welcome Email ───────────────────────────────────────────────────────
async function sendWelcomeEmail(email, fullName) {
  const mailOptions = {
    from: `"SmartPark Pro" <${process.env.GMAIL_USER}>`,
    to: email,
    subject: '🎉 Welcome to SmartPark Pro! Your account is ready.',
    html: `
      <!DOCTYPE html>
      <html>
      <body style="margin:0;padding:0;background:#0f172a;font-family:'Segoe UI',Arial,sans-serif;">
        <div style="max-width:520px;margin:40px auto;background:#1e293b;border-radius:16px;overflow:hidden;border:1px solid #334155;">
          <div style="background:linear-gradient(135deg,#059669,#10b981);padding:32px 40px;text-align:center;">
            <div style="font-size:40px;margin-bottom:8px;">✅</div>
            <h1 style="margin:0;color:#fff;font-size:24px;font-weight:700;">Welcome to SmartPark Pro!</h1>
          </div>
          <div style="padding:36px 40px;">
            <h2 style="color:#f1f5f9;margin:0 0 16px;">Hello ${fullName}! 🎉</h2>
            <p style="color:#94a3b8;font-size:15px;line-height:1.6;margin:0 0 20px;">
              Your account has been verified and is ready to use. You can now:
            </p>
            <ul style="color:#94a3b8;font-size:14px;line-height:2;padding-left:20px;margin:0 0 24px;">
              <li>Browse and book parking slots in real-time 🅿️</li>
              <li>View live parking availability on our map 🗺️</li>
              <li>Get instant QR codes for entry 📱</li>
              <li>Track your booking history 📋</li>
            </ul>
            <a href="http://localhost:5173/login" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:14px 32px;border-radius:8px;font-weight:600;font-size:15px;">Login to SmartPark Pro →</a>
          </div>
          <div style="background:#0f172a;padding:20px 40px;text-align:center;border-top:1px solid #1e293b;">
            <p style="margin:0;color:#475569;font-size:12px;">© 2026 SmartPark Pro · AI Powered Parking Management</p>
          </div>
        </div>
      </body>
      </html>
    `,
  };
  await transporter.sendMail(mailOptions);
}

// ─── Register ─────────────────────────────────────────────────────────────────
exports.registerUser = async (req, res) => {
  try {
    const { fullName, email, password, phoneNumber, vehicleNumber, vehicleType } = req.body;

    // Validate required fields
    if (!fullName || !email || !password || !phoneNumber || !vehicleNumber || !vehicleType) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    // Check if user already exists
    const existing = await User.findOne({ email });
    if (existing && existing.isVerified) {
      return res.status(400).json({ message: 'An account with this email already exists. Please login.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create or update user (allow re-registration if not verified)
    let user;
    if (existing && !existing.isVerified) {
      existing.fullName = fullName;
      existing.password = hashedPassword;
      existing.phoneNumber = phoneNumber;
      existing.vehicleNumber = vehicleNumber;
      existing.vehicleType = vehicleType;
      user = await existing.save();
    } else {
      user = new User({ fullName, email, password: hashedPassword, phoneNumber, vehicleNumber, vehicleType });
      await user.save();
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpStore[email] = { otp, expiresAt: Date.now() + 10 * 60 * 1000 }; // 10 minutes

    // Send REAL OTP email via Gmail
    try {
      await sendOTPEmail(email, otp, fullName);
      console.log(`OTP email sent to ${email}`);
    } catch (emailErr) {
      console.error('Email send failed:', emailErr.message);
      return res.status(500).json({ message: 'Failed to send OTP email. Check Gmail credentials in .env file.' });
    }

    res.status(201).json({ message: 'OTP sent to your email. Please check your Gmail inbox.', email });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ message: 'Server error during registration' });
  }
};

// ─── Verify OTP ───────────────────────────────────────────────────────────────
exports.verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    const record = otpStore[email];

    if (!record) {
      return res.status(400).json({ message: 'No OTP found for this email. Please register again.' });
    }

    if (Date.now() > record.expiresAt) {
      delete otpStore[email];
      return res.status(400).json({ message: 'OTP has expired. Please register again to get a new OTP.' });
    }

    if (record.otp !== otp.toString().trim()) {
      return res.status(400).json({ message: 'Invalid OTP. Please check your email and try again.' });
    }

    // Mark user as verified
    const user = await User.findOneAndUpdate({ email }, { isVerified: true }, { new: true });
    delete otpStore[email];

    // Send welcome email
    try {
      await sendWelcomeEmail(email, user.fullName);
    } catch (e) {
      console.warn('Welcome email failed (non-critical):', e.message);
    }

    res.json({ message: 'Email verified successfully! Welcome to SmartPark Pro.' });
  } catch (error) {
    console.error('OTP verify error:', error);
    res.status(500).json({ message: 'Server error during OTP verification' });
  }
};

// ─── Resend OTP ───────────────────────────────────────────────────────────────
exports.resendOTP = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ message: 'No account found with this email.' });
    if (user.isVerified) return res.status(400).json({ message: 'Account already verified. Please login.' });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    otpStore[email] = { otp, expiresAt: Date.now() + 10 * 60 * 1000 };

    try {
      await sendOTPEmail(email, otp, user.fullName);
    } catch (e) {
      return res.status(500).json({ message: 'Failed to send OTP email.' });
    }

    res.json({ message: 'New OTP sent to your Gmail inbox.' });
  } catch (error) {
    res.status(500).json({ message: 'Server error' });
  }
};

// ─── Login ────────────────────────────────────────────────────────────────────
exports.loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: 'No account found with this email. Please register first.' });
    }

    if (!user.isVerified) {
      return res.status(400).json({ message: 'Email not verified. Please check your Gmail for the OTP.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: 'Incorrect password. Please try again.' });
    }

    const payload = { user: { id: user.id, role: user.role } };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '8h' });

    res.json({
      token,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        vehicleNumber: user.vehicleNumber,
        vehicleType: user.vehicleType,
        role: user.role,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
};
