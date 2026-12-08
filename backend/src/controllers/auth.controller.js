import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { sendMail, otpEmailTemplate } from '../utils/mailer.js';
import { cekKelengkapanProfil } from '../services/data-diri-toefl.service.js';
import { catatAudit, catatAuditAuth } from '../utils/audit.js';
import { generateOtp, hashOtp, normalizeEmail, verifyOtp as verifyOtpCode } from '../utils/auth-security.js';

const prisma = new PrismaClient();

const ROLE_PESERTA   = 'peserta';
const OTP_PURPOSE_REGISTER = 'registration';
const OTP_PURPOSE_RESET = 'reset_password';
const OTP_WINDOW_MS = 15 * 60 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_EMAIL_SEND_LIMIT = 3;
const OTP_IP_SEND_LIMIT = 10;
const OTP_EMAIL_VERIFY_LIMIT = 5;
const OTP_IP_VERIFY_LIMIT = 30;
const LOGIN_EMAIL_FAILURE_LIMIT = 5;
const LOGIN_IP_FAILURE_LIMIT = 30;
const MAX_OTP_ATTEMPTS = 5;
const REGISTRATION_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Role yang boleh Switch Role: pengajar <-> staf_upt
const SWITCH_ROLE_PAIRS = {
  pengajar: 'staf_upt',
  staf_upt: 'pengajar',
};

// ─── Helper ──────────────────────────────────────────────────────────────────

const toUserResponse = (u) => ({
  id_pengguna:    u.id_pengguna,
  nama_lengkap:   u.nama_lengkap,
  nama:           u.nama_lengkap,     // alias untuk frontend lama
  email:          u.email,
  no_hp:          u.no_hp,
  nim:            u.nim,
  nik:            u.nik,
  program_studi:  u.program_studi,
  tempat_lahir:   u.tempat_lahir,
  tanggal_lahir:  u.tanggal_lahir,
  jenis_kelamin:  u.jenis_kelamin,
  foto_profil:    u.foto_profil ?? null,
  profil_lengkap: cekKelengkapanProfil(u).lengkap,
  tipe_pengguna:  u.tipe_pengguna,
  role:           u.role.nama_role,
  role_ekstra:    u.role_ekstra?.nama_role ?? null,
});

const writeAuthEvent = (req, event) => catatAuditAuth(prisma, req, event);

const countAuthEvents = ({ aksi, entitas, idEntitas, email, ip, since }) =>
  prisma.audit_log.count({
    where: {
      aksi,
      entitas,
      ...(idEntitas ? { id_entitas: idEntitas } : {}),
      ...(email ? { email_aktor: email } : {}),
      ...(ip ? { alamat_ip: ip } : {}),
      waktu: { gte: since },
    },
  });

const rateLimitResponse = (res, seconds, message = 'Terlalu banyak percobaan. Silakan coba kembali setelah jeda.') => {
  const retryAfter = Math.max(1, Math.ceil(seconds));
  res.setHeader('Retry-After', String(retryAfter));
  return res.status(429).json({ message, retry_after_seconds: retryAfter });
};

const checkOtpSendLimit = async (req, email, purpose) => {
  const now = Date.now();
  const since = new Date(now - OTP_WINDOW_MS);
  const [emailCount, ipCount, lastRequest] = await Promise.all([
    countAuthEvents({
      aksi: 'otp_diminta',
      entitas: 'otp',
      idEntitas: purpose,
      email,
      since,
    }),
    countAuthEvents({
      aksi: 'otp_diminta',
      entitas: 'otp',
      idEntitas: purpose,
      ip: req.ip,
      since,
    }),
    prisma.audit_log.findFirst({
      where: {
        aksi: 'otp_diminta',
        entitas: 'otp',
        id_entitas: purpose,
        email_aktor: email,
      },
      orderBy: { waktu: 'desc' },
      select: { waktu: true },
    }),
  ]);

  if (emailCount >= OTP_EMAIL_SEND_LIMIT || ipCount >= OTP_IP_SEND_LIMIT) {
    return Math.ceil(OTP_WINDOW_MS / 1000);
  }
  if (lastRequest) {
    const remaining = OTP_COOLDOWN_MS - (now - lastRequest.waktu.getTime());
    if (remaining > 0) return Math.ceil(remaining / 1000);
  }
  return 0;
};

