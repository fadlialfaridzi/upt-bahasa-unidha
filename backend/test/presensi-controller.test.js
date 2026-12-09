import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { simpanPresensiManual } from '../src/controllers/presensi.controller.js';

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

const meeting = {
  id_pertemuan: 33,
  id_kelas: 4,
  id_pengajar: 9,
  pertemuan_ke: 1,
  tanggal: new Date(Date.now() - 24 * 60 * 60 * 1000),
  jam_mulai: new Date('1970-01-01T08:00:00.000Z'),
  jam_selesai: new Date('1970-01-01T10:00:00.000Z'),
  ruang: 'Aula',
  topik: 'Reading',
  status_presensi: null,
  token_qr: null,
  waktu_buka_presensi: null,
  waktu_tutup_presensi: null,
  kelas_pelatihan: {
    id_kelas: 4,
    nama_kelas: 'Kelas TOEFL A',
    jenis_pelatihan: 'toefl',
    tipe_kelas: 'intensif',
    status: 'berjalan',
  },
  pengajar: { nama_lengkap: 'Dosen A' },
};

const attendeeRows = [
  {
    id_pendaftaran: 50,
    pengguna: { nama_lengkap: 'Peserta Uji', nim: '2311523001', foto_profil: null },
  },
  {
    id_pendaftaran: 51,
    pengguna: { nama_lengkap: 'Peserta Dua', nim: '2311523002', foto_profil: null },
  },
];

const stubMeetingAndAttendees = () => {
  replaceMethod(prisma.pertemuan_kelas, 'findUnique', async () => meeting);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => attendeeRows);
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
  meeting.status_presensi = null;
});

test('manual attendance rejects duplicate participant identifiers without opening a transaction', async () => {
  stubMeetingAndAttendees();
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await simpanPresensiManual({
    user: { id: 9, role: 'pengajar' },
    params: { id: '33' },
    body: {
      daftar: [
        { id_pendaftaran: 50, status: 'hadir' },
        { id_pendaftaran: '50', status: 'izin' },
      ],
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak boleh muncul dua kali/);
  assert.equal(transaction.mock.callCount(), 0);
});

test('manual attendance records valid statuses and closes a session created without QR', async () => {
  stubMeetingAndAttendees();
  const records = [];
  let auditEvent;
  const tx = {
    presensi: {
      findUnique: async () => null,
      create: async ({ data }) => {
        records.push(data);
        return data;
      },
    },
    pertemuan_kelas: {
      update: async ({ data }) => {
        Object.assign(meeting, data);
        return meeting;
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
        return data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  replaceMethod(prisma.presensi, 'findMany', async () => records);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [
    { id_pertemuan: 33, pertemuan_ke: 1 },
  ]);
  const res = createResponse();

  await simpanPresensiManual({
    user: { id: 9, email: 'dosen@example.test', role: 'pengajar' },
    ip: '127.0.0.1',
    params: { id: '33' },
    body: {
      daftar: [
        { id_pendaftaran: 50, status: 'hadir' },
        { id_pendaftaran: 51, status: 'izin' },
      ],
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.message, 'Kehadiran disimpan');
  assert.deepEqual(records.map(({ id_pendaftaran, status }) => ({ id_pendaftaran, status })), [
    { id_pendaftaran: 50, status: 'hadir' },
    { id_pendaftaran: 51, status: 'izin' },
  ]);
  assert.equal(meeting.status_presensi, 'ditutup');
  assert.equal(auditEvent.aksi, 'catat_presensi_manual');
  assert.equal(res.body.data.ringkasan.hadir, 1);
  assert.equal(res.body.data.ringkasan.izin, 1);
});
