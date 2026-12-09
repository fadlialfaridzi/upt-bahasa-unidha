import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { otpEmailTemplate, sendMail } from '../src/utils/mailer.js';

const mailEnvKeys = [
  'MAILTRAP_API_URL',
  'MAILTRAP_API_KEY',
  'MAILTRAP_FROM_EMAIL',
  'MAILTRAP_FROM_NAME',
];
const originalEnv = Object.fromEntries(mailEnvKeys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  mock.restoreAll();
});

test('email sending requires a configured API key and verified sender', async () => {
  delete process.env.MAILTRAP_API_KEY;
  delete process.env.MAILTRAP_FROM_EMAIL;
  const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}'));

  await assert.rejects(
    sendMail({ to: 'user@example.com', subject: 'Test', html: '<p>Test</p>' }),
    /MAILTRAP_API_KEY dan MAILTRAP_FROM_EMAIL wajib dikonfigurasi/,
  );
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('email sending uses the configured HTTPS Mailtrap endpoint', async () => {
  process.env.MAILTRAP_API_URL = 'https://send.api.mailtrap.io/api/send';
  process.env.MAILTRAP_API_KEY = 'test-mailtrap-token';
  process.env.MAILTRAP_FROM_EMAIL = 'noreply@example.com';
  const fetchMock = mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, process.env.MAILTRAP_API_URL);
    assert.equal(options.headers.Authorization, 'Bearer test-mailtrap-token');
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const result = await sendMail({
    to: 'user@example.com',
    subject: 'Test',
    html: '<p>Test</p>',
  });

  assert.deepEqual(result, { success: true });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('email sending surfaces Mailtrap authentication failures', async () => {
  process.env.MAILTRAP_API_URL = 'https://send.api.mailtrap.io/api/send';
  process.env.MAILTRAP_API_KEY = 'test-mailtrap-token';
  process.env.MAILTRAP_FROM_EMAIL = 'noreply@example.com';
  const fetchMock = mock.method(globalThis, 'fetch', async () => new Response(
    JSON.stringify({ success: false, errors: ['Unauthorized'] }),
    { status: 401, headers: { 'Content-Type': 'application/json' } },
  ));

  await assert.rejects(
    sendMail({ to: 'user@example.com', subject: 'Test', html: '<p>Test</p>' }),
    /Mailtrap error 401/,
  );
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('email sending rejects an HTTP endpoint before sending credentials', async () => {
  process.env.MAILTRAP_API_URL = 'http://mailtrap.test/api/send';
  process.env.MAILTRAP_API_KEY = 'test-mailtrap-token';
  process.env.MAILTRAP_FROM_EMAIL = 'noreply@example.com';
  const fetchMock = mock.method(globalThis, 'fetch', async () => new Response('{}'));

  await assert.rejects(
    sendMail({ to: 'user@example.com', subject: 'Test', html: '<p>Test</p>' }),
    /MAILTRAP_API_URL harus menggunakan HTTPS/,
  );
  assert.equal(fetchMock.mock.callCount(), 0);
});

test('registration OTP email uses verification wording and escapes recipient names', () => {
  const template = otpEmailTemplate('<Nama>', '012345', 10, 'registration');

  assert.match(template.subject, /Verifikasi Email/);
  assert.match(template.html, /memverifikasi alamat email/);
  assert.match(template.html, /&lt;Nama&gt;/);
  assert.doesNotMatch(template.html, /<strong><Nama><\/strong>/);
});
