import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../src/lib/prisma.js';
import {
  getProfile,
  grantRoleEkstra,
  changePassword,
  forgotPassword,
  login,
  register,
  resetPassword,
  requestRegistrationOtp,
  uploadFotoProfilHandler,
  switchRole,
  updateProfile,
  verifyRegistrationOtp,
  verifyOtp,
} from '../src/controllers/auth.controller.js';
import { hashOtp } from '../src/utils/auth-security.js';

const restorers = [];
const originalJwtSecret = process.env.JWT_SECRET;
const mailEnvironmentKeys = ['MAILTRAP_API_URL', 'MAILTRAP_API_KEY', 'MAILTRAP_FROM_EMAIL'];
const originalMailEnvironment = Object.fromEntries(
  mailEnvironmentKeys.map((key) => [key, process.env[key]]),
);

const createResponse = () => ({
  statusCode: 200,
  body: null,
  headers: {},
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
  setHeader(name, value) {
    this.headers[name] = value;
    return this;
  },
});

const replaceMethod = (target, key, implementation) => {
  const original = target[key];
  target[key] = implementation;
  restorers.push(() => {
    target[key] = original;
  });
};

const replaceAuthRateQueries = (countImplementation = async () => 0) => {
  replaceMethod(prisma.audit_log, 'count', countImplementation);
  replaceMethod(prisma.audit_log, 'findFirst', async () => null);
  replaceMethod(prisma.audit_log, 'create', async () => ({}));
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  for (const key of mailEnvironmentKeys) {
    if (originalMailEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = originalMailEnvironment[key];
  }
});

test('registration OTP request returns conflict for an already registered normalized email', async () => {
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findFirst', async (args) => {
    assert.equal(args.where.email.equals, 'user@example.test');
    return { id_pengguna: 15 };
  });
  const res = createResponse();

  await requestRegistrationOtp({
    body: { email: '  User@Example.Test ' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /Email sudah terdaftar/);
});