const checkOtpVerifyLimit = async (req, email, purpose) => {
  const since = new Date(Date.now() - OTP_WINDOW_MS);
  const [emailCount, ipCount] = await Promise.all([
    countAuthEvents({
      aksi: 'otp_verifikasi_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      email,
      since,
    }),
    countAuthEvents({
      aksi: 'otp_verifikasi_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      ip: req.ip,
      since,
    }),
  ]);
  return emailCount >= OTP_EMAIL_VERIFY_LIMIT || ipCount >= OTP_IP_VERIFY_LIMIT;
};

const createAndSendOtp = async (req, { email, purpose, nama }) => {
  const menitBerlaku = Math.min(60, Math.max(1, Number.parseInt(process.env.OTP_EXPIRES_MINUTES, 10) || 10));
  await prisma.otp_reset.updateMany({
    where: { email, tujuan: purpose, used: false },
    data: { used: true },
  });

  const code = generateOtp();
  const otp = await prisma.otp_reset.create({
    data: {
      email,
      kode: '',
      kode_hash: hashOtp(code, process.env.JWT_SECRET),
      tujuan: purpose,
      expired_at: new Date(Date.now() + menitBerlaku * 60 * 1000),
    },
  });

  try {
    await sendMail({
      to: email,
      toName: nama || email,
      ...otpEmailTemplate(
        nama || email,
        code,
        menitBerlaku,
        purpose === OTP_PURPOSE_REGISTER ? 'registration' : 'reset_password',
      ),
    });
  } catch (error) {
    await prisma.otp_reset.update({ where: { id: otp.id }, data: { used: true } });
    await writeAuthEvent(req, {
      aksi: 'otp_pengiriman_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      emailAktor: email,
      detail: { tujuan: purpose },
    });
    throw error;
  }

  await writeAuthEvent(req, {
    aksi: 'otp_dikirim',
    entitas: 'otp',
    idEntitas: purpose,
    emailAktor: email,
    detail: { tujuan: purpose },
  });
};

const verifyOtpForPurpose = async (req, emailInput, codeInput, purpose) => {
  const email = normalizeEmail(emailInput);
  const code = String(codeInput ?? '').trim();
  if (!REGISTRATION_EMAIL_RE.test(email) || email.length > 100) {
    return { error: 'Email dan kode OTP tidak valid', status: 400 };
  }

  if (await checkOtpVerifyLimit(req, email, purpose)) {
    return {
      error: 'Terlalu banyak percobaan OTP. Silakan coba kembali setelah 15 menit.',
      status: 429,
      retryAfter: Math.ceil(OTP_WINDOW_MS / 1000),
    };
  }
  if (!/^\d{6}$/.test(code)) {
    await writeAuthEvent(req, {
      aksi: 'otp_verifikasi_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      emailAktor: email,
      detail: { tujuan: purpose },
    });
    return { error: 'Email dan kode OTP tidak valid', status: 400 };
  }

  const otp = await prisma.otp_reset.findFirst({
    where: { email, tujuan: purpose, used: false, percobaan: { lt: MAX_OTP_ATTEMPTS } },
    orderBy: { created_at: 'desc' },
  });

  if (!otp || otp.expired_at.getTime() <= Date.now()) {
    await writeAuthEvent(req, {
      aksi: 'otp_verifikasi_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      emailAktor: email,
      detail: { tujuan: purpose },
    });
    return { error: 'Kode OTP tidak valid atau sudah kedaluwarsa. Minta kode baru.', status: 400 };
  }

  if (!verifyOtpCode(code, otp, process.env.JWT_SECRET)) {
    await prisma.otp_reset.updateMany({
      where: { id: otp.id, used: false, percobaan: { lt: MAX_OTP_ATTEMPTS } },
      data: {
        percobaan: { increment: 1 },
        ...(otp.percobaan >= MAX_OTP_ATTEMPTS - 1 ? { used: true } : {}),
      },
    });
    await writeAuthEvent(req, {
      aksi: 'otp_verifikasi_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      emailAktor: email,
      detail: { tujuan: purpose },
    });
    return { error: 'Kode OTP tidak valid atau sudah kedaluwarsa. Minta kode baru.', status: 400 };
  }

  const consumed = await prisma.otp_reset.updateMany({
    where: { id: otp.id, used: false, percobaan: { lt: MAX_OTP_ATTEMPTS } },
    data: { used: true },
  });
  if (consumed.count !== 1) {
    await writeAuthEvent(req, {
      aksi: 'otp_verifikasi_gagal',
      entitas: 'otp',
      idEntitas: purpose,
      emailAktor: email,
      detail: { tujuan: purpose },
    });
    return { error: 'Kode OTP sudah digunakan. Minta kode baru.', status: 400 };
  }

  await writeAuthEvent(req, {
    aksi: 'otp_verifikasi_berhasil',
    entitas: 'otp',
    idEntitas: purpose,
    emailAktor: email,
    detail: { tujuan: purpose },
  });
  return { email };
};

