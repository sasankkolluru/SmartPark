"""
SmartPark Pro — ML Model Training Script
=========================================
Trains two models:
  1. Document Type Classifier  (Random Forest + SVM ensemble)
     → Classifies: Aadhaar / PAN / Driving License / Passport / Voter ID / Unknown
  2. Name Match Scorer          (Gradient Boosting)
     → Predicts name match probability from string features

Reports: Accuracy, Precision, Recall, F1-score (macro & weighted)
Saves:   models/doc_classifier.pkl
         models/name_matcher.pkl
         models/training_report.json
"""

import re
import json
import random
import string
import warnings
import os
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier, VotingClassifier
from sklearn.svm import SVC
from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    classification_report, confusion_matrix
)
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.pipeline import Pipeline
import joblib

warnings.filterwarnings("ignore")
random.seed(42)
np.random.seed(42)

MODELS_DIR = Path(__file__).parent / "models"
MODELS_DIR.mkdir(exist_ok=True)

# ════════════════════════════════════════════════════════════════════════════════
# 1.  SYNTHETIC DATA GENERATION
# ════════════════════════════════════════════════════════════════════════════════

INDIAN_FIRST = ["SASANK","ARJUN","PRIYA","RAVI","SURESH","ANITA","DEEPAK","MEENA",
                "VIKRAM","SUNITA","KIRAN","RAHUL","DIVYA","MOHAN","LAKSHMI","RAJESH",
                "KAVYA","SANJAY","POOJA","ARUN","NISHA","GANESH","SWATI","VIJAY"]
INDIAN_LAST  = ["KOLLURU","SHARMA","PATEL","REDDY","KUMAR","SINGH","GUPTA","NAIR",
                "VERMA","JOSHI","RAO","MISHRA","YADAV","MEHTA","IYER","PILLAI","NAIDU"]

def rand_name(n=2):
    parts = [random.choice(INDIAN_FIRST)] + random.sample(INDIAN_LAST, n-1)
    return " ".join(parts)

def pan_number():
    alpha = "".join(random.choices(string.ascii_uppercase, k=5))
    digits = "".join(random.choices(string.digits, k=4))
    last = random.choice(string.ascii_uppercase)
    return f"{alpha}{digits}{last}"

def aadhaar_number():
    return " ".join(["".join(random.choices(string.digits, k=4)) for _ in range(3)])

def dl_number():
    states = ["TS","AP","MH","DL","KA","TN","UP","GJ","RJ","MP"]
    state = random.choice(states)
    year = random.randint(10,23)
    num = "".join(random.choices(string.digits, k=7))
    return f"{state}{year:02d} {num}"

def passport_number():
    letter = random.choice(string.ascii_uppercase)
    digits = "".join(random.choices(string.digits, k=7))
    return f"{letter}{digits}"

def voter_id():
    letters = "".join(random.choices(string.ascii_uppercase, k=3))
    digits = "".join(random.choices(string.digits, k=7))
    return f"{letters}{digits}"


def generate_aadhaar_text(name):
    num = aadhaar_number()
    dob = f"{random.randint(1,28):02d}/{random.randint(1,12):02d}/{random.randint(1960,2005)}"
    gender = random.choice(["MALE","FEMALE"])
    addr = f"{random.randint(1,999)} Main Road, {random.choice(['Hyderabad','Chennai','Mumbai','Delhi'])}"
    return (f"GOVERNMENT OF INDIA\nAadhaar\n{name}\n{gender}\nDOB: {dob}\n"
            f"{num}\n{addr}\nUnique Identification Authority of India")

def generate_pan_text(name):
    num = pan_number()
    father = rand_name(2)
    dob = f"{random.randint(1,28):02d}/{random.randint(1,12):02d}/{random.randint(1960,2005)}"
    return (f"INCOME TAX DEPARTMENT\nGOVT OF INDIA\nPERMANENT ACCOUNT NUMBER CARD\n"
            f"{num}\nName / नाम\n{name}\nFather's Name\n{father}\nDate of Birth\n{dob}")

def generate_dl_text(name):
    num = dl_number()
    dob = f"{random.randint(1,28):02d}/{random.randint(1,12):02d}/{random.randint(1975,2002)}"
    state = random.choice(["Telangana","Andhra Pradesh","Maharashtra","Delhi","Karnataka"])
    return (f"DRIVING LICENCE\n{state}\n{num}\nName: {name}\nDOB: {dob}\n"
            f"Vehicle Class: MCWG, LMV\nValid Till: 2035\nBlood Group: O+")

