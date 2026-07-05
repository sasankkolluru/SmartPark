import urllib.request
import json

print("=" * 50)
print("SMARTPARK PRO - FULL API TEST SUITE")
print("=" * 50)

BASE = "http://localhost:5000"
PY_BASE = "http://localhost:8000"

def get(url, label):
    try:
        with urllib.request.urlopen(url) as r:
            data = json.loads(r.read())
            print(f"\n[PASS] {label}")
            return data
    except Exception as e:
        print(f"\n[FAIL] {label}: {e}")
        return None

def post(url, payload, label):
    try:
        body = json.dumps(payload).encode()
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req) as r:
            data = json.loads(r.read())
            print(f"[PASS] {label}")
            return data
    except Exception as e:
        try:
            err = json.loads(e.read())
            print(f"[INFO] {label}: {err.get('message','')}")
        except:
            print(f"[FAIL] {label}: {e}")
        return None

# TEST 1: Node.js root
get(f"{BASE}/", "Node.js API Root")

# TEST 2: Python root
get(f"{PY_BASE}/", "Python Microservice Root")

# TEST 3: Register a new user
reg = post(f"{BASE}/api/auth/register", {
    "fullName": "Priya Sharma",
    "email": "priya.sharma@test.com",
    "password": "SecurePass@123",
    "phoneNumber": "9123456789",
    "vehicleNumber": "AP09CD5678",
    "vehicleType": "Bike"
}, "User Registration")
if reg:
    print(f"         Email: priya.sharma@test.com | OTP sent (mocked)")

# TEST 4: OTP Verification (mock otp - will fail, that's expected)
post(f"{BASE}/api/auth/verify-otp", {
    "email": "priya.sharma@test.com",
    "otp": "000000"
}, "OTP Verification (expected to fail with wrong OTP)")

# TEST 5: Init parking slots
init = post(f"{BASE}/api/parking/init", {}, "Initialize 200 Parking Slots")
if init:
    print(f"         {init.get('message','')}")

# TEST 6: Get all parking slots
slots = get(f"{BASE}/api/parking/", "Fetch All Parking Slots")
if slots:
    avail = [s for s in slots if s["status"] == "Available"]
    offline = [s for s in slots if s["status"] == "Offline"]
    print(f"         Total: {len(slots)} | Available: {len(avail)} | Offline: {len(offline)}")
    print(f"         Sample: {slots[0]['zone']}{slots[0]['number']} = {slots[0]['status']} | {slots[-1]['zone']}{slots[-1]['number']} = {slots[-1]['status']}")

# TEST 7: QR Code Generation via Python Service
qr = post(f"{PY_BASE}/generate-qr", {
    "booking_id": "BK-2026-001",
    "user_name": "John Doe",
    "email": "john.doe@test.com",
    "phone": "9876543210",
    "vehicle_number": "TS09AB1234",
    "vehicle_type": "Car",
    "zone": "B",
    "slot_number": "22",
    "start_time": "2026-06-30T10:00:00",
    "end_time": "2026-06-30T13:00:00",
    "amount": "50",
    "status": "Active"
}, "QR Code Generation (Booking BK-2026-001)")
if qr:
    b64 = qr.get("qr_code_base64", "")
    print(f"         QR Code Base64 Length: {len(b64)} chars | Preview: {b64[:30]}...")

print("\n" + "=" * 50)
print("TEST SUMMARY COMPLETE")
print("=" * 50)