// ─── Auth utama ───────────────────────────────────────────────────────────────

export const register = async (req, res) => {
  try {
    const {
      registration_token,
      nama_lengkap,
      email: emailInput,
      password,
      no_hp,
      nim,
      program_studi,
      tipe_pengguna,
    } = req.body || {};
    const namaLengkap = String(nama_lengkap ?? '').trim();
    const email = normalizeEmail(emailInput);

    if (!registration_token || !namaLengkap || !email || !password) {
      return res.status(400).json({ message: 'Verifikasi email, nama, dan password wajib diisi' });
    }
    if (namaLengkap.length < 3 || namaLengkap.length > 100) {
      return res.status(400).json({ message: 'Nama lengkap harus terdiri dari 3 sampai 100 karakter' });
    }
    if (!REGISTRATION_EMAIL_RE.test(email) || email.length > 100) {
      return res.status(400).json({ message: 'Format email tidak valid' });
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
      return res.status(400).json({ message: 'Password harus terdiri dari 8 sampai 256 karakter' });
    }

    let payload;
    try {
      payload = jwt.verify(registration_token, process.env.JWT_SECRET);
    } catch {
      return res.status(400).json({ message: 'Verifikasi email kedaluwarsa. Silakan ulangi verifikasi OTP.' });
    }
    if (payload.purpose !== 'register_account' || payload.email !== email) {
      return res.status(400).json({ message: 'Token verifikasi email tidak valid' });
    }

    const existing = await prisma.pengguna.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existing) {
      return res.status(409).json({ message: 'Email sudah terdaftar' });
    }

    // Pendaftaran mandiri hanya untuk peserta (mahasiswa / umum).
    // Akun dosen / staf internal hanya dibuat oleh Super Admin.
    const tipeValid = tipe_pengguna || 'mahasiswa';
    if (!['mahasiswa', 'umum'].includes(tipeValid)) {
      return res.status(400).json({
        message: 'Pendaftaran mandiri hanya tersedia untuk Mahasiswa atau Umum. Akun Dosen/Staf dibuat oleh Super Admin.',
      });
    }

    if (no_hp && !/^[0-9+\s-]{8,25}$/.test(String(no_hp))) {
      return res.status(400).json({ message: 'Nomor WhatsApp tidak valid' });
    }

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.pengguna.create({
        data: {
          nama_lengkap: namaLengkap,
          email,
          password_hash: await bcrypt.hash(password, 10),
          no_hp: no_hp || null,
          nim: tipeValid === 'mahasiswa' ? nim || null : null,
          program_studi: tipeValid === 'mahasiswa' ? program_studi || null : null,
          tipe_pengguna: tipeValid,
          role: { connect: { nama_role: ROLE_PESERTA } },
        },
        include: { role: true, role_ekstra: true },
      });
      await catatAuditAuth(tx, req, {
        aksi: 'registrasi_berhasil',
        entitas: 'pengguna',
        idEntitas: created.id_pengguna,
        idPengguna: created.id_pengguna,
        emailAktor: created.email,
        detail: { tipe_pengguna: tipeValid },
      });
      return created;
    });

    res.status(201).json({ message: 'Registrasi berhasil', data: toUserResponse(user) });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Email sudah terdaftar' });
    }
    res.status(500).json({ message: 'Gagal melakukan registrasi', error: error.message });
  }
};

