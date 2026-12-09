import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getAdminKuesioner,
  getDetailKuesionerPengajarAdmin,
  getDetailKuesionerKelasAdmin,
  unduhLaporanKuesionerAdminPdf,
  createPertanyaanKuesioner,
  urutkanPertanyaanKuesioner,
  updatePertanyaanKuesioner,
  deletePertanyaanKuesioner,
} from '../src/controllers/kuesioner.controller.js';

const restorers = [];
const replaceMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  restorers.push(() => { target[key] = original; });
};

function createResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    sent: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    set(k, v) { this.headers[k] = v; return this; },
    send(payload) { this.sent = payload; return this; },
  };
}

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

const stubAdminData = () => {
  replaceMethod(prisma.pertanyaan_kuesioner, 'count', async () => 2);
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async (args) => {
    if (args?.select) {
      return [
        { id_pertanyaan: 1, urutan: 2 },
        { id_pertanyaan: 2, urutan: 5 },
      ];
    }
    return [
      {
        id_pertanyaan: 1,
        teks_pertanyaan: 'Penguasaan materi oleh dosen pengajar',
        urutan: 1,
        aktif: true,
        jawaban_kuesioner: [{ skor: 5 }, { skor: 4 }],
      },
      {
        id_pertanyaan: 2,
        teks_pertanyaan: 'Kedisiplinan waktu mengajar',
        urutan: 2,
        aktif: false,
        jawaban_kuesioner: [],
      },
    ];
  });
  replaceMethod(prisma.pertanyaan_kuesioner, 'update', async () => ({}));
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => [
    {
      id_kuesioner: 10,
      id_pendaftaran: 100,
      id_pengajar: 5,
      komentar: 'Sangat jelas dan komunikatif',
      tanggal_isi: new Date('2026-12-05T08:00:00Z'),
      pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi' },
      jawaban_kuesioner: [{ id_pertanyaan: 1, skor: 5 }],
      pendaftaran_pelatihan: {
        id_kelas: 1,
        kelas_pelatihan: { id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl', status: 'berjalan' },
      },
    },
  ]);
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => [
    {
      id_kelas: 1,
      nama_kelas: 'TOEFL A',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'reguler',
      status: 'berjalan',
      _count: { pendaftaran_pelatihan: 10 },
      pertemuan_kelas: [{ pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi' } }],
    },
  ]);
};

// ─── getAdminKuesioner & unduhLaporanKuesionerAdminPdf ────────────────────────

test('getAdminKuesioner aggregates questions, lecturers, and classes', async () => {
  stubAdminData();
  const res = createResponse();
  await getAdminKuesioner({}, res, (err) => { throw err; });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.ringkasan.total_pertanyaan, 2);
  assert.equal(res.body.data.ringkasan.pertanyaan_aktif, 1);
  assert.equal(res.body.data.rekap_pengajar.length, 1);
  assert.equal(res.body.data.rekap_kelas.length, 1);
});

test('unduhLaporanKuesionerAdminPdf returns valid PDF buffer', async () => {
  stubAdminData();
  const res = createResponse();
  await unduhLaporanKuesionerAdminPdf({}, res, (err) => { throw err; });

  assert.equal(res.headers['Content-Type'], 'application/pdf');
  assert.ok(Buffer.isBuffer(res.sent));
  assert.equal(res.sent.subarray(0, 5).toString('ascii'), '%PDF-');
});

// ─── getDetailKuesionerPengajarAdmin ──────────────────────────────────────────