test('registration OTP verification consumes a valid OTP and issues a purpose-bound token', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries();
  let consumed;
  replaceMethod(prisma.otp_reset, 'findFirst', async () => ({
    id: 8,
    email: 'user@example.test',
    tujuan: 'registration',
    kode: '',
    kode_hash: hashOtp('004281', process.env.JWT_SECRET),
    percobaan: 0,
    expired_at: new Date(Date.now() + 60_000),
  }));
  replaceMethod(prisma.otp_reset, 'updateMany', async ({ where, data }) => {
    consumed = { where, data };
    return { count: 1 };
  });
  const res = createResponse();

  await verifyRegistrationOtp({
    body: { email: ' USER@example.test ', kode: '004281' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'Email berhasil diverifikasi');
  assert.deepEqual(jwt.verify(res.body.registration_token, process.env.JWT_SECRET), {
    email: 'user@example.test',
    purpose: 'register_account',
    iat: jwt.decode(res.body.registration_token).iat,
    exp: jwt.decode(res.body.registration_token).exp,
  });
  assert.deepEqual(consumed.data, { used: true });
  assert.equal(consumed.where.id, 8);
});

test('invalid OTP increments its attempt counter and records a failed verification event', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries();
  let attemptUpdate;
  replaceMethod(prisma.otp_reset, 'findFirst', async () => ({
    id: 9,
    email: 'user@example.test',
    tujuan: 'registration',
    kode: '',
    kode_hash: hashOtp('654321', process.env.JWT_SECRET),
    percobaan: 1,
    expired_at: new Date(Date.now() + 60_000),
  }));
  replaceMethod(prisma.otp_reset, 'updateMany', async (args) => {
    attemptUpdate = args;
    return { count: 1 };
  });
  const res = createResponse();

  await verifyRegistrationOtp({
    body: { email: 'user@example.test', kode: '111111' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(attemptUpdate.data, {
    percobaan: { increment: 1 },
  });
});

test('OTP verification returns rate limit response before reading an OTP record', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries(async (args) => (
    args.where.email_aktor ? 5 : 0
  ));
  let otpRead = false;
  replaceMethod(prisma.otp_reset, 'findFirst', async () => {
    otpRead = true;
    return null;
  });
  const res = createResponse();

  await verifyRegistrationOtp({
    body: { email: 'user@example.test', kode: '123456' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['Retry-After'], '900');
  assert.equal(otpRead, false);
});

test('password-reset OTP verification rejects expired codes and records the failure', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries();
  replaceMethod(prisma.otp_reset, 'findFirst', async (args) => {
    assert.equal(args.where.tujuan, 'reset_password');
    return {
      id: 21,
      email: 'user@example.test',
      tujuan: 'reset_password',
      kode_hash: hashOtp('123456', process.env.JWT_SECRET),
      percobaan: 0,
      expired_at: new Date(Date.now() - 1000),
    };
  });
  let verifyFailureLogged = false;
  replaceMethod(prisma.audit_log, 'create', async ({ data }) => {
    verifyFailureLogged = data.aksi === 'otp_verifikasi_gagal';
  });
  const res = createResponse();

  await verifyOtp({
    body: { email: 'user@example.test', kode: '123456' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /kedaluwarsa/);
  assert.equal(verifyFailureLogged, true);
});

test('the fifth incorrect OTP attempt consumes the code', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries();
  replaceMethod(prisma.otp_reset, 'findFirst', async () => ({
    id: 22,
    email: 'user@example.test',
    tujuan: 'reset_password',
    kode_hash: hashOtp('654321', process.env.JWT_SECRET),
    percobaan: 4,
    expired_at: new Date(Date.now() + 60_000),
  }));
  let attemptUpdate;
  replaceMethod(prisma.otp_reset, 'updateMany', async (args) => {
    attemptUpdate = args;
    return { count: 1 };
  });
  const res = createResponse();

  await verifyOtp({
    body: { email: 'user@example.test', kode: '111111' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 400);
  assert.deepEqual(attemptUpdate.data, {
    percobaan: { increment: 1 },
    used: true,
  });
});

test('password-reset OTP verification issues a reset-purpose token after consuming the code', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries();
  replaceMethod(prisma.otp_reset, 'findFirst', async (args) => {
    assert.equal(args.where.tujuan, 'reset_password');
    return {
      id: 23,
      email: 'user@example.test',
      tujuan: 'reset_password',
      kode_hash: hashOtp('008642', process.env.JWT_SECRET),
      percobaan: 0,
      expired_at: new Date(Date.now() + 60_000),
    };
  });
  let consumed;
  replaceMethod(prisma.otp_reset, 'updateMany', async ({ where, data }) => {
    consumed = { where, data };
    return { count: 1 };
  });
  const res = createResponse();

  await verifyOtp({
    body: { email: 'user@example.test', kode: '008642' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(jwt.verify(res.body.reset_token, process.env.JWT_SECRET).purpose, 'reset_password');
  assert.equal(consumed.where.id, 23);
  assert.deepEqual(consumed.data, { used: true });
});

test('login authenticates active users, signs role claims, and writes a success audit event', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findFirst', async () => ({
    id_pengguna: 17,
    nama_lengkap: 'Peserta Uji',
    email: 'user@example.test',
    no_hp: null,
    nim: '2311523001',
    nik: '1234567890123456',
    program_studi: 'Sastra Inggris',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('1995-01-01T00:00:00.000Z'),
    jenis_kelamin: 'L',
    foto_profil: null,
    tipe_pengguna: 'mahasiswa',
    status_aktif: true,
    password_hash: await bcrypt.hash('Password123!', 4),
    role: { nama_role: 'peserta' },
    role_ekstra: null,
  }));
  const res = createResponse();

  await login({
    body: { email: ' USER@example.test ', password: 'Password123!' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'Login berhasil');
  assert.deepEqual(
    (({ iat, exp, ...claims }) => claims)(jwt.verify(res.body.token, process.env.JWT_SECRET)),
    { id: 17, email: 'user@example.test', role: 'peserta' },
  );
  assert.equal(res.body.data.nama_lengkap, 'Peserta Uji');
  assert.equal(res.body.data.password_hash, undefined);
});

test('login denies inactive accounts after password verification', async () => {
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findFirst', async () => ({
    id_pengguna: 17,
    email: 'user@example.test',
    password_hash: await bcrypt.hash('Password123!', 4),
    status_aktif: false,
    role: { nama_role: 'peserta' },
    role_ekstra: null,
  }));
  const res = createResponse();

  await login({
    body: { email: 'user@example.test', password: 'Password123!' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 403);
  assert.equal(res.body.message, 'Akun dinonaktifkan. Hubungi admin UPT.');
});

test('profile update rejects invalid identity data before opening a transaction', async () => {
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const cases = [
    [{ nama_lengkap: 'Al' }, /Nama lengkap minimal/],
    [{ nik: '123' }, /NIK harus 16 digit/],
    [{ no_hp: 'abc' }, /Nomor WhatsApp tidak valid/],
  ];

  for (const [body, expected] of cases) {
    const res = createResponse();
    await updateProfile({ user: { id: 17 }, body }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, expected);
  }
  assert.equal(transaction.mock.callCount(), 0);
});

test('profile endpoint returns not-found for an account that no longer exists', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => null);
  const res = createResponse();

  await getProfile({ user: { id: 17 } }, res);

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, 'Pengguna tidak ditemukan');
});

test('registration creates a participant account only when the verified-email token matches', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  const registrationToken = jwt.sign(
    { email: 'new-user@example.test', purpose: 'register_account' },
    process.env.JWT_SECRET,
    { expiresIn: '15m' },
  );
  replaceMethod(prisma.pengguna, 'findFirst', async () => null);
  let createdData;
  const tx = {
    pengguna: {
      create: async ({ data }) => {
        createdData = data;
        return {
          id_pengguna: 31,
          ...data,
          role: { nama_role: 'peserta' },
          role_ekstra: null,
        };
      },
    },
    audit_log: { create: async () => ({}) },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await register({
    body: {
      registration_token: registrationToken,
      nama_lengkap: '  Peserta Baru  ',
      email: 'NEW-USER@example.test',
      password: 'Password123!',
      tipe_pengguna: 'mahasiswa',
      nim: '2311523001',
      program_studi: 'Sastra Inggris',
      no_hp: '+628123456789',
    },
    user: { id: 2 },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.nama_lengkap, 'Peserta Baru');
  assert.equal(res.body.data.email, 'new-user@example.test');
  assert.equal(res.body.data.role, 'peserta');
  assert.equal(res.body.data.password_hash, undefined);
  assert.equal(createdData.nama_lengkap, 'Peserta Baru');
  assert.equal(createdData.nim, '2311523001');
  assert.equal(createdData.tipe_pengguna, 'mahasiswa');
  assert.notEqual(createdData.password_hash, 'Password123!');
});

test('password reset verifies a reset-purpose token and persists only a password hash', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  const resetToken = jwt.sign(
    { email: 'user@example.test', purpose: 'reset_password' },
    process.env.JWT_SECRET,
    { expiresIn: '15m' },
  );
  replaceMethod(prisma.pengguna, 'findFirst', async () => ({
    id_pengguna: 17,
    email: 'user@example.test',
  }));
  let savedPasswordHash;
  const tx = {
    pengguna: {
      update: async ({ data }) => {
        savedPasswordHash = data.password_hash;
      },
    },
    audit_log: { create: async () => ({}) },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await resetPassword({
    body: { reset_token: resetToken, password_baru: 'NewPassword123!' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /Password berhasil diubah/);
  assert.notEqual(savedPasswordHash, 'NewPassword123!');
  assert.equal(await bcrypt.compare('NewPassword123!', savedPasswordHash), true);
});

test('switch role exchanges permitted staff roles and returns a JWT for the selected role', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  let userLookups = 0;
  replaceMethod(prisma.pengguna, 'findUnique', async () => {
    userLookups += 1;
    return {
      id_pengguna: 17,
      nama_lengkap: 'Dosen Uji',
      email: 'dosen@example.test',
      tipe_pengguna: 'internal',
      role: { id_role: userLookups === 1 ? 2 : 3, nama_role: userLookups === 1 ? 'pengajar' : 'staf_upt' },
      role_ekstra: { id_role: 3, nama_role: 'staf_upt' },
    };
  });
  replaceMethod(prisma.role, 'findUnique', async ({ where }) => (
    where.nama_role === 'staf_upt'
      ? { id_role: 3, nama_role: 'staf_upt' }
      : { id_role: 2, nama_role: 'pengajar' }
  ));
  const tx = {
    pengguna: { update: async () => ({}) },
    audit_log: { create: async () => ({}) },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await switchRole({
    user: { id: 17 },
    body: { target_role: 'staf_upt' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(jwt.verify(res.body.token, process.env.JWT_SECRET).role, 'staf_upt');
  assert.equal(res.body.data.role, 'staf_upt');
});

test('extra-role grant rejects unsupported role combinations before database writes', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 18,
    role: { nama_role: 'peserta' },
  }));
  const res = createResponse();

  await grantRoleEkstra({
    user: { id: 1 },
    body: { id_pengguna: 18, nama_role_ekstra: 'pengajar' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Akun Mahasiswa tidak dapat/i);
});

test('profile update persists only allowed normalized fields and audits the changed field names', async () => {
  let updatedData;
  let auditEvent;
  const updatedUser = {
    id_pengguna: 17,
    nama_lengkap: 'Nama Baru',
    email: 'user@example.test',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('1995-01-01T00:00:00.000Z'),
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2311523001',
    program_studi: 'Sastra Inggris',
    tipe_pengguna: 'mahasiswa',
    foto_profil: 'uploads/profile.jpg',
    role: { nama_role: 'peserta' },
    role_ekstra: null,
  };
  const tx = {
    pengguna: {
      update: async ({ data }) => {
        updatedData = data;
        return updatedUser;
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await updateProfile({
    user: { id: 17, email: 'user@example.test' },
    ip: '127.0.0.1',
    body: {
      nama_lengkap: '  Nama Baru  ',
      tanggal_lahir: '1995-01-01',
      email: 'attacker@example.test',
      role: 'super_admin',
      password_hash: 'do-not-accept',
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(updatedData.nama_lengkap, 'Nama Baru');
  assert.equal(updatedData.tanggal_lahir.toISOString(), '1995-01-01T00:00:00.000Z');
  assert.equal(updatedData.email, undefined);
  assert.equal(updatedData.role, undefined);
  assert.equal(updatedData.password_hash, undefined);
  assert.deepEqual(JSON.parse(auditEvent.detail).field_diubah, ['nama_lengkap', 'tanggal_lahir']);
  assert.equal(res.body.data.password_hash, undefined);
});

test('password change requires the current password and saves a verified new hash', async () => {
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 17,
    nama_lengkap: 'Peserta Uji',
    email: 'user@example.test',
    password_hash: await bcrypt.hash('CurrentPassword123!', 4),
  }));
  let savedPasswordHash;
  let auditEvent;
  const tx = {
    pengguna: {
      update: async ({ data }) => {
        savedPasswordHash = data.password_hash;
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await changePassword({
    user: { id: 17, email: 'USER@example.test' },
    ip: '127.0.0.1',
    body: { password_lama: 'CurrentPassword123!', password_baru: 'Replacement123!' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(await bcrypt.compare('Replacement123!', savedPasswordHash), true);
  assert.equal(await bcrypt.compare('CurrentPassword123!', savedPasswordHash), false);
  assert.equal(auditEvent.aksi, 'ubah_password');
});

test('password change blocks attempts at the rate limit before reading the account', async () => {
  replaceAuthRateQueries(async () => 5);
  let userRead = false;
  replaceMethod(prisma.pengguna, 'findUnique', async () => {
    userRead = true;
    return null;
  });
  const res = createResponse();

  await changePassword({
    user: { id: 17, email: 'user@example.test' },
    body: { password_lama: 'WrongPassword123!', password_baru: 'Replacement123!' },
  }, res);

  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['Retry-After'], '900');
  assert.equal(userRead, false);
});

test('forgot-password response does not disclose an unregistered email', async () => {
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findFirst', async () => null);
  const res = createResponse();

  await forgotPassword({ body: { email: 'unknown@example.test' }, ip: '127.0.0.1' }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'Jika email terdaftar, kode OTP akan dikirimkan.');
});

test('profile-photo upload rejects a missing file before database access', async () => {
  let userRead = false;
  replaceMethod(prisma.pengguna, 'findUnique', async () => {
    userRead = true;
    return null;
  });
  const res = createResponse();

  await uploadFotoProfilHandler({ user: { id: 17 } }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'File pas foto wajib dipilih');
  assert.equal(userRead, false);
});

test('registration OTP stores only a hash and sends through the mocked HTTPS provider', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  process.env.MAILTRAP_API_URL = 'https://mailtrap.example.test/api/send';
  process.env.MAILTRAP_API_KEY = 'test-api-key';
  process.env.MAILTRAP_FROM_EMAIL = 'no-reply@example.test';
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findFirst', async () => null);
  let savedOtp;
  replaceMethod(prisma.otp_reset, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.otp_reset, 'create', async ({ data }) => {
    savedOtp = data;
    return { id: 44 };
  });
  let sentMessage;
  mock.method(globalThis, 'fetch', async (url, options) => {
    sentMessage = { url, options, payload: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ message_ids: ['test-message'] }) };
  });
  const res = createResponse();

  await requestRegistrationOtp({
    body: { email: ' NewUser@example.test ' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(savedOtp.email, 'newuser@example.test');
  assert.equal(savedOtp.kode, '');
  assert.match(savedOtp.kode_hash, /^[a-f0-9]{64}$/);
  assert.ok(savedOtp.expired_at instanceof Date);
  assert.equal(sentMessage.url, process.env.MAILTRAP_API_URL);
  assert.equal(sentMessage.options.headers.Authorization, 'Bearer test-api-key');
  assert.equal(sentMessage.payload.to[0].email, 'newuser@example.test');
  assert.match(sentMessage.payload.subject, /Verifikasi Email/);
});

test('failed registration OTP delivery invalidates the OTP and returns a safe error', async () => {
  process.env.JWT_SECRET = 'test-only-secret';
  process.env.MAILTRAP_API_URL = 'https://mailtrap.example.test/api/send';
  process.env.MAILTRAP_API_KEY = 'test-api-key';
  process.env.MAILTRAP_FROM_EMAIL = 'no-reply@example.test';
  replaceAuthRateQueries();
  replaceMethod(prisma.pengguna, 'findFirst', async () => null);
  let otpInvalidated;
  replaceMethod(prisma.otp_reset, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.otp_reset, 'create', async () => ({ id: 45 }));
  replaceMethod(prisma.otp_reset, 'update', async (args) => {
    otpInvalidated = args;
  });
  mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status: 401,
    text: async () => '{"errors":["Unauthorized"]}',
  }));
  mock.method(console, 'error', () => {});
  const res = createResponse();

  await requestRegistrationOtp({
    body: { email: 'newuser@example.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.message, 'Gagal mengirim kode verifikasi. Silakan coba lagi.');
  assert.deepEqual(otpInvalidated, {
    where: { id: 45 },
    data: { used: true },
  });
});