export const login = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = req.body?.password;

    if (!email || email.length > 100 || typeof password !== 'string' || password.length === 0 || password.length > 256) {
      return res.status(400).json({ message: 'Email dan password wajib diisi' });
    }

    const since = new Date(Date.now() - OTP_WINDOW_MS);
    const [emailFailures, ipFailures] = await Promise.all([
      countAuthEvents({
        aksi: 'login_gagal',
        entitas: 'auth',
        idEntitas: 'login',
        email,
        since,
      }),
      countAuthEvents({
        aksi: 'login_gagal',
        entitas: 'auth',
        idEntitas: 'login',
        ip: req.ip,
        since,
      }),
    ]);
    if (emailFailures >= LOGIN_EMAIL_FAILURE_LIMIT || ipFailures >= LOGIN_IP_FAILURE_LIMIT) {
      return rateLimitResponse(res, OTP_WINDOW_MS / 1000, 'Terlalu banyak percobaan login. Silakan coba kembali setelah 15 menit.');
    }

    const user = await prisma.pengguna.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      include: { role: true, role_ekstra: true },
    });
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      await writeAuthEvent(req, {
        aksi: 'login_gagal',
        entitas: 'auth',
        idEntitas: 'login',
        emailAktor: email,
      });
      return res.status(401).json({ message: 'Email atau password salah' });
    }
    if (!user.status_aktif) {
      await writeAuthEvent(req, {
        aksi: 'login_gagal',
        entitas: 'auth',
        idEntitas: 'login',
        emailAktor: email,
        detail: { alasan: 'akun_nonaktif' },
      });
      return res.status(403).json({ message: 'Akun dinonaktifkan. Hubungi admin UPT.' });
    }

    await writeAuthEvent(req, {
      aksi: 'login_berhasil',
      entitas: 'auth',
      idEntitas: 'login',
      idPengguna: user.id_pengguna,
      emailAktor: user.email,
    });

    const token = jwt.sign(
      { id: user.id_pengguna, email: user.email, role: user.role.nama_role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    res.json({ message: 'Login berhasil', token, data: toUserResponse(user) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal melakukan login', error: error.message });
  }
};

export const getProfile = async (req, res) => {
  try {
    const user = await prisma.pengguna.findUnique({
      where: { id_pengguna: req.user.id },
      include: { role: true, role_ekstra: true },
    });
    if (!user) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });
    res.json({ data: { ...toUserResponse(user), created_at: user.created_at } });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil profil', error: error.message });
  }
};

