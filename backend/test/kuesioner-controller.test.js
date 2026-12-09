import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  pengajarWajibKuesioner,
  getKuesionerDosen,
  getKuesionerRuangKelas,
  predikatSkor,
  simpanKuesionerPeserta,
  statusPeriodeKuesioner,
} from '../src/controllers/kuesioner.controller.js';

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

test('questionnaire score predicates and cancelled-period state use their defined boundaries', () => {
  assert.deepEqual(predikatSkor(null), { label: 'Belum ada penilaian', kode: 'belum' });
  assert.equal(predikatSkor(4.25).kode, 'sangat_baik');
  assert.equal(predikatSkor(3.5).kode, 'baik');
  assert.equal(predikatSkor(2.5).kode, 'cukup');
  assert.equal(predikatSkor(2.49).kode, 'kurang');
  assert.equal(statusPeriodeKuesioner({ status: 'dibatalkan' }).bisa_isi, false);
  assert.equal(statusPeriodeKuesioner({ status: 'berjalan' }).bisa_isi, true);
});

test('required evaluator selection excludes temporary teachers and includes shared team teachers', () => {
  const meetings = [
    ...Array.from({ length: 8 }, () => ({ id_pengajar: 1, pengajar: { nama_lengkap: 'Pengajar Utama' } })),
    { id_pengajar: 2, pengajar: { nama_lengkap: 'Pengajar Pengganti' } },
  ];
  assert.deepEqual(pengajarWajibKuesioner(meetings).map((teacher) => teacher.id_pengajar), [1]);

  const teamTeaching = [
    ...Array.from({ length: 4 }, () => ({ id_pengajar: 3 })),
    ...Array.from({ length: 4 }, () => ({ id_pengajar: 4 })),
  ];
  assert.deepEqual(pengajarWajibKuesioner(teamTeaching).map((teacher) => teacher.id_pengajar), [3, 4]);
  assert.deepEqual(pengajarWajibKuesioner([]), []);
});

