import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getJobOrderSaya,
  ubahStatusJobOrder,
  uploadHasilJobOrder,
} from '../src/controllers/job-order.controller.js';

const restorers = [];

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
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

// ─── Shared stub ──────────────────────────────────────────────────────────────

function makeJob(overrides = {}) {
  return {
    id_job: 1,
    id_pesanan: 10,
    id_penerjemah: 5,
    status: 'ditugaskan',
    tenggat: new Date('2027-02-01T00:00:00Z'),
    tanggal_alokasi: new Date('2027-01-10T00:00:00Z'),
    catatan_revisi: null,
    versi_hasil: 0,
    file_hasil_path: null,
    tanggal_unggah_hasil: null,
    pesanan_terjemahan: {
      id_pesanan: 10,
      id_pemohon: 20,
      status: 'dialokasikan',
      jumlah_halaman: 5,
      estimasi_biaya: 150000,
      estimasi_hari: 3,
      file_asli_path: 'uploads/original.pdf',
      riwayat_status_terjemahan: [],
      tarif_penerjemahan: { jenis_dokumen: 'ijazah', bahasa_asal: 'id', bahasa_tujuan: 'en' },
      pemohon: { id_pengguna: 20, nama_lengkap: 'Pemohon Test', email: 'p@test.test', nim: null },
    },
    ...overrides,
  };
}

// ─── ubahStatusJobOrder validation ───────────────────────────────────────────

test('ubahStatusJobOrder rejects invalid id', async () => {
  const res = createResponse();
  await ubahStatusJobOrder({ params: { id: 'abc' }, body: { action: 'terima' }, user: { id: 5 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak valid/);
});

test('ubahStatusJobOrder rejects unknown action', async () => {
  const res = createResponse();
  await ubahStatusJobOrder({ params: { id: '1' }, body: { action: 'batalkan' }, user: { id: 5 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak valid/);
});

test('ubahStatusJobOrder tolak requires reason of minimum 5 chars', async () => {
  const res = createResponse();
  await ubahStatusJobOrder({ params: { id: '1' }, body: { action: 'tolak', alasan: 'ok' }, user: { id: 5 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /minimal/);
});

test('ubahStatusJobOrder tolak rejects reason exceeding 500 chars', async () => {
  const res = createResponse();
  const longReason = 'a'.repeat(501);
  await ubahStatusJobOrder({ params: { id: '1' }, body: { action: 'tolak', alasan: longReason }, user: { id: 5 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /maksimal/);
});

// ─── ubahStatusJobOrder terima ────────────────────────────────────────────────

test('ubahStatusJobOrder terima transitions job from ditugaskan to diterima', async () => {
  const job = makeJob();
  const afterAccept = { ...job, status: 'diterima' };
  // After transaction completes, controller calls jobMilikPenerjemah via prisma directly
  replaceMethod(prisma.job_order, 'findFirst', async () => afterAccept);

  const tx = {
    job_order: {
      findFirst: async () => job,
      updateMany: async () => ({ count: 1 }),
    },
    pesanan_terjemahan: { updateMany: async () => ({ count: 1 }) },
    riwayat_status_terjemahan: { create: async () => ({}) },
    notifikasi: { create: async () => ({}) },
    audit_log: { create: async () => ({}) },
  };
  mock.method(prisma, '$transaction', async (fn) => fn(tx));

  const res = createResponse();
  await ubahStatusJobOrder({ params: { id: '1' }, body: { action: 'terima' }, user: { id: 5, email: 'dosen@test.test' }, ip: '127.0.0.1' }, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /diterima/);
});

// ─── ubahStatusJobOrder tolak ─────────────────────────────────────────────────

test('ubahStatusJobOrder tolak returns job back to terverifikasi and notifies staf', async () => {
  const job = makeJob();
  let deletedCount = 0;
  let updatedCount = 0;
  const tx = {
    job_order: {
      findFirst: async () => job,
      deleteMany: async () => { deletedCount++; return { count: 1 }; },
    },
    pesanan_terjemahan: { updateMany: async () => { updatedCount++; return { count: 1 }; } },
    riwayat_status_terjemahan: { create: async () => ({}) },
    notifikasi: { createMany: async () => ({}) },
    audit_log: { create: async () => ({}) },
    pengguna: {
      findUnique: async () => ({ nama_lengkap: 'Dosen Test' }),
      findMany: async () => [{ id_pengguna: 99 }],
    },
  };
  mock.method(prisma, '$transaction', async (fn) => fn(tx));

  const res = createResponse();
  await ubahStatusJobOrder({
    params: { id: '1' },
    body: { action: 'tolak', alasan: 'Tidak sanggup mengerjakan dokumen ini' },
    user: { id: 5, email: 'dosen@test.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /ditolak/);
  assert.equal(deletedCount, 1);
  assert.equal(updatedCount, 1);
});

// ─── ubahStatusJobOrder mulai ─────────────────────────────────────────────────

test('ubahStatusJobOrder mulai rejects when job is not in diterima state', async () => {
  // Job still in ditugaskan (not yet accepted)
  const job = makeJob({ status: 'ditugaskan' });
  const tx = {
    job_order: { findFirst: async () => job },
  };
  mock.method(prisma, '$transaction', async (fn) => {
    try {
      await fn(tx);
    } catch (err) {
      return Promise.reject(err);
    }
  });

  const res = createResponse();
  await ubahStatusJobOrder({ params: { id: '1' }, body: { action: 'mulai' }, user: { id: 5, email: 'dosen@test.test' }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /belum siap/i);
});

// ─── uploadHasilJobOrder ──────────────────────────────────────────────────────

test('uploadHasilJobOrder rejects missing file', async () => {
  const res = createResponse();
  await uploadHasilJobOrder({ params: { id: '1' }, user: { id: 5 }, file: null }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /file/i);
});

test('uploadHasilJobOrder rejects invalid id', async () => {
  const res = createResponse();
  await uploadHasilJobOrder({ params: { id: 'x' }, user: { id: 5 }, file: { path: '/tmp/f.pdf' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak valid/);
});

// ─── getJobOrderSaya ──────────────────────────────────────────────────────────

test('getJobOrderSaya returns filtered jobs excluding cancelled pesanan', async () => {
  const jobAktif = makeJob({ status: 'diterima', pesanan_terjemahan: { ...makeJob().pesanan_terjemahan, status: 'dialokasikan' } });
  const jobBatal = makeJob({
    id_job: 2,
    pesanan_terjemahan: { ...makeJob().pesanan_terjemahan, id_pesanan: 11, status: 'dibatalkan' },
  });

  replaceMethod(prisma.job_order, 'findMany', async () => [jobAktif, jobBatal]);

  const res = createResponse();
  await getJobOrderSaya({ user: { id: 5 } }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 1); // only the active job
  assert.ok(res.body.ringkasan);
});