export const updateProfile = async (req, res) => {
  try {
    const allowed = ['nama_lengkap', 'nim', 'nik', 'program_studi', 'no_hp', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin'];
    const data = {};
    for (const field of allowed) {
      if (req.body[field] !== undefined) data[field] = req.body[field] === '' ? null : req.body[field];
    }
    if (data.nama_lengkap !== undefined) {
      data.nama_lengkap = String(data.nama_lengkap ?? '').trim();
      if (data.nama_lengkap.length < 3) return res.status(400).json({ message: 'Nama lengkap minimal 3 karakter' });
    }
    if (data.nik !== undefined && data.nik !== null) {
      data.nik = String(data.nik).trim();
      if (!/^\d{16}$/.test(data.nik)) return res.status(400).json({ message: 'NIK harus 16 digit angka' });
    }
    if (data.no_hp !== undefined && data.no_hp && !/^[0-9+\s-]{8,25}$/.test(data.no_hp)) {
      return res.status(400).json({ message: 'Nomor WhatsApp tidak valid' });
    }
    if (data.tanggal_lahir) data.tanggal_lahir = new Date(`${String(data.tanggal_lahir).slice(0, 10)}T00:00:00.000Z`);

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.pengguna.update({
        where: { id_pengguna: req.user.id },
        data,
        include: { role: true, role_ekstra: true },
      });
      await catatAudit(tx, req, {
        aksi: 'ubah_profil',
        entitas: 'pengguna',
        idEntitas: req.user.id,
        detail: { field_diubah: Object.keys(data) },
      });
      return updated;
    });
    res.json({ message: 'Profil berhasil diperbarui', data: toUserResponse(user) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui profil', error: error.message });
  }
};

export const uploadFotoProfilHandler = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'File pas foto wajib dipilih' });
    const existing = await prisma.pengguna.findUnique({
      where: { id_pengguna: req.user.id },
      select: { foto_profil: true },
    });
    const relPath = `uploads/profil/${req.file.filename}`;
    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.pengguna.update({
        where: { id_pengguna: req.user.id },
        data: { foto_profil: relPath },
        include: { role: true, role_ekstra: true },
      });
      await catatAudit(tx, req, {
        aksi: 'ubah_foto_profil',
        entitas: 'pengguna',
        idEntitas: req.user.id,
      });
      return updated;
    });
    if (existing?.foto_profil && existing.foto_profil.startsWith('uploads/profil/')) {
      const oldAbs = path.resolve(existing.foto_profil);
      fs.promises.unlink(oldAbs).catch(() => {});
    }
    res.json({ message: 'Pas foto berhasil diperbarui', data: toUserResponse(user) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengunggah pas foto', error: error.message });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { password_lama, password_baru } = req.body || {};
    if (!password_lama || !password_baru) {
      return res.status(400).json({ message: 'Kata sandi saat ini dan kata sandi baru wajib diisi' });
    }
    if (String(password_baru).length < 8 || String(password_baru).length > 256) {
      return res.status(400).json({ message: 'Kata sandi baru harus terdiri dari 8 sampai 256 karakter' });
    }
    if (password_lama === password_baru) {
      return res.status(400).json({ message: 'Kata sandi baru harus berbeda dari kata sandi saat ini' });
    }

    const failedAttempts = await countAuthEvents({
      aksi: 'password_gagal',
      entitas: 'auth',
      idEntitas: 'ubah_password',
      email: normalizeEmail(req.user.email),
      since: new Date(Date.now() - OTP_WINDOW_MS),
    });
    if (failedAttempts >= LOGIN_EMAIL_FAILURE_LIMIT) {
      return rateLimitResponse(res, OTP_WINDOW_MS / 1000, 'Terlalu banyak percobaan kata sandi. Silakan coba kembali setelah 15 menit.');
    }

    const user = await prisma.pengguna.findUnique({
      where: { id_pengguna: req.user.id },
      select: { id_pengguna: true, nama_lengkap: true, email: true, password_hash: true },
    });
    if (!user) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });

    const cocok = await bcrypt.compare(String(password_lama), user.password_hash);
    if (!cocok) {
      await writeAuthEvent(req, {
        aksi: 'password_gagal',
        entitas: 'auth',
        idEntitas: 'ubah_password',
        idPengguna: user.id_pengguna,
        emailAktor: user.email,
      });
      return res.status(400).json({ message: 'Kata sandi saat ini tidak sesuai' });
    }

    const password_hash = await bcrypt.hash(String(password_baru), 10);
    await prisma.$transaction(async (tx) => {
      await tx.pengguna.update({
        where: { id_pengguna: user.id_pengguna },
        data: { password_hash },
      });
      await catatAudit(tx, req, {
        aksi: 'ubah_password',
        entitas: 'pengguna',
        idEntitas: user.id_pengguna,
        detail: { nama_lengkap: user.nama_lengkap },
      });
    });

    res.json({ message: 'Kata sandi berhasil diperbarui' });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui kata sandi', error: error.message });
  }
};

