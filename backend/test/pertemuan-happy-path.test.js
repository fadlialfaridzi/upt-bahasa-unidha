/**
 * Happy-path tests untuk pertemuan.controller.js
 * Mencakup: getPengajar, getRuang, getPertemuan, tambahPertemuan, hapusPertemuan
 */
import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getPengajar,
  getRuang,
  getPertemuan,
  tambahPertemuan,
  hapusPertemuan,
  ubahPertemuan,
} from '../src/controllers/pertemuan.controller.js';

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

// stub pertemuan dengan Date objects
const makePertemuan = (id = 1) => ({
  id_pertemuan: id,
  id_kelas: 1,
  pertemuan_ke: id,
  tanggal: new Date('2027-02-10T00:00:00Z'),
  jam_mulai: new Date('1970-01-01T08:00:00Z'),
  jam_selesai: new Date('1970-01-01T10:00:00Z'),
  ruang: 'Ruang A',
  topik: null,
  status_presensi: null,
  pengajar: { id_pengguna: 5, nama_lengkap: 'Dosen Test' },
  _count: { presensi: 0 },
  _bentrok_kegiatan: [],
});

const makeKelas = (overrides = {}) => ({
  id_kelas: 1,
  nama_kelas: 'TOEFL A',
  status: 'dibuka',
  tipe_kelas: 'intensif',
  jumlah_pertemuan: 8,
  _count: { pertemuan_kelas: 2 },
  ...overrides,
});

// ─── getPengajar ──────────────────────────────────────────────────────────────

test('getPengajar returns list of active instructors', async () => {
  replaceMethod(prisma.pengguna, 'findMany', async () => [
    { id_pengguna: 5, nama_lengkap: 'Dr. Dosen A', email: 'a@example.test' },
    { id_pengguna: 6, nama_lengkap: 'Dr. Dosen B', email: 'b@example.test' },
  ]);

  const res = createResponse();
  await getPengajar({}, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 2);
  assert.equal(res.body.data[0].id_pengguna, 5);
});

// ─── getRuang ─────────────────────────────────────────────────────────────────

test('getRuang returns combined list of default and used rooms', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [
    { ruang: 'Lab Komputer 1' },
    { ruang: 'Ruang A' },
  ]);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);

  const res = createResponse();
  await getRuang({}, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
});

// ─── getPertemuan ─────────────────────────────────────────────────────────────

test('getPertemuan returns 400 for invalid kelas id', async () => {
  const res = createResponse();
  await getPertemuan({ params: { id: 'abc' } }, res);
  assert.equal(res.statusCode, 400);
});

test('getPertemuan returns 404 when class not found', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => null);

  const res = createResponse();
  await getPertemuan({ params: { id: '99' } }, res);
  assert.equal(res.statusCode, 404);
});

test('getPertemuan returns schedule list for valid class', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [makePertemuan(1), makePertemuan(2)]);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);

  const res = createResponse();
  await getPertemuan({ params: { id: '1' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 2);
  assert.equal(res.body.data[0].id_pertemuan, 1);
  assert.equal(res.body.data[0].jam_mulai, '08:00');
  assert.equal(res.body.data[0].jam_selesai, '10:00');
});

// ─── tambahPertemuan ──────────────────────────────────────────────────────────

test('tambahPertemuan returns 400 for invalid kelas id', async () => {
  const res = createResponse();
  await tambahPertemuan({ params: { id: 'x' }, body: {}, user: { id: 1 } }, res);
  assert.equal(res.statusCode, 400);
});

test('tambahPertemuan returns 400 when exceeding available slots', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () =>
    makeKelas({ jumlah_pertemuan: 8, _count: { pertemuan_kelas: 8 } }) // semua sudah penuh
  );

  const res = createResponse();
  await tambahPertemuan({
    params: { id: '1' },
    body: {
      tanggal: '2027-03-01',
      jam_mulai: '08:00',
      jam_selesai: '10:00',
      id_pengajar: 5,
    },
    user: { id: 1, email: 'admin@test.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /melebihi|Melebihi/i);
});

test('tambahPertemuan creates schedule and returns updated list', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () =>
    makeKelas({ jumlah_pertemuan: 8, _count: { pertemuan_kelas: 2 } })
  );
  // pengajarValid — pengguna ada
  replaceMethod(prisma.pengguna, 'findMany', async () => [{ id_pengguna: 5 }]);
  // cekBentrok -> sinkronStatusKelas + tidak ada bentrok
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async (opts) => {
    // daftarPertemuan setelah create
    if (opts?.include) return [makePertemuan(1), makePertemuan(2), makePertemuan(3)];
    return [];
  });
  mock.method(prisma, '$transaction', async (fn) => {
    const tx = {
      pertemuan_kelas: {
        createMany: async () => ({ count: 1 }),
        findMany: async (opts) => {
          if (opts?.select) return [{ id_pertemuan: 3, pertemuan_ke: 3 }];
          return [makePertemuan(1), makePertemuan(2), makePertemuan(3)];
        },
        update: async () => ({}),
        $executeRaw: async () => {},
      },
      kegiatan_dosen: { findMany: async () => [] },
      pendaftaran_pelatihan: { findMany: async () => [] },
      notifikasi: { createMany: async () => ({}) },
      audit_log: { create: async () => ({}) },
      $executeRaw: async () => {},
    };
    return fn(tx);
  });

  const res = createResponse();
  await tambahPertemuan({
    params: { id: '1' },
    body: {
      tanggal: '2027-03-01',
      jam_mulai: '08:00',
      jam_selesai: '10:00',
      id_pengajar: 5,
    },
    user: { id: 1, email: 'admin@test.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 201);
  assert.ok(Array.isArray(res.body.data));
  assert.match(res.body.message, /pertemuan berhasil/i);
});

// ─── hapusPertemuan ───────────────────────────────────────────────────────────

test('hapusPertemuan returns 404 when meeting not found', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () =>
    makeKelas({ status: 'berjalan', _count: { pertemuan_kelas: 3 } })
  );
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => null);

  const res = createResponse();
  await hapusPertemuan({ params: { id: '1', idp: '99' }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 404);
});

test('hapusPertemuan returns 409 when meeting has attendance records', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () =>
    makeKelas({ status: 'berjalan', _count: { pertemuan_kelas: 4 } })
  );
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => ({
    ...makePertemuan(1),
    _count: { presensi: 3 }, // ada presensi — tidak bisa hapus
  }));

  const res = createResponse();
  await hapusPertemuan({ params: { id: '1', idp: '1' }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /presensi/i);
});

// ─── ubahPertemuan ────────────────────────────────────────────────────────────

test('ubahPertemuan returns 404 when meeting not found', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () =>
    makeKelas({ status: 'dibuka', _count: { pertemuan_kelas: 2 } })
  );
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => null);

  const res = createResponse();
  await ubahPertemuan({ params: { id: '1', idp: '5' }, body: {}, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 404);
});

test('ubahPertemuan returns 400 for invalid jam (mulai >= selesai)', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () =>
    makeKelas({ status: 'dibuka', _count: { pertemuan_kelas: 2 } })
  );
  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => makePertemuan(1));

  const res = createResponse();
  await ubahPertemuan({
    params: { id: '1', idp: '1' },
    body: {
      tanggal: '2027-03-01',
      jam_mulai: '10:00',
      jam_selesai: '08:00', // sebelum mulai!
      id_pengajar: 5,
    },
    user: { id: 1 },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /sebelum/i);
});
