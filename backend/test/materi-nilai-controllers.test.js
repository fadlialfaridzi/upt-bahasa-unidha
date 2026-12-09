import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import prisma from '../src/lib/prisma.js';
import {
  MATERI_DIR,
  wajibPengampu,
  toResponse,
  getMateriKelas,
  unggahMateri,
  unduhMateri,
  ubahMateri,
  hapusMateri,
} from '../src/controllers/materi.controller.js';
import {
  listKelasNilai,
  getNilaiKelas,
  unduhLaporanNilaiPdf,
  simpanNilaiKelas,
} from '../src/controllers/nilai.controller.js';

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
    downloaded: null,
    sentFile: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    set(k, v) { this.headers[k] = v; return this; },
    send(payload) { this.sent = payload; return this; },
    sendFile(p) { this.sentFile = p; return this; },
    download(p, name) { this.downloaded = { p, name }; return this; },
  };
}

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

// ═══════════════════════════════════════════════════════════════════════════════
// materi.controller.js
// ═══════════════════════════════════════════════════════════════════════════════

test('wajibPengampu validates id, class existence, pengampu access, and cancelled status', async () => {
  const r400 = createResponse();
  await wajibPengampu({ params: { idKelas: 'abc' }, user: { id: 5, role: 'pengajar' } }, r400, () => {});
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);
  const r404 = createResponse();
  await wajibPengampu({ params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } }, r404, () => {});
  assert.equal(r404.statusCode, 404);

  // Not pengampu -> 403
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({ status: 'berjalan' }));
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 0);
  const r403 = createResponse();
  await wajibPengampu({ params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } }, r403, (e) => { throw e; });
  assert.equal(r403.statusCode, 403);

  // Cancelled class -> 409
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({ status: 'dibatalkan' }));
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);
  const r409 = createResponse();
  await wajibPengampu({ params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } }, r409, (e) => { throw e; });
  assert.equal(r409.statusCode, 409);

  // Allowed -> calls next()
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({ status: 'berjalan' }));
  let nextCalled = false;
  const reqOk = { params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } };
  await wajibPengampu(reqOk, createResponse(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(reqOk.idKelas, 1);
});

test('getMateriKelas returns 400, 404, 403, and 200 with formatted materi list', async () => {
  const r400 = createResponse();
  await getMateriKelas({ params: { idKelas: '0' }, user: { id: 1, role: 'staf_upt' } }, r400, (e) => { throw e; });
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);
  const r404 = createResponse();
  await getMateriKelas({ params: { idKelas: '1' }, user: { id: 1, role: 'staf_upt' } }, r404, (e) => { throw e; });
  assert.equal(r404.statusCode, 404);

  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl', tipe_kelas: 'reguler', status: 'berjalan',
  }));
  replaceMethod(prisma.materi, 'findMany', async () => [
    { id_materi: 1, judul: 'Pertemuan 1', file_path: 'uploads/materi/123-456-modul.pdf', tanggal_unggah: new Date() },
  ]);
  const rOk = createResponse();
  await getMateriKelas({ params: { idKelas: '1' }, user: { id: 1, role: 'staf_upt' } }, rOk, (e) => { throw e; });
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.materi[0].nama_file, 'modul.pdf');
  assert.equal(rOk.body.data.materi[0].ekstensi, 'pdf');
});

