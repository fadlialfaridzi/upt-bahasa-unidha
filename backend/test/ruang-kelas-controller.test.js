import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  buatPengumuman,
  hapusPengumuman,
  buatKomentarPengumuman,
  hapusKomentarPengumuman,
  getRuangKelas,
  ubahPengumuman,
} from '../src/controllers/ruang-kelas.controller.js';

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

const noop = () => {};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

// ─── getRuangKelas — validation ───────────────────────────────────────────────

test('getRuangKelas returns 400 for non-numeric kelas id', async () => {
  const res = createResponse();
  await getRuangKelas({ params: { idKelas: 'xyz' }, user: { id: 1, role: 'peserta' } }, res, noop);
  assert.equal(res.statusCode, 400);
});

test('getRuangKelas returns 404 when class does not exist', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 0);
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 0);

  const res = createResponse();
  await getRuangKelas({ params: { idKelas: '99' }, user: { id: 1, role: 'peserta' } }, res, noop);
  assert.equal(res.statusCode, 404);
});

// ─── buatPengumuman — validation ─────────────────────────────────────────────

test('buatPengumuman returns 400 for invalid kelas id', async () => {
  const res = createResponse();
  await buatPengumuman({ params: { idKelas: 'bad' }, body: { isi: 'Test' }, user: { id: 1 } }, res, noop);
  assert.equal(res.statusCode, 400);
});

test('buatPengumuman returns 403 when user is not class instructor', async () => {
  // aksesKelas uses .count() not .findFirst()
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 0); // peserta role uses pendaftaran_pelatihan
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 0);

  const res = createResponse();
  await buatPengumuman({ params: { idKelas: '5' }, body: { isi: 'Test' }, user: { id: 7, role: 'peserta' } }, res, noop);
  assert.equal(res.statusCode, 403);
});

test('buatPengumuman returns 400 for empty isi', async () => {
  // Role 'pengajar' with a matching meeting -> aksesKelas returns 'kelola'
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1); // pengajar has meetings in this kelas

  const res = createResponse();
  await buatPengumuman({ params: { idKelas: '5' }, body: { isi: '   ' }, user: { id: 2, role: 'pengajar' } }, res, noop);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /kosong/i);
});

test('buatPengumuman returns 400 when isi exceeds 2000 chars', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);

  const res = createResponse();
  await buatPengumuman({
    params: { idKelas: '5' },
    body: { isi: 'A'.repeat(2001) },
    user: { id: 2, role: 'pengajar' },
  }, res, noop);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /2000/);
});

// ─── buatPengumuman — success path ────────────────────────────────────────────

test('buatPengumuman creates announcement and notifies students', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1); // pengajar has meetings -> kelola
  mock.method(prisma, '$transaction', async (fn) => {
    const tx = {
      pengumuman_kelas: {
        create: async () => ({
          id_pengumuman: 10,
          id_kelas: 5,
          id_pengajar: 2,
          isi: 'Halo kelas!',
          dibuat_pada: new Date(),
          diperbarui_pada: new Date(),
          pengajar: { id_pengguna: 2, nama_lengkap: 'Dosen Test', foto_profil: null },
          kelas_pelatihan: { nama_kelas: 'TOEFL A' },
          komentar_pengumuman: [],
        }),
      },
      pendaftaran_pelatihan: { findMany: async () => [], createMany: async () => ({}) },
      notifikasi: { createMany: async () => ({}) },
      audit_log: { create: async () => ({}) },
    };
    return fn(tx);
  });

  const res = createResponse();
  await buatPengumuman({
    params: { idKelas: '5' },
    body: { isi: 'Halo kelas!' },
    user: { id: 2, role: 'pengajar', email: 'dosen@test.test' },
    ip: '127.0.0.1',
  }, res, noop);

  assert.equal(res.statusCode, 201);
  assert.ok(res.body.data?.id);
  assert.equal(res.body.data.isi, 'Halo kelas!');
});

// ─── hapusPengumuman ──────────────────────────────────────────────────────────

test('hapusPengumuman returns 400 for invalid id', async () => {
  const res = createResponse();
  await hapusPengumuman({ params: { id: 'abc' }, user: { id: 1 } }, res, noop);
  assert.equal(res.statusCode, 400);
});

test('hapusPengumuman returns 404 when announcement not found', async () => {
  replaceMethod(prisma.pengumuman_kelas, 'findUnique', async () => null);

  const res = createResponse();
  await hapusPengumuman({ params: { id: '99' }, user: { id: 1 } }, res, noop);
  assert.equal(res.statusCode, 404);
});

// ─── buatKomentarPengumuman ───────────────────────────────────────────────────

test('buatKomentarPengumuman returns 400 for invalid pengumuman id', async () => {
  const res = createResponse();
  await buatKomentarPengumuman({ params: { id: 'x' }, body: {}, user: { id: 1 } }, res, noop);
  assert.equal(res.statusCode, 400);
});

test('buatKomentarPengumuman returns 404 when announcement not found', async () => {
  replaceMethod(prisma.pengumuman_kelas, 'findUnique', async () => null);

  const res = createResponse();
  await buatKomentarPengumuman({ params: { id: '10' }, body: { isi: 'Test komentar' }, user: { id: 3, role: 'peserta' } }, res, noop);
  assert.equal(res.statusCode, 404);
});

test('buatKomentarPengumuman returns 403 when user has no access to the class', async () => {
  replaceMethod(prisma.pengumuman_kelas, 'findUnique', async () => ({
    id_pengumuman: 10,
    id_kelas: 5,
    id_pengajar: 2,
    kelas_pelatihan: { id_kelas: 5, nama_kelas: 'TOEFL A', status: 'berjalan' },
    komentar_pengumuman: [],
  }));
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 0);  // pengajar check
  replaceMethod(prisma.pendaftaran_pelatihan, 'count', async () => 0); // peserta check

  const res = createResponse();
  await buatKomentarPengumuman({ params: { id: '10' }, body: { isi: 'Halo!' }, user: { id: 99, role: 'peserta' } }, res, noop);
  assert.equal(res.statusCode, 403);
});

// ─── hapusKomentarPengumuman ──────────────────────────────────────────────────

test('hapusKomentarPengumuman returns 400 for non-numeric id', async () => {
  const res = createResponse();
  await hapusKomentarPengumuman({ params: { id: 'z' }, user: { id: 1 } }, res, noop);
  assert.equal(res.statusCode, 400);
});

test('hapusKomentarPengumuman returns 404 when comment not found', async () => {
  replaceMethod(prisma.komentar_pengumuman, 'findUnique', async () => null);

  const res = createResponse();
  await hapusKomentarPengumuman({ params: { id: '55' }, user: { id: 3 } }, res, noop);
  assert.equal(res.statusCode, 404);
});

// ─── ubahPengumuman ───────────────────────────────────────────────────────────

test('ubahPengumuman returns 400 for invalid id', async () => {
  const res = createResponse();
  await ubahPengumuman({ params: { id: 'z' }, body: { isi: 'baru' }, user: { id: 1 } }, res, noop);
  assert.equal(res.statusCode, 400);
});

test('ubahPengumuman returns 404 when announcement not found', async () => {
  replaceMethod(prisma.pengumuman_kelas, 'findUnique', async () => null);

  const res = createResponse();
  await ubahPengumuman({ params: { id: '10' }, body: { isi: 'baru' }, user: { id: 2 } }, res, noop);
  assert.equal(res.statusCode, 404);
});