// ─── Reset Password via OTP ───────────────────────────────────────────────────

export const requestRegistrationOtp = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!REGISTRATION_EMAIL_RE.test(email) || email.length > 100) {
      return res.status(400).json({ message: 'Format email tidak valid' });
    }

    const retryAfter = await checkOtpSendLimit(req, email, OTP_PURPOSE_REGISTER);
    if (retryAfter) return rateLimitResponse(res, retryAfter, 'Tunggu sebelum meminta kode OTP berikutnya.');

    await writeAuthEvent(req, {
      aksi: 'otp_diminta',
      entitas: 'otp',
      idEntitas: OTP_PURPOSE_REGISTER,
      emailAktor: email,
      detail: { tujuan: OTP_PURPOSE_REGISTER },
    });

    const existing = await prisma.pengguna.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id_pengguna: true },
    });
    if (existing) {
      await writeAuthEvent(req, {
        aksi: 'registrasi_email_terpakai',
        entitas: 'otp',
        idEntitas: OTP_PURPOSE_REGISTER,
        emailAktor: email,
      });
      return res.status(409).json({ message: 'Email sudah terdaftar. Silakan masuk atau gunakan fitur lupa password.' });
    }

    await createAndSendOtp(req, { email, purpose: OTP_PURPOSE_REGISTER, nama: email });
    return res.json({ message: 'Kode verifikasi telah dikirim ke email Anda.' });
  } catch (error) {
    console.error('requestRegistrationOtp error:', error);
    return res.status(500).json({ message: 'Gagal mengirim kode verifikasi. Silakan coba lagi.' });
  }
};

export const verifyRegistrationOtp = async (req, res) => {
  try {
    const result = await verifyOtpForPurpose(req, req.body?.email, req.body?.kode, OTP_PURPOSE_REGISTER);
    if (result.retryAfter) return rateLimitResponse(res, result.retryAfter, result.error);
    if (result.error) return res.status(result.status).json({ message: result.error });

    const registrationToken = jwt.sign(
      { email: result.email, purpose: 'register_account' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' },
    );
    return res.json({ message: 'Email berhasil diverifikasi', registration_token: registrationToken });
  } catch (error) {
    return res.status(500).json({ message: 'Gagal memverifikasi email', error: error.message });
  }
};

/**
 * POST /api/auth/forgot-password
 * Response intentionally does not disclose whether the email is registered.
 */
export const forgotPassword = async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!REGISTRATION_EMAIL_RE.test(email) || email.length > 100) {
      return res.status(400).json({ message: 'Format email tidak valid' });
    }

    const retryAfter = await checkOtpSendLimit(req, email, OTP_PURPOSE_RESET);
    if (retryAfter) return rateLimitResponse(res, retryAfter, 'Tunggu sebelum meminta kode OTP berikutnya.');

    await writeAuthEvent(req, {
      aksi: 'otp_diminta',
      entitas: 'otp',
      idEntitas: OTP_PURPOSE_RESET,
      emailAktor: email,
      detail: { tujuan: OTP_PURPOSE_RESET },
    });

    const user = await prisma.pengguna.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { nama_lengkap: true, email: true },
    });
    if (user) {
      await createAndSendOtp(req, {
        email: normalizeEmail(user.email),
        purpose: OTP_PURPOSE_RESET,
        nama: user.nama_lengkap,
      });
    }

    return res.json({ message: 'Jika email terdaftar, kode OTP akan dikirimkan.' });
  } catch (error) {
    console.error('forgotPassword error:', error);
    return res.status(500).json({ message: 'Gagal mengirim OTP. Silakan coba lagi.' });
  }
};

