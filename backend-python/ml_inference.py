"""
SmartPark Pro — ML-Powered Inference Engine
============================================
Provides:
  - predict_document_type(text)  → label + confidence
  - predict_name_match(n1, n2)   → match bool + probability
  - read_plate_ocr(image_bytes)  → plate string

Uses trained ML models + EasyOCR for plate reading.
"""

import re
import sys
import io
import base64
import logging
from pathlib import Path
from typing import Optional

import numpy as np
import joblib
import cv2

# EasyOCR (lazy import to avoid slow startup when not needed)
_ocr_reader = None

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("ml_inference")

MODELS_DIR = Path(__file__).parent / "models"
_doc_bundle  = None
_name_bundle = None

# ────────────────────────────────────────────────────────────────────────────────
# FEATURE EXTRACTION  (same as training — must stay in sync)
# ────────────────────────────────────────────────────────────────────────────────
RE_AADHAAR_NUM  = re.compile(r'\b\d{4}\s\d{4}\s\d{4}\b')
RE_PAN          = re.compile(r'\b[A-Z]{5}\d{4}[A-Z]\b')
RE_DL           = re.compile(r'\b[A-Z]{2}\d{2}\s?\d{7}\b')
RE_PASSPORT     = re.compile(r'\b[A-Z]\d{7}\b')
RE_VOTER        = re.compile(r'\b[A-Z]{3}\d{7}\b')
RE_DIGITS_BLOCK = re.compile(r'\d{6,}')
RE_CAPS_WORD    = re.compile(r'\b[A-Z][A-Z]+\b')

KEYWORDS = {
    "aadhaar": ["aadhaar","unique identification","uidai","india"],
    "pan":     ["income tax","permanent account","pan","govt of india"],
    "dl":      ["driving licence","driving license","vehicle class","transport"],
    "passport":["passport","republic of india","given name","surname","nationality"],
    "voter":   ["election commission","elector","constituency","epic"],
}

def extract_doc_features(text: str) -> dict:
    t   = text.lower()
    raw = text.upper()
    feats = {}
    feats["has_aadhaar_num"]  = int(bool(RE_AADHAAR_NUM.search(raw)))
    feats["has_pan_num"]      = int(bool(RE_PAN.search(raw)))
    feats["has_dl_num"]       = int(bool(RE_DL.search(raw)))
    feats["has_passport_num"] = int(bool(RE_PASSPORT.search(raw)))
    feats["has_voter_num"]    = int(bool(RE_VOTER.search(raw)))
    feats["has_long_digits"]  = int(bool(RE_DIGITS_BLOCK.search(raw)))
    feats["caps_word_count"]  = len(RE_CAPS_WORD.findall(raw))
    feats["line_count"]       = text.count("\n") + 1
    feats["total_chars"]      = len(text)
    for cat, kws in KEYWORDS.items():
        feats[f"kw_{cat}"] = sum(1 for kw in kws if kw in t)
    feats["has_dob"]      = int("dob" in t or "date of birth" in t or "birth" in t)
    digit_count           = sum(c.isdigit() for c in text)
    feats["digit_ratio"]  = digit_count / max(len(text), 1)
    lines                 = text.split("\n")
    feats["numeric_lines"]= sum(1 for l in lines if re.search(r'\d', l))
    feats["alpha_lines"]  = sum(1 for l in lines if re.search(r'[A-Za-z]', l))
    return feats

def name_sim_features(name1: str, name2: str) -> dict:
    def tokens(s):
        return set(re.sub(r'[^A-Z ]', '', s.upper()).split())
    t1, t2 = tokens(name1), tokens(name2)
    inter  = len(t1 & t2)
    union  = len(t1 | t2)
    jaccard    = inter / union if union else 0
    overlap_r1 = inter / len(t1) if t1 else 0
    overlap_r2 = inter / len(t2) if t2 else 0
    s1 = re.sub(r'[^A-Z]', '', name1.upper())
    s2 = re.sub(r'[^A-Z]', '', name2.upper())
    m, n = len(s1), len(s2)
    dp = list(range(n + 1))
    for i in range(1, m+1):
        ndp = [i] + [0]*n
        for j in range(1, n+1):
            cost = 0 if s1[i-1] == s2[j-1] else 1
            ndp[j] = min(ndp[j-1]+1, dp[j]+1, dp[j-1]+cost)
        dp = ndp
    lev_sim = 1 - dp[n] / max(m, n, 1)
    dp2 = [[0]*(n+1) for _ in range(m+1)]
    for i in range(1, m+1):
        for j in range(1, n+1):
            dp2[i][j] = dp2[i-1][j-1]+1 if s1[i-1]==s2[j-1] else max(dp2[i-1][j], dp2[i][j-1])
    lcs_ratio = dp2[m][n] / max(m, n, 1)
    return {
        "jaccard": jaccard, "overlap_r1": overlap_r1, "overlap_r2": overlap_r2,
        "lev_sim": lev_sim, "lcs_ratio": lcs_ratio,
        "tok_diff": abs(len(t1)-len(t2)),
        "n1_len": len(s1), "n2_len": len(s2),
        "same_first_token": int(bool(t1 & t2)),
    }

# ────────────────────────────────────────────────────────────────────────────────
# MODEL LOADING
# ────────────────────────────────────────────────────────────────────────────────

def _load_doc_model():
    global _doc_bundle
    if _doc_bundle is None:
        path = MODELS_DIR / "doc_classifier.pkl"
        if not path.exists():
            raise FileNotFoundError(f"Model not found: {path}. Run train_model.py first.")
        _doc_bundle = joblib.load(path)
        logger.info("Document classifier loaded.")
    return _doc_bundle

