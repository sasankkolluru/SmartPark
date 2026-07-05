"""
SmartPark Pro — OCR Text Extraction from ID images
====================================================
Uses EasyOCR (primary) + rule-based name extraction.
Works fully offline.
"""

import re
import base64
import numpy as np
import cv2
import logging

logger = logging.getLogger("ocr_extractor")


def b64_to_bytes(b64: str) -> bytes:
    # Remove data URI prefix if present
    if "," in b64:
        b64 = b64.split(",", 1)[1]
    return base64.b64decode(b64)


def preprocess_id_image(image_bytes: bytes) -> np.ndarray:
    """Enhance ID document image for OCR."""
    arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Cannot decode image")

    # Resize to at least 1200px wide for good OCR
    h, w = img.shape[:2]
    if w < 1200:
        scale = 1200 / w
        img = cv2.resize(img, (int(w*scale), int(h*scale)), interpolation=cv2.INTER_LANCZOS4)

    gray  = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    gray  = clahe.apply(gray)
    gray  = cv2.fastNlMeansDenoising(gray, h=12)

    # Adaptive threshold to handle uneven lighting
    thresh = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY, 15, 3
    )
    return thresh


def extract_text_easyocr(image_bytes: bytes, reader=None) -> str:
    """Extract all text from ID image using EasyOCR."""
    if reader is None:
        import easyocr
        reader = easyocr.Reader(['en', 'hi'], gpu=False, verbose=False)

    try:
        processed = preprocess_id_image(image_bytes)
        results   = reader.readtext(processed, detail=1, paragraph=False)
    except Exception:
        results = []

    if not results:
        # Fallback: use raw image
        arr     = np.frombuffer(image_bytes, np.uint8)
        img     = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        results = reader.readtext(img, detail=1, paragraph=False)

    lines = [text for (_, text, conf) in results if conf > 0.2]
    return "\n".join(lines)


# ────────────────────────────────────────────────────────────────────────────────
# Name Extraction Heuristics
# ────────────────────────────────────────────────────────────────────────────────

# Lines that contain ONLY uppercased words (like "SASANK KOLLURU")
RE_ALL_CAPS_LINE = re.compile(r'^[A-Z][A-Z\s]{3,50}$')

# Lines that look like Indian names (2–4 words, all alpha)
RE_NAME_LINE = re.compile(
    r'^([A-Z][a-z]+|[A-Z]+)(\s([A-Z][a-z]+|[A-Z]+)){1,3}$'
)

# Skip lines that are clearly not names
SKIP_KEYWORDS = [
    "INCOME", "TAX", "DEPARTMENT", "GOVERNMENT", "INDIA", "REPUBLIC",
    "UIDAI", "AADHAAR", "UNIQUE", "IDENTIFICATION", "PERMANENT", "ACCOUNT",
    "NUMBER", "CARD", "DRIVING", "LICENCE", "LICENSE", "PASSPORT", "ELECTION",
    "COMMISSION", "ELECTOR", "VALIDITY", "BLOOD", "GROUP", "MALE", "FEMALE",
    "DOB", "DATE", "BIRTH", "VALID", "AUTHORITY", "COMMISSION", "VOTER",
    "PHOTO", "IDENTITY", "NATIONALITY", "SURNAME", "GIVEN", "FATHER",
    "MOTHER", "ADDRESS", "CLASS", "VEHICLE",
]

def extract_name_from_text(ocr_text: str) -> str:
    """
    Best-effort name extraction from raw OCR text.
    Returns the most likely name string.
    """
    lines = [l.strip() for l in ocr_text.split("\n") if l.strip()]

    candidates = []
    for line in lines:
        upper = line.upper().strip()
        # Skip lines with skip keywords
        if any(kw in upper for kw in SKIP_KEYWORDS):
            continue
        # Skip lines with digits
        if re.search(r'\d', line):
            continue
        # Must be 2–4 word alpha line
        words = line.split()
        if len(words) < 2 or len(words) > 4:
            continue
        if not all(re.match(r'^[A-Za-z]+$', w) for w in words):
            continue
        # Score: prefer ALL CAPS, longer lines
        score = 0
        if RE_ALL_CAPS_LINE.match(upper):
            score += 2
        if RE_NAME_LINE.match(line):
            score += 1
        if 8 <= len(line) <= 35:
            score += 1
        candidates.append((score, line.upper()))

    if not candidates:
        return ""
    candidates.sort(reverse=True)
    return candidates[0][1]
