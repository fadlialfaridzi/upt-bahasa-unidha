/**
 * Happy-path tests untuk pelatihan.controller.js
 * Mencakup: getAllPelatihan, getPelatihanById, daftarPelatihan, getMyPelatihan,
 *           getMyKelasMateri, getMyPresensiEws
 */
import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getAllPelatihan,
  getPelatihanById,
  daftarPelatihan,
  getMyPelatihan,
  getMyKelasMateri,
  getMyPresensiEws,
} from '../src/controllers/pelatihan.controller.js';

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

// Helper stub pertemuan dengan Date objects (jam_mulai/selesai)
const stubPertemuan = (n = 1) => Array.from({ length: n }, (_, i) => ({
  id_pertemuan: i + 1,
  id_kelas: 1,
  pertemuan_ke: i + 1,
  tanggal: new Date('2027-02-10T00:00:00Z'),
  jam_mulai: new Date('1970-01-01T08:00:00Z'),
  jam_selesai: new Date('1970-01-01T10:00:00Z'),
  ruang: 'Ruang A',
  topik: null,
  id_pengajar: 5,
  pengajar: { nama_lengkap: 'Dosen Test' },
  status_presensi: null,
}));

// ─── getAllPelatihan ──────────────────────────────────────────────────────────

test('getAllPelatihan returns open class list with quota info', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => [
    {
      id_kelas: 1,
      nama_kelas: 'TOEFL Intensif A',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      tarif: 250000,
      kuota_maks: 20,
      jumlah_pertemuan: 8,
      tanggal_mulai: new Date('2027-01-15T00:00:00Z'),
      status: 'dibuka',
      _count: { pendaftaran_pelatihan: 5, pertemuan_kelas: 4 },
      pertemuan_kelas: stubPertemuan(1),
    },
  ]);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getAllPelatihan({ user: { id: 3 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].id_kelas, 1);
  assert.equal(res.body.data[0].sisa_kuota, 15); // 20 - 5
  assert.equal(res.body.data[0].sudah_terdaftar, false);
});

test('getAllPelatihan marks class as registered when user is enrolled', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => [
    {
      id_kelas: 2,
      nama_kelas: 'TOEFL B',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      tarif: 200000,
      kuota_maks: 10,
      jumlah_pertemuan: 6,
      tanggal_mulai: null,
      status: 'dibuka',
      _count: { pendaftaran_pelatihan: 3, pertemuan_kelas: 2 },
      pertemuan_kelas: stubPertemuan(1),
    },
  ]);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    { id_kelas: 2, status: 'menunggu_pembayaran', id_pendaftaran: 99 },
  ]);
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getAllPelatihan({ user: { id: 7 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data[0].sudah_terdaftar, true);
  assert.equal(res.body.data[0].status_pendaftaran_saya, 'menunggu_pembayaran');
  assert.equal(res.body.data[0].id_pendaftaran_saya, 99);
});

// ─── getPelatihanById ─────────────────────────────────────────────────────────

test('getPelatihanById returns 400 for invalid id', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getPelatihanById({ params: { id: 'abc' }, user: null }, res);
  assert.equal(res.statusCode, 400);
});

test('getPelatihanById returns 404 when class not found', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getPelatihanById({ params: { id: '99' }, user: null }, res);
  assert.equal(res.statusCode, 404);
});

// ─── daftarPelatihan ──────────────────────────────────────────────────────────

test('daftarPelatihan rejects when profile is incomplete', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 5,
    nama_lengkap: 'A', // terlalu pendek → profil belum lengkap
    nik: null,
    tempat_lahir: null,
    tanggal_lahir: null,
    jenis_kelamin: null,
    no_hp: null,
    nim: null,
    program_studi: null,
    foto_profil: null,
    tipe_pengguna: 'civitas',
  }));

  const res = createResponse();
  await daftarPelatihan({ user: { id: 5 }, body: { id_kelas: 1 }, file: null }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Lengkapi/);
});

test('daftarPelatihan returns 404 when class is not found', async () => {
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
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);

  const res = createResponse();
  await daftarPelatihan({ user: { id: 5 }, body: { id_kelas: 999 } }, res);
  assert.equal(res.statusCode, 404);
});

// ─── getMyPelatihan ───────────────────────────────────────────────────────────

test('getMyPelatihan returns empty list when user has no registrations', async () => {
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getMyPelatihan({ user: { id: 3 } }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 0);
});

