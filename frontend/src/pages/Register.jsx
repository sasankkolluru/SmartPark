import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShieldCheck, User, Mail, Lock, Phone, Car,
  Eye, EyeOff, Loader, CheckCircle, KeyRound, RefreshCw
} from 'lucide-react';

export default function Register() {
  const navigate = useNavigate();
  const [step, setStep] = useState('details'); // 'details' | 'otp' | 'success'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [registeredName, setRegisteredName] = useState('');
  const [otp, setOtp] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [resendTimer, setResendTimer] = useState(0);
  const [resending, setResending] = useState(false);

  const [formData, setFormData] = useState({
    fullName: '', email: '', password: '',
    phoneNumber: '', vehicleNumber: '', vehicleType: 'Car',
  });

  // Countdown timer for Resend OTP
  useEffect(() => {
    if (resendTimer > 0) {
      const t = setTimeout(() => setResendTimer(r => r - 1), 1000);
      return () => clearTimeout(t);
    }
  }, [resendTimer]);

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  // Step 1: Register → Send real OTP to Gmail
  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const res = await fetch('http://localhost:5000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Registration failed');
      } else {
        setRegisteredEmail(formData.email);
        setRegisteredName(formData.fullName);
        setResendTimer(60); // 60 second cooldown before resend
        setStep('otp');
      }
    } catch {
      setError('Cannot connect to server. Make sure backend is running on port 5000.');
    } finally {
      setLoading(false);
    }
  };

  // Step 2: Verify OTP
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setOtpLoading(true); setOtpError('');
    try {
      const res = await fetch('http://localhost:5000/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: registeredEmail, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOtpError(data.message || 'Invalid OTP. Please try again.');
      } else {
        setStep('success');
      }
    } catch {
      setOtpError('Server error. Please try again.');
    } finally {
      setOtpLoading(false);
    }
  };

  // Resend OTP
  const handleResend = async () => {
    setResending(true); setOtpError('');
    try {
      const res = await fetch('http://localhost:5000/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: registeredEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setOtpError(data.message);
      } else {
        setOtpError('');
        setOtp('');
        setResendTimer(60);
      }
    } catch {
      setOtpError('Failed to resend OTP. Please try again.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 via-blue-950 to-gray-900 px-4 py-10">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="flex items-center gap-3 mb-2">
            <ShieldCheck className="h-10 w-10 text-blue-400" />
            <h1 className="text-3xl font-extrabold text-white tracking-tight">
              SmartPark <span className="text-blue-400">Pro</span>
            </h1>
          </div>
          <p className="text-gray-400 text-sm">AI Powered Smart Parking Management</p>
        </div>

        <AnimatePresence mode="wait">
          {/* ── STEP 1: Registration Form ── */}
          {step === 'details' && (
            <motion.div key="details" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }}
              className="bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl p-8 shadow-2xl">
              <h2 className="text-xl font-bold text-white mb-1">Create Your Account</h2>
              <p className="text-gray-400 text-sm mb-6">Fill in your details to register</p>

              {error && <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">{error}</div>}

              <form onSubmit={handleRegister} className="space-y-3">
                <Field icon={User}  name="fullName"      placeholder="Full Name"                     type="text"  value={formData.fullName}      onChange={handleChange} required />
                <Field icon={Mail}  name="email"         placeholder="Email Address (Gmail)"          type="email" value={formData.email}         onChange={handleChange} required />

                {/* Password with toggle */}
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                  <input name="password" type={showPass ? 'text' : 'password'} required minLength={6}
                    value={formData.password} onChange={handleChange} placeholder="Password (min 6 characters)"
                    className="w-full bg-white/5 border border-white/10 text-white placeholder-gray-500 rounded-lg pl-10 pr-10 py-3 text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition" />
                  <button type="button" onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300">
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>

                <Field icon={Phone} name="phoneNumber"   placeholder="Phone Number"                  type="tel"   value={formData.phoneNumber}   onChange={handleChange} required />
                <Field icon={Car}   name="vehicleNumber" placeholder="Vehicle Number (e.g. TS09AB1234)" type="text"  value={formData.vehicleNumber} onChange={handleChange} required />

                <div className="relative">
                  <Car className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                  <select name="vehicleType" value={formData.vehicleType} onChange={handleChange}
                    className="w-full bg-white/5 border border-white/10 text-white rounded-lg pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500 transition appearance-none">
                    <option value="Car"  className="bg-gray-900">Car</option>
                    <option value="Bike" className="bg-gray-900">Bike</option>
                  </select>
                </div>

                <button type="submit" disabled={loading}
                  className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold py-3 rounded-lg transition-all mt-2 shadow-lg shadow-blue-900/40">
                  {loading ? <><Loader className="h-4 w-4 animate-spin" /> Sending OTP to Gmail...</> : 'Register & Get OTP on Gmail'}
                </button>
              </form>

              <div className="mt-5 text-center text-sm text-gray-400">
                Already have an account?{' '}
                <Link to="/login" className="text-blue-400 hover:text-blue-300 font-medium">Login here</Link>
              </div>
            </motion.div>
          )}

          {/* ── STEP 2: OTP Verification ── */}
          {step === 'otp' && (
            <motion.div key="otp" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }}
              className="bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl p-8 shadow-2xl">
              
              {/* Email sent confirmation */}
              <div className="flex items-center gap-3 mb-4">
                <div className="p-3 bg-blue-500/10 rounded-xl">
                  <Mail className="h-6 w-6 text-blue-400" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">Check Your Gmail</h2>
                  <p className="text-gray-400 text-xs">OTP sent to your inbox</p>
                </div>
              </div>

              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 mb-6">
                <p className="text-emerald-400 text-sm font-medium">📧 OTP sent to:</p>
                <p className="text-white font-bold text-sm mt-1">{registeredEmail}</p>
                <p className="text-gray-400 text-xs mt-2">
                  Open Gmail and look for an email from <span className="text-blue-400">SmartPark Pro</span>.<br/>
                  The OTP expires in <span className="text-yellow-400 font-semibold">10 minutes</span>.
                </p>
              </div>

              {otpError && <div className="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm">{otpError}</div>}

              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <label className="text-gray-300 text-sm font-medium mb-2 block">Enter 6-Digit OTP</label>
                  <input type="text" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="• • • • • •" maxLength={6} required
                    className="w-full bg-white/5 border border-white/10 text-white placeholder-gray-600 rounded-xl px-4 py-4 text-center text-3xl font-bold tracking-[16px] focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition" />
                </div>

                <button type="submit" disabled={otpLoading || otp.length !== 6}
                  className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold py-3 rounded-lg transition-all shadow-lg shadow-blue-900/40">
                  {otpLoading ? <><Loader className="h-4 w-4 animate-spin" /> Verifying...</> : 'Verify OTP'}
                </button>

                {/* Resend OTP */}
                <div className="text-center">
                  {resendTimer > 0 ? (
                    <p className="text-gray-500 text-sm">Resend OTP in <span className="text-yellow-400 font-semibold">{resendTimer}s</span></p>
                  ) : (
                    <button type="button" onClick={handleResend} disabled={resending}
                      className="flex items-center gap-1.5 text-blue-400 hover:text-blue-300 text-sm font-medium mx-auto transition">
                      <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                      {resending ? 'Sending...' : 'Resend OTP to Gmail'}
                    </button>
                  )}
                </div>

                <button type="button" onClick={() => setStep('details')}
                  className="w-full text-gray-400 hover:text-white text-sm py-2 transition">
                  ← Back to registration
                </button>
              </form>
            </motion.div>
          )}

          {/* ── STEP 3: Success ── */}
          {step === 'success' && (
            <motion.div key="success" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
              className="bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl p-8 shadow-2xl text-center">
              <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', delay: 0.1 }}>
                <CheckCircle className="h-20 w-20 text-emerald-400 mx-auto mb-4" />
              </motion.div>
              <h2 className="text-2xl font-bold text-white mb-2">Account Verified!</h2>
              <p className="text-gray-400 text-sm mb-2">
                Welcome, <span className="text-white font-semibold">{registeredName}</span>! 🎉
              </p>
              <p className="text-gray-500 text-xs mb-6">
                A welcome email has been sent to <span className="text-blue-400">{registeredEmail}</span>
              </p>
              <button onClick={() => navigate('/login')}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-3 rounded-lg transition-all shadow-lg shadow-emerald-900/40">
                Login Now →
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Field({ icon: Icon, name, placeholder, type, value, onChange, required }) {
  return (
    <div className="relative">
      <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
      <input name={name} type={type} placeholder={placeholder} value={value} onChange={onChange} required={required}
        className="w-full bg-white/5 border border-white/10 text-white placeholder-gray-500 rounded-lg pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition" />
    </div>
  );
}
