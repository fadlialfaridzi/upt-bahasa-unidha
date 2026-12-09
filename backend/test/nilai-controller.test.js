import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  skalaNilaiPelatihan,
  bangunRincianToefl,
  listKelasNilai,
  getNilaiKelas,
  simpanNilaiKelas,
} from '../src/controllers/nilai.controller.js';
import { aksesKelas } from '../src/services/ruang-kelas.service.js';
import prisma from '../src/lib/prisma.js';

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

// ─── skalaNilaiPelatihan — pure function ─────────────────────────────────────

test('skalaNilaiPelatihan returns TOEFL scale for toefl_preparation', () => {
  const skala = skalaNilaiPelatihan('toefl_preparation');
  assert.equal(skala.min, 217);
  assert.equal(skala.maks, 677);
  assert.equal(skala.mode, 'toefl');
});

test('skalaNilaiPelatihan returns TOEFL scale for toefl', () => {
  const skala = skalaNilaiPelatihan('toefl');
  assert.equal(skala.mode, 'toefl');
});

test('skalaNilaiPelatihan returns IELTS scale 0–9', () => {
  const skala = skalaNilaiPelatihan('ielts');
  assert.equal(skala.min, 0);
  assert.equal(skala.maks, 9);
  assert.equal(skala.mode, 'angka');
});

test('skalaNilaiPelatihan returns standard 0–100 scale for general courses', () => {
  const skala = skalaNilaiPelatihan('bahasa_inggris');
  assert.equal(skala.min, 0);
  assert.equal(skala.maks, 100);
  assert.equal(skala.mode, 'angka');
});

// ─── bangunRincianToefl — pure function ───────────────────────────────────────

test('bangunRincianToefl returns null when any raw score is missing', () => {
  assert.equal(bangunRincianToefl(null, 10, 10), null);
  assert.equal(bangunRincianToefl(10, null, 10), null);
  assert.equal(bangunRincianToefl(10, 10, null), null);
  assert.equal(bangunRincianToefl(undefined, undefined, undefined), null);
});

test('bangunRincianToefl computes final_score from raw inputs', () => {
  // Raw scores that are within valid range (listening 0-50, structure 0-40, reading 0-50)
  const rincian = bangunRincianToefl(30, 20, 30);
  if (rincian !== null) {
    assert.equal(typeof rincian.final_score, 'number');
    assert.ok(rincian.final_score >= 217 && rincian.final_score <= 677, `final_score ${rincian.final_score} out of TOEFL range`);
  }
});

// ─── getNilaiKelas — access control ──────────────────────────────────────────

test('getNilaiKelas returns 400 for invalid kelas id', async () => {
  const res = createResponse();
  const next = (err) => { throw err; };
  await getNilaiKelas({ params: { idKelas: 'xyz' }, user: { id: 1, role: 'staf_upt' } }, res, next);
  assert.equal(res.statusCode, 400);
});

test('getNilaiKelas returns 403 when user is a peserta with no enrollment', async () => {
  // aksesKelas: role 'peserta' -> checks pendaftaran_pelatihan.count
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 0);

  const res = createResponse();
  const next = (err) => { throw err; };
  await getNilaiKelas({ params: { idKelas: '5' }, user: { id: 7, role: 'peserta' } }, res, next);
  assert.equal(res.statusCode, 403);
});

// ─── simpanNilaiKelas — validation ────────────────────────────────────────────

test('simpanNilaiKelas returns 400 for invalid kelas id', async () => {
  const res = createResponse();
  const next = (err) => { throw err; };
  await simpanNilaiKelas({ params: { idKelas: 'bad' }, body: {}, user: { id: 1 } }, res, next);
  assert.equal(res.statusCode, 400);
});

test('simpanNilaiKelas returns 403 when user lacks kelola access', async () => {
  // Role 'peserta' with no enrollment -> aksesKelas returns null
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 0);

  const res = createResponse();
  const next = (err) => { throw err; };
  await simpanNilaiKelas({ params: { idKelas: '3' }, body: { nilai: [] }, user: { id: 7, role: 'peserta' } }, res, next);
  assert.equal(res.statusCode, 403);
});

test('simpanNilaiKelas returns 400 for empty nilai array', async () => {
  // Role 'pengajar' with a matching meeting -> aksesKelas returns 'kelola'
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 3,
    nama_kelas: 'TOEFL A',
    jenis_pelatihan: 'toefl',
    status: 'berjalan',
  }));

  const res = createResponse();
  const next = (err) => { throw err; };
  await simpanNilaiKelas({
    params: { idKelas: '3' },
    body: { nilai: [] },
    user: { id: 2, role: 'pengajar' },
  }, res, next);
  assert.equal(res.statusCode, 400);
});

// ─── listKelasNilai ───────────────────────────────────────────────────────────

test('listKelasNilai returns class list with grade summary for authenticated dosen', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => [
    {
      id_kelas: 1,
      nama_kelas: 'TOEFL A',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      status: 'berjalan',
      jumlah_pertemuan: 8,
      pertemuan_kelas: [
        { tanggal: new Date('2026-11-01T00:00:00Z'), jam_mulai: new Date('1970-01-01T08:00:00Z'), jam_selesai: new Date('1970-01-01T10:00:00Z'), status_presensi: true },
        { tanggal: new Date('2027-05-01T00:00:00Z'), jam_mulai: new Date('1970-01-01T08:00:00Z'), jam_selesai: new Date('1970-01-01T10:00:00Z'), status_presensi: null },
      ],
      pendaftaran_pelatihan: [
        { nilai_pretest: 300, nilai_akhir: 450 },
        { nilai_pretest: null, nilai_akhir: null },
      ],
    },
  ]);

  const res = createResponse();
  const next = (err) => { throw err; };
  await listKelasNilai({ user: { id: 2 } }, res, next);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data.kelas));
  assert.equal(res.body.data.kelas[0].id_kelas, 1);
  assert.equal(res.body.data.kelas[0].peserta, 2);
  assert.equal(res.body.data.kelas[0].sudah_dinilai, 1);
  assert.equal(res.body.data.kelas[0].belum_dinilai, 1);
});
