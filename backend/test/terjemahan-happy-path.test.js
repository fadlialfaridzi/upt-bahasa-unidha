/**
 * Happy-path & key-flow tests untuk terjemahan.controller.js
 * Mencakup: getDaftarTarifTerjemahan, getAdminPesananTerjemahan, getDaftarPenerjemahAdmin,
 *           terbitkanTagihanTerjemahan, ajukanTerjemahan (validasi)
 */
import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getDaftarTarifTerjemahan,
  getAdminPesananTerjemahan,
  getDaftarPenerjemahAdmin,
  terbitkanTagihanTerjemahan,
  ajukanTerjemahan,
  tolakDokumenPesananTerjemahan,
} from '../src/controllers/terjemahan.controller.js';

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

// ─── getDaftarTarifTerjemahan ─────────────────────────────────────────────────

test('getDaftarTarifTerjemahan returns active rates with computed estimation fields', async () => {
  replaceMethod(prisma.tarif_penerjemahan, 'findMany', async () => [
    {
      id_tarif: 1,
      jenis_dokumen: 'ijazah',
      bahasa_asal: 'id',
      bahasa_tujuan: 'en',
      tarif_per_halaman: 50000,
      estimasi_hari_per_halaman: 1,
      aktif: true,
    },
    {
      id_tarif: 2,
      jenis_dokumen: 'transkrip',
      bahasa_asal: 'id',
      bahasa_tujuan: 'en',
      tarif_per_halaman: 45000,
      estimasi_hari_per_halaman: 1,
      aktif: true,
    },
  ]);

  const res = createResponse();
  await getDaftarTarifTerjemahan({}, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 2);
  assert.equal(res.body.data[0].id_tarif, 1);
  assert.equal(res.body.data[0].tarif_per_halaman, 50000);
  assert.ok(res.body.data[0].batas_maks_otomatis !== undefined);
});