export const verifyOtp = async (req, res) => {
  try {
    const result = await verifyOtpForPurpose(req, req.body?.email, req.body?.kode, OTP_PURPOSE_RESET);
    if (result.retryAfter) return rateLimitResponse(res, result.retryAfter, result.error);
    if (result.error) return res.status(result.status).json({ message: result.error });

    const resetToken = jwt.sign(
      { email: result.email, purpose: OTP_PURPOSE_RESET },
      process.env.JWT_SECRET,
      { expiresIn: '15m' },
    );
    return res.json({ message: 'OTP valid', reset_token: resetToken });
  } catch (error) {
    return res.status(500).json({ message: 'Gagal memverifikasi OTP', error: error.message });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { reset_token, password_baru } = req.body || {};
    if (!reset_token || typeof password_baru !== 'string') {
      return res.status(400).json({ message: 'Token dan password baru wajib diisi' });
    }
    if (password_baru.length < 8 || password_baru.length > 256) {
      return res.status(400).json({ message: 'Password minimal 8 karakter' });
    }

    let payload;
    try {
      payload = jwt.verify(reset_token, process.env.JWT_SECRET);
    } catch {
      return res.status(400).json({ message: 'Token tidak valid atau sudah kadaluarsa. Ulangi proses reset.' });
    }
    if (payload.purpose !== OTP_PURPOSE_RESET) {
      return res.status(400).json({ message: 'Token tidak valid' });
    }

    const email = normalizeEmail(payload.email);
    const user = await prisma.pengguna.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      select: { id_pengguna: true, email: true },
    });
    if (!user) return res.status(404).json({ message: 'Akun tidak ditemukan' });

    await prisma.$transaction(async (tx) => {
      await tx.pengguna.update({
        where: { id_pengguna: user.id_pengguna },
        data: { password_hash: await bcrypt.hash(password_baru, 10) },
      });
      await catatAuditAuth(tx, req, {
        aksi: 'password_reset',
        entitas: 'pengguna',
        idEntitas: user.id_pengguna,
        idPengguna: user.id_pengguna,
        emailAktor: user.email,
      });
    });

    return res.json({ message: 'Password berhasil diubah. Silakan login dengan password baru.' });
  } catch (error) {
    return res.status(500).json({ message: 'Gagal mereset password', error: error.message });
  }
};

// ─── Switch Role ──────────────────────────────────────────────────────────────

/**
 * POST /api/auth/switch-role
 * Header: Authorization Bearer <token>
 * Body: { target_role } — role yang ingin dipakai sementara
 *
 * Aturan:
 *  - Hanya pengajar (punya role_ekstra staf_upt) atau staf_upt (punya role_ekstra pengajar)
 *  - Pertama kali switch: super_admin perlu set role_ekstra via endpoint admin
 *  - Setelah switch, JWT baru diterbitkan dengan role yang dipilih
 */
