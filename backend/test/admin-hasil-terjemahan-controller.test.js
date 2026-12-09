import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getHasilTerjemahanUntukAdmin,
  unduhHasilTerjemahanUntukAdmin,
} from '../src/controllers/admin-hasil-terjemahan.controller.js';

const restorers = [];

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
    download(filePath, fileName, cb) {
      this.downloadedFile = { filePath, fileName };
      if (cb) cb(null);
    },
    headersSent: false,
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

// ─── getHasilTerjemahanUntukAdmin ─────────────────────────────────────────────

test('getHasilTerjemahanUntukAdmin returns all orders with uploaded results', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findMany', async () => [
    {
      id_pesanan: 5,
      status: 'selesai',
      tanggal_ajuan: new Date('2026-11-20T00:00:00Z'),
      jumlah_halaman: 3,
      tarif_penerjemahan: { jenis_dokumen: 'ijazah', bahasa_asal: 'id', bahasa_tujuan: 'en' },
      pemohon: { id_pengguna: 10, nama_lengkap: 'Pemohon Test', email: 'p@test.test', nim: null },
      job_order: {
        id_job: 1,
        status: 'selesai',
        versi_hasil: 1,
        tanggal_unggah_hasil: new Date('2026-11-25T00:00:00Z'),
        penerjemah: { id_pengguna: 7, nama_lengkap: 'Penerjemah Test', email: 'tr@test.test' },
      },
    },
  ]);

  const res = createResponse();
  await getHasilTerjemahanUntukAdmin({}, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].id_pesanan, 5);
});

test('getHasilTerjemahanUntukAdmin returns empty array when no uploads exist', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findMany', async () => []);

  const res = createResponse();
  await getHasilTerjemahanUntukAdmin({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

// ─── unduhHasilTerjemahanUntukAdmin ──────────────────────────────────────────

test('unduhHasilTerjemahanUntukAdmin returns 400 for non-numeric id', async () => {
  const res = createResponse();
  await unduhHasilTerjemahanUntukAdmin({ params: { id: 'abc' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak valid/);
});

test('unduhHasilTerjemahanUntukAdmin returns 404 when pesanan not found', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findUnique', async () => null);

  const res = createResponse();
  await unduhHasilTerjemahanUntukAdmin({ params: { id: '99' } }, res);
  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /tidak ditemukan/);
});

test('unduhHasilTerjemahanUntukAdmin returns 404 when no hasil uploaded yet', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findUnique', async () => ({
    job_order: null,
  }));

  const res = createResponse();
  await unduhHasilTerjemahanUntukAdmin({ params: { id: '5' } }, res);
  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /belum tersedia/);
});

test('unduhHasilTerjemahanUntukAdmin returns 404 when file path resolves to null', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findUnique', async () => ({
    job_order: { file_hasil_path: '../outside/private.pdf', versi_hasil: 1 },
  }));

  const res = createResponse();
  await unduhHasilTerjemahanUntukAdmin({ params: { id: '5' } }, res);
  assert.equal(res.statusCode, 404);
});
