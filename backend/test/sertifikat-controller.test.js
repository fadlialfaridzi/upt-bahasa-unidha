import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { validasiSertifikat, getSertifikatSaya, getDetailSertifikatSaya } from '../src/controllers/sertifikat.controller.js';

const restorers = [];

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
    send(data) { this.sentData = data; return this; },
  };
}

const replaceMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  restorers.push(() => { target[key] = original; });
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

// ─── validasiSertifikat — input validation ───────────────────────────────────

test('validasiSertifikat returns 400 when no input provided', async () => {
  const res = createResponse();
  await validasiSertifikat({ body: {}, query: {}, params: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.valid, false);
  assert.match(res.body.message, /wajib diisi/);
});

test('validasiSertifikat returns 400 when input exceeds max length', async () => {
  const res = createResponse();
  const longInput = 'A'.repeat(600);
  await validasiSertifikat({ body: {}, query: { kode: longInput }, params: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /terlalu panjang/);
});

test('validasiSertifikat returns 400 when cleaned input is too short', async () => {
  const res = createResponse();
  await validasiSertifikat({ body: { kode: '  AB  ' }, query: {}, params: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /minimal/);
});

// ─── validasiSertifikat — not found ───────────────────────────────────────────

test('validasiSertifikat returns 404 when certificate does not exist in DB', async () => {
  replaceMethod(prisma.sertifikat, 'findFirst', async () => null);

  const res = createResponse();
  await validasiSertifikat({ body: {}, query: { kode: 'NOMOR-TIDAK-ADA-XYZ123' }, params: {} }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(res.body.valid, false);
  assert.match(res.body.message, /tidak ditemukan/);
});

// ─── validasiSertifikat — valid certificate ───────────────────────────────────

test('validasiSertifikat returns 200 with valid:true for active certificate', async () => {
  const stubSertifikat = {
    id_sertifikat: 1,
    no_sertifikat: 'CERT-001',
    hasil_ringkas: 'Skor TOEFL: 500',
    tanggal_terbit: new Date('2026-01-01T00:00:00Z'),
    berlaku_sampai: new Date('2028-01-01T00:00:00Z'), // future date
    status: 'aktif',
    pendaftaran_toefl: {
      pengguna: { nama_lengkap: 'Mahasiswa Test' },
      sesi_toefl: { nama_sesi: 'TOEFL Desember 2026', tanggal: new Date('2026-12-01T00:00:00Z') },
    },
    pendaftaran_pelatihan: null,
  };
  replaceMethod(prisma.sertifikat, 'findFirst', async () => stubSertifikat);

  const res = createResponse();
  await validasiSertifikat({ body: {}, query: { kode: 'CERT-001' }, params: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.valid, true);
  assert.ok(res.body.data?.nama_pemilik);
});

// ─── validasiSertifikat — revoked certificate ────────────────────────────────

test('validasiSertifikat returns 200 with valid:false for revoked certificate', async () => {
  const stubSertifikat = {
    id_sertifikat: 2,
    no_sertifikat: 'CERT-002',
    hasil_ringkas: 'Skor TOEFL: 450',
    tanggal_terbit: new Date('2025-01-01T00:00:00Z'),
    berlaku_sampai: new Date('2027-01-01T00:00:00Z'),
    status: 'dicabut',
    pendaftaran_toefl: {
      pengguna: { nama_lengkap: 'Peserta Dicabut' },
      sesi_toefl: { nama_sesi: 'TOEFL Jan 2025', tanggal: new Date('2025-01-15T00:00:00Z') },
    },
    pendaftaran_pelatihan: null,
  };
  replaceMethod(prisma.sertifikat, 'findFirst', async () => stubSertifikat);

  const res = createResponse();
  await validasiSertifikat({ body: { kode: 'CERT-002' }, query: {}, params: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.valid, false);
  assert.match(res.body.message, /dicabut/);
});

// ─── getSertifikatSaya ────────────────────────────────────────────────────────

test('getSertifikatSaya returns 401 when user id is invalid', async () => {
  const res = createResponse();
  await getSertifikatSaya({ user: { id: 'bad' } }, res);
  assert.equal(res.statusCode, 401);
});

test('getSertifikatSaya returns empty list when user has no certificates', async () => {
  replaceMethod(prisma.sertifikat, 'findMany', async () => []);

  const res = createResponse();
  await getSertifikatSaya({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 0);
});

// ─── getDetailSertifikatSaya ──────────────────────────────────────────────────

test('getDetailSertifikatSaya returns 400 for invalid sertifikat id', async () => {
  const res = createResponse();
  await getDetailSertifikatSaya({ user: { id: 5 }, params: { id: 'abc' } }, res);
  assert.equal(res.statusCode, 400);
});

test('getDetailSertifikatSaya returns 404 when certificate not found', async () => {
  replaceMethod(prisma.sertifikat, 'findUnique', async () => null);

  const res = createResponse();
  await getDetailSertifikatSaya({ user: { id: 5 }, params: { id: '99' } }, res);
  assert.equal(res.statusCode, 404);
});

test('getDetailSertifikatSaya returns 403 when certificate belongs to another user', async () => {
  const stub = {
    id_sertifikat: 10,
    no_sertifikat: 'CERT-010',
    hasil_ringkas: 'Skor TOEFL: 550',
    tanggal_terbit: new Date('2026-01-01T00:00:00Z'),
    berlaku_sampai: new Date('2028-01-01T00:00:00Z'),
    status: 'aktif',
    kode_verifikasi: 'abc123',
    pendaftaran_toefl: {
      id_pendaftaran: 1,
      id_pengguna: 99, // different from req.user.id = 5
      raw_listening: 30, raw_structure: 20, raw_reading: 30,
      nilai_listening: 50, nilai_structure: 50, nilai_reading: 50,
      skor_toefl: 500,
      status_kelulusan: null,
      pengguna: { nama_lengkap: 'Orang Lain', nim: null, program_studi: null },
      sesi_toefl: { id_sesi: 1, nama_sesi: 'TOEFL Des', tanggal: new Date('2026-12-01T00:00:00Z') },
    },
    pendaftaran_pelatihan: null,
  };
  replaceMethod(prisma.sertifikat, 'findUnique', async () => stub);

  const res = createResponse();
  await getDetailSertifikatSaya({ user: { id: 5 }, params: { id: '10' } }, res);
  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /bukan milik/i);
});
