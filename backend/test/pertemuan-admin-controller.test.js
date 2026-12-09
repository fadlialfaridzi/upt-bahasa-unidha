import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  pengajarTersedia,
  previewJadwal,
  ubahPertemuan,
  ubahPertemuanMassal,
  hapusPertemuanMassal,
  hapusPertemuan,
} from '../src/controllers/pertemuan.controller.js';

const restorers = [];
const replaceMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  restorers.push(() => { target[key] = original; });
};

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

const makeKelas = (overrides = {}) => ({
  id_kelas: 1,
  nama_kelas: 'TOEFL Reguler A',
  tipe_kelas: 'reguler',
  status: 'dibuka',
  jumlah_pertemuan: 10,
  _count: { pertemuan_kelas: 2 },
  ...overrides,
});

const makePertemuanRow = (overrides = {}) => ({
  id_pertemuan: 10,
  id_kelas: 1,
  id_pengajar: 5,
  pertemuan_ke: 1,
  tanggal: new Date('2028-06-12T00:00:00Z'),
  jam_mulai: new Date('1970-01-01T08:00:00Z'),
  jam_selesai: new Date('1970-01-01T10:00:00Z'),
  ruang: 'Lab 1',
  topik: 'Intro',
  status_presensi: null,
  pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Budi' },
  _count: { presensi: 0 },
  ...overrides,
});

const stubNoConflicts = () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
};

// ─── pengajarTersedia ─────────────────────────────────────────────────────────

test('pengajarTersedia supports slots, weekly pattern, and single date modes', async () => {
  stubNoConflicts();
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());
  replaceMethod(prisma.pengguna, 'findMany', async () => [
    { id_pengguna: 5, nama_lengkap: 'Dr. Budi', email: 'b@u.id', _count: { kegiatan_dosen: 0 } },
  ]);

  // Slots mode
  const rSlots = createResponse();
  await pengajarTersedia(
    { params: { id: '1' }, body: { slots: [{ tanggal: '2028-06-12', jam_mulai: '08:00', jam_selesai: '10:00' }], abaikan_ids: [10] } },
    rSlots,
  );
  assert.equal(rSlots.statusCode, 200);
  assert.equal(rSlots.body.jumlah_tanggal, 1);

  // Weekly pattern mode
  const rPola = createResponse();
  await pengajarTersedia(
    { params: { id: '1' }, body: { tanggal_mulai: '2028-06-12', hari: [1, 3], jumlah: 2, jam_mulai: '08:00', jam_selesai: '10:00' } },
    rPola,
  );
  assert.equal(rPola.statusCode, 200);
  assert.equal(rPola.body.jumlah_tanggal, 2);

  // Single date mode
  const rSingle = createResponse();
  await pengajarTersedia(
    { params: { id: '1' }, body: { tanggal: '2028-06-12', jam_mulai: '08:00', jam_selesai: '10:00', abaikan_id: 10 } },
    rSingle,
  );
  assert.equal(rSingle.statusCode, 200);

  // Invalid slot -> 400
  const rBad = createResponse();
  await pengajarTersedia(
    { params: { id: '1' }, body: { slots: [{ tanggal: '2028-06-12', jam_mulai: '10:00', jam_selesai: '08:00' }] } },
    rBad,
  );
  assert.equal(rBad.statusCode, 400);
});

// ─── previewJadwal ────────────────────────────────────────────────────────────

test('previewJadwal validates pattern and previews schedule with pengajar_per_hari', async () => {
  stubNoConflicts();
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());
  replaceMethod(prisma.pengguna, 'findMany', async () => [
    { id_pengguna: 5, nama_lengkap: 'Dr. Budi' },
    { id_pengguna: 6, nama_lengkap: 'Dr. Ani' },
  ]);

  const rBad = createResponse();
  await previewJadwal(
    { params: { id: '1' }, body: { tanggal_mulai: 'bad', hari: [], jumlah: 0 } },
    rBad,
  );
  assert.equal(rBad.statusCode, 400);

  const rOk = createResponse();
  await previewJadwal(
    {
      params: { id: '1' },
      body: {
        tanggal_mulai: '2028-06-12',
        hari: [1, 3],
        jumlah: 2,
        jam_mulai: '08:00',
        jam_selesai: '10:00',
        ruang: 'Lab 1',
        pengajar_per_hari: { '1': 5, '3': 6 },
      },
    },
    rOk,
  );
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.length, 2);
});

// ─── ubahPertemuan ────────────────────────────────────────────────────────────

