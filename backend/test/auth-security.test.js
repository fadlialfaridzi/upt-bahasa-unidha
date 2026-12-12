import test from 'node:test';
import assert from 'node:assert/strict';
import { generateOtp, hashOtp, normalizeEmail, verifyOtp } from '../src/utils/auth-security.js';

test('email normalization trims whitespace and lowercases the address', () => {
  assert.equal(normalizeEmail('  User@Example.COM  '), 'user@example.com');
});

test('OTP generation returns a zero-padded six-digit code', () => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    assert.match(generateOtp(), /^\d{6}$/);
  }
});

test('OTP hashes verify only the matching code and secret', () => {
  const record = { kode_hash: hashOtp('004281', 'test-secret') };

  assert.notEqual(record.kode_hash, '004281');
  assert.equal(verifyOtp('004281', record, 'test-secret'), true);
  assert.equal(verifyOtp('004280', record, 'test-secret'), false);
  assert.equal(verifyOtp('004281', record, 'different-secret'), false);
  assert.equal(verifyOtp('4281', record, 'test-secret'), false);
});

test('OTP verification rejects records without a stored hash', () => {
  assert.equal(verifyOtp('123456', { kode: '123456' }, 'test-secret'), false);
  assert.equal(verifyOtp('123456', {}, 'test-secret'), false);
  assert.equal(verifyOtp('123456', null, 'test-secret'), false);
});
