import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { io } from 'socket.io-client';
import {
  ShieldCheck, Users, Car, LogOut, CheckCircle,
  DollarSign, AlertTriangle, Search, RefreshCw,
  Clock, MapPin, FileText
} from 'lucide-react';

const socket = io('http://localhost:5000', { autoConnect: false });

export default function AdminDashboard() {
  const { user, token, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState('bookings');
  const [users, setUsers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [toast, setToast] = useState({ msg: '', type: 'success' });
  const [expandedId, setExpandedId] = useState(null);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast({ msg: '', type: 'success' }), 4000);
  };

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [uRes, bRes] = await Promise.all([
        fetch('http://localhost:5000/api/bookings/admin/users', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('http://localhost:5000/api/bookings/admin/all',   { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (uRes.ok) setUsers(await uRes.json());
      if (bRes.ok) setBookings(await bRes.json());
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  useEffect(() => {
    fetchAll();
    socket.connect();
    socket.on('session_ended', () => fetchAll());
    socket.on('slot_updated', () => fetchAll());
    return () => { socket.off('session_ended'); socket.off('slot_updated'); socket.disconnect(); };
  }, []);

  // ── Mark Payment Paid & Open Gate ──────────────────────────────────────────
  const handleMarkPaid = async (bookingId) => {
    setProcessingId(bookingId);
    try {
      const res = await fetch(`http://localhost:5000/api/bookings/${bookingId}/pay`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        showToast('✅ Payment confirmed! Gate opened. Invoice sent to user & admin.');
        fetchAll();
      } else {
        showToast(`❌ ${data.message}`, 'error');
      }
    } catch { showToast('❌ Server error', 'error'); }
    finally { setProcessingId(null); }
  };

  // ── Manually Edit Payment Status ────────────────────────────────────────────
  const handleEditStatus = async (bookingId, newStatus) => {
    try {
      const res = await fetch(`http://localhost:5000/api/bookings/${bookingId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ paymentStatus: newStatus }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`Status updated to ${newStatus}`);
        setBookings(prev => prev.map(b => b._id === bookingId ? { ...b, paymentStatus: newStatus } : b));
      } else {
        showToast(`❌ ${data.message}`, 'error');
      }
    } catch { showToast('❌ Failed to update status', 'error'); }
  };

  const formatDate = (d) => d ? new Date(d).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true
  }) : '—';

  const formatDur = (b) => {
    const end = b.exitTime || b.endTime;
    if (!end) return '—';
    const ms = new Date(end) - new Date(b.startTime);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return `${h}h ${m}m`;
  };

  const filtered = (list) => list.filter(item => {
    const haystack = JSON.stringify(item).toLowerCase();
    return haystack.includes(search.toLowerCase());
  });

  const stats = {
    totalUsers:      users.length,
    verifiedUsers:   users.filter(u => u.isVerified).length,
    activeBookings:  bookings.filter(b => b.status === 'Active').length,
    pendingPayments: bookings.filter(b => b.paymentStatus === 'Pending' && b.status === 'Completed').length,
    totalRevenue:    bookings.filter(b => b.paymentStatus === 'Paid').reduce((s, b) => s + (b.finalAmount || 0), 0),
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-950 via-slate-900 to-blue-950 text-white">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-gray-950/90 backdrop-blur border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-7 w-7 text-red-400" />
            <span className="text-lg font-bold">SmartPark <span className="text-red-400">Admin</span></span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-gray-400 text-sm hidden sm:block">
              Logged in as <span className="text-red-400 font-semibold">{user?.fullName}</span>
            </span>
            <button onClick={fetchAll} title="Refresh" className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-400 transition">
              <RefreshCw className="h-4 w-4" />
            </button>
            <button onClick={() => { logout(); navigate('/login'); }}
              className="flex items-center gap-1.5 text-sm text-red-400 px-3 py-1.5 rounded-lg hover:bg-red-500/10 border border-red-500/20 transition">
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      <AnimatePresence>
        {toast.msg && (
          <motion.div initial={{ y: -50, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -50, opacity: 0 }}
            className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-2xl text-sm font-semibold border ${
              toast.type === 'error'
                ? 'bg-red-900/80 border-red-500/40 text-red-200'
                : 'bg-emerald-900/80 border-emerald-500/40 text-emerald-200'
            }`}>
            {toast.msg}
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* 3D Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
          {[
            { label: 'Total Users',       value: stats.totalUsers,        color: '#3b82f6', icon: Users },
            { label: 'Verified',          value: stats.verifiedUsers,     color: '#10b981', icon: CheckCircle },
            { label: 'Active Bookings',   value: stats.activeBookings,    color: '#a855f7', icon: MapPin },
            { label: 'Pending Payment',   value: stats.pendingPayments,   color: '#f59e0b', icon: AlertTriangle },
            { label: 'Total Revenue',     value: `₹${stats.totalRevenue}`, color: '#22c55e', icon: DollarSign },
          ].map(s => {
            const Icon = s.icon;
            return (
              <motion.div key={s.label}
                whileHover={{ scale: 1.05, rotateX: 4, rotateY: -3, z: 20 }}
                style={{ transformStyle: 'preserve-3d', perspective: 800 }}
                className="bg-gray-800/60 backdrop-blur border border-white/10 rounded-xl p-4 flex flex-col gap-2 cursor-default"
              >
                <div className="flex items-center justify-between">
                  <Icon className="h-5 w-5" style={{ color: s.color }} />
                  <div className="w-2 h-2 rounded-full animate-pulse" style={{ background: s.color }} />
                </div>
                <div className="text-2xl font-extrabold text-white">{loading ? '—' : s.value}</div>
                <div className="text-xs text-gray-400 font-medium">{s.label}</div>
              </motion.div>
            );
          })}
        </div>

        {/* Pending payments banner */}
        {stats.pendingPayments > 0 && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
            className="mb-6 bg-yellow-500/10 border border-yellow-500/30 rounded-xl px-5 py-3 flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-yellow-400 flex-shrink-0" />
            <p className="text-yellow-300 text-sm font-medium">
              <strong>{stats.pendingPayments}</strong> booking{stats.pendingPayments > 1 ? 's' : ''} waiting for payment confirmation. 
              Check the Bookings tab to confirm payments and open the exit gate.
            </p>
          </motion.div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-5">
          {[
            { id: 'bookings', label: '📋 Bookings & Payments' },
            { id: 'users',    label: '👥 Registered Users' },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${tab === t.id ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/30' : 'bg-white/5 text-gray-400 hover:text-white'}`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative mb-5">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder={`Search ${tab}...`}
            className="w-full bg-white/5 border border-white/10 text-white placeholder-gray-500 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-blue-500 transition" />
        </div>

        {/* ── BOOKINGS TAB ── */}
        {tab === 'bookings' && (
          <div className="space-y-3">
            {filtered(bookings).length === 0 && (
              <div className="text-center py-16 text-gray-500">No bookings found</div>
            )}
            {filtered(bookings).map(b => {
              const isPending  = b.paymentStatus === 'Pending'  && b.status === 'Completed';
              const isPaid     = b.paymentStatus === 'Paid';
              const isActive   = b.status === 'Active';

              return (
                <motion.div key={b._id} layout
                  className={`bg-gray-800/50 border rounded-2xl overflow-hidden transition-all ${
                    isPending ? 'border-yellow-500/40 shadow-yellow-900/10 shadow-lg' :
                    isPaid    ? 'border-emerald-500/20' :
                    isActive  ? 'border-blue-500/30' : 'border-white/10'
                  }`}
                >
                  {/* Card header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    {/* User + slot info */}
                    <div className="flex items-center gap-4 min-w-0">
                      <div className={`w-2 h-12 rounded-full flex-shrink-0 ${
                        isPending ? 'bg-yellow-400' : isPaid ? 'bg-emerald-400' : isActive ? 'bg-blue-400' : 'bg-gray-600'
                      }`} />
                      <div className="min-w-0">
                        <div className="font-bold text-white text-sm">{b.user?.fullName || '—'}</div>
                        <div className="text-gray-400 text-xs">{b.user?.email || '—'}</div>
                        <div className="text-gray-400 text-xs font-mono">{b.user?.vehicleNumber || '—'} · {b.user?.vehicleType || '—'}</div>
                      </div>
                    </div>

                    {/* Slot badge */}
                    <div className="text-center">
                      <div className="text-xs text-gray-400 mb-0.5">Slot</div>
                      <div className="font-bold text-white text-lg">{b.slot ? `${b.slot.zone}${b.slot.number}` : '—'}</div>
                    </div>

                    {/* Timing */}
                    <div className="text-xs text-gray-300 space-y-0.5">
                      <div className="flex items-center gap-1"><Clock className="h-3 w-3 text-gray-500" /> Entry: {formatDate(b.startTime)}</div>
                      <div className="flex items-center gap-1"><Clock className="h-3 w-3 text-gray-500" /> Exit: {formatDate(b.exitTime)}</div>
                      <div className="text-gray-400">Duration: <span className="text-white font-medium">{formatDur(b)}</span></div>
                    </div>

                    {/* Fare */}
                    <div className="text-center">
                      <div className="text-xs text-gray-400 mb-0.5">Amount</div>
                      <div className="font-extrabold text-white text-xl">₹{b.finalAmount || b.baseAmount || 50}</div>
                      {b.overtimeHours > 0 && (
                        <div className="text-xs text-orange-400">+{b.overtimeHours}hr overtime</div>
                      )}
                    </div>

                    {/* Payment status + dropdown */}
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex items-center gap-2">
                        <StatusPill status={b.paymentStatus} />
                        {/* Admin can edit status */}
                        <select
                          value={b.paymentStatus}
                          onChange={(e) => handleEditStatus(b._id, e.target.value)}
                          className="text-xs bg-gray-700 border border-white/10 text-white rounded-lg px-2 py-1 focus:outline-none focus:border-blue-500 cursor-pointer"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Paid">Paid</option>
                          <option value="Failed">Failed</option>
                        </select>
                      </div>
                      <div className="flex gap-1">
                        <StatusBadge status={b.status} />
                        {b.idVerified && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400">ID ✓</span>}
                        {b.vehicleVerified && <span className="text-xs px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-400">Plate ✓</span>}
                      </div>
                    </div>

                    {/* Action button */}
                    <div>
                      {isPending ? (
                        <button onClick={() => handleMarkPaid(b._id)} disabled={processingId === b._id}
                          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-bold transition shadow-lg shadow-emerald-900/30 whitespace-nowrap flex items-center gap-2">
                          {processingId === b._id ? (
                            <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span> Processing...</>
                          ) : (
                            <><DollarSign className="h-4 w-4" /> Confirm Paid<br /><span className="text-xs font-normal">Open Gate + Send Invoice</span></>
                          )}
                        </button>
                      ) : isPaid ? (
                        <div className="px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm font-semibold text-center">
                          <CheckCircle className="h-4 w-4 mx-auto mb-0.5" />
                          Gate Opened
                          {b.invoiceSent && <div className="text-xs text-emerald-600 mt-0.5">Invoice sent</div>}
                        </div>
                      ) : isActive ? (
                        <div className="px-4 py-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 text-sm text-center">
                          <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse mx-auto mb-1"></div>
                          Currently Parked
                        </div>
                      ) : (
                        <div className="text-gray-500 text-sm text-center px-4">—</div>
                      )}
                    </div>
                  </div>

                  {/* Expandable AI details */}
                  <div
                    onClick={() => setExpandedId(expandedId === b._id ? null : b._id)}
                    className="px-5 py-2 bg-white/2 border-t border-white/5 cursor-pointer flex items-center justify-between text-xs text-gray-500 hover:text-gray-300 transition"
                  >
                    <span>
                      ID: <span className="text-gray-400 font-mono">{b._id?.slice(-10).toUpperCase()}</span>
                      {b.idProofType && <span className="ml-3 text-blue-400">· {b.idProofType}</span>}
                      {b.idNameExtracted && <span className="ml-2 text-gray-400">· {b.idNameExtracted}</span>}
                      {b.plateExtracted && <span className="ml-3 text-purple-400">· Plate: {b.plateExtracted}</span>}
                    </span>
                    <span>{expandedId === b._id ? '▲ Hide' : '▼ Details'}</span>
                  </div>

                  {/* Expanded AI verification details */}
                  <AnimatePresence>
                    {expandedId === b._id && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden">
                        <div className="px-5 py-4 bg-black/20 border-t border-white/5 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                          <Detail label="Booking ID" value={b._id?.slice(-12).toUpperCase()} />
                          <Detail label="ID Proof Type" value={b.idProofType || '—'} />
                          <Detail label="Name on ID" value={b.idNameExtracted || '—'} />
                          <Detail label="ID Verified" value={b.idVerified ? '✅ Yes' : '❌ No'} />
                          <Detail label="Number Plate" value={b.plateExtracted || '—'} />
                          <Detail label="Vehicle Verified" value={b.vehicleVerified ? '✅ Yes' : '❌ No'} />
                          <Detail label="Base Fare" value="₹50" />
                          <Detail label="Overtime" value={b.overtimeHours > 0 ? `${b.overtimeHours}hr × ₹100 = ₹${b.overtimeCharge}` : '₹0'} />
                          <Detail label="Total Paid" value={`₹${b.finalAmount || 50}`} />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* ── USERS TAB ── */}
        {tab === 'users' && (
          <div className="bg-gray-800/40 border border-white/10 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[700px]">
                <thead>
                  <tr className="text-gray-400 text-xs uppercase tracking-wider border-b border-white/10 bg-gray-800/60">
                    {['Name', 'Email', 'Phone', 'Vehicle', 'Type', 'Role', 'Email Verified', 'Joined'].map(h => (
                      <th key={h} className="px-4 py-3 text-left font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filtered(users).map(u => (
                    <motion.tr key={u._id} whileHover={{ backgroundColor: 'rgba(255,255,255,0.02)' }} className="transition">
                      <td className="px-4 py-3 font-semibold text-white">{u.fullName}</td>
                      <td className="px-4 py-3 text-gray-300 text-xs">{u.email}</td>
                      <td className="px-4 py-3 text-gray-300">{u.phoneNumber}</td>
                      <td className="px-4 py-3 text-gray-300 font-mono text-xs">{u.vehicleNumber}</td>
                      <td className="px-4 py-3 text-gray-300">{u.vehicleType}</td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${u.role === 'Admin' ? 'bg-red-500/20 text-red-400' : 'bg-blue-500/20 text-blue-400'}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {u.isVerified
                          ? <span className="text-emerald-400 text-xs flex items-center gap-1"><CheckCircle className="h-3 w-3" /> Verified</span>
                          : <span className="text-yellow-400 text-xs">⏳ Pending</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-400 text-xs">{new Date(u.createdAt).toLocaleDateString('en-IN')}</td>
                    </motion.tr>
                  ))}
                  {filtered(users).length === 0 && (
                    <tr><td colSpan={8} className="text-center py-12 text-gray-500">No users found</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function StatusPill({ status }) {
  const s = {
    Paid:    'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    Pending: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
    Failed:  'bg-red-500/20 text-red-400 border-red-500/30',
  };
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${s[status] || 'bg-gray-500/20 text-gray-400 border-gray-500/30'}`}>
      {status}
    </span>
  );
}

function StatusBadge({ status }) {
  const s = {
    Active:    'bg-blue-500/20 text-blue-400',
    Completed: 'bg-gray-500/20 text-gray-400',
    Cancelled: 'bg-red-500/20 text-red-400',
  };
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${s[status] || 'bg-gray-500/20 text-gray-400'}`}>{status}</span>;
}

function Detail({ label, value }) {
  return (
    <div>
      <div className="text-gray-500 mb-0.5">{label}</div>
      <div className="text-gray-200 font-medium">{value}</div>
    </div>
  );
}
