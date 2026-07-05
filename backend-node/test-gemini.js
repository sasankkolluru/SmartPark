require('dotenv').config();

const MODEL   = 'gemini-2.0-flash';
const API_KEY = process.env.GEMINI_API_KEY;

async function testText() {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`;
  const body = {
    contents: [{ parts: [{ text: 'Say hello' }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 100 }
  };

  const res  = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) });
  const data = await res.json();
  console.log('Full response:', JSON.stringify(data, null, 2).slice(0, 1000));
}

testText().catch(e => console.error('❌ Failed:', e.message));
