const test = require('node:test');
const assert = require('node:assert/strict');
const { computeNameMatch } = require('../controllers/aiController');

test('matches first-name/last-name pattern for PAN-style names', () => {
  assert.equal(computeNameMatch('RAHUL KUMAR', 'Rahul Kumar'), true);
  assert.equal(computeNameMatch('KUMAR RAHUL', 'Rahul Kumar'), true);
  assert.equal(computeNameMatch('R KUMAR', 'Rahul Kumar'), false);
  assert.equal(computeNameMatch('ANITA SHARMA', 'Anita Verma'), false);
});