def generate_passport_text(name):
    num = passport_number()
    dob = f"{random.randint(1,28):02d}/{random.randint(1,12):02d}/{random.randint(1970,2002)}"
    parts = name.split()
    sur = parts[-1] if parts else name
    given = " ".join(parts[:-1]) if len(parts) > 1 else name
    return (f"REPUBLIC OF INDIA\nPASSPORT\n{num}\nSurname: {sur}\nGiven Name: {given}\n"
            f"Nationality: Indian\nDOB: {dob}\nSex: M\nIssued By: HYDERABAD\nValid Till: 2034")

def generate_voter_text(name):
    num = voter_id()
    addr = f"{random.randint(1,99)}, {random.choice(['MG Road','Gandhi Nagar','Banjara Hills'])}"
    return (f"ELECTION COMMISSION OF INDIA\nELECTORS PHOTO IDENTITY CARD\n"
            f"Name: {name}\nFather's Name: {rand_name(2)}\nAddress: {addr}\n"
            f"Constituency: {random.randint(1,200)}\nID No: {num}")

def generate_unknown_text():
    lines = [
        "LIBRARY MEMBERSHIP CARD", rand_name(), "Member No: " + "".join(random.choices(string.digits, k=6)),
        "Valid From: 2023", "Contact: " + "".join(random.choices(string.digits, k=10))
    ]
    return "\n".join(lines)


GENERATORS = {
    "Aadhaar": generate_aadhaar_text,
    "PAN":     generate_pan_text,
    "DL":      generate_dl_text,
    "Passport":generate_passport_text,
    "VoterID": generate_voter_text,
}

def generate_dataset(n_per_class=600):
    records = []
    for label, gen_fn in GENERATORS.items():
        for _ in range(n_per_class):
            name = rand_name(random.choice([2, 2, 3]))
            text = gen_fn(name)
            records.append({"text": text, "name": name, "label": label})
    # Unknown class
    for _ in range(n_per_class):
        records.append({"text": generate_unknown_text(), "name": rand_name(), "label": "Unknown"})
    random.shuffle(records)
    return pd.DataFrame(records)


# ════════════════════════════════════════════════════════════════════════════════
# 2.  FEATURE EXTRACTION
# ════════════════════════════════════════════════════════════════════════════════

# Pre-compiled patterns
RE_AADHAAR_NUM  = re.compile(r'\b\d{4}\s\d{4}\s\d{4}\b')
RE_PAN          = re.compile(r'\b[A-Z]{5}\d{4}[A-Z]\b')
RE_DL           = re.compile(r'\b[A-Z]{2}\d{2}\s?\d{7}\b')
RE_PASSPORT     = re.compile(r'\b[A-Z]\d{7}\b')
RE_VOTER        = re.compile(r'\b[A-Z]{3}\d{7}\b')
RE_DIGITS_BLOCK = re.compile(r'\d{6,}')
RE_CAPS_WORD    = re.compile(r'\b[A-Z][A-Z]+\b')

KEYWORDS = {
    "aadhaar":   ["aadhaar","unique identification","uidai","india"],
    "pan":       ["income tax","permanent account","pan","govt of india"],
    "dl":        ["driving licence","driving license","vehicle class","transport"],
    "passport":  ["passport","republic of india","given name","surname","nationality"],
    "voter":     ["election commission","elector","constituency","epic"],
}

def extract_features(text: str) -> dict:
    t = text.lower()
    raw = text.upper()

    feats = {}
    # Pattern matches
    feats["has_aadhaar_num"]  = int(bool(RE_AADHAAR_NUM.search(raw)))
    feats["has_pan_num"]      = int(bool(RE_PAN.search(raw)))
    feats["has_dl_num"]       = int(bool(RE_DL.search(raw)))
    feats["has_passport_num"] = int(bool(RE_PASSPORT.search(raw)))
    feats["has_voter_num"]    = int(bool(RE_VOTER.search(raw)))
    feats["has_long_digits"]  = int(bool(RE_DIGITS_BLOCK.search(raw)))
    feats["caps_word_count"]  = len(RE_CAPS_WORD.findall(raw))
    feats["line_count"]       = text.count("\n") + 1
    feats["total_chars"]      = len(text)

    # Keyword signals
    for cat, kws in KEYWORDS.items():
        feats[f"kw_{cat}"] = sum(1 for kw in kws if kw in t)

    # DOB presence
    feats["has_dob"] = int("dob" in t or "date of birth" in t or "birth" in t)

    # Digit density
    digit_count = sum(c.isdigit() for c in text)
    feats["digit_ratio"] = digit_count / max(len(text), 1)

    # Numeric lines
    lines = text.split("\n")
    feats["numeric_lines"] = sum(1 for l in lines if re.search(r'\d', l))
    feats["alpha_lines"]   = sum(1 for l in lines if re.search(r'[A-Za-z]', l))

    return feats

