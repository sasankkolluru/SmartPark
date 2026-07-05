import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import { ZoomIn, ZoomOut, Maximize2, Navigation } from 'lucide-react';
import BookingModal from './BookingModal';

const socket = io('http://localhost:5000', { autoConnect: false });

const STATUS = {
  Available: { fill: '#10b981', stroke: '#059669', label: 'Available' },
  Reserved:  { fill: '#f59e0b', stroke: '#d97706', label: 'Reserved'  },
  Occupied:  { fill: '#ef4444', stroke: '#dc2626', label: 'Occupied'  },
  Offline:   { fill: '#4b5563', stroke: '#374151', label: 'Offline'   },
};

// Precompute slot positions on the SVG canvas
// Layout: 4 zones arranged in a large parking lot
// Zone A - Top Left (horizontal rows)
// Zone B - Top Right (horizontal rows)
// Zone C - Bottom Left (horizontal rows)
// Zone D - Bottom Right (horizontal rows)

const SLOT_W = 28;
const SLOT_H = 52;
const GAP = 4;

function buildZoneSlots(zone, startX, startY, cols, rows) {
  const slots = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const num = r * cols + c + 1;
      if (num > 50) break;
      slots.push({
        id: `${zone}${num}`,
        zone,
        number: num,
        x: startX + c * (SLOT_W + GAP),
        y: startY + r * (SLOT_H + GAP),
      });
    }
  }
  return slots;
}

// Layout: 10 cols × 5 rows = 50 slots per zone
const ZONE_CONFIGS = {
  A: buildZoneSlots('A', 60,  80,  10, 5),
  B: buildZoneSlots('B', 420, 80,  10, 5),
  C: buildZoneSlots('C', 60,  420, 10, 5),
  D: buildZoneSlots('D', 420, 420, 10, 5),
};

const ALL_LAYOUT_SLOTS = Object.values(ZONE_CONFIGS).flat();