test('getDetailKuesionerPengajarAdmin handles 400, 404, and filtered detail', async () => {
  const r400 = createResponse();
  await getDetailKuesionerPengajarAdmin({ params: { idPengajar: 'abc' }, query: {} }, r400, (err) => { throw err; });
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.pengguna, 'findUnique', async () => null);
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => []);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => []);
  const r404 = createResponse();
  await getDetailKuesionerPengajarAdmin({ params: { idPengajar: '5' }, query: {} }, r404, (err) => { throw err; });
  assert.equal(r404.statusCode, 404);

  replaceMethod(prisma.pengguna, 'findUnique', async () => ({ id_pengguna: 5, nama_lengkap: 'Dr. Budi' }));
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => [
    { id_pertanyaan: 1, teks_pertanyaan: 'Penguasaan materi', urutan: 1, aktif: true },
  ]);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => [
    {
      id_kuesioner: 10,
      komentar: 'Bagus sekali',
      tanggal_isi: new Date('2026-12-05T08:00:00Z'),
      jawaban_kuesioner: [{ id_pertanyaan: 1, skor: 5 }],
      pendaftaran_pelatihan: {
        id_kelas: 1,
        kelas_pelatihan: { id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl', status: 'berjalan' },
      },
    },
  ]);

  const rOk = createResponse();
  await getDetailKuesionerPengajarAdmin({ params: { idPengajar: '5' }, query: { id_kelas: '1' } }, rOk, (err) => { throw err; });
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.total_responden, 1);
  assert.equal(rOk.body.data.daftar_kelas.length, 1);
});

// ─── getDetailKuesionerKelasAdmin ─────────────────────────────────────────────

test('getDetailKuesionerKelasAdmin handles 400, 404, and class participation summary', async () => {
  const r400 = createResponse();
  await getDetailKuesionerKelasAdmin({ params: { idKelas: 'x' }, query: {} }, r400, (err) => { throw err; });
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => []);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => []);
  const r404 = createResponse();
  await getDetailKuesionerKelasAdmin({ params: { idKelas: '1' }, query: {} }, r404, (err) => { throw err; });
  assert.equal(r404.statusCode, 404);

  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 1,
    nama_kelas: 'TOEFL A',
    jenis_pelatihan: 'toefl',
    tipe_kelas: 'reguler',
    status: 'berjalan',
    pertemuan_kelas: [{ id_pengajar: 5, pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi' } }],
  }));
  replaceMethod(prisma.pertanyaan_kuesioner, 'findMany', async () => [
    { id_pertanyaan: 1, teks_pertanyaan: 'Penguasaan materi', urutan: 1, aktif: true },
  ]);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    { id_pendaftaran: 100, pengguna: { nama_lengkap: 'Ani', nim: '22001' } },
    { id_pendaftaran: 101, pengguna: { nama_lengkap: 'Budi', nim: '22002' } },
  ]);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => [
    {
      id_kuesioner: 10,
      id_pendaftaran: 100,
      id_pengajar: 5,
      komentar: 'Sangat membantu',
      tanggal_isi: new Date('2026-12-05T08:00:00Z'),
      pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi' },
      jawaban_kuesioner: [{ id_pertanyaan: 1, skor: 5 }],
      pendaftaran_pelatihan: { id_kelas: 1, kelas_pelatihan: { nama_kelas: 'TOEFL A' } },
    },
  ]);

  const rOk = createResponse();
  await getDetailKuesionerKelasAdmin({ params: { idKelas: '1' }, query: { id_pengajar: '5' } }, rOk, (err) => { throw err; });
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.total_peserta, 2);
  assert.equal(rOk.body.data.partisipasi_peserta[0].lengkap, true);
  assert.equal(rOk.body.data.partisipasi_peserta[1].lengkap, false);
});

// ─── createPertanyaanKuesioner ────────────────────────────────────────────────

test('createPertanyaanKuesioner validates fields and creates question', async () => {
  const rBad = createResponse();
  await createPertanyaanKuesioner({ body: { teks_pertanyaan: 'abc', urutan: 0, aktif: 'yes' } }, rBad, (err) => { throw err; });
  assert.equal(rBad.statusCode, 400);
  assert.equal(rBad.body.errors.length, 3);

  replaceMethod(prisma.pertanyaan_kuesioner, 'aggregate', async () => ({ _max: { urutan: 3 } }));
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertanyaan_kuesioner: {
      create: async ({ data }) => ({ id_pertanyaan: 9, ...data }),
      findMany: async () => [{ id_pertanyaan: 9, urutan: 4 }],
      update: async () => ({}),
      findUnique: async () => ({ id_pertanyaan: 9, teks_pertanyaan: 'Kejelasan materi kuliah', urutan: 1, aktif: true }),
    },
    audit_log: { create: async () => ({}) },
  }));

  const rOk = createResponse();
  await createPertanyaanKuesioner(
    { user: { id: 1, email: 'a@u.id' }, body: { teks_pertanyaan: 'Kejelasan materi kuliah' } },
    rOk,
    (err) => { throw err; },
  );
  assert.equal(rOk.statusCode, 201);
  assert.equal(rOk.body.data.id_pertanyaan, 9);
});