def texts_to_matrix(texts):
    rows = [extract_features(t) for t in texts]
    return pd.DataFrame(rows).fillna(0)


# ════════════════════════════════════════════════════════════════════════════════
# 3.  DOCUMENT TYPE CLASSIFIER TRAINING
# ════════════════════════════════════════════════════════════════════════════════

def train_document_classifier(df):
    print("\n" + "═"*60)
    print("  DOCUMENT TYPE CLASSIFIER TRAINING")
    print("═"*60)

    X = texts_to_matrix(df["text"].tolist())
    y = df["label"].tolist()

    le = LabelEncoder()
    y_enc = le.fit_transform(y)
    print(f"  Classes: {list(le.classes_)}")
    print(f"  Dataset: {len(df)} samples, {X.shape[1]} features")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y_enc, test_size=0.2, random_state=42, stratify=y_enc
    )

    # ── Ensemble: RF + SVM ──
    rf  = RandomForestClassifier(n_estimators=300, max_depth=20, min_samples_split=3,
                                  class_weight="balanced", random_state=42, n_jobs=-1)
    svm = Pipeline([
        ("scaler", StandardScaler()),
        ("clf",    SVC(kernel="rbf", C=10, gamma="scale", probability=True,
                       class_weight="balanced", random_state=42))
    ])

    ensemble = VotingClassifier(estimators=[("rf", rf), ("svm", svm)],
                                 voting="soft", weights=[2, 1])

    # ── 5-Fold Cross-Validation ──
    print("\n  [5-Fold Cross-Validation]")
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_acc = cross_val_score(ensemble, X, y_enc, cv=cv, scoring="accuracy",   n_jobs=-1)
    cv_f1  = cross_val_score(ensemble, X, y_enc, cv=cv, scoring="f1_macro",   n_jobs=-1)
    print(f"  Accuracy  CV: {cv_acc.mean():.4f} ± {cv_acc.std():.4f}")
    print(f"  F1 Macro  CV: {cv_f1.mean():.4f}  ± {cv_f1.std():.4f}")

    # ── Final training ──
    ensemble.fit(X_train, y_train)
    y_pred = ensemble.predict(X_test)

    acc  = accuracy_score(y_test, y_pred)
    prec = precision_score(y_test, y_pred, average="weighted", zero_division=0)
    rec  = recall_score(y_test, y_pred, average="weighted", zero_division=0)
    f1   = f1_score(y_test, y_pred, average="weighted", zero_division=0)
    f1m  = f1_score(y_test, y_pred, average="macro", zero_division=0)

    print(f"\n  ── Test Set Results ──")
    print(f"  Accuracy          : {acc:.4f}  ({acc*100:.2f}%)")
    print(f"  Precision (weighted): {prec:.4f}")
    print(f"  Recall    (weighted): {rec:.4f}")
    print(f"  F1        (weighted): {f1:.4f}")
    print(f"  F1        (macro)   : {f1m:.4f}")

    print("\n  ── Per-Class Report ──")
    report = classification_report(y_test, y_pred,
                                    target_names=le.classes_,
                                    zero_division=0)
    print(report)

    print("  ── Confusion Matrix ──")
    cm = confusion_matrix(y_test, y_pred)
    cm_df = pd.DataFrame(cm, index=le.classes_, columns=le.classes_)
    print(cm_df.to_string())

    # Save model + encoder
    model_path = MODELS_DIR / "doc_classifier.pkl"
    joblib.dump({"model": ensemble, "label_encoder": le}, model_path)
    print(f"\n  ✅ Model saved → {model_path}")

    return {
        "accuracy": round(acc, 4), "precision": round(prec, 4),
        "recall": round(rec, 4), "f1_weighted": round(f1, 4),
        "f1_macro": round(f1m, 4),
        "cv_accuracy_mean": round(cv_acc.mean(), 4),
        "cv_f1_mean": round(cv_f1.mean(), 4),
        "classification_report": report,
        "classes": list(le.classes_),
    }