test('unggahMateri, unduhMateri, ubahMateri, and hapusMateri handle full lifecycle', async () => {
  // Missing file -> 400
  const rNoFile = createResponse();
  await unggahMateri({ idKelas: 1, body: { judul: 'Modul 1' } }, rNoFile, (e) => { throw e; });
  assert.equal(rNoFile.statusCode, 400);

  // Create a real temp file inside uploads/materi so fs.existsSync & cleanup work safely
  fs.mkdirSync(MATERI_DIR, { recursive: true });
  const tempFile = path.join(MATERI_DIR, `12345-67890-test-materi-${Date.now()}.pdf`);
  fs.writeFileSync(tempFile, '%PDF-1.4 test');
  restorers.push(() => { fs.rmSync(tempFile, { force: true }); });

  // Short title -> 400
  const tempFileBad = path.join(MATERI_DIR, `12345-67890-bad-${Date.now()}.pdf`);
  fs.writeFileSync(tempFileBad, '%PDF');
  const rBadJudul = createResponse();
  await unggahMateri({ idKelas: 1, file: { path: tempFileBad }, body: { judul: 'ab' } }, rBadJudul, (e) => { throw e; });
  assert.equal(rBadJudul.statusCode, 400);
  assert.equal(fs.existsSync(tempFileBad), false);

  // Happy path unggahMateri
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    materi: { create: async ({ data }) => ({ id_materi: 10, ...data, tanggal_unggah: new Date() }) },
    audit_log: { create: async () => ({}) },
    kelas_pelatihan: { findUnique: async () => ({ nama_kelas: 'TOEFL A' }) },
    pendaftaran_pelatihan: { findMany: async () => [{ id_pengguna: 20 }] },
    notifikasi: { createMany: async () => ({ count: 1 }) },
  }));
  const rUpload = createResponse();
  await unggahMateri(
    { idKelas: 1, user: { id: 5, email: 'd@u.id' }, file: { path: tempFile }, body: { judul: 'Modul Listening' } },
    rUpload,
    (e) => { throw e; },
  );
  assert.equal(rUpload.statusCode, 201);
  assert.equal(rUpload.body.data.judul, 'Modul Listening');

  // unduhMateri (attachment & inline)
  const relPath = path.relative(process.cwd(), tempFile).split(path.sep).join('/');
  replaceMethod(prisma.materi, 'findUnique', async () => ({
    id_materi: 10, id_kelas: 1, judul: 'Modul Listening', file_path: relPath, kelas_pelatihan: { status: 'berjalan' },
  }));
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);

  const rDl = createResponse();
  await unduhMateri({ params: { id: '10' }, query: {}, user: { id: 5, role: 'pengajar' } }, rDl, (e) => { throw e; });
  assert.ok(rDl.downloaded);

  const rInline = createResponse();
  await unduhMateri({ params: { id: '10' }, query: { inline: '1' }, user: { id: 5, role: 'pengajar' } }, rInline, (e) => { throw e; });
  assert.ok(rInline.sentFile);

  // ubahMateri
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    materi: { update: async ({ data }) => ({ id_materi: 10, id_kelas: 1, judul: data.judul, file_path: relPath, tanggal_unggah: new Date() }) },
    audit_log: { create: async () => ({}) },
  }));
  const rEdit = createResponse();
  await ubahMateri({ params: { id: '10' }, body: { judul: 'Modul Listening Baru' }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } }, rEdit, (e) => { throw e; });
  assert.equal(rEdit.statusCode, 200);
  assert.equal(rEdit.body.data.judul, 'Modul Listening Baru');

  // hapusMateri
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    materi: { delete: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rDel = createResponse();
  await hapusMateri({ params: { id: '10' }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } }, rDel, (e) => { throw e; });
  assert.equal(rDel.statusCode, 200);
  assert.equal(fs.existsSync(tempFile), false);
});

// ═══════════════════════════════════════════════════════════════════════════════
// nilai.controller.js
// ═══════════════════════════════════════════════════════════════════════════════

const stubNilaiDetail = (jenis = 'toefl_preparation') => {
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 1,
    nama_kelas: 'TOEFL Prep A',
    jenis_pelatihan: jenis,
    tipe_kelas: 'reguler',
    status: 'berjalan',
    jumlah_pertemuan: 10,
    tanggal_mulai: new Date('2026-12-01T00:00:00Z'),
  }));
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [
    {
      id_pertemuan: 1,
      tanggal: new Date('2020-01-01T00:00:00Z'),
      jam_mulai: new Date('1970-01-01T08:00:00Z'),
      jam_selesai: new Date('1970-01-01T10:00:00Z'),
      status_presensi: 'ditutup',
      pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi' },
    },
  ]);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    {
      id_pendaftaran: 100,
      id_pengguna: 11,
      nilai_pretest: 450,
      nilai_akhir: 520,
      pre_raw_listening: 25,
      pre_raw_structure: 20,
      pre_raw_reading: 25,
      post_raw_listening: 35,
      post_raw_structure: 30,
      post_raw_reading: 35,
      pengguna: { nama_lengkap: 'Ani', nim: '22001', program_studi: 'TI', email: 'ani@u.id', foto_profil: null },
      presensi: [
        { status: 'hadir', pertemuan_kelas: { status_presensi: 'ditutup' } },
        { status: 'izin', pertemuan_kelas: { status_presensi: 'ditutup' } },
        { status: 'sakit', pertemuan_kelas: { status_presensi: 'ditutup' } },
      ],
    },
  ]);
};