test('getMyPelatihan returns registration list with tagihan info', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      id_pengguna: 3,
      status: 'terverifikasi',
      tanggal_daftar: new Date('2027-01-10T00:00:00Z'),
      nilai_pretest: null,
      nilai_akhir: null,
      kuesioner_pengajar: [],
      kelas_pelatihan: {
        id_kelas: 1,
        nama_kelas: 'TOEFL A',
        jenis_pelatihan: 'toefl',
        tipe_kelas: 'intensif',
        tarif: 250000,
        jumlah_pertemuan: 8,
        tanggal_mulai: new Date('2027-02-01T00:00:00Z'),
        pertemuan_kelas: stubPertemuan(2),
      },
      tagihan: {
        id_tagihan: 5,
        kode_tagihan: 'TAG-PLT-20270110-0001',
        total_tagihan: 250000,
        status: 'menunggu_pembayaran',
        batas_bayar: null,
        pembayaran: [],
        skema_angsuran: [],
      },
    },
  ]);

  const res = createResponse();
  await getMyPelatihan({ user: { id: 3 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].id_pendaftaran, 10);
  assert.equal(res.body.data[0].kelas.nama_kelas, 'TOEFL A');
  assert.equal(res.body.data[0].tagihan.status, 'menunggu_pembayaran');
});

// ─── getMyKelasMateri ─────────────────────────────────────────────────────────

test('getMyKelasMateri returns empty list when user is not enrolled in any class', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);

  const res = createResponse();
  await getMyKelasMateri({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

test('getMyKelasMateri returns materi list for enrolled student', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      id_kelas: 1,
      nilai_akhir: null,
      kuesioner_pengajar: [],
      kelas_pelatihan: {
        id_kelas: 1,
        nama_kelas: 'TOEFL A',
        jenis_pelatihan: 'toefl',
        tipe_kelas: 'intensif',
        status: 'berlangsung',
        jumlah_pertemuan: 8,
        tanggal_mulai: new Date('2027-02-01T00:00:00Z'),
        materi: [
          {
            id_materi: 1,
            judul: 'Materi 1',
            deskripsi: 'Pengantar',
            nama_file: 'materi1.pdf',
            tipe_file: 'pdf',
            ukuran_file: 1024,
            tanggal_unggah: new Date('2027-02-01T00:00:00Z'),
          },
        ],
        pertemuan_kelas: [],
      },
    },
  ]);

  const res = createResponse();
  await getMyKelasMateri({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].kelas.materi.length, 1);
});

// ─── getMyPresensiEws ─────────────────────────────────────────────────────────

test('getMyPresensiEws returns empty list when user is not enrolled', async () => {
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);

  const res = createResponse();
  await getMyPresensiEws({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

test('getMyPresensiEws returns attendance summary for enrolled student', async () => {
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      id_kelas: 1,
      kelas_pelatihan: {
        id_kelas: 1,
        nama_kelas: 'TOEFL A',
        jenis_pelatihan: 'toefl',
        jumlah_pertemuan: 8,
        pertemuan_kelas: [
          {
            id_pertemuan: 1,
            pertemuan_ke: 1,
            status_presensi: 'ditutup',
            tanggal: new Date('2027-02-01T00:00:00Z'),
            jam_mulai: new Date('1970-01-01T08:00:00Z'),
            jam_selesai: new Date('1970-01-01T10:00:00Z'),
            ruang: 'R1',
            topik: 'Intro',
            pengajar: { nama_lengkap: 'Dosen A' },
            presensi: [{ id_pertemuan: 1, status: 'hadir', waktu_scan: null }],
          },
          {
            id_pertemuan: 2,
            pertemuan_ke: 2,
            status_presensi: 'ditutup',
            tanggal: new Date('2027-02-08T00:00:00Z'),
            jam_mulai: new Date('1970-01-01T08:00:00Z'),
            jam_selesai: new Date('1970-01-01T10:00:00Z'),
            ruang: 'R1',
            topik: 'Sesi 2',
            pengajar: { nama_lengkap: 'Dosen A' },
            presensi: [{ id_pertemuan: 2, status: 'alpha', waktu_scan: null }],
          },
        ],
      },
    },
  ]);

  const res = createResponse();
  await getMyPresensiEws({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data[0].rekap.hadir, 1);
  assert.equal(res.body.data[0].rekap.status_ews, 'peringatan');
});