def _load_name_model():
    global _name_bundle
    if _name_bundle is None:
        path = MODELS_DIR / "name_matcher.pkl"
        if not path.exists():
            raise FileNotFoundError(f"Model not found: {path}. Run train_model.py first.")
        _name_bundle = joblib.load(path)
        logger.info("Name matcher loaded.")
    return _name_bundle

def _get_ocr():
    global _ocr_reader
    if _ocr_reader is None:
        import easyocr
        _ocr_reader = easyocr.Reader(['en'], gpu=False, verbose=False)
        logger.info("EasyOCR reader loaded.")
    return _ocr_reader


# ────────────────────────────────────────────────────────────────────────────────
# PUBLIC API
# ────────────────────────────────────────────────────────────────────────────────

def predict_document_type(ocr_text: str) -> dict:
    """
    Returns:
        { label: str, confidence: float, all_probs: dict }
    """
    bundle = _load_doc_model()
    model  = bundle["model"]
    le     = bundle["label_encoder"]

    feats  = extract_doc_features(ocr_text)
    import pandas as pd
    X      = pd.DataFrame([feats]).fillna(0)

    proba  = model.predict_proba(X)[0]
    idx    = int(np.argmax(proba))
    label  = le.inverse_transform([idx])[0]
    conf   = float(proba[idx])

    all_probs = {le.classes_[i]: round(float(p), 4) for i, p in enumerate(proba)}

    return {"label": label, "confidence": round(conf, 4), "all_probs": all_probs}


def predict_name_match(name1: str, name2: str, threshold: float = 0.45) -> dict:
    """
    Returns:
        { match: bool, probability: float }
    """
    bundle = _load_name_model()
    model  = bundle["model"]
    feat_names = bundle["feature_names"]

    feats  = name_sim_features(name1, name2)
    import pandas as pd
    X      = pd.DataFrame([feats])[feat_names].fillna(0)

    proba  = float(model.predict_proba(X)[0][1])
    match  = proba >= threshold

    return {"match": match, "probability": round(proba, 4)}


def preprocess_plate_image(image_bytes: bytes) -> np.ndarray:
    """Apply OpenCV preprocessing to improve plate readability."""
    arr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image")

    # Resize to standard width
    h, w = img.shape[:2]
    if w < 600:
        scale = 600 / w
        img = cv2.resize(img, (int(w*scale), int(h*scale)), interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    # CLAHE for contrast
    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8,8))
    gray  = clahe.apply(gray)

    # Denoise
    gray = cv2.fastNlMeansDenoising(gray, h=10)

    # Sharpen
    kernel = np.array([[0,-1,0],[-1,5,-1],[0,-1,0]])
    sharp  = cv2.filter2D(gray, -1, kernel)

    return sharp


def read_plate_ocr(image_bytes: bytes) -> dict:
    """
    Read vehicle number plate from image bytes.
    Returns: { plate_text: str, confidence: float, all_results: list }
    """
    reader = _get_ocr()

    try:
        processed = preprocess_plate_image(image_bytes)
    except Exception as e:
        logger.warning(f"Preprocessing failed: {e}, using raw image")
        processed = image_bytes  # fallback

    # EasyOCR
    if isinstance(processed, np.ndarray):
        results = reader.readtext(processed)
    else:
        results = reader.readtext(processed)

    if not results:
        return {"plate_text": "", "confidence": 0.0, "all_results": []}

    # Indian plate pattern filter
    RE_PLATE = re.compile(r'^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{1,4}$')

    candidates = []
    for (bbox, text, conf) in results:
        cleaned = re.sub(r'[\s\-_]', '', text.upper())
        # Prefer plate-pattern text
        score = conf * (2.0 if RE_PLATE.match(cleaned) else 1.0)
        if len(cleaned) >= 6:
            candidates.append((cleaned, conf, score))

    if not candidates:
        # Fallback: concatenate all text
        all_text = " ".join(r[1] for r in results)
        cleaned  = re.sub(r'[\s\-_]', '', all_text.upper())
        avg_conf = float(np.mean([r[2] for r in results]))
        return {"plate_text": cleaned[:12], "confidence": round(avg_conf, 3),
                "all_results": [(r[1], round(r[2], 3)) for r in results]}

    # Best candidate
    candidates.sort(key=lambda x: x[2], reverse=True)
    best_text, best_conf, _ = candidates[0]

    return {
        "plate_text":  best_text,
        "confidence":  round(best_conf, 3),
        "all_results": [(c[0], round(c[1], 3)) for c in candidates],
    }


def normalize_plate(plate: str) -> str:
    return re.sub(r'[\s\-_]', '', plate.upper())


if __name__ == "__main__":
    # Quick smoke test
    print("── Document Classifier Smoke Test ──")
    sample = "INCOME TAX DEPARTMENT\nGOVT OF INDIA\nPERMANENT ACCOUNT NUMBER CARD\nABCDE1234F\nSASANK KOLLURU"
    result = predict_document_type(sample)
    print(f"Prediction: {result['label']} (conf={result['confidence']:.3f})")
    print(f"All probs: {result['all_probs']}")

    print("\n── Name Matcher Smoke Test ──")
    tests = [
        ("SASANK KOLLURU", "SASANK KOLLURU",       True),
        ("SASANK KOLLURU", "SASANK KUMAR KOLLURU",  True),
        ("SASANK KOLLURU", "RAVI SHARMA",           False),
        ("PRIYA REDDY",    "PRIYA NAIR REDDY",      True),
    ]
    for n1, n2, expected in tests:
        r = predict_name_match(n1, n2)
        mark = "✅" if r["match"] == expected else "❌"
        print(f"  {mark} '{n1}' vs '{n2}' → match={r['match']} prob={r['probability']:.3f}")