export default function ParkingMapSVG({ onBookingSuccess }) {
  const { user, token } = useAuth();
  const [liveSlots, setLiveSlots] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [showBooking, setShowBooking] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [tooltip, setTooltip] = useState(null);
  const svgRef = useRef(null);

  const fetchSlots = useCallback(async () => {
    try {
      const res = await fetch('http://localhost:5000/api/parking/');
      const data = await res.json();
      const map = {};
      data.forEach(s => { map[`${s.zone}${s.number}`] = s; });
      setLiveSlots(map);
    } catch { /* server may not be ready */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    fetchSlots();
    socket.connect();
    socket.on('slot_updated', (updated) => {
      setLiveSlots(prev => {
        const key = Object.keys(prev).find(k => prev[k]._id === updated._id);
        if (!key) return prev;
        return { ...prev, [key]: { ...prev[key], status: updated.status } };
      });
    });
    return () => { socket.off('slot_updated'); socket.disconnect(); };
  }, [fetchSlots]);

  const counts = Object.values(liveSlots).reduce((acc, s) => {
    acc[s.status] = (acc[s.status] || 0) + 1;
    return acc;
  }, {});

  const getSlotData = (id) => liveSlots[id];
  const getStatus  = (id) => liveSlots[id]?.status || 'Offline';

  const handleSlotClick = (layoutSlot) => {
    const live = getSlotData(layoutSlot.id);
    if (!live || live.status !== 'Available') return;
    setSelectedSlot(live);
    setShowBooking(true);
  };

  const handleBookingSuccess = (slot) => {
    setLiveSlots(prev => {
      const key = `${slot.zone}${slot.number}`;
      return { ...prev, [key]: { ...prev[key], status: 'Occupied' } };
    });
    if (onBookingSuccess) onBookingSuccess();
  };

  // Pan & zoom handlers
  const handleWheel = (e) => {
    e.preventDefault();
    setZoom(z => Math.min(3, Math.max(0.4, z - e.deltaY * 0.001)));
  };
  const handleMouseDown = (e) => {
    if (e.target.closest('.slot')) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };
  const handleMouseMove = (e) => {
    if (!isDragging) return;
    setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
  };
  const handleMouseUp = () => setIsDragging(false);

  const resetView = () => { setZoom(1); setPan({ x: 0, y: 0 }); };

  return (
    <div className="bg-gray-900 rounded-2xl border border-white/10 overflow-hidden shadow-2xl mt-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-gray-800/60 border-b border-white/10">
        <div>
          <h2 className="text-white font-bold text-lg flex items-center gap-2">
            <Navigation className="h-5 w-5 text-blue-400" />
            Live Parking Facility Map
          </h2>
          <p className="text-gray-400 text-xs mt-0.5">Top-down aerial view · Scroll to zoom · Drag to pan · Click green slots to book</p>
        </div>

        {/* Live Stats */}
        <div className="flex flex-wrap gap-2">
          {Object.entries(STATUS).map(([s, cfg]) => (
            <span key={s} className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-gray-700/60 text-gray-300">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: cfg.fill }}></span>
              {s}: <strong>{counts[s] || 0}</strong>
            </span>
          ))}
        </div>

        {/* Zoom controls */}
        <div className="flex items-center gap-1">
          <button onClick={() => setZoom(z => Math.min(3, z + 0.2))} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 transition">
            <ZoomIn className="h-4 w-4" />
          </button>
          <button onClick={() => setZoom(z => Math.max(0.4, z - 0.2))} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 transition">
            <ZoomOut className="h-4 w-4" />
          </button>
          <button onClick={resetView} className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 transition" title="Reset view">
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div
        className="relative overflow-hidden select-none"
        style={{ height: '620px', background: 'linear-gradient(135deg, #1a2035 0%, #0f172a 100%)', cursor: isDragging ? 'grabbing' : 'grab' }}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="flex flex-col items-center gap-3">
              <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
              <p className="text-gray-400 text-sm">Loading live parking data...</p>
            </div>
          </div>
        )}

        <svg
          ref={svgRef}
          viewBox="0 0 800 750"
          style={{
            width: '100%', height: '100%',
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.1s ease',
          }}
        >
          {/* ── Road / Ground ── */}
          <rect x="0" y="0" width="800" height="750" fill="#1e293b" />

          {/* Main road - horizontal center */}
          <rect x="0" y="340" width="800" height="70" fill="#334155" />
          {/* Main road - vertical center */}
          <rect x="370" y="0" width="60" height="750" fill="#334155" />

          {/* Road lane markings - horizontal */}
          {[354, 358, 362, 366, 370, 374, 378, 382, 386, 390, 394, 398, 402].map((x, i) => (
            i % 3 === 0 && <rect key={`lh${i}`} x={x} y="340" width="1" height="70" fill="#475569" opacity="0.4" />
          ))}
          {/* Dashed center line horizontal */}
          {Array.from({ length: 18 }).map((_, i) => (
            <rect key={`dh${i}`} x={i * 44} y="374" width="28" height="3" fill="#fbbf24" opacity="0.7" rx="1" />
          ))}
          {/* Dashed center line vertical */}
          {Array.from({ length: 17 }).map((_, i) => (
            <rect key={`dv${i}`} x="398" y={i * 44} width="3" height="28" fill="#fbbf24" opacity="0.7" rx="1" />
          ))}

          {/* ── Zone backgrounds ── */}
          {[
            { zone: 'A', x: 40,  y: 40,  w: 340, h: 280 },
            { zone: 'B', x: 420, y: 40,  w: 340, h: 280 },
            { zone: 'C', x: 40,  y: 430, w: 340, h: 280 },
            { zone: 'D', x: 420, y: 430, w: 340, h: 280 },
          ].map(z => (
            <g key={z.zone}>
              <rect x={z.x} y={z.y} width={z.w} height={z.h} rx="8" fill="#0f172a" stroke="#1e3a5f" strokeWidth="2" />
              {/* Zone label */}
              <text x={z.x + z.w / 2} y={z.y + 22} textAnchor="middle" fill="#3b82f6" fontSize="14" fontWeight="bold" fontFamily="monospace" opacity="0.9">
                ZONE {z.zone}
              </text>
              {/* Driving lane inside zone */}
              <rect x={z.x + 5} y={z.y + 28} width={z.w - 10} height="8" fill="#1e293b" rx="2" />
            </g>
          ))}

          {/* ── Entry / Exit Gates ── */}
          {/* Top entries */}
          <Gate x={150} y={0}  label="ENTRY A" color="#10b981" dir="top" />
          <Gate x={510} y={0}  label="ENTRY B" color="#10b981" dir="top" />
          {/* Bottom exits */}
          <Gate x={150} y={720} label="EXIT C"  color="#ef4444" dir="bottom" />
          <Gate x={510} y={720} label="EXIT D"  color="#ef4444" dir="bottom" />
          {/* Side gates */}
          <Gate x={0}   y={390} label="GATE 1"  color="#3b82f6" dir="left"  />
          <Gate x={770} y={390} label="GATE 2"  color="#3b82f6" dir="right" />

          {/* ── Parking Slots ── */}
          {ALL_LAYOUT_SLOTS.map(ls => {
            const status = getStatus(ls.id);
            const cfg = STATUS[status] || STATUS.Offline;
            const isAvail = status === 'Available';
            const live = liveSlots[ls.id];

            return (
              <g
                key={ls.id}
                className="slot"
                style={{ cursor: isAvail ? 'pointer' : 'not-allowed' }}
                onClick={() => handleSlotClick(ls)}
                onMouseEnter={(e) => setTooltip({ id: ls.id, status, x: e.clientX, y: e.clientY })}
                onMouseLeave={() => setTooltip(null)}
              >
                {/* Slot bay */}
                <rect
                  x={ls.x} y={ls.y + 30}
                  width={SLOT_W} height={SLOT_H}
                  rx="3"
                  fill={cfg.fill}
                  stroke={cfg.stroke}
                  strokeWidth={selectedSlot?._id === live?._id ? 2.5 : 1}
                  opacity={status === 'Offline' ? 0.4 : 0.85}
                />
                {/* Car silhouette for occupied */}
                {(status === 'Occupied' || status === 'Reserved') && (
                  <CarIcon x={ls.x + 2} y={ls.y + 35} />
                )}
                {/* Slot number */}
                <text
                  x={ls.x + SLOT_W / 2}
                  y={ls.y + 90}
                  textAnchor="middle"
                  fill="white"
                  fontSize="7"
                  fontFamily="monospace"
                  fontWeight="bold"
                  opacity="0.9"
                >
                  {ls.id}
                </text>
                {/* Available pulse indicator */}
                {isAvail && (
                  <circle cx={ls.x + SLOT_W - 5} cy={ls.y + 35} r="3" fill="#10b981">
                    <animate attributeName="opacity" values="1;0.3;1" dur="2s" repeatCount="indefinite" />
                  </circle>
                )}
              </g>
            );
          })}

          {/* ── Facility Labels ── */}
          <BuildingIcon x={350} y={350} label="SECURITY" />
          <text x="400" y="378" textAnchor="middle" fill="#94a3b8" fontSize="8" fontFamily="monospace">BOOTH</text>

          {/* Compass */}
          <g transform="translate(760, 50)">
            <circle cx="0" cy="0" r="18" fill="#1e293b" stroke="#334155" strokeWidth="1.5" />
            <text x="0" y="-6"  textAnchor="middle" fill="#f87171" fontSize="8" fontWeight="bold">N</text>
            <text x="0" y="12" textAnchor="middle" fill="#94a3b8" fontSize="7">S</text>
            <text x="-12" y="3" textAnchor="middle" fill="#94a3b8" fontSize="7">W</text>
            <text x="12"  y="3" textAnchor="middle" fill="#94a3b8" fontSize="7">E</text>
            <polygon points="0,-14 -3,-4 0,-6 3,-4" fill="#f87171" />
          </g>

          {/* Scale bar */}
          <g transform="translate(50, 720)">
            <rect x="0" y="0" width="60" height="4" fill="#475569" rx="2" />
            <rect x="0" y="0" width="30" height="4" fill="#94a3b8" rx="2" />
            <text x="0"  y="-3" fill="#64748b" fontSize="7">0</text>
            <text x="55" y="-3" fill="#64748b" fontSize="7">50m</text>
          </g>
        </svg>

        {/* Tooltip */}
        {tooltip && (
          <div
            className="fixed z-50 pointer-events-none px-3 py-2 rounded-lg bg-gray-900 border border-white/10 shadow-xl text-xs text-white"
            style={{ left: tooltip.x + 12, top: tooltip.y - 10 }}
          >
            <span className="font-bold">{tooltip.id}</span>
            <span className="ml-2" style={{ color: STATUS[tooltip.status]?.fill || '#fff' }}>
              ● {tooltip.status}
            </span>
            {tooltip.status === 'Available' && <span className="ml-1 text-emerald-400">— Click to Book</span>}
          </div>
        )}
      </div>

      {/* Booking Modal — Multi-Step with AI Verification */}
      {showBooking && selectedSlot && (
        <BookingModal
          slot={selectedSlot}
          onClose={() => { setShowBooking(false); setSelectedSlot(null); }}
          onSuccess={(slot) => { setShowBooking(false); setSelectedSlot(null); handleBookingSuccess(slot); }}
        />
      )}
    </div>
  );
}

