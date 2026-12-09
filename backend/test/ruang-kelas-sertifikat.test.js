import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getRuangKelas,
  buatPengumuman,
  ubahPengumuman,
  hapusPengumuman,
  buatKomentarPengumuman,
  hapusKomentarPengumuman,
} from '../src/controllers/ruang-kelas.controller.js';
import {
  getDetailSertifikatSaya,
  getPdfSertifikatSaya,
} from '../src/controllers/sertifikat.controller.js';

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
    setHeader(k, v) { this.headers[k] = v; },
    send(payload) { this.sent = payload; return this; },
  };
}

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

// ═══════════════════════════════════════════════════════════════════════════════
// ruang-kelas.controller.js
// ═══════════════════════════════════════════════════════════════════════════════

const stubRuangKelasBase = () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 1,
    nama_kelas: 'TOEFL Reguler A',
    jenis_pelatihan: 'toefl',
    tipe_kelas: 'reguler',
    status: 'berjalan',
    jumlah_pertemuan: 10,
    tanggal_mulai: new Date('2026-12-01T00:00:00Z'),
  }));
  replaceMethod(prisma.pengumuman_kelas, 'findMany', async () => [
    {
      id_pengumuman: 1,
      id_kelas: 1,
      id_pengajar: 5,
      isi: 'Selamat datang di kelas TOEFL!',
      dibuat_pada: new Date('2026-12-01T08:00:00Z'),
      diperbarui_pada: new Date('2026-12-01T08:00:00Z'),
      pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi', foto_profil: null },
      komentar_pengumuman: [
        {
          id_komentar: 10,
          id_pengguna: 11,
          isi: 'Terima kasih Pak',
          dibuat_pada: new Date('2026-12-01T09:00:00Z'),
          pengguna: { id_pengguna: 11, nama_lengkap: 'Ani', foto_profil: null, role: { nama_role: 'peserta' } },
        },
      ],
    },
  ]);
  replaceMethod(prisma.materi, 'findMany', async () => [
    { id_materi: 2, judul: 'Silabus', file_path: 'uploads/materi/123-456-silabus.pdf', tanggal_unggah: new Date('2026-12-02T08:00:00Z') },
  ]);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [
    {
      id_pertemuan: 10,
      id_kelas: 1,
      id_pengajar: 5,
      pertemuan_ke: 1,
      tanggal: new Date('2020-01-01T00:00:00Z'),
      jam_mulai: new Date('1970-01-01T08:00:00Z'),
      jam_selesai: new Date('1970-01-01T10:00:00Z'),
      ruang: 'Lab 1',
      topik: 'Intro',
      status_presensi: 'ditutup',
      pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi', foto_profil: null },
      _count: { presensi: 1 },
      presensi: [{ status: 'hadir', waktu_scan: new Date() }],
    },
  ]);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    {
      id_pendaftaran: 100,
      status: 'terverifikasi',
      tanggal_daftar: new Date(),
      nilai_pretest: 450,
      nilai_akhir: 520,
      pre_raw_listening: 25,
      pre_raw_structure: 20,
      pre_raw_reading: 25,
      post_raw_listening: 35,
      post_raw_structure: 30,
      post_raw_reading: 35,
      pengguna: { nama_lengkap: 'Ani', nim: '22001', program_studi: 'TI', foto_profil: null, email: 'ani@u.id', no_hp: '0812' },
      presensi: [{ id_pertemuan: 10, status: 'hadir' }],
      tagihan: { kode_tagihan: 'INV-1', status: 'lunas', total_tagihan: 250000 },
    },
  ]);
};

