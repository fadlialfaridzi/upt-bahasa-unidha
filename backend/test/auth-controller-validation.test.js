import test from 'node:test';
import assert from 'node:assert/strict';
import {
  login,
  register,
  requestRegistrationOtp,
  resetPassword,
  verifyRegistrationOtp,
} from '../src/controllers/auth.controller.js';

const createResponse = () => ({
  statusCode: 200,
  body: undefined,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
  setHeader() {},
});

test('registration OTP request normalizes valid email and rejects malformed addresses', async () => {
  const invalidResponse = createResponse();
  await requestRegistrationOtp({ body: { email: 'not-an-email' } }, invalidResponse);
  assert.equal(invalidResponse.statusCode, 400);
  assert.deepEqual(invalidResponse.body, { message: 'Format email tidak valid' });

  const tooLongResponse = createResponse();
  await requestRegistrationOtp({ body: { email: `${'a'.repeat(90)}@example.com` } }, tooLongResponse);
  assert.equal(tooLongResponse.statusCode, 400);
});

test('registration OTP verification rejects invalid email before querying OTP records', async () => {
  const response = createResponse();
  await verifyRegistrationOtp({ body: { email: 'invalid', kode: '123456' } }, response);

  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, { message: 'Email dan kode OTP tidak valid' });
});

test('registration validates required identity and password fields before token verification', async () => {
  const cases = [
    [{ registration_token: 'invalid', nama_lengkap: 'A', email: 'user@example.test', password: 'password123' }, /3 sampai 100 karakter/],
    [{ registration_token: 'invalid', nama_lengkap: 'Peserta Uji', email: 'invalid', password: 'password123' }, /Format email tidak valid/],
    [{ registration_token: 'invalid', nama_lengkap: 'Peserta Uji', email: 'user@example.test', password: 'short' }, /8 sampai 256 karakter/],
  ];

  for (const [body, expectedMessage] of cases) {
    const response = createResponse();
    await register({ body }, response);
    assert.equal(response.statusCode, 400);
    assert.match(response.body.message, expectedMessage);
  }
});

test('login rejects missing or oversized credentials before database access', async () => {
  const missingEmail = createResponse();
  await login({ body: { email: '', password: 'password123' } }, missingEmail);
  assert.equal(missingEmail.statusCode, 400);

  const oversizedPassword = createResponse();
  await login({
    body: { email: 'user@example.test', password: 'x'.repeat(257) },
  }, oversizedPassword);
  assert.equal(oversizedPassword.statusCode, 400);
});

test('password reset requires a token and a bounded password before processing', async () => {
  const missingFieldsResponse = createResponse();
  await resetPassword({ body: { password_baru: 'long-enough-password' } }, missingFieldsResponse);
  assert.equal(missingFieldsResponse.statusCode, 400);

  const tooShortResponse = createResponse();
  await resetPassword({
    body: { reset_token: 'invalid-token', password_baru: 'short' },
  }, tooShortResponse);
  assert.equal(tooShortResponse.statusCode, 400);

  const tooLongResponse = createResponse();
  await resetPassword({
    body: { reset_token: 'invalid-token', password_baru: 'x'.repeat(257) },
  }, tooLongResponse);
  assert.equal(tooLongResponse.statusCode, 400);
});