test('listKelasNilai returns classes taught by lecturer with grade stats', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => [
    {
      id_kelas: 1,
      nama_kelas: 'IELTS A',
      jenis_pelatihan: 'ielts',
      tipe_kelas: 'reguler',
      status: 'berjalan',
      jumlah_pertemuan: 8,
      pertemuan_kelas: [{ tanggal: new Date('2020-01-01T00:00:00Z'), jam_mulai: new Date('1970-01-01T08:00:00Z'), jam_selesai: new Date('1970-01-01T10:00:00Z'), status_presensi: 'ditutup' }],
      pendaftaran_pelatihan: [{ nilai_pretest: 5.5, nilai_akhir: 7.0 }],
    },
  ]);
  const res = createResponse();
  await listKelasNilai({ user: { id: 5 } }, res, (e) => { throw e; });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.kelas.length, 1);
  assert.equal(res.body.data.kelas[0].rerata_akhir, 7);
});

test('getNilaiKelas and unduhLaporanNilaiPdf return detail and valid PDF', async () => {
  stubNilaiDetail('toefl_preparation');
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({ nama_lengkap: 'Dr. Budi' }));

  const rGet = createResponse();
  await getNilaiKelas({ params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } }, rGet, (e) => { throw e; });
  assert.equal(rGet.statusCode, 200);
  assert.equal(rGet.body.data.peserta.length, 1);
  assert.equal(rGet.body.data.ringkasan.sudah_dinilai, 1);

  const rPdf = createResponse();
  await unduhLaporanNilaiPdf({ params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } }, rPdf, (e) => { throw e; });
  assert.equal(rPdf.headers['Content-Type'], 'application/pdf');
  assert.ok(Buffer.isBuffer(rPdf.sent));
  assert.equal(rPdf.sent.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('simpanNilaiKelas validates and saves TOEFL raw scores and numeric IELTS scores', async () => {
  // TOEFL raw score mode
  stubNilaiDetail('toefl_preparation');

  // Partial raw scores -> 400
  const rPartial = createResponse();
  await simpanNilaiKelas(
    {
      params: { idKelas: '1' },
      user: { id: 5, role: 'pengajar' },
      body: { nilai: [{ id_pendaftaran: 100, pre_raw_listening: 30, pre_raw_structure: '', pre_raw_reading: '' }] },
    },
    rPartial,
    (e) => { throw e; },
  );
  assert.equal(rPartial.statusCode, 400);

  // Valid TOEFL raw scores -> 200
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pendaftaran_pelatihan: { update: async () => ({}) },
    notifikasi: { createMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  }));
  const rToeflOk = createResponse();
  await simpanNilaiKelas(
    {
      params: { idKelas: '1' },
      user: { id: 5, role: 'pengajar', email: 'd@u.id' },
      body: {
        nilai: [{
          id_pendaftaran: 100,
          pre_raw_listening: 30,
          pre_raw_structure: 25,
          pre_raw_reading: 30,
          post_raw_listening: 40,
          post_raw_structure: 35,
          post_raw_reading: 42,
        }],
      },
    },
    rToeflOk,
    (e) => { throw e; },
  );
  assert.equal(rToeflOk.statusCode, 200);
  assert.match(rToeflOk.body.message, /1 peserta berhasil disimpan/);

  // Numeric IELTS mode (out of range -> 400, valid -> 200)
  stubNilaiDetail('ielts');
  const rIeltsBad = createResponse();
  await simpanNilaiKelas(
    {
      params: { idKelas: '1' },
      user: { id: 5, role: 'pengajar' },
      body: { nilai: [{ id_pendaftaran: 100, nilai_pretest: 12, nilai_akhir: 7 }] },
    },
    rIeltsBad,
    (e) => { throw e; },
  );
  assert.equal(rIeltsBad.statusCode, 400);

  const rIeltsOk = createResponse();
  await simpanNilaiKelas(
    {
      params: { idKelas: '1' },
      user: { id: 5, role: 'pengajar', email: 'd@u.id' },
      body: { nilai: [{ id_pendaftaran: 100, nilai_pretest: 6.0, nilai_akhir: 7.5 }] },
    },
    rIeltsOk,
    (e) => { throw e; },
  );
  assert.equal(rIeltsOk.statusCode, 200);
});