# ════════════════════════════════════════════════════════════════════════════════
# 4.  NAME MATCH SCORER TRAINING
# ════════════════════════════════════════════════════════════════════════════════

def name_features(name1: str, name2: str) -> dict:
    """Extract similarity features between two name strings."""
    def tokens(s):
        return set(s.upper().replace(r"[^A-Z ]", "").split())

    t1, t2 = tokens(name1), tokens(name2)

    # Token overlap
    inter = len(t1 & t2)
    union = len(t1 | t2)
    jaccard    = inter / union if union else 0
    overlap_r1 = inter / len(t1) if t1 else 0
    overlap_r2 = inter / len(t2) if t2 else 0

    # Character-level similarity (Levenshtein)
    s1, s2 = name1.upper().replace(" ", ""), name2.upper().replace(" ", "")
    m, n = len(s1), len(s2)
    dp = list(range(n + 1))
    for i in range(1, m + 1):
        ndp = [i] + [0] * n
        for j in range(1, n + 1):
            cost = 0 if s1[i-1] == s2[j-1] else 1
            ndp[j] = min(ndp[j-1]+1, dp[j]+1, dp[j-1]+cost)
        dp = ndp
    lev_dist = dp[n]
    lev_sim  = 1 - lev_dist / max(m, n, 1)

    # Longest common subsequence ratio
    dp2 = [[0]*(n+1) for _ in range(m+1)]
    for i in range(1,m+1):
        for j in range(1,n+1):
            dp2[i][j] = dp2[i-1][j-1]+1 if s1[i-1]==s2[j-1] else max(dp2[i-1][j], dp2[i][j-1])
    lcs_ratio = dp2[m][n] / max(m, n, 1)

    # Token count diff
    tok_diff = abs(len(t1) - len(t2))

    return {
        "jaccard": jaccard, "overlap_r1": overlap_r1, "overlap_r2": overlap_r2,
        "lev_sim": lev_sim, "lcs_ratio": lcs_ratio,
        "tok_diff": tok_diff,
        "n1_len": len(s1), "n2_len": len(s2),
        "same_first_token": int(bool(t1 & t2)),
    }

def generate_name_dataset(n=2000):
    records = []
    all_names = [rand_name(random.choice([2,2,3])) for _ in range(300)]

    for _ in range(n):
        base = random.choice(all_names)
        tokens_base = base.split()

        # Positive (match) cases
        # 1. Exact match
        records.append({"n1": base, "n2": base, "match": 1})
        # 2. Case variation
        records.append({"n1": base, "n2": base.title(), "match": 1})
        # 3. Extra middle name
        mid = random.choice(INDIAN_FIRST)
        extended = tokens_base[0] + " " + mid + " " + " ".join(tokens_base[1:])
        records.append({"n1": base, "n2": extended, "match": 1})
        # 4. Missing middle
        if len(tokens_base) >= 3:
            short = tokens_base[0] + " " + tokens_base[-1]
            records.append({"n1": base, "n2": short, "match": 1})
        # 5. Minor typo (swap one char)
        if len(tokens_base[0]) > 2:
            typo_name = tokens_base[0][:-1] + tokens_base[0][-1] + " " + " ".join(tokens_base[1:])
            records.append({"n1": base, "n2": typo_name, "match": 1})

        # Negative (no match) cases
        other = base
        while other == base:
            other = random.choice(all_names)
        records.append({"n1": base, "n2": other, "match": 0})
        # Different first + same last
        diff_first = random.choice(INDIAN_FIRST)
        if tokens_base:
            records.append({"n1": base, "n2": diff_first + " " + tokens_base[-1], "match": 0})

    df = pd.DataFrame(records).drop_duplicates()
    return df