export const switchRole = async (req, res) => {
  try {
    const { target_role } = req.body;
    if (!target_role) return res.status(400).json({ message: 'target_role wajib diisi' });

    const user = await prisma.pengguna.findUnique({
      where: { id_pengguna: req.user.id },
      include: { role: true, role_ekstra: true },
    });
    if (!user) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });

    const roleSaatIni  = user.role.nama_role;
    const roleEkstra   = user.role_ekstra?.nama_role;

    if (roleSaatIni === 'peserta' || target_role === 'peserta') {
      return res.status(403).json({
        message: 'Role Mahasiswa tidak dapat menggunakan atau menjadi tujuan switch role',
      });
    }

    // Validasi: target_role harus merupakan salah satu dari role utama atau role ekstra
    const roleYangDiizinkan = [roleSaatIni, roleEkstra].filter(Boolean);
    if (!roleYangDiizinkan.includes(target_role)) {
      return res.status(403).json({
        message: `Anda tidak memiliki akses ke role '${target_role}'. Role yang tersedia: ${roleYangDiizinkan.join(', ')}`,
      });
    }
    if (target_role === roleSaatIni) {
      return res.status(400).json({ message: `Anda sudah menggunakan role '${target_role}'` });
    }

    // Tukar role utama <-> role ekstra di database
    const roleBaru  = await prisma.role.findUnique({ where: { nama_role: target_role } });
    const roelLama  = await prisma.role.findUnique({ where: { nama_role: roleSaatIni } });

    await prisma.$transaction(async (tx) => {
      await tx.pengguna.update({
        where: { id_pengguna: user.id_pengguna },
        data: {
          id_role:       roleBaru.id_role,
          id_role_ekstra: roelLama.id_role,
        },
      });
      await catatAudit(tx, req, {
        aksi: 'switch_role',
        entitas: 'pengguna',
        idEntitas: user.id_pengguna,
        detail: { role_sebelumnya: roleSaatIni, role_baru: target_role },
      });
    });

    // Terbitkan JWT baru dengan role yang baru
    const token = jwt.sign(
      { id: user.id_pengguna, email: user.email, role: target_role },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    const updatedUser = await prisma.pengguna.findUnique({
      where: { id_pengguna: user.id_pengguna },
      include: { role: true, role_ekstra: true },
    });

    res.json({
      message: `Berhasil beralih ke role '${target_role}'`,
      token,
      data: toUserResponse(updatedUser),
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal melakukan switch role', error: error.message });
  }
};

/**
 * POST /api/auth/grant-role-ekstra  (hanya super_admin)
 * Body: { id_pengguna, nama_role_ekstra }
 * - Super admin memberikan role ekstra ke pengguna tertentu
 */
export const grantRoleEkstra = async (req, res) => {
  try {
    const { id_pengguna, nama_role_ekstra } = req.body;
    if (!id_pengguna || !nama_role_ekstra) {
      return res.status(400).json({ message: 'id_pengguna dan nama_role_ekstra wajib diisi' });
    }

    const ALLOWED_EXTRA_ROLES = {
      peserta: [],
      pengajar: ['staf_upt'],
      staf_upt: ['pengajar'],
      super_admin: ['pengajar', 'staf_upt'],
    };

    const targetUser = await prisma.pengguna.findUnique({
      where: { id_pengguna: parseInt(id_pengguna) },
      include: { role: true },
    });
    if (!targetUser) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });

    const roleUtama = targetUser.role?.nama_role;
    if (roleUtama === 'peserta') {
      return res.status(400).json({ message: 'Akun Mahasiswa tidak dapat diberikan switch role' });
    }
    if (nama_role_ekstra === 'peserta') {
      return res.status(400).json({ message: 'Role Mahasiswa tidak dapat dijadikan switch role' });
    }
    if (!(ALLOWED_EXTRA_ROLES[roleUtama] || []).includes(nama_role_ekstra)) {
      return res.status(400).json({ message: 'Kombinasi role utama dan switch role tidak diizinkan' });
    }

    const roleEkstra = await prisma.role.findUnique({ where: { nama_role: nama_role_ekstra } });
    if (!roleEkstra) return res.status(404).json({ message: 'Role tidak ditemukan' });

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.pengguna.update({
        where: { id_pengguna: parseInt(id_pengguna) },
        data: { id_role_ekstra: roleEkstra.id_role },
        include: { role: true, role_ekstra: true },
      });
      await catatAudit(tx, req, {
        aksi: 'beri_role_ekstra',
        entitas: 'pengguna',
        idEntitas: updated.id_pengguna,
        detail: { role_ekstra: nama_role_ekstra },
      });
      return updated;
    });

    res.json({ message: 'Role ekstra berhasil diberikan', data: toUserResponse(user) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memberikan role ekstra', error: error.message });
  }
};
