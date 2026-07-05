import { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import {
  Upload, CheckCircle, XCircle, Loader, Car, CreditCard,
  Shield, Camera, ChevronRight, AlertTriangle, RefreshCw, Info
} from 'lucide-react';

const STEPS = [
  { id: 'confirm', label: 'Confirm',  icon: Car },
  { id: 'id',      label: 'ID Proof', icon: Shield },
  { id: 'vehicle', label: 'Vehicle',  icon: Camera },
  { id: 'pay',     label: 'Book',     icon: CreditCard },
];

export default function BookingModal({ slot, onClose, onSuccess }) {
  const { user, token } = useAuth();
  const [step, setStep]         = useState(0);
  const [booking, setBooking]   = useState(false);
  const [error, setError]       = useState('');

  /* ID state */
  const [idType, setIdType]         = useState('Any');
  const [idImage, setIdImage]       = useState(null);
  const [idBase64, setIdBase64]     = useState('');
  const [idMime, setIdMime]         = useState('');
  const [idVerifying, setIdVerifying] = useState(false);
  const [idResult, setIdResult]     = useState(null);
  const idInputRef = useRef();

  /* Vehicle state */
  const [vehicleImage, setVehicleImage]     = useState(null);
  const [vehicleBase64, setVehicleBase64]   = useState('');
  const [vehicleMime, setVehicleMime]       = useState('');
  const [vehicleVerifying, setVehicleVerifying] = useState(false);
  const [vehicleResult, setVehicleResult]   = useState(null);
  const vehicleInputRef = useRef();

  /* Booking result */
  const [bookingResult, setBookingResult] = useState(null);

  const toBase64 = (file) => new Promise(resolve => {
    const r = new FileReader();
    r.onload = e => resolve(e.target.result.split(',')[1]);
    r.readAsDataURL(file);
  });

  /* ── Upload handlers ── */
  const handleIdUpload = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setIdImage(URL.createObjectURL(file));
    setIdBase64(await toBase64(file));
    setIdMime(file.type);
    setIdResult(null); setError('');
  };

  const handleVehicleUpload = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    setVehicleImage(URL.createObjectURL(file));
    setVehicleBase64(await toBase64(file));
    setVehicleMime(file.type);
    setVehicleResult(null); setError('');
  };

  /* ── AI Verify ID ── */
  const verifyId = async () => {
    if (!idBase64) return setError('Please upload your ID proof first.');
    setIdVerifying(true); setError('');
    try {
      const res  = await fetch('http://localhost:5000/api/ai/verify-id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ imageBase64: idBase64, mimeType: idMime, registeredName: user.fullName, idType }),
      });
      const data = await res.json();
      setIdResult(data);
      if (!data.verified) setError(data.message || 'Verification failed');
    } catch {
      setIdResult({ verified: false, message: 'Cannot reach AI server.', aiError: true });
      setError('Cannot reach verification server. You may proceed anyway.');
    }
    setIdVerifying(false);
  };

  /* ── AI Verify Plate ── */
  const verifyVehicle = async () => {
    if (!vehicleBase64) return setError('Please upload your vehicle photo first.');
    setVehicleVerifying(true); setError('');
    try {
      const res  = await fetch('http://localhost:5000/api/ai/verify-plate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ imageBase64: vehicleBase64, mimeType: vehicleMime, registeredVehicleNumber: user.vehicleNumber }),
      });
      const data = await res.json();
      setVehicleResult(data);
      if (!data.verified) setError(data.message || 'Verification failed');
    } catch {
      setVehicleResult({ verified: false, message: 'Cannot reach AI server.', aiError: true });
      setError('Cannot reach verification server. You may proceed anyway.');
    }
    setVehicleVerifying(false);
  };

  /* ── Proceed anyway (when AI errors out) ── */
  const proceedIdAnyway = () => {
    setIdResult({ verified: true, message: 'Manually approved (AI unavailable)', result: { documentType: idType, nameOnDocument: user.fullName, confidence: 'Manual' } });
    setError('');
  };
  const proceedVehicleAnyway = () => {
    setVehicleResult({ verified: true, message: 'Manually approved (AI unavailable)', result: { plateNumber: user.vehicleNumber, confidence: 'Manual' } });
    setError('');
  };

  /* ── Book ── */
  const handleBook = async () => {
    setBooking(true); setError('');
    try {
      const res  = await fetch('http://localhost:5000/api/bookings/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          slotId: slot._id, userId: user.id, amount: 50,
          idProofType:      idResult?.result?.documentType  || idType,
          idNameExtracted:  idResult?.result?.nameOnDocument || '',
          idVerified:       idResult?.verified || false,
          vehiclePhoto:     vehicleBase64,
          plateExtracted:   vehicleResult?.result?.plateNumber || '',
          vehicleVerified:  vehicleResult?.verified || false,
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.message || 'Booking failed');
      else { setBookingResult(data); onSuccess(slot); }
    } catch { setError('Cannot connect to server.'); }
    setBooking(false);
  };

  /* ── Derived: can go next? ── */
  const canNextFromId      = idResult?.verified;
  const canNextFromVehicle = vehicleResult?.verified;

  /* ── Restart individual step ── */
  const resetId = () => { setIdImage(null); setIdBase64(''); setIdResult(null); setError(''); };
  const resetVehicle = () => { setVehicleImage(null); setVehicleBase64(''); setVehicleResult(null); setError(''); };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center px-4">
      <motion.div initial={{ scale: 0.9, y: 30 }} animate={{ scale: 1, y: 0 }}
        className="bg-gray-900 border border-white/10 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden">

        {/* Step bar */}
        {!bookingResult && (
          <div className="flex items-center bg-gray-800/80 px-4 py-3 gap-1">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              const done = i < step;
              const active = i === step;
              return (
                <div key={s.id} className="flex items-center gap-1 flex-1 min-w-0">
                  <div className={`flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-full transition-all truncate ${
                    active ? 'bg-blue-600 text-white' :
                    done   ? 'bg-emerald-600/20 text-emerald-400' :
                             'bg-white/5 text-gray-500'
                  }`}>
                    {done ? <CheckCircle className="h-3 w-3 flex-shrink-0" /> : <Icon className="h-3 w-3 flex-shrink-0" />}
                    <span className="truncate">{s.label}</span>
                  </div>
                  {i < STEPS.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-gray-600 flex-shrink-0" />}
                </div>
              );
            })}
          </div>
        )}

        <div className="p-6">
          <AnimatePresence mode="wait">

            {/* ═══ STEP 0 — Confirm ═══════════════════════════════════════════ */}
            {step === 0 && !bookingResult && (
              <motion.div key="confirm" initial={{ opacity:0, x:20 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-20 }}>
                <h3 className="text-lg font-bold text-white mb-4">Confirm Booking</h3>
                <div className="bg-white/5 rounded-xl p-4 space-y-2 text-sm mb-4">
                  <InfoRow label="Slot"    value={`Zone ${slot.zone} — Slot ${slot.zone}${slot.number}`} />
                  <InfoRow label="User"    value={user?.fullName} />
                  <InfoRow label="Vehicle" value={`${user?.vehicleType} · ${user?.vehicleNumber}`} />
                  <div className="border-t border-white/10 pt-2 mt-2">
                    <InfoRow label="Base Fare"  value="₹50 (first 3 hours)" highlight />
                    <InfoRow label="Overtime"   value="₹100/hr after 3 hrs" />
                  </div>
                </div>
                <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-3 mb-5 text-xs text-blue-300 flex gap-2">
                  <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
                  Next you'll upload your ID proof and vehicle photo for AI verification.
                </div>
                <div className="flex gap-3">
                  <button onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-white/10 text-gray-400 hover:text-white transition text-sm">Cancel</button>
                  <button onClick={() => setStep(1)} className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm transition">
                    Next: ID Proof →
                  </button>
                </div>
              </motion.div>
            )}

            {/* ═══ STEP 1 — ID Proof ══════════════════════════════════════════ */}
            {step === 1 && !bookingResult && (
              <motion.div key="id" initial={{ opacity:0, x:20 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-20 }}>
                <h3 className="text-lg font-bold text-white mb-1">Upload ID Proof</h3>
                <p className="text-gray-400 text-sm mb-4">
                  Registered name: <span className="text-white font-semibold">{user?.fullName}</span>
                </p>

                {/* Document type chooser */}
                <div className="mb-4">
                  <label className="text-gray-400 text-xs mb-1.5 block">Document Type</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {['Any', 'Aadhaar', 'PAN', 'Driving License'].map(t => (
                      <button key={t} onClick={() => { setIdType(t); resetId(); }}
                        className={`py-1.5 px-1 rounded-lg text-xs font-medium transition border ${
                          idType === t
                            ? 'bg-blue-600 border-blue-500 text-white'
                            : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                        }`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Upload zone */}
                <div onClick={() => idInputRef.current?.click()}
                  className="border-2 border-dashed border-white/20 hover:border-blue-500 rounded-xl p-3 text-center cursor-pointer transition mb-3 bg-white/2 min-h-[120px] flex items-center justify-center">
                  {idImage ? (
                    <div className="relative w-full">
                      <img src={idImage} alt="ID" className="max-h-36 mx-auto rounded-lg object-contain" />
                      <button onClick={(e) => { e.stopPropagation(); resetId(); }}
                        className="absolute top-1 right-1 bg-red-600/80 text-white rounded-full w-6 h-6 text-xs flex items-center justify-center">✕</button>
                    </div>
                  ) : (
                    <div>
                      <Upload className="h-8 w-8 text-gray-500 mx-auto mb-1.5" />
                      <p className="text-gray-400 text-sm">Click to upload {idType !== 'Any' ? idType : 'ID proof'}</p>
                      <p className="text-gray-600 text-xs">JPG or PNG · Max 10MB</p>
                    </div>
                  )}
                  <input ref={idInputRef} type="file" accept="image/*" className="hidden" onChange={handleIdUpload} />
                </div>

                {/* AI Result card */}
                {idResult && (
                  <AIResultCard
                    result={idResult}
                    onProceedAnyway={proceedIdAnyway}
                    type="id"
                  />
                )}

                {error && !idResult && (
                  <div className="mb-3 text-red-300 text-sm bg-red-500/10 border border-red-500/20 rounded-xl p-3">{error}</div>
                )}

                <div className="flex gap-3">
                  <button onClick={() => setStep(0)} className="flex-1 py-2.5 rounded-lg border border-white/10 text-gray-400 hover:text-white transition text-sm">← Back</button>
                  {canNextFromId ? (
                    <button onClick={() => { setError(''); setStep(2); }}
                      className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition">
                      Next: Vehicle Photo →
                    </button>
                  ) : (
                    <button onClick={verifyId} disabled={!idBase64 || idVerifying}
                      className="flex-1 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold text-sm transition flex items-center justify-center gap-2">
                      {idVerifying ? <><Loader className="h-4 w-4 animate-spin" />Verifying...</> : '🤖 Verify with AI'}
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* ═══ STEP 2 — Vehicle Photo ══════════════════════════════════════ */}
            {step === 2 && !bookingResult && (
              <motion.div key="vehicle" initial={{ opacity:0, x:20 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-20 }}>
                <h3 className="text-lg font-bold text-white mb-1">Upload Vehicle Photo</h3>
                <p className="text-gray-400 text-sm mb-3">
                  Registered plate: <span className="text-white font-semibold font-mono">{user?.vehicleNumber}</span>
                </p>

                <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-3 mb-3 text-xs text-yellow-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                  <span>Take a clear photo where the <strong>number plate is fully visible</strong>. Good lighting required.</span>
                </div>

                <div onClick={() => vehicleInputRef.current?.click()}
                  className="border-2 border-dashed border-white/20 hover:border-blue-500 rounded-xl p-3 text-center cursor-pointer transition mb-3 min-h-[120px] flex items-center justify-center">
                  {vehicleImage ? (
                    <div className="relative w-full">
                      <img src={vehicleImage} alt="Vehicle" className="max-h-40 mx-auto rounded-lg object-contain" />
                      <button onClick={(e) => { e.stopPropagation(); resetVehicle(); }}
                        className="absolute top-1 right-1 bg-red-600/80 text-white rounded-full w-6 h-6 text-xs flex items-center justify-center">✕</button>
                    </div>
                  ) : (
                    <div>
                      <Camera className="h-8 w-8 text-gray-500 mx-auto mb-1.5" />
                      <p className="text-gray-400 text-sm">Upload photo of your {user?.vehicleType}</p>
                      <p className="text-gray-600 text-xs">Number plate must be clearly visible</p>
                    </div>
                  )}
                  <input ref={vehicleInputRef} type="file" accept="image/*" className="hidden" onChange={handleVehicleUpload} />
                </div>

                {vehicleResult && (
                  <AIResultCard
                    result={vehicleResult}
                    onProceedAnyway={proceedVehicleAnyway}
                    type="vehicle"
                  />
                )}

                {error && !vehicleResult && (
                  <div className="mb-3 text-red-300 text-sm bg-red-500/10 border border-red-500/20 rounded-xl p-3">{error}</div>
                )}

                <div className="flex gap-3">
                  <button onClick={() => setStep(1)} className="flex-1 py-2.5 rounded-lg border border-white/10 text-gray-400 hover:text-white transition text-sm">← Back</button>
                  {canNextFromVehicle ? (
                    <button onClick={() => { setError(''); setStep(3); }}
                      className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition">
                      Next: Confirm →
                    </button>
                  ) : (
                    <button onClick={verifyVehicle} disabled={!vehicleBase64 || vehicleVerifying}
                      className="flex-1 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-semibold text-sm transition flex items-center justify-center gap-2">
                      {vehicleVerifying ? <><Loader className="h-4 w-4 animate-spin" />Reading Plate...</> : '🤖 Verify Plate'}
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* ═══ STEP 3 — Confirm & Book ══════════════════════════════════════ */}
            {step === 3 && !bookingResult && (
              <motion.div key="pay" initial={{ opacity:0, x:20 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-20 }}>
                <h3 className="text-lg font-bold text-white mb-4">All Set — Confirm Booking</h3>
                <div className="space-y-2 mb-5">
                  <VerifiedRow label="ID Type"    value={idResult?.result?.documentType || idType} />
                  <VerifiedRow label="Name on ID" value={idResult?.result?.nameOnDocument || user?.fullName} />
                  <VerifiedRow label="Plate Read" value={vehicleResult?.result?.plateNumber || user?.vehicleNumber} />
                  <VerifiedRow label="Slot"       value={`Zone ${slot.zone} — ${slot.zone}${slot.number}`} />
                  <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl px-4 py-3 flex justify-between items-center">
                    <span className="text-gray-400 text-sm">Total Fare</span>
                    <span className="text-blue-400 font-extrabold text-xl">₹50 <span className="text-xs text-gray-400 font-normal">+ ₹100/hr overtime</span></span>
                  </div>
                </div>
                {error && <div className="mb-4 text-red-300 text-sm bg-red-500/10 border border-red-500/20 rounded-xl p-3">{error}</div>}
                <div className="flex gap-3">
                  <button onClick={() => setStep(2)} className="flex-1 py-2.5 rounded-lg border border-white/10 text-gray-400 hover:text-white transition text-sm">← Back</button>
                  <button onClick={handleBook} disabled={booking}
                    className="flex-1 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white font-semibold text-sm transition flex items-center justify-center gap-2">
                    {booking ? <><Loader className="h-4 w-4 animate-spin" />Confirming...</> : '✅ Confirm & Book'}
                  </button>
                </div>
              </motion.div>
            )}

            {/* ═══ SUCCESS ══════════════════════════════════════════════════════ */}
            {bookingResult && (
              <motion.div key="success" initial={{ opacity:0, scale:0.9 }} animate={{ opacity:1, scale:1 }} className="text-center py-4">
                <motion.div initial={{ scale:0 }} animate={{ scale:1 }} transition={{ type:'spring', delay:0.1 }}>
                  <CheckCircle className="h-16 w-16 text-emerald-400 mx-auto mb-3" />
                </motion.div>
                <h3 className="text-xl font-bold text-white mb-1">Booking Confirmed! 🎉</h3>
                <p className="text-gray-400 text-sm mb-4">
                  Slot <span className="text-blue-400 font-bold">{slot.zone}{slot.number}</span> is yours. Show QR at entry gate.
                </p>
                {bookingResult.qrCode && (
                  <div className="flex justify-center mb-4 p-3 bg-white rounded-xl">
                    <img src={`data:image/png;base64,${bookingResult.qrCode}`} alt="QR" className="w-44 h-44" />
                  </div>
                )}
                <p className="text-xs text-gray-500 mb-5">
                  Booking ID: <span className="text-blue-400 font-mono">{bookingResult.booking?._id?.slice(-12).toUpperCase()}</span>
                </p>
                <button onClick={onClose} className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition">Done</button>
              </motion.div>
            )}

          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

function InfoRow({ label, value, highlight }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-gray-400">{label}</span>
      <span className={`font-medium ${highlight ? 'text-blue-400 font-bold' : 'text-white'}`}>{value}</span>
    </div>
  );
}

function VerifiedRow({ label, value }) {
  return (
    <div className="flex items-center justify-between bg-emerald-500/5 border border-emerald-500/20 rounded-lg px-4 py-2.5 text-sm">
      <span className="text-gray-400">{label}</span>
      <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
        <CheckCircle className="h-3.5 w-3.5" />{value}
      </span>
    </div>
  );
}

function AIResultCard({ result, onProceedAnyway, type }) {
  if (!result) return null;

  const isVerified = result.verified;
  const isQuota    = result.quota;
  const isAIErr    = result.aiError && !isVerified;

  const borderCls = isVerified  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : isAIErr     ? 'bg-orange-500/10 border-orange-500/30 text-orange-300'
                  :               'bg-red-500/10 border-red-500/30 text-red-300';

  const Icon = isVerified ? CheckCircle : isAIErr ? AlertTriangle : XCircle;

  return (
    <div className={`rounded-xl p-3 mb-3 text-sm border ${borderCls}`}>
      <div className="flex items-start gap-2">
        <Icon className="h-4 w-4 flex-shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="font-medium">{result.message}</p>
          {result.result && (
            <p className="text-xs opacity-70 mt-1 space-x-2">
              {result.result.documentType  && <span>Type: <strong>{result.result.documentType}</strong></span>}
              {result.result.nameOnDocument && <span>· Name: <strong>{result.result.nameOnDocument}</strong></span>}
              {result.result.plateNumber    && <span>· Plate: <strong>{result.result.plateNumber}</strong></span>}
              {result.result.confidence     && <span>· Confidence: {result.result.confidence}</span>}
            </p>
          )}
          {isQuota && (
            <p className="text-xs mt-1.5 opacity-80">
              ℹ️ Your documents will be saved and reviewed by the admin before parking is confirmed.
            </p>
          )}
        </div>
      </div>

      {/* Proceed anyway — shown for any AI-side error (quota, service down, etc.) */}
      {isAIErr && (
        <button onClick={onProceedAnyway}
          className="mt-2.5 w-full py-2 rounded-lg bg-orange-600/30 hover:bg-orange-500/40 text-orange-200 text-xs font-semibold transition border border-orange-500/30 flex items-center justify-center gap-1.5">
          ⚡ {isQuota ? 'AI quota exhausted — Proceed with Manual Review' : 'AI unavailable — Proceed with Manual Verification'}
        </button>
      )}
    </div>
  );
}