def train_name_matcher(df_names):
    print("\n" + "═"*60)
    print("  NAME MATCH SCORER TRAINING")
    print("═"*60)

    X_raw = [name_features(r["n1"], r["n2"]) for _, r in df_names.iterrows()]
    X = pd.DataFrame(X_raw).fillna(0)
    y = df_names["match"].values
    print(f"  Dataset: {len(df_names)} pairs | Positive: {y.sum()} | Negative: {(1-y).sum()}")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    clf = GradientBoostingClassifier(
        n_estimators=300, max_depth=5, learning_rate=0.08,
        subsample=0.8, random_state=42
    )

    # 5-Fold CV
    print("\n  [5-Fold Cross-Validation]")
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_acc = cross_val_score(clf, X, y, cv=cv, scoring="accuracy", n_jobs=-1)
    cv_f1  = cross_val_score(clf, X, y, cv=cv, scoring="f1",       n_jobs=-1)
    print(f"  Accuracy CV: {cv_acc.mean():.4f} ± {cv_acc.std():.4f}")
    print(f"  F1       CV: {cv_f1.mean():.4f}  ± {cv_f1.std():.4f}")

    clf.fit(X_train, y_train)
    y_pred  = clf.predict(X_test)
    y_proba = clf.predict_proba(X_test)[:, 1]

    acc  = accuracy_score(y_test, y_pred)
    prec = precision_score(y_test, y_pred, zero_division=0)
    rec  = recall_score(y_test, y_pred, zero_division=0)
    f1   = f1_score(y_test, y_pred, zero_division=0)

    print(f"\n  ── Test Set Results ──")
    print(f"  Accuracy  : {acc:.4f}  ({acc*100:.2f}%)")
    print(f"  Precision : {prec:.4f}")
    print(f"  Recall    : {rec:.4f}")
    print(f"  F1 Score  : {f1:.4f}")

    report = classification_report(y_test, y_pred,
                                    target_names=["No Match","Match"],
                                    zero_division=0)
    print("\n  Per-Class Report:\n", report)

    # Feature importance
    fi = pd.Series(clf.feature_importances_, index=X.columns).sort_values(ascending=False)
    print("  Top Feature Importances:")
    print(fi.head(8).to_string())

    # Save
    model_path = MODELS_DIR / "name_matcher.pkl"
    joblib.dump({"model": clf, "feature_names": list(X.columns)}, model_path)
    print(f"\n  ✅ Model saved → {model_path}")

    return {
        "accuracy": round(acc,4), "precision": round(prec,4),
        "recall": round(rec,4), "f1": round(f1,4),
        "cv_accuracy_mean": round(cv_acc.mean(),4),
        "cv_f1_mean": round(cv_f1.mean(),4),
        "classification_report": report,
        "top_features": fi.head(8).to_dict(),
    }


# ════════════════════════════════════════════════════════════════════════════════
# 5.  MAIN
# ════════════════════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    print("\n" + "█"*60)
    print("   SmartPark Pro — ML Model Training")
    print("█"*60)

    # ── Document Classifier ──
    print("\n  Generating document dataset (600 samples/class × 6 classes)...")
    df_docs = generate_dataset(n_per_class=600)
    doc_metrics = train_document_classifier(df_docs)

    # ── Name Matcher ──
    print("\n  Generating name-match dataset...")
    df_names = generate_name_dataset(n=2000)
    name_metrics = train_name_matcher(df_names)

    # ── Save full training report ──
    report = {
        "document_classifier": doc_metrics,
        "name_matcher": name_metrics,
    }
    report_path = MODELS_DIR / "training_report.json"
    with open(report_path, "w") as f:
        json.dump(report, f, indent=2)

    print("\n" + "█"*60)
    print("   TRAINING COMPLETE — SUMMARY")
    print("█"*60)
    print(f"\n  Document Classifier:")
    print(f"    Accuracy  : {doc_metrics['accuracy']:.4f}")
    print(f"    Precision : {doc_metrics['precision']:.4f}")
    print(f"    Recall    : {doc_metrics['recall']:.4f}")
    print(f"    F1 Weighted: {doc_metrics['f1_weighted']:.4f}")
    print(f"    F1 Macro  : {doc_metrics['f1_macro']:.4f}")
    print(f"\n  Name Matcher:")
    print(f"    Accuracy  : {name_metrics['accuracy']:.4f}")
    print(f"    Precision : {name_metrics['precision']:.4f}")
    print(f"    Recall    : {name_metrics['recall']:.4f}")
    print(f"    F1 Score  : {name_metrics['f1']:.4f}")
    print(f"\n  Full report → {report_path}")
    print("█"*60 + "\n")
