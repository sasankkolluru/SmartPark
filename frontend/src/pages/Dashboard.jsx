import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { io } from 'socket.io-client';
import {
  LogOut, User, Car, Clock, ShieldCheck, Bell,
  MapPin, Timer, DollarSign, CheckCircle, AlertTriangle
} from 'lucide-react';
import ParkingMap from '../components/ParkingMap';

const socket = io('http://localhost:5000', { autoConnect: false });

export default function Dashboard() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [activeBooking, setActiveBooking] = useState(null);
  const [showExitModal, setShowExitModal] = useState(false);
  const [exitData, setExitData] = useState(null);
  const [ending, setEnding] = useState(false);
  const [elapsed, setElapsed] = useState('');
  const [bookingHistory, setBookingHistory] = useState([]);

  // Fetch active booking
  const fetchActiveBooking = async () => {
    try {
      const res = await fetch(`http://localhost:5000/api/bookings/active/${user.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setActiveBooking(data);
    } catch { /* ignore */ }
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch(`http://localhost:5000/api/bookings/user/${user.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setBookingHistory(data);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    fetchActiveBooking();
    fetchHistory();
    socket.connect();
    socket.on('payment_confirmed', ({ userId }) => {
      if (userId === user.id) { setActiveBooking(null); fetchHistory(); }
    });
    return () => { socket.off('payment_confirmed'); socket.disconnect(); };
  }, []);

  // Live elapsed timer
  useEffect(() => {
    if (!activeBooking) return;
    const tick = () => {
      const ms = Date.now() - new Date(activeBooking.startTime).getTime();
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      setElapsed(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeBooking]);

  const handleEndSession = async () => {
    setEnding(true);
    try {
      const res = await fetch(`http://localhost:5000/api/bookings/${activeBooking._id}/end`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) { setExitData(data); setShowExitModal(true); setActiveBooking(null); }
    } catch { /* ignore */ }
    finally { setEnding(false); }
  };

  const handleLogout = () => { logout(); navigate('/login'); };
  const handleBookingSuccess = () => { fetchActiveBooking(); fetchHistory(); };

  const formatDate = (d) => new Date(d).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
  });

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-900 to-blue-950 text-white">
      {/* Navbar */}
      <header className="sticky top-0 z-10 bg-gray-900/80 backdrop-blur border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-blue-400" />
            <span className="text-lg font-bold">SmartPark <span className="text-blue-400">Pro</span></span>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden sm:block text-gray-400 text-sm">
              Welcome, <span className="text-white font-semibold">{user?.fullName}</span>
            </span>
            <button onClick={handleLogout} className="flex items-center gap-1.5 text-sm text-red-400 hover:text-red-300 px-3 py-1.5 rounded-lg hover:bg-red-500/10 border border-red-500/20 transition">
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <StatCard icon={User} color="blue" label="Profile" value={user?.fullName} sub={user?.email} />
          <StatCard icon={Car} color="emerald" label="Vehicle" value={user?.vehicleNumber || '—'} sub={user?.vehicleType} />

          {/* Active Booking Card */}
          <motion.div
            whileHover={{ scale: 1.02, rotateX: 2 }}
            style={{ transformStyle: 'preserve-3d' }}
            className={`bg-gray-800/50 backdrop-blur border rounded-xl p-5 flex items-center gap-4 col-span-1 sm:col-span-2 lg:col-span-1 ${
              activeBooking ? 'border-emerald-500/40 shadow-emerald-900/20 shadow-lg' : 'border-white/10'
            }`}
          >
            <div className={`p-3 rounded-lg ${activeBooking ? 'bg-emerald-500/10 text-emerald-400' : 'bg-gray-700/50 text-gray-500'}`}>
              <MapPin className="h-5 w-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-gray-400 text-xs font-medium uppercase tracking-wide">Active Booking</p>
              {activeBooking ? (
                <>
                  <p className="text-white font-bold">Zone {activeBooking.slot?.zone} · Slot {activeBooking.slot?.zone}{activeBooking.slot?.number}</p>
                  <p className="text-emerald-400 text-xs font-mono">{elapsed}</p>
                </>
              ) : (
                <p className="text-gray-400 text-sm">No active booking</p>
              )}
            </div>
            {activeBooking && (
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
            )}
          </motion.div>

          <StatCard icon={Timer} color="purple" label="Total Sessions" value={bookingHistory.length} sub="All time" />
        </div>

        {/* Active Booking Panel */}
        {activeBooking && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
            className="bg-emerald-500/5 border border-emerald-500/30 rounded-2xl p-5 mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-emerald-400 font-bold text-lg flex items-center gap-2">
                <CheckCircle className="h-5 w-5" /> Currently Parked
              </p>
              <p className="text-gray-300 text-sm mt-1">
                Zone <span className="text-white font-semibold">{activeBooking.slot?.zone}</span> — 
                Slot <span className="text-white font-semibold">{activeBooking.slot?.zone}{activeBooking.slot?.number}</span> · 
                Started: <span className="text-white">{formatDate(activeBooking.startTime)}</span>
              </p>
              <p className="text-yellow-400 text-xs mt-1">
                ⚠️ After 3 hours (ends {formatDate(activeBooking.endTime)}), ₹100/hr overtime applies
              </p>
            </div>
            <button onClick={handleEndSession} disabled={ending}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-semibold text-sm transition shadow-lg shadow-red-900/30">
              {ending ? 'Processing...' : '🚗 End Session & Pay'}
            </button>
          </motion.div>
        )}

        {/* Parking Map */}
        <ParkingMap onBookingSuccess={handleBookingSuccess} />

        {/* Booking History */}
        {bookingHistory.length > 0 && (
          <div className="mt-6 bg-gray-800/40 border border-white/10 rounded-2xl p-6">
            <h3 className="text-white font-bold text-lg mb-4">Booking History</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-gray-400 text-xs uppercase tracking-wider border-b border-white/10">
                    <th className="pb-3 text-left">Slot</th>
                    <th className="pb-3 text-left">Start</th>
                    <th className="pb-3 text-left">Exit</th>
                    <th className="pb-3 text-left">Duration</th>
                    <th className="pb-3 text-left">Amount</th>
                    <th className="pb-3 text-left">Payment</th>
                    <th className="pb-3 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {bookingHistory.map(b => {
                    const dur = b.exitTime
                      ? Math.round((new Date(b.exitTime) - new Date(b.startTime)) / 60000)
                      : null;
                    return (
                      <tr key={b._id} className="text-gray-300">
                        <td className="py-3">Zone {b.slot?.zone} · {b.slot?.zone}{b.slot?.number}</td>
                        <td className="py-3">{formatDate(b.startTime)}</td>
                        <td className="py-3">{b.exitTime ? formatDate(b.exitTime) : '—'}</td>
                        <td className="py-3">{dur ? `${Math.floor(dur/60)}h ${dur%60}m` : '—'}</td>
                        <td className="py-3 font-semibold text-white">₹{b.finalAmount || b.baseAmount}</td>
                        <td className="py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            b.paymentStatus === 'Paid' ? 'bg-emerald-500/20 text-emerald-400' :
                            'bg-yellow-500/20 text-yellow-400'
                          }`}>{b.paymentStatus}</span>
                        </td>
                        <td className="py-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            b.status === 'Active' ? 'bg-blue-500/20 text-blue-400' :
                            b.status === 'Completed' ? 'bg-gray-500/20 text-gray-400' : 'bg-red-500/20 text-red-400'
                          }`}>{b.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Exit / UPI Payment Modal */}
      {showExitModal && exitData && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center px-4">
          <motion.div initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }}
            className="bg-gray-900 border border-white/10 rounded-2xl p-6 max-w-sm w-full shadow-2xl">

            <div className="text-center mb-5">
              <div className="text-4xl mb-2">🚗</div>
              <h3 className="text-xl font-bold text-white">Session Ended</h3>
              <p className="text-gray-400 text-sm mt-1">Scan the QR below to pay and exit</p>
            </div>

            {/* Fare Breakdown */}
            <div className="bg-white/5 rounded-xl p-4 mb-5 space-y-2 text-sm">
              <div className="text-gray-400 text-xs uppercase tracking-wider font-semibold mb-3">Fare Breakdown</div>
              <FareRow label="Duration" value={exitData.durationFormatted} />
              <FareRow label="Base Fare (3 hrs)" value="₹50.00" />
              {exitData.overtimeHours > 0 && (
                <FareRow
                  label={`Overtime (${exitData.overtimeHours}hr × ₹100)`}
                  value={`₹${exitData.finalAmount - 50}.00`}
                  warn
                />
              )}
              <div className="border-t border-white/10 pt-2 mt-2">
                <div className="flex justify-between items-center">
                  <span className="text-white font-bold text-base">Total Due</span>
                  <span className="text-blue-400 font-extrabold text-2xl">₹{exitData.finalAmount}</span>
                </div>
              </div>
            </div>

            {/* UPI QR */}
            {exitData.upiQRBase64 && (
              <div className="flex flex-col items-center mb-4">
                <div className="bg-white rounded-2xl p-3 shadow-xl">
                  <img src={exitData.upiQRBase64} alt="UPI QR" className="w-52 h-52" />
                </div>
                <p className="text-gray-400 text-xs mt-2 text-center">
                  Scan with <strong className="text-white">PhonePe / GPay / Paytm</strong><br/>
                  Pay to: <span className="text-blue-400 font-mono">{exitData.upiId}</span>
                </p>
              </div>
            )}

            <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3 mb-4 text-xs text-yellow-300 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Gate will open only after the security guard confirms your payment.</strong><br/>
                Show this screen to the guard and wait for confirmation.
              </span>
            </div>

            <button onClick={() => setShowExitModal(false)}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition">
              I've Paid — Waiting for Gate
            </button>
          </motion.div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, color, label, value, sub }) {
  const colors = {
    blue:   'bg-blue-500/10 text-blue-400',
    emerald:'bg-emerald-500/10 text-emerald-400',
    purple: 'bg-purple-500/10 text-purple-400',
    yellow: 'bg-yellow-500/10 text-yellow-400',
  };
  return (
    <motion.div whileHover={{ scale: 1.02, rotateX: 2 }} style={{ transformStyle: 'preserve-3d' }}
      className="bg-gray-800/50 backdrop-blur border border-white/10 rounded-xl p-5 flex items-center gap-4">
      <div className={`p-3 rounded-lg ${colors[color]}`}><Icon className="h-5 w-5" /></div>
      <div className="min-w-0">
        <p className="text-gray-400 text-xs font-medium uppercase tracking-wide">{label}</p>
        <p className="text-white font-semibold truncate">{value}</p>
        {sub && <p className="text-gray-400 text-xs truncate">{sub}</p>}
      </div>
    </motion.div>
  );
}

function Row({ label, value, highlight }) {
  return (
    <div className="flex justify-between">
      <span className="text-gray-400">{label}</span>
      <span className={`font-semibold ${highlight ? 'text-blue-400 text-base' : 'text-white'}`}>{value}</span>
    </div>
  );
}

function FareRow({ label, value, warn }) {
  return (
    <div className="flex justify-between items-center">
      <span className={warn ? 'text-orange-400' : 'text-gray-400'}>{label}</span>
      <span className={`font-semibold ${warn ? 'text-orange-300' : 'text-white'}`}>{value}</span>
    </div>
  );
}