test('getRuangKelas returns student view (with questionnaire gate) and admin/lecturer view', async () => {
  stubRuangKelasBase();

  // Student view (needs questionnaire before seeing post-test score)
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 1);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findFirst', async () => ({
    id_pendaftaran: 100,
    nilai_pretest: 450,
    nilai_akhir: 520,
    pre_raw_listening: 25,
    pre_raw_structure: 20,
    pre_raw_reading: 25,
    post_raw_listening: 35,
    post_raw_structure: 30,
    post_raw_reading: 35,
    kuesioner_pengajar: [],
  }));
  const rPeserta = createResponse();
  await getRuangKelas({ params: { idKelas: '1' }, user: { id: 11, role: 'peserta' } }, rPeserta, (e) => { throw e; });
  assert.equal(rPeserta.statusCode, 200);
  assert.equal(rPeserta.body.data.peserta, null);
  assert.equal(rPeserta.body.data.nilai_saya.perlu_kuesioner, true);
  assert.equal(rPeserta.body.data.nilai_saya.nilai_akhir, null);

  // Admin view (sees full participant list)
  const rAdmin = createResponse();
  await getRuangKelas({ params: { idKelas: '1' }, user: { id: 1, role: 'staf_upt' } }, rAdmin, (e) => { throw e; });
  assert.equal(rAdmin.statusCode, 200);
  assert.equal(rAdmin.body.data.peserta.length, 1);
  assert.equal(rAdmin.body.data.stream.length, 2);
});

test('buatPengumuman, ubahPengumuman, and hapusPengumuman manage announcements', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);

  // buatPengumuman
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pengumuman_kelas: {
      create: async ({ data }) => ({
        id_pengumuman: 20,
        ...data,
        dibuat_pada: new Date(),
        diperbarui_pada: new Date(),
        pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi', foto_profil: null },
        kelas_pelatihan: { nama_kelas: 'TOEFL A' },
      }),
    },
    pendaftaran_pelatihan: { findMany: async () => [{ id_pengguna: 11 }] },
    notifikasi: { createMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  }));
  const rCreate = createResponse();
  await buatPengumuman(
    { params: { idKelas: '1' }, body: { isi: 'Besok membawa headset' }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } },
    rCreate,
    (e) => { throw e; },
  );
  assert.equal(rCreate.statusCode, 201);

  // ubahPengumuman
  replaceMethod(prisma.pengumuman_kelas, 'findUnique', async () => ({ id_pengumuman: 20, id_kelas: 1 }));
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pengumuman_kelas: {
      update: async ({ data }) => ({
        id_pengumuman: 20,
        id_kelas: 1,
        isi: data.isi,
        dibuat_pada: new Date(),
        diperbarui_pada: new Date(),
        pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi', foto_profil: null },
      }),
    },
    audit_log: { create: async () => ({}) },
  }));
  const rEdit = createResponse();
  await ubahPengumuman(
    { params: { id: '20' }, body: { isi: 'Besok membawa headset dan kartu ujian' }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } },
    rEdit,
    (e) => { throw e; },
  );
  assert.equal(rEdit.statusCode, 200);

  // hapusPengumuman
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pengumuman_kelas: { delete: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rDel = createResponse();
  await hapusPengumuman({ params: { id: '20' }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } }, rDel, (e) => { throw e; });
  assert.equal(rDel.statusCode, 200);
});

test('buatKomentarPengumuman and hapusKomentarPengumuman handle comments and notifications', async () => {
  replaceMethod(prisma.pengumuman_kelas, 'findUnique', async () => ({
    id_pengumuman: 20,
    id_kelas: 1,
    id_pengajar: 5,
    kelas_pelatihan: { id_kelas: 1, nama_kelas: 'TOEFL A', status: 'berjalan' },
    komentar_pengumuman: [{ id_pengguna: 12 }],
  }));
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 1);

  // Empty comment -> 400
  const rEmpty = createResponse();
  await buatKomentarPengumuman({ params: { id: '20' }, body: { isi: '   ' }, user: { id: 11, role: 'peserta' } }, rEmpty, (e) => { throw e; });
  assert.equal(rEmpty.statusCode, 400);

  // Valid comment -> 201
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    komentar_pengumuman: {
      create: async ({ data }) => ({
        id_komentar: 30,
        ...data,
        dibuat_pada: new Date(),
        pengguna: { id_pengguna: 11, nama_lengkap: 'Ani', foto_profil: null, role: { nama_role: 'peserta' } },
      }),
    },
    notifikasi: { createMany: async () => ({ count: 2 }) },
  }));
  const rOk = createResponse();
  await buatKomentarPengumuman({ params: { id: '20' }, body: { isi: 'Baik Pak, terima kasih informasinya' }, user: { id: 11, role: 'peserta' } }, rOk, (e) => { throw e; });
  assert.equal(rOk.statusCode, 201);

  // hapusKomentarPengumuman: other student forbidden -> 403
  replaceMethod(prisma.komentar_pengumuman, 'findUnique', async () => ({
    id_komentar: 30,
    id_pengguna: 11,
    pengumuman_kelas: { id_kelas: 1 },
  }));
  const rOther = createResponse();
  await hapusKomentarPengumuman({ params: { id: '30' }, user: { id: 99, role: 'peserta' } }, rOther, (e) => { throw e; });
  assert.equal(rOther.statusCode, 403);

  // Own comment -> 200
  replaceMethod(prisma.komentar_pengumuman, 'delete', async () => ({}));
  const rDel = createResponse();
  await hapusKomentarPengumuman({ params: { id: '30' }, user: { id: 11, role: 'peserta' } }, rDel, (e) => { throw e; });
  assert.equal(rDel.statusCode, 200);
});

