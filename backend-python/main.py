"""
SmartPark Pro — Python ML Microservice
=======================================
Endpoints:
  GET  /                     → health check
  POST /verify-id            → ID document verify (ML)
  POST /verify-plate         → Number plate verify (EasyOCR)
  POST /generate-qr          → QR code generation (existing)
"""

import re
import base64
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional

import qrcode
import io

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("smartpark_ml")

app = FastAPI(title="SmartPark Pro ML Service", version="2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Lazy-loaded globals
_easyocr_reader = None
_models_loaded  = False

def get_ocr_reader():
    global _easyocr_reader
    if _easyocr_reader is None:
        import easyocr
        logger.info("Loading EasyOCR reader...")
        _easyocr_reader = easyocr.Reader(['en'], gpu=False, verbose=False)
        logger.info("EasyOCR ready.")
    return _easyocr_reader


# ════════════════════════════════════════════════════════════════════════════════
# REQUEST / RESPONSE MODELS
# ════════════════════════════════════════════════════════════════════════════════

class IDVerifyRequest(BaseModel):
    imageBase64:    str
    mimeType:       Optional[str] = "image/jpeg"
    registeredName: str
    idType:         Optional[str] = "Any"

class PlateVerifyRequest(BaseModel):
    imageBase64:            str
    mimeType:               Optional[str] = "image/jpeg"
    registeredVehicleNumber: str

class QRRequest(BaseModel):
    booking_id:     str
    user_name:      str
    email:          str
    phone:          str
    vehicle_number: str
    vehicle_type:   str
    zone:           str
    slot_number:    str
    start_time:     str
    end_time:       str
    amount:         str
    status:         str


# ════════════════════════════════════════════════════════════════════════════════
# HELPERS
# ════════════════════════════════════════════════════════════════════════════════

def decode_image(b64: str) -> bytes:
    if "," in b64:
        b64 = b64.split(",", 1)[1]
    return base64.b64decode(b64)

def normalize(s: str) -> str:
    return re.sub(r'[\s\-_]', '', s.upper())


# ════════════════════════════════════════════════════════════════════════════════
# ROUTES
# ════════════════════════════════════════════════════════════════════════════════

@app.get("/")
def health():
    return {
        "status":  "ok",
        "service": "SmartPark Pro ML Microservice",
        "version": "2.0",
        "models":  (Path(__file__).parent / "models" / "doc_classifier.pkl").exists(),
    }


@app.post("/verify-id")
async def verify_id(req: IDVerifyRequest):
    try:
        from ml_inference   import predict_document_type, predict_name_match
        from ocr_extractor  import extract_text_easyocr, extract_name_from_text

        image_bytes = decode_image(req.imageBase64)
        reader      = get_ocr_reader()

        # Step 1: Extract text via OCR
        logger.info("Running OCR on ID image...")
        ocr_text = extract_text_easyocr(image_bytes, reader)
        logger.info(f"OCR text (first 200 chars): {ocr_text[:200]}")

        if not ocr_text.strip():
            return {
                "verified": False,
                "message":  "❌ Could not read any text from the image. Upload a clearer, well-lit photo.",
                "result":   {"documentType": "Unknown", "nameOnDocument": "", "confidence": 0},
            }

        # Step 2: Classify document type
        doc_pred   = predict_document_type(ocr_text)
        doc_label  = doc_pred["label"]
        doc_conf   = doc_pred["confidence"]
        logger.info(f"Doc type: {doc_label} ({doc_conf:.2f})")

        # Step 3: Validate type if user selected specific type
        if req.idType and req.idType != "Any":
            type_map = {
                "Aadhaar":        "Aadhaar",
                "PAN":            "PAN",
                "Driving License":"DL",
                "Passport":       "Passport",
            }
            expected = type_map.get(req.idType, req.idType)
            if doc_label != expected and doc_label != "Unknown":
                return {
                    "verified": False,
                    "message":  f"❌ Wrong document! You selected '{req.idType}' but the image looks like '{doc_label}'. Please upload the correct ID.",
                    "result":   {"documentType": doc_label, "nameOnDocument": "", "confidence": doc_conf},
                }

        if doc_label == "Unknown" and doc_conf > 0.6:
            return {
                "verified": False,
                "message":  "❌ This does not look like a valid government ID. Please upload Aadhaar, PAN, DL, Passport or Voter ID.",
                "result":   {"documentType": "Unknown", "nameOnDocument": "", "confidence": doc_conf},
            }

        # Step 4: Extract name from OCR text
        name_on_doc = extract_name_from_text(ocr_text)
        logger.info(f"Extracted name: '{name_on_doc}'")

        if not name_on_doc:
            # Fallback: check if registered name appears literally in OCR text
            reg_upper = req.registeredName.upper()
            if reg_upper in ocr_text.upper():
                name_on_doc = req.registeredName.upper()
            else:
                return {
                    "verified": False,
                    "message":  "⚠️ Could not extract a name from the ID. Please upload a clearer image where your name is visible.",
                    "result":   {"documentType": doc_label, "nameOnDocument": "", "confidence": doc_conf},
                }

        # Step 5: Match name
        match_result = predict_name_match(name_on_doc, req.registeredName)
        logger.info(f"Name match: {match_result}")

        if not match_result["match"]:
            return {
                "verified": False,
                "message":  f"❌ Name mismatch. ID shows '{name_on_doc}' but your account is registered as '{req.registeredName}'. Please use your own ID.",
                "result":   {
                    "documentType":   doc_label,
                    "nameOnDocument": name_on_doc,
                    "confidence":     f"{doc_conf:.0%}",
                    "nameMatchProb":  match_result["probability"],
                },
            }

        return {
            "verified": True,
            "message":  f"✅ {doc_label} verified! Name '{name_on_doc}' matches your account.",
            "result":   {
                "documentType":   doc_label,
                "nameOnDocument": name_on_doc,
                "confidence":     f"{doc_conf:.0%}",
                "nameMatchProb":  match_result["probability"],
            },
        }

    except FileNotFoundError as e:
        logger.error(str(e))
        raise HTTPException(status_code=503, detail=f"ML models not loaded. Run train_model.py first. ({e})")
    except Exception as e:
        logger.exception("verify-id error")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/verify-plate")
async def verify_plate(req: PlateVerifyRequest):
    try:
        from ml_inference import read_plate_ocr, normalize_plate

        image_bytes = decode_image(req.imageBase64)
        reader      = get_ocr_reader()

        logger.info("Reading number plate...")
        result      = read_plate_ocr(image_bytes)
        plate_text  = result["plate_text"]
        confidence  = result["confidence"]
        logger.info(f"Plate read: '{plate_text}' (conf={confidence:.2f})")

        if not plate_text:
            return {
                "verified": False,
                "message":  "❌ Could not read any number plate. Take a clear photo with the plate fully visible.",
                "result":   {"plateNumber": "", "confidence": 0},
            }

        read_norm = normalize_plate(plate_text)
        reg_norm  = normalize_plate(req.registeredVehicleNumber)

        plate_ok = (
            read_norm == reg_norm or
            read_norm in reg_norm or
            reg_norm in read_norm or
            # Allow 1-char difference (OCR noise: 0 vs O, 1 vs I)
            sum(a != b for a, b in zip(read_norm, reg_norm)) <= 1 and abs(len(read_norm)-len(reg_norm)) <= 1
        )

        if not plate_ok:
            return {
                "verified": False,
                "message":  f"❌ Plate mismatch! Read '{plate_text}' but registered as '{req.registeredVehicleNumber}'. Use your own vehicle.",
                "result":   {"plateNumber": plate_text, "confidence": confidence, "allResults": result.get("all_results", [])},
            }

        return {
            "verified": True,
            "message":  f"✅ Number plate '{plate_text}' verified!",
            "result":   {"plateNumber": plate_text, "confidence": confidence, "allResults": result.get("all_results", [])},
        }

    except FileNotFoundError as e:
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        logger.exception("verify-plate error")
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/generate-qr")
def generate_qr(req: QRRequest):
    qr_data = (f"BookingID: {req.booking_id}\nName: {req.user_name}\n"
               f"Slot: {req.zone}-{req.slot_number}\nStatus: {req.status}")
    qr = qrcode.QRCode(version=1, box_size=10, border=4)
    qr.add_data(qr_data)
    qr.make(fit=True)
    img     = qr.make_image(fill='black', back_color='white')
    buf     = io.BytesIO()
    img.save(buf, format='PNG')
    encoded = base64.b64encode(buf.getvalue()).decode('utf-8')
    return {"qr_code_base64": encoded}
