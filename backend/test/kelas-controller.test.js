import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  createKelas,
  deleteKelas,
  updateKelas,
} from '../src/controllers/kelas.controller.js';

const restorers = [];

const createResponse = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(body) {
    this.body = body;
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

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

test('class creation rejects invalid names and enum values before database access', async () => {
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await createKelas({
    body: {
      nama_kelas: 'AB',
      jenis_pelatihan: 'unknown',
      tarif: -1,
      kuota_maks: 0,
      jumlah_pertemuan: 101,
    },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Nama kelas harus/);
  assert.ok(res.body.errors.some((error) => /Jenis pelatihan tidak valid/.test(error)));
  assert.equal(transaction.mock.callCount(), 0);
});

test('class creation applies valid intensive-class fields and writes an audit event atomically', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findFirst', async () => null);
  let createdData;
  let auditEvent;
  const tx = {
    kelas_pelatihan: {
      create: async ({ data }) => {
        createdData = data;
        return {
          id_kelas: 8,
          ...data,
          _count: { pendaftaran_pelatihan: 0, pertemuan_kelas: 0 },
          pendaftaran_pelatihan: [],
          pertemuan_kelas: [],
        };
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

  await createKelas({
    user: { id: 2, email: 'admin@example.test' },
    ip: '127.0.0.1',
    body: {
      nama_kelas: '  TOEFL Intensif  ',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      status: 'dibuka',
      kuota_maks: '12',
      jumlah_pertemuan: '8',
      tarif: '250000',
      tanggal_mulai: '2027-01-15',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdData.nama_kelas, 'TOEFL Intensif');
  assert.equal(createdData.kuota_maks, 12);
  assert.equal(createdData.jumlah_pertemuan, 8);
  assert.equal(createdData.tarif, 250000);
  assert.equal(createdData.tanggal_mulai.toISOString(), '2027-01-15T00:00:00.000Z');
  assert.equal(auditEvent.aksi, 'tambah');
  assert.equal(res.body.data.jumlah_peserta, 0);
});

test('class update rejects reducing capacity below active enrollment without opening a transaction', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 4,
    nama_kelas: 'TOEFL A',
    status: 'dibuka',
    tipe_kelas: 'intensif',
    jumlah_pertemuan: 8,
    _count: { pendaftaran_pelatihan: 3, pertemuan_kelas: 2 },
    pendaftaran_pelatihan: [
      { status: 'terverifikasi' },
      { status: 'terverifikasi' },
      { status: 'menunggu_pembayaran' },
    ],
  }));
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await updateKelas({
    params: { id: '4' },
    body: { kuota_maks: 2 },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Kuota tidak boleh kurang/);
  assert.equal(transaction.mock.callCount(), 0);
});

test('class update rejects cancellation while active registrations remain', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 4,
    nama_kelas: 'TOEFL A',
    status: 'dibuka',
    tipe_kelas: 'intensif',
    jumlah_pertemuan: 8,
    _count: { pendaftaran_pelatihan: 2, pertemuan_kelas: 0 },
    pendaftaran_pelatihan: [
      { status: 'terverifikasi' },
      { status: 'menunggu_pembayaran' },
    ],
  }));
  const res = createResponse();

  await updateKelas({ params: { id: '4' }, body: { status: 'dibatalkan' } }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /1 terverifikasi, 1 menunggu pembayaran/);
});

test('class deletion refuses records with any registration, meeting, or material', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 4,
    _count: { pendaftaran_pelatihan: 0, pertemuan_kelas: 1, materi: 0 },
  }));
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await deleteKelas({ params: { id: '4' } }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /sudah memiliki pendaftar, jadwal, atau materi/);
  assert.equal(transaction.mock.callCount(), 0);
});