// ─── urutkanPertanyaanKuesioner ───────────────────────────────────────────────

test('urutkanPertanyaanKuesioner validates list and updates order in bulk', async () => {
  const rEmpty = createResponse();
  await urutkanPertanyaanKuesioner({ body: { daftar: [] } }, rEmpty, (err) => { throw err; });
  assert.equal(rEmpty.statusCode, 400);

  const rBad = createResponse();
  await urutkanPertanyaanKuesioner({ body: { daftar: [{ id_pertanyaan: 1, urutan: 999 }] } }, rBad, (err) => { throw err; });
  assert.equal(rBad.statusCode, 400);

  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertanyaan_kuesioner: { update: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await urutkanPertanyaanKuesioner(
    { user: { id: 1, email: 'a@u.id' }, body: { daftar: [{ id_pertanyaan: 1, urutan: 2 }, { id_pertanyaan: 2, urutan: 1 }] } },
    rOk,
    (err) => { throw err; },
  );
  assert.equal(rOk.statusCode, 200);
});

// ─── updatePertanyaanKuesioner & deletePertanyaanKuesioner ────────────────────

test('updatePertanyaanKuesioner validates and updates question text, active, and order', async () => {
  const r400 = createResponse();
  await updatePertanyaanKuesioner({ params: { id: 'abc' }, body: {} }, r400, (err) => { throw err; });
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.pertanyaan_kuesioner, 'findUnique', async () => null);
  const r404 = createResponse();
  await updatePertanyaanKuesioner({ params: { id: '1' }, body: { aktif: false } }, r404, (err) => { throw err; });
  assert.equal(r404.statusCode, 404);

  replaceMethod(prisma.pertanyaan_kuesioner, 'findUnique', async () => ({ id_pertanyaan: 1, teks_pertanyaan: 'Lama', urutan: 1, aktif: true }));
  const rNoChange = createResponse();
  await updatePertanyaanKuesioner({ params: { id: '1' }, body: {} }, rNoChange, (err) => { throw err; });
  assert.equal(rNoChange.statusCode, 400);

  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertanyaan_kuesioner: {
      update: async () => ({}),
      findMany: async () => [{ id_pertanyaan: 1, urutan: 1 }, { id_pertanyaan: 2, urutan: 2 }],
      findUnique: async () => ({
        id_pertanyaan: 1,
        teks_pertanyaan: 'Pertanyaan diperbarui',
        urutan: 2,
        aktif: false,
        jawaban_kuesioner: [{ skor: 4 }],
      }),
    },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await updatePertanyaanKuesioner(
    { user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { teks_pertanyaan: 'Pertanyaan diperbarui', urutan: 2, aktif: false } },
    rOk,
    (err) => { throw err; },
  );
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.urutan, 2);
});

test('deletePertanyaanKuesioner blocks when answers exist and deletes unused question', async () => {
  replaceMethod(prisma.pertanyaan_kuesioner, 'findUnique', async () => ({
    id_pertanyaan: 1,
    teks_pertanyaan: 'Ada jawaban',
    _count: { jawaban_kuesioner: 3 },
  }));
  const r409 = createResponse();
  await deletePertanyaanKuesioner({ params: { id: '1' } }, r409, (err) => { throw err; });
  assert.equal(r409.statusCode, 409);

  replaceMethod(prisma.pertanyaan_kuesioner, 'findUnique', async () => ({
    id_pertanyaan: 2,
    teks_pertanyaan: 'Belum dijawab',
    _count: { jawaban_kuesioner: 0 },
  }));
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertanyaan_kuesioner: { delete: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await deletePertanyaanKuesioner({ user: { id: 1, email: 'a@u.id' }, params: { id: '2' } }, rOk, (err) => { throw err; });
  assert.equal(rOk.statusCode, 200);
});