test('ubahPertemuan checks locked presensi and updates lecturer or room with notifications', async () => {
  stubNoConflicts();
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());

  // Presensi locked + time changed -> 409
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => makePertemuanRow({ status_presensi: 'dibuka' }));
  const rLocked = createResponse();
  await ubahPertemuan(
    { user: { id: 1 }, params: { id: '1', idp: '10' }, body: { tanggal: '2028-06-14' } },
    rLocked,
  );
  assert.equal(rLocked.statusCode, 409);

  // Change lecturer -> 200
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => makePertemuanRow());
  replaceMethod(prisma.pengguna, 'findMany', async () => [{ id_pengguna: 6, nama_lengkap: 'Dr. Ani' }]);
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertemuan_kelas: {
      update: async () => ({}),
      findMany: async () => [makePertemuanRow({ id_pengajar: 6 })],
    },
    kegiatan_dosen: { findMany: async () => [] },
    notifikasi: { createMany: async () => ({ count: 2 }) },
    audit_log: { create: async () => ({}) },
  }));
  const rChangePg = createResponse();
  await ubahPertemuan(
    { user: { id: 1, email: 'a@u.id' }, params: { id: '1', idp: '10' }, body: { id_pengajar: 6 } },
    rChangePg,
  );
  assert.equal(rChangePg.statusCode, 200);

  // Change room only -> 200
  const rChangeRoom = createResponse();
  await ubahPertemuan(
    { user: { id: 1, email: 'a@u.id' }, params: { id: '1', idp: '10' }, body: { ruang: 'Lab 2' } },
    rChangeRoom,
  );
  assert.equal(rChangeRoom.statusCode, 200);
});

// ─── ubahPertemuanMassal ──────────────────────────────────────────────────────

test('ubahPertemuanMassal validates input and updates lecturer & room in bulk', async () => {
  stubNoConflicts();
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());

  const rNoIds = createResponse();
  await ubahPertemuanMassal({ params: { id: '1' }, body: { ids: [] } }, rNoIds);
  assert.equal(rNoIds.statusCode, 400);

  const rNoField = createResponse();
  await ubahPertemuanMassal({ params: { id: '1' }, body: { ids: [10] } }, rNoField);
  assert.equal(rNoField.statusCode, 400);

  replaceMethod(prisma.pengguna, 'findMany', async () => [{ id_pengguna: 6, nama_lengkap: 'Dr. Ani' }]);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async (args) => {
    if (args?.where?.id_pertemuan?.in) return [makePertemuanRow({ id_pertemuan: 10, id_pengajar: 5 })];
    return [];
  });
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertemuan_kelas: {
      updateMany: async () => ({ count: 1 }),
      findMany: async () => [makePertemuanRow({ id_pertemuan: 10, id_pengajar: 6, ruang: 'Aula' })],
    },
    kegiatan_dosen: { findMany: async () => [] },
    notifikasi: { createMany: async () => ({ count: 2 }) },
    audit_log: { create: async () => ({}) },
  }));

  const rPg = createResponse();
  await ubahPertemuanMassal(
    { user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { ids: [10], id_pengajar: 6 } },
    rPg,
  );
  assert.equal(rPg.statusCode, 200);

  const rRuang = createResponse();
  await ubahPertemuanMassal(
    { user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { ids: [10], ruang: 'Aula' } },
    rRuang,
  );
  assert.equal(rRuang.statusCode, 200);
});

// ─── hapusPertemuanMassal & hapusPertemuan ────────────────────────────────────

test('hapusPertemuanMassal and hapusPertemuan enforce presensi lock and delete cleanly', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());

  // Bulk delete locked -> 409
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [makePertemuanRow({ status_presensi: 'ditutup' })]);
  const rBulkLocked = createResponse();
  await hapusPertemuanMassal({ user: { id: 1 }, params: { id: '1' }, body: { ids: [10] } }, rBulkLocked);
  assert.equal(rBulkLocked.statusCode, 409);

  // Bulk delete ok -> 200
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [makePertemuanRow()]);
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertemuan_kelas: {
      deleteMany: async () => ({ count: 1 }),
      findMany: async () => [],
      update: async () => ({}),
    },
    audit_log: { create: async () => ({}) },
  }));
  const rBulkOk = createResponse();
  await hapusPertemuanMassal({ user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { ids: [10] } }, rBulkOk);
  assert.equal(rBulkOk.statusCode, 200);

  // Single delete locked -> 409
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => makePertemuanRow({ _count: { presensi: 1 } }));
  const rSingleLocked = createResponse();
  await hapusPertemuan({ user: { id: 1 }, params: { id: '1', idp: '10' } }, rSingleLocked);
  assert.equal(rSingleLocked.statusCode, 409);

  // Single delete ok -> 200
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => makePertemuanRow());
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertemuan_kelas: {
      delete: async () => ({}),
      findMany: async () => [],
      update: async () => ({}),
    },
    audit_log: { create: async () => ({}) },
  }));
  const rSingleOk = createResponse();
  await hapusPertemuan({ user: { id: 1, email: 'a@u.id' }, params: { id: '1', idp: '10' } }, rSingleOk);
  assert.equal(rSingleOk.statusCode, 200);
});