// Car silhouette SVG
function CarIcon({ x, y }) {
  return (
    <g transform={`translate(${x}, ${y})`} opacity="0.9">
      <rect x="2" y="8"  width="22" height="28" rx="3" fill="#1f2937" />
      <rect x="5" y="4"  width="16" height="14" rx="2" fill="#374151" />
      <rect x="4" y="10" width="8"  height="8"  rx="1" fill="#93c5fd" opacity="0.6" />
      <rect x="14" y="10" width="8" height="8"  rx="1" fill="#93c5fd" opacity="0.6" />
      <circle cx="6"  cy="38" r="3" fill="#111827" stroke="#374151" strokeWidth="1" />
      <circle cx="20" cy="38" r="3" fill="#111827" stroke="#374151" strokeWidth="1" />
    </g>
  );
}

// Gate marker
function Gate({ x, y, label, color, dir }) {
  const rots = { top: 0, bottom: 180, left: 90, right: -90 };
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-25" y="-8" width="50" height="16" rx="4" fill={color} opacity="0.9" />
      <text textAnchor="middle" y="4" fill="white" fontSize="6" fontWeight="bold" fontFamily="monospace">{label}</text>
    </g>
  );
}

// Security booth
function BuildingIcon({ x, y, label }) {
  return (
    <g>
      <rect x={x - 20} y={y - 20} width="40" height="35" rx="4" fill="#1e293b" stroke="#334155" strokeWidth="1.5" />
      <rect x={x - 8}  y={y - 8}  width="16" height="12" rx="2" fill="#0ea5e9" opacity="0.6" />
      <text x={x} y={y + 24} textAnchor="middle" fill="#64748b" fontSize="7" fontFamily="monospace">{label}</text>
    </g>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between">
      <span className="text-gray-400">{label}</span>
      <span className="text-white font-medium">{value}</span>
    </div>
  );
}
