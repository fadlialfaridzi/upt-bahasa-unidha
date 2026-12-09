import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getKegiatanSaya,
  tambahKegiatan,
  ubahKegiatan,
  hapusKegiatan,
} from '../src/controllers/kegiatan.controller.js';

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

// ─── Validation — parseInput (sekali / rutin) via tambahKegiatan ──────────────

test('tambahKegiatan rejects unknown jenis', async () => {
  const res = createResponse();
  await tambahKegiatan({ user: { id: 1 }, body: { jenis: 'mingguan', judul: 'Test', jam_mulai: '08:00', jam_selesai: '10:00' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /rutin.*sekali/i);
});

test('tambahKegiatan rejects short judul', async () => {
  const res = createResponse();
  await tambahKegiatan({ user: { id: 1 }, body: { jenis: 'sekali', judul: 'X', tanggal: '2027-02-10', jam_mulai: '08:00', jam_selesai: '10:00' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /2.100 karakter/);
});

test('tambahKegiatan rejects jam_mulai >= jam_selesai', async () => {
  const res = createResponse();
  await tambahKegiatan({
    user: { id: 1 },
    body: { jenis: 'sekali', judul: 'Seminar', tanggal: '2027-02-10', jam_mulai: '10:00', jam_selesai: '09:00' },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /sebelum jam selesai/);
});

test('tambahKegiatan rejects rutin without valid hari array', async () => {
  const res = createResponse();
  await tambahKegiatan({
    user: { id: 1 },
    body: { jenis: 'rutin', judul: 'Kuliah', hari: [], tanggal_mulai: '2027-01-01', tanggal_selesai: '2027-06-30', jam_mulai: '08:00', jam_selesai: '10:00' },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /minimal satu hari/i);
});

test('tambahKegiatan rejects rutin when tanggal_mulai > tanggal_selesai', async () => {
  const res = createResponse();
  await tambahKegiatan({
    user: { id: 1 },
    body: { jenis: 'rutin', judul: 'Kuliah', hari: [1], tanggal_mulai: '2027-07-01', tanggal_selesai: '2027-01-01', jam_mulai: '08:00', jam_selesai: '10:00' },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /sebelum tanggal selesai/i);
});

// ─── tambahKegiatan success path ─────────────────────────────────────────────

test('tambahKegiatan creates records and returns updated list when no conflicts', async () => {
  replaceMethod(prisma, '$transaction', async (fn) => fn(prisma));
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async (opts) => {
    // cekKegiatanPribadi and daftarMilik queries both use findMany with where.id_pengajar
    if (opts?.where?.id_kegiatan) return []; // existing check for overlap
    if (opts?.include?.kelas_pelatihan) return []; // pertemuan aktif for daftarMilik
    return []; // kegiatan list for daftarMilik
  });
  replaceMethod(prisma.kegiatan_dosen, 'createMany', async () => ({ count: 1 }));
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.audit_log, 'create', async () => ({}));
  replaceMethod(prisma.pengguna, 'findMany', async () => []);

  const res = createResponse();
  await tambahKegiatan({
    user: { id: 10, email: 'dosen@example.test' },
    ip: '127.0.0.1',
    body: { jenis: 'sekali', judul: 'Seminar Nasional', tanggal: '2027-03-15', jam_mulai: '08:00', jam_selesai: '10:00' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.ok(res.body.message);
  assert.ok(Array.isArray(res.body.data));
});

// ─── tambahKegiatan batch rutin ───────────────────────────────────────────────

test('tambahKegiatan batch mode rejects clashing rows', async () => {
  const res = createResponse();
  await tambahKegiatan({
    user: { id: 1 },
    body: {
      jenis: 'rutin',
      tanggal_mulai: '2027-01-01',
      tanggal_selesai: '2027-06-30',
      daftar: [
        { judul: 'Kelas A', hari: 1, jam_mulai: '08:00', jam_selesai: '10:00' },
        { judul: 'Kelas B', hari: 1, jam_mulai: '09:00', jam_selesai: '11:00' }, // overlaps A on Monday
      ],
    },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.errors[0], /bertabrakan/);
});

// ─── ubahKegiatan ─────────────────────────────────────────────────────────────

test('ubahKegiatan returns 404 for non-existent or not-owned kegiatan', async () => {
  replaceMethod(prisma.kegiatan_dosen, 'findFirst', async () => null);
  const res = createResponse();
  await ubahKegiatan({ user: { id: 5 }, params: { id: '999' }, body: {} }, res);
  assert.equal(res.statusCode, 404);
});

test('ubahKegiatan rejects editing to multiple hari (satuHari mode)', async () => {
  replaceMethod(prisma.kegiatan_dosen, 'findFirst', async () => ({
    id_kegiatan: 3,
    id_pengajar: 5,
    judul: 'Kuliah Rutin',
    hari: 1,
    jam_mulai: '08:00',
    jam_selesai: '10:00',
    tanggal_mulai: new Date('2027-01-01T00:00:00Z'),
    tanggal_selesai: new Date('2027-06-30T00:00:00Z'),
  }));
  const res = createResponse();
  await ubahKegiatan({
    user: { id: 5 },
    params: { id: '3' },
    body: { jenis: 'rutin', judul: 'Kuliah Rutin', hari: [1, 2], tanggal_mulai: '2027-01-01', tanggal_selesai: '2027-06-30', jam_mulai: '08:00', jam_selesai: '10:00' },
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /satu hari/i);
});

// ─── hapusKegiatan ────────────────────────────────────────────────────────────

test('hapusKegiatan returns 404 when kegiatan not found', async () => {
  replaceMethod(prisma.kegiatan_dosen, 'findFirst', async () => null);
  const res = createResponse();
  await hapusKegiatan({ user: { id: 5 }, params: { id: '99' } }, res);
  assert.equal(res.statusCode, 404);
});

test('hapusKegiatan deletes owned kegiatan and returns updated list', async () => {
  const stubKegiatan = {
    id_kegiatan: 7,
    id_pengajar: 5,
    judul: 'Seminar',
    hari: 3,
    jam_mulai: '08:00',
    jam_selesai: '10:00',
    tanggal_mulai: new Date('2027-02-01T00:00:00Z'),
    tanggal_selesai: new Date('2027-02-01T00:00:00Z'),
  };

  replaceMethod(prisma.kegiatan_dosen, 'findFirst', async () => stubKegiatan);
  replaceMethod(prisma.kegiatan_dosen, 'delete', async () => ({}));
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async (opts) => {
    if (opts?.include?.kelas_pelatihan) return [];
    return [];
  });
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.audit_log, 'create', async () => ({}));

  const res = createResponse();
  await hapusKegiatan({ user: { id: 5, email: 'dosen@test.test' }, params: { id: '7' } }, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /dihapus/);
  assert.ok(Array.isArray(res.body.data));
});

// ─── getKegiatanSaya ──────────────────────────────────────────────────────────

test('getKegiatanSaya returns list of kegiatan owned by authenticated user', async () => {
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async (opts) => {
    if (opts?.include?.kelas_pelatihan) return [];
    return [];
  });
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);

  const res = createResponse();
  await getKegiatanSaya({ user: { id: 5 } }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
});
