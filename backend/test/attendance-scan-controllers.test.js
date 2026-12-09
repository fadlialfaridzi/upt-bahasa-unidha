import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { scanPresensiTerpadu } from '../src/controllers/presensi.controller.js';
import { scanAbsensiToefl } from '../src/controllers/toefl-absensi.controller.js';
import { scanPresensiMahasiswa } from '../src/controllers/pelatihan.controller.js';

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

test('TOEFL attendance scan rejects an invalid QR token', async () => {
  const tx = {
    sesi_toefl: {
      findUnique: async ({ where }) => {
        assert.deepEqual(where, { token_qr: 'TFL-ABCD-EFGH' });
        return null;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await scanAbsensiToefl({
    user: { id: 17 },
    body: { token_qr: 'tfl-abcd-efgh' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /QR Code tidak valid/);
});

test('TOEFL attendance scan refuses to record a second attendance', async () => {
  const tx = {
    sesi_toefl: {
      findUnique: async () => ({
        id_sesi: 22,
        nama_sesi: 'TOEFL Januari',
        status: 'dijadwalkan',
        status_presensi: 'dibuka',
        waktu_tutup_presensi: new Date(Date.now() + 60_000),
      }),
    },
    pendaftaran_toefl: {
      findFirst: async () => ({
        id_pendaftaran: 50,
        status_kehadiran: 'hadir',
        waktu_presensi: new Date(),
      }),
      update: async () => {
        throw new Error('an existing attendance must not be overwritten');
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await scanAbsensiToefl({
    user: { id: 17 },
    body: { token_qr: 'TFL-ABCD-EFGH' },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /sudah tercatat sebelumnya/);
});

test('class attendance scan refuses a repeated attendance record', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => ({
    id_pertemuan: 31,
    id_kelas: 4,
    pertemuan_ke: 2,
    status_presensi: 'dibuka',
    kelas_pelatihan: { id_kelas: 4, nama_kelas: 'TOEFL A' },
    pengajar: { nama_lengkap: 'Dosen Uji' },
  }));
  replaceMethod(prisma.pendaftaran_pelatihan, 'findFirst', async () => ({
    id_pendaftaran: 80,
  }));
  replaceMethod(prisma.presensi, 'findUnique', async () => ({
    id_pertemuan: 31,
    id_pendaftaran: 80,
    status: 'hadir',
    waktu_scan: new Date(),
  }));
  replaceMethod(prisma.presensi, 'create', async () => {
    throw new Error('an existing attendance must not be created again');
  });
  const res = createResponse();

  await scanPresensiMahasiswa({
    user: { id: 17 },
    body: { token_qr: 'PRS-ABCD-EFGH' },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /sudah tercatat HADIR/);
});

test('unified attendance scan rejects a token unknown to both TOEFL and training', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async ({ where }) => {
    assert.deepEqual(where, { token_qr: 'UNKNOWN' });
    return null;
  });
  replaceMethod(prisma.sesi_toefl, 'findUnique', async ({ where }) => {
    assert.deepEqual(where, { token_qr: 'UNKNOWN' });
    return null;
  });
  const res = createResponse();

  await scanPresensiTerpadu({
    user: { id: 17 },
    body: { token_qr: ' unknown ' },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 404);
  assert.match(res.body.message, /tidak valid atau tidak ditemukan/);
});