test('questionnaire submission enforces participant role before database reads', async () => {
  const res = createResponse();
  await simpanKuesionerPeserta({
    params: { idKelas: '4' },
    user: { id: 8, role: 'pengajar' },
    body: { id_pengajar: 2 },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /Hanya peserta kelas/);
});

test('questionnaire submission saves complete ratings and audit data in one transaction', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 4,
    nama_kelas: 'TOEFL A',
    status: 'berjalan',
  }));
  replaceMethod(prisma.pendaftaran_pelatihan, 'findFirst', async () => ({
    id_pendaftaran: 15,
    nilai_akhir: 85,
  }));
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 6);
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => [
    { id_pertanyaan: 1, urutan: 1, teks_pertanyaan: 'Materi jelas' },
    { id_pertanyaan: 2, urutan: 2, teks_pertanyaan: 'Dosen disiplin' },
  ]);
  replaceMethod(prisma.kuesioner_pengajar, 'findUnique', async () => null);

  let savedAnswers;
  let auditEvent;
  const tx = {
    kuesioner_pengajar: {
      create: async () => ({ id_kuesioner: 70 }),
    },
    jawaban_kuesioner: {
      createMany: async ({ data }) => {
        savedAnswers = data;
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

  await simpanKuesionerPeserta({
    params: { idKelas: '4' },
    user: { id: 8, role: 'peserta', email: 'peserta@example.test' },
    body: {
      id_pengajar: 22,
      komentar: '  Materi disampaikan dengan jelas.  ',
      jawaban: [
        { id_pertanyaan: 1, skor: 5 },
        { id_pertanyaan: 2, skor: 4 },
      ],
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.equal(savedAnswers.length, 2);
  assert.deepEqual(savedAnswers.map((answer) => answer.skor), [5, 4]);
  assert.equal(auditEvent.aksi, 'isi_kuesioner_pengajar');
  assert.equal(JSON.parse(auditEvent.detail).id_kelas, 4);
});

test('teacher questionnaire report aggregates responses, comments, and participation by class', async () => {
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => [
    { id_pertanyaan: 1, urutan: 1, teks_pertanyaan: 'Materi jelas' },
    { id_pertanyaan: 2, urutan: 2, teks_pertanyaan: 'Dosen disiplin' },
  ]);
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => [{
    id_kelas: 4,
    nama_kelas: 'TOEFL A',
    jenis_pelatihan: 'TOEFL',
    tipe_kelas: 'reguler',
    status: 'berjalan',
    jumlah_pertemuan: 8,
    _count: {
      pendaftaran_pelatihan: 4,
      pertemuan_kelas: 8,
    },
  }]);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => [{
    id_kuesioner: 70,
    id_pengajar: 9,
    komentar: '  Penjelasan mudah dipahami.  ',
    tanggal_isi: new Date('2026-12-01T00:00:00.000Z'),
    jawaban_kuesioner: [
      { id_pertanyaan: 1, skor: 5 },
      { id_pertanyaan: 2, skor: 4 },
    ],
    pendaftaran_pelatihan: {
      id_kelas: 4,
      kelas_pelatihan: { nama_kelas: 'TOEFL A' },
    },
  }]);
  const res = createResponse();

  await getKuesionerDosen({ user: { id: 9 }, query: {} }, res, (error) => { throw error; });

  assert.equal(res.body.data.ringkasan.jumlah_kelas, 1);
  assert.equal(res.body.data.ringkasan.total_peserta, 4);
  assert.equal(res.body.data.ringkasan.total_responden, 1);
  assert.equal(res.body.data.ringkasan.belum_mengisi, 3);
  assert.equal(res.body.data.ringkasan.rerata_skor, 4.5);
  assert.equal(res.body.data.instrumen[0].jumlah_jawaban, 1);
  assert.equal(res.body.data.distribusi[5], 1);
  assert.equal(res.body.data.komentar[0].komentar, 'Penjelasan mudah dipahami.');
  assert.equal(res.body.data.komentar[0].nama_kelas, 'TOEFL A');
});

test('invalid questionnaire class filter is rejected before loading report data', async () => {
  let classRead = false;
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => {
    classRead = true;
    return [];
  });
  const res = createResponse();

  await getKuesionerDosen({ user: { id: 9 }, query: { idKelas: 'invalid' } }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Filter ID kelas tidak valid');
  assert.equal(classRead, false);
});

test('class questionnaire summary shows aggregate results to an admin without participant identities', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 4,
    nama_kelas: 'TOEFL A',
    status: 'berjalan',
    _count: { pendaftaran_pelatihan: 2 },
  }));
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => [
    { id_pertanyaan: 1, urutan: 1, teks_pertanyaan: 'Materi jelas' },
  ]);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => [{
    id_kuesioner: 80,
    id_pengajar: 9,
    komentar: 'Sangat membantu',
    tanggal_isi: new Date('2026-12-02T00:00:00.000Z'),
    jawaban_kuesioner: [{ id_pertanyaan: 1, skor: 5 }],
    pendaftaran_pelatihan: {
      id_kelas: 4,
      kelas_pelatihan: { nama_kelas: 'TOEFL A' },
    },
  }]);
  const res = createResponse();

  await getKuesionerRuangKelas({
    params: { idKelas: '4' },
    user: { id: 1, role: 'super_admin' },
  }, res, (error) => { throw error; });

  assert.equal(res.body.data.mode, 'pengajar');
  assert.equal(res.body.data.ringkasan.total_peserta, 2);
  assert.equal(res.body.data.ringkasan.total_responden, 1);
  assert.equal(res.body.data.instrumen[0].rata_rata, 5);
  assert.equal(res.body.data.komentar[0].komentar, 'Sangat membantu');
  assert.equal(res.body.data.komentar[0].nama_peserta, undefined);
});