test('getDaftarTarifTerjemahan returns empty array when no active rates', async () => {
  replaceMethod(prisma.tarif_penerjemahan, 'findMany', async () => []);

  const res = createResponse();
  await getDaftarTarifTerjemahan({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

// ─── getAdminPesananTerjemahan ────────────────────────────────────────────────

test('getAdminPesananTerjemahan returns order list with status and assignee info', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findMany', async () => [
    {
      id_pesanan: 1,
      status: 'menunggu_pengecekan',
      tanggal_ajuan: new Date('2027-01-10T00:00:00Z'),
      jumlah_halaman: 3,
      estimasi_biaya: 150000,
      estimasi_hari: 3,
      catatan: null,
      judul_dokumen: 'Ijazah',
      file_asli_path: 'uploads/ijazah.pdf',
      tarif_penerjemahan: { id_tarif: 1, jenis_dokumen: 'ijazah', bahasa_asal: 'id', bahasa_tujuan: 'en', tarif_per_halaman: 50000 },
      pemohon: { id_pengguna: 10, nama_lengkap: 'Pemohon Test', email: 'p@test.test', nim: null },
      job_order: null,
      tagihan: null,
      riwayat_status_terjemahan: [],
    },
  ]);
  replaceMethod(prisma.pesanan_terjemahan, 'count', async () => 1);
  replaceMethod(prisma.audit_log, 'findMany', async () => []);

  const res = createResponse();
  await getAdminPesananTerjemahan({
    user: { id: 1, role: 'staf_upt' },
    query: {},
  }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data[0].id_pesanan, 1);
  assert.equal(res.body.data[0].status, 'menunggu_pengecekan');
});

test('getAdminPesananTerjemahan supports filtering by status', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findMany', async () => []);
  replaceMethod(prisma.pesanan_terjemahan, 'count', async () => 0);

  const res = createResponse();
  await getAdminPesananTerjemahan({
    user: { id: 1, role: 'staf_upt' },
    query: { status: 'menunggu_pembayaran' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

test('getAdminPesananTerjemahan falls back to all orders for invalid status filter', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findMany', async () => []);
  replaceMethod(prisma.audit_log, 'findMany', async () => []);

  const res = createResponse();
  await getAdminPesananTerjemahan({
    user: { id: 1, role: 'staf_upt' },
    query: { status: 'status_tidak_valid_xyz' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

// ─── getDaftarPenerjemahAdmin ─────────────────────────────────────────────────

test('getDaftarPenerjemahAdmin returns translator list with workload info', async () => {
  replaceMethod(prisma.pengguna, 'findMany', async () => [
    {
      id_pengguna: 7,
      nama_lengkap: 'Dosen Penerjemah',
      email: 'dosen@test.test',
      role: { nama_role: 'pengajar' },
      role_ekstra: null,
      job_order: [],
    },
  ]);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.job_order, 'findMany', async () => []);

  const res = createResponse();
  await getDaftarPenerjemahAdmin({ user: { id: 1 }, query: {} }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data[0].id_pengguna, 7);
});

// ─── terbitkanTagihanTerjemahan ───────────────────────────────────────────────

test('terbitkanTagihanTerjemahan returns 400 for invalid pesanan id', async () => {
  const res = createResponse();
  await terbitkanTagihanTerjemahan({ params: { id: 'abc' }, body: {}, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
});

test('terbitkanTagihanTerjemahan returns 404 when pesanan not found', async () => {
  mock.method(prisma, '$transaction', async (fn) => fn({
    pesanan_terjemahan: { findUnique: async () => null },
  }));

  const res = createResponse();
  await terbitkanTagihanTerjemahan({ params: { id: '99' }, body: { total_tagihan: 150000 }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 404);
});

test('terbitkanTagihanTerjemahan returns 409 when pesanan is not in menunggu_pengecekan status', async () => {
  mock.method(prisma, '$transaction', async (fn) => fn({
    pesanan_terjemahan: {
      findUnique: async () => ({
        id_pesanan: 5,
        status: 'menunggu_pembayaran',
        id_tagihan: null,
      }),
    },
  }));

  const res = createResponse();
  await terbitkanTagihanTerjemahan({ params: { id: '5' }, body: { total_tagihan: 150000 }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 409);
});

// ─── ajukanTerjemahan ─────────────────────────────────────────────────────────

test('ajukanTerjemahan returns 400 when no file uploaded', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 5,
    nama_lengkap: 'Mahasiswa Lengkap',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('2000-01-01'),
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2020001',
    program_studi: 'Teknik Informatika',
    foto_profil: 'uploads/foto.jpg',
    tipe_pengguna: 'civitas',
  }));

  const res = createResponse();
  await ajukanTerjemahan({ user: { id: 5 }, body: { id_tarif: 1, jumlah_halaman: 3 }, file: null }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /dokumen|wajib/i);
});

test('ajukanTerjemahan returns 400 for out-of-range page count', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 5,
    nama_lengkap: 'Mahasiswa Lengkap',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('2000-01-01'),
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2020001',
    program_studi: 'Teknik Informatika',
    foto_profil: 'uploads/foto.jpg',
    tipe_pengguna: 'civitas',
  }));

  const res = createResponse();
  await ajukanTerjemahan({
    user: { id: 5 },
    body: { id_tarif: 1, jumlah_halaman: 0 }, // 0 tidak valid
    file: { path: '/tmp/doc.pdf' },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /halaman/i);
});

// ─── tolakDokumenPesananTerjemahan ────────────────────────────────────────────

test('tolakDokumenPesananTerjemahan returns 400 for invalid id', async () => {
  const res = createResponse();
  await tolakDokumenPesananTerjemahan({ params: { id: 'x' }, body: {}, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
});

test('tolakDokumenPesananTerjemahan returns 404 when pesanan not found', async () => {
  mock.method(prisma, '$transaction', async (fn) => fn({
    pesanan_terjemahan: { findUnique: async () => null },
  }));

  const res = createResponse();
  await tolakDokumenPesananTerjemahan({ params: { id: '5' }, body: { alasan: 'Dokumen tidak jelas' }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 404);
});
