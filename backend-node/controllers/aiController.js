/**
 * aiController.js
 * ────────────────
 * Proxies AI/ML verification calls to the Python ML microservice.
 * Falls back gracefully when the ML service is unavailable.
 */

const PYTHON_SERVICE = process.env.PYTHON_SERVICE_URL || 'http://localhost:8000';

/** POST to Python ML service */
async function callML(endpoint, body) {
  const res = await fetch(`${PYTHON_SERVICE}${endpoint}`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify(body),
    signal:  AbortSignal.timeout(30_000),   // 30s timeout
  });
  if (!res.ok) {
    const msg = await res.text().catch(() => 'Unknown error');
    throw new Error(`ML service ${res.status}: ${msg.slice(0, 200)}`);
  }
  return res.json();
}

// ─── Verify ID Proof ─────────────────────────────────────────────────────────
exports.verifyID = async (req, res) => {
  try {
    const { imageBase64, mimeType, registeredName, idType } = req.body;

    if (!imageBase64)
      return res.status(400).json({ verified: false, message: 'No image provided.' });

    const result = await callML('/verify-id', {
      imageBase64, mimeType, registeredName, idType,
    });

    return res.json(result);

  } catch (err) {
    console.error('verifyID error:', err.message);

    // If ML service is unreachable, return soft error so UI shows fallback
    const isTimeout   = err.name === 'TimeoutError' || err.name === 'AbortError';
    const isConnRefused = err.message.includes('ECONNREFUSED') || err.message.includes('fetch');

    if (isTimeout || isConnRefused) {
      return res.status(503).json({
        verified: false,
        aiError:  true,
        offline:  true,
        message:  '⚠️ ML service offline. Please start the Python service: python -m uvicorn main:app --port 8000',
        result:   null,
      });
    }

    return res.status(500).json({
      verified: false,
      aiError:  true,
      message:  `ML error: ${err.message.slice(0, 100)}`,
      result:   null,
    });
  }
};

// ─── Verify Vehicle Number Plate ─────────────────────────────────────────────
exports.verifyPlate = async (req, res) => {
  try {
    const { imageBase64, mimeType, registeredVehicleNumber } = req.body;

    if (!imageBase64)
      return res.status(400).json({ verified: false, message: 'No image provided.' });

    const result = await callML('/verify-plate', {
      imageBase64, mimeType, registeredVehicleNumber,
    });

    return res.json(result);

  } catch (err) {
    console.error('verifyPlate error:', err.message);

    const isTimeout     = err.name === 'TimeoutError' || err.name === 'AbortError';
    const isConnRefused = err.message.includes('ECONNREFUSED') || err.message.includes('fetch');

    if (isTimeout || isConnRefused) {
      return res.status(503).json({
        verified: false,
        aiError:  true,
        offline:  true,
        message:  '⚠️ ML service offline. Please start the Python service.',
        result:   null,
      });
    }

    return res.status(500).json({
      verified: false,
      aiError:  true,
      message:  `ML error: ${err.message.slice(0, 100)}`,
      result:   null,
    });
  }
};