// ═══════════════════════════════════════════════════════════════════════════════
// sertifikat.controller.js (getDetailSertifikatSaya & getPdfSertifikatSaya)
// ═══════════════════════════════════════════════════════════════════════════════

test('getDetailSertifikatSaya and getPdfSertifikatSaya return participant certificate & PDF', async () => {
  const rUnauth = createResponse();
  await getPdfSertifikatSaya({ user: {}, params: { id: '1' }, query: {} }, rUnauth);
  assert.equal(rUnauth.statusCode, 401);

  const rBadId = createResponse();
  await getPdfSertifikatSaya({ user: { id: 11 }, params: { id: 'abc' }, query: {} }, rBadId);
  assert.equal(rBadId.statusCode, 400);

  const sertifikatRow = {
    id_sertifikat: 1,
    no_sertifikat: '001/UPT-BHS/UNIDHA/XII/2026',
    kode_verifikasi: 'VERIF-2026-0001',
    jenis_sertifikat: 'toefl',
    status: 'aktif',
    tanggal_terbit: new Date('2026-12-10T04:00:00Z'),
    berlaku_sampai: new Date('2028-12-10T00:00:00Z'),
    file_path: null,
    pendaftaran_toefl: {
      id_pendaftaran: 100,
      id_pengguna: 11,
      raw_listening: 40,
      raw_structure: 35,
      raw_reading: 42,
      nilai_listening: 56,
      nilai_structure: 58,
      nilai_reading: 58,
      skor_toefl: 573,
      status_kelulusan: 'lulus',
      pengguna: { id_pengguna: 11, nama_lengkap: 'Ani', nim: '22001', program_studi: 'TI' },
      sesi_toefl: { id_sesi: 1, nama_sesi: 'TOEFL Des 2026', tanggal: new Date('2026-12-08T00:00:00Z'), ruang: 'Aula' },
    },
    pendaftaran_pelatihan: null,
  };
  replaceMethod(prisma.sertifikat, 'findUnique', async () => sertifikatRow);

  const rDetail = createResponse();
  await getDetailSertifikatSaya({ user: { id: 11 }, params: { id: '1' } }, rDetail);
  assert.equal(rDetail.statusCode, 200);
  assert.equal(rDetail.body.data.no_sertifikat, '001/UPT-BHS/UNIDHA/XII/2026');

  const rPdf = createResponse();
  await getPdfSertifikatSaya({ user: { id: 11 }, params: { id: '1' }, query: { download: '1' } }, rPdf);
  assert.equal(rPdf.statusCode, 200);
  assert.equal(rPdf.headers['Content-Type'], 'application/pdf');
  assert.match(rPdf.headers['Content-Disposition'], /^attachment;/);
  assert.ok(Buffer.isBuffer(rPdf.sent));
  assert.equal(rPdf.sent.subarray(0, 5).toString('ascii'), '%PDF-');
});
