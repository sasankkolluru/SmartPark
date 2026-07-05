const axios = require('axios');

async function testBooking() {
  try {
    console.log('Testing booking endpoint...');
    // We will simulate a fake slot ID and user ID for this test.
    // In reality, this would use real ObjectIds from the database.
    // For a pure test without real DB lookup, this might fail unless we initialize slots.
    
    // Test Python Microservice directly
    console.log('\n--- Testing Python QR Microservice ---');
    const qrRes = await axios.post('http://localhost:8000/generate-qr', {
      booking_id: 'TEST1234',
      user_name: 'Jane Doe',
      email: 'jane@example.com',
      phone: '0987654321',
      vehicle_number: 'TS 09 XY 9876',
      vehicle_type: 'Car',
      zone: 'A',
      slot_number: '12',
      start_time: new Date().toISOString(),
      end_time: new Date(Date.now() + 3*3600*1000).toISOString(),
      amount: '50',
      status: 'Active'
    });
    console.log('Success! Received QR Code Base64 Data (truncated):');
    console.log(qrRes.data.qr_code_base64.substring(0, 50) + '...');
    
  } catch (error) {
    console.error('Test Failed:', error.message);
  }
}

testBooking();
