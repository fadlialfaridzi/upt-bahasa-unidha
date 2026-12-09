import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { tambahPertemuan } from '../src/controllers/pertemuan.controller.js';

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

test('adding a class meeting reports schedule conflicts and does not persist the meeting', async () => {
  const date = new Date('2027-01-15T00:00:00.000Z');
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 4,
    nama_kelas: 'TOEFL Intensif',
    status: 'berjalan',
    tipe_kelas: 'intensif',
    jumlah_pertemuan: 8,
    _count: { pertemuan_kelas: 0 },
  }));
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.pengguna, 'findMany', async () => [
    { id_pengguna: 9, nama_lengkap: 'Dosen A' },
  ]);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);

  let attemptedMeetingWrites = 0;
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async ({ where }) => {
    if (where?.tanggal?.in) {
      return [{
        id_pertemuan: 30,
        id_kelas: 5,
        pertemuan_ke: 2,
        id_pengajar: 9,
        tanggal: date,
        jam_mulai: new Date('1970-01-01T09:00:00.000Z'),
        jam_selesai: new Date('1970-01-01T10:00:00.000Z'),
        ruang: 'Lab Bahasa 1',
        kelas_pelatihan: { nama_kelas: 'TOEFL Reguler' },
        pengajar: { nama_lengkap: 'Dosen A' },
      }];
    }
    return [];
  });
  const transaction = mock.method(prisma, '$transaction', async () => {
    attemptedMeetingWrites += 1;
    throw new Error('conflicting schedule must not reach a transaction');
  });
  const res = createResponse();

  await tambahPertemuan({
    user: { id: 2, email: 'admin@example.test' },
    ip: '127.0.0.1',
    params: { id: '4' },
    body: {
      tanggal: '2027-01-15',
      jam_mulai: '09:30',
      jam_selesai: '10:30',
      id_pengajar: 9,
      ruang: 'Lab Bahasa 1',
    },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /bentrok jadwal/);
  assert.ok(res.body.bentrok.some(({ jenis }) => jenis === 'pengajar'));
  assert.ok(res.body.bentrok.some(({ jenis }) => jenis === 'ruang'));
  assert.equal(transaction.mock.callCount(), 0);
  assert.equal(attemptedMeetingWrites, 0);
});
