/**
 * Happy-path & key-flow tests untuk toefl.controller.js
 * Mencakup: getAllJadwal, getJadwalById, daftarTes (validasi), getMyPendaftaran,
 *           getAllSesi, getSesiById, getTagihanToeflPeserta, updateStatusPendaftaran
 */
import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getAllJadwal,
  getJadwalById,
  daftarTes,
  getMyPendaftaran,
  getAllSesi,
  getSesiById,
  getTagihanToeflPeserta,
  updateStatusPendaftaran,
  getPendaftarSesi,
} from '../src/controllers/toefl.controller.js';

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

// stub sesi TOEFL dasar
const makeSesi = (overrides = {}) => ({
  id_sesi: 1,
  nama_sesi: 'TOEFL Desember 2026',
  tanggal: new Date('2026-12-20T00:00:00Z'),
  jam_mulai: new Date('1970-01-01T08:00:00Z'),
  jam_selesai: new Date('1970-01-01T12:00:00Z'),
  ruang: 'Aula Utama',
  kuota_min: 5,
  kuota_maks: 30,
  batas_pendaftaran: null,
  status: 'terbuka',
  override_kuota: null,
  _count: { pendaftaran_toefl: 10 },
  ...overrides,
});

// helper stub tandaiSesiToeflSelesai
const stubTandai = () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'updateMany', async () => ({ count: 0 }));
};

// ─── getAllJadwal ─────────────────────────────────────────────────────────────

test('getAllJadwal returns open sessions with available slots', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findMany', async (opts) => {
    if (opts?.where?.tanggal?.lt) return [];
    return [
      makeSesi({ _count: { pendaftaran_toefl: 5 } }), // 5 dari 30 → masih ada slot
      makeSesi({ id_sesi: 2, _count: { pendaftaran_toefl: 30 } }), // penuh → difilter keluar
    ];
  });

  const res = createResponse();
  await getAllJadwal({}, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1); // yang penuh difilter
  assert.equal(res.body.data[0].id, 1);
  assert.equal(res.body.data[0].kuotaTerisi, 5);
});

test('getAllJadwal returns empty array when no open sessions', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);

  const res = createResponse();
  await getAllJadwal({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

// ─── getJadwalById ────────────────────────────────────────────────────────────

test('getJadwalById returns 400 for invalid id', async () => {
  stubTandai();
  const res = createResponse();
  await getJadwalById({ params: { id: 'abc' } }, res);
  assert.equal(res.statusCode, 400);
});

test('getJadwalById returns 404 when session not found', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);

  const res = createResponse();
  await getJadwalById({ params: { id: '99' } }, res);
  assert.equal(res.statusCode, 404);
});

test('getJadwalById returns session detail for valid id', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () =>
    makeSesi({ _count: { pendaftaran_toefl: 7 } })
  );

  const res = createResponse();
  await getJadwalById({ params: { id: '1' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.id, 1);
  assert.equal(res.body.data.kuotaTerisi, 7);
  assert.equal(res.body.data.status, 'terbuka');
});

// ─── daftarTes ────────────────────────────────────────────────────────────────

test('daftarTes returns 400 when no session selected', async () => {
  stubTandai();
  const res = createResponse();
  await daftarTes({ user: { id: 5 }, body: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /wajib dipilih/i);
});

test('daftarTes returns 404 when session not found', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);

  const res = createResponse();
  await daftarTes({ user: { id: 5 }, body: { id_sesi: 99 } }, res);
  assert.equal(res.statusCode, 404);
});

test('daftarTes returns 400 when session is not open for registration', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () =>
    makeSesi({ status: 'selesai' })
  );

  const res = createResponse();
  await daftarTes({ user: { id: 5 }, body: { id_sesi: 1 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak menerima pendaftaran/i);
});

test('daftarTes returns 400 when registration deadline has passed', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () =>
    makeSesi({ batas_pendaftaran: new Date('2020-01-01T00:00:00Z') }) // sudah lama lewat
  );

  const res = createResponse();
  await daftarTes({ user: { id: 5 }, body: { id_sesi: 1 } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /batas pendaftaran/i);
});

// ─── getMyPendaftaran ─────────────────────────────────────────────────────────

test('getMyPendaftaran returns empty list when user has no registrations', async () => {
  stubTandai();
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => []);

  const res = createResponse();
  await getMyPendaftaran({ user: { id: 5 } }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 0);
});

test('getMyPendaftaran returns registration list with tagihan info', async () => {
  stubTandai();
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      id_pengguna: 5,
      status: 'menunggu_pembayaran',
      status_kehadiran: null,
      raw_listening: null,
      raw_structure: null,
      raw_reading: null,
      nilai_listening: null,
      nilai_structure: null,
      nilai_reading: null,
      skor_toefl: null,
      status_kelulusan: null,
      id_sertifikat: null,
      tanggal_daftar: new Date('2027-01-10T00:00:00Z'),
      sesi_toefl: makeSesi(),
      pengguna: { id_pengguna: 5, nama_lengkap: 'Mahasiswa Test', email: 'mhs@test.test' },
      tagihan: {
        id_tagihan: 3,
        kode_tagihan: 'INV-TFL-20270110-0001',
        total_tagihan: 60000,
        status: 'menunggu_pembayaran',
        batas_bayar: null,
        pembayaran: [],
      },
    },
  ]);

  const res = createResponse();
  await getMyPendaftaran({ user: { id: 5 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].id_pendaftaran, 10);
  assert.equal(res.body.data[0].status, 'menunggu_pembayaran');
});

// ─── getAllSesi ───────────────────────────────────────────────────────────────

test('getAllSesi returns session list for admin', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findMany', async (opts) => {
    if (opts?.where?.tanggal?.lt) return [];
    return [
      makeSesi({ _count: { pendaftaran_toefl: 10 }, override_kuota: null }),
    ];
  });
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 8); // jumlah_lunas

  const res = createResponse();
  await getAllSesi({ user: { id: 1 }, query: {} }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].id_sesi, 1);
});

test('getAllSesi supports filtering by status', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 0);

  const res = createResponse();
  await getAllSesi({ user: { id: 1 }, query: { status: 'terbuka' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

// ─── getSesiById ──────────────────────────────────────────────────────────────

test('getSesiById returns 400 for invalid id', async () => {
  stubTandai();
  const res = createResponse();
  await getSesiById({ params: { id: 'x' }, user: { id: 1 } }, res);
  assert.equal(res.statusCode, 400);
});

test('getSesiById returns 404 when session not found', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);

  const res = createResponse();
  await getSesiById({ params: { id: '99' }, user: { id: 1 } }, res);
  assert.equal(res.statusCode, 404);
});

test('getSesiById returns detailed session info', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () =>
    makeSesi({ override_kuota: null, _count: { pendaftaran_toefl: 12 } })
  );
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 10);

  const res = createResponse();
  await getSesiById({ params: { id: '1' }, user: { id: 1 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.id_sesi, 1);
});

// ─── getTagihanToeflPeserta ───────────────────────────────────────────────────

test('getTagihanToeflPeserta returns empty list when user has no active TOEFL bills', async () => {
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => []);
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => []);

  const res = createResponse();
  await getTagihanToeflPeserta({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

test('getTagihanToeflPeserta returns TOEFL bills with bank info', async () => {
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      status: 'menunggu_pembayaran',
      status_kehadiran: null,
      skor_toefl: null,
      status_kelulusan: null,
      tanggal_daftar: new Date('2027-01-10T00:00:00Z'),
      sesi_toefl: makeSesi(),
      tagihan: {
        id_tagihan: 3,
        kode_tagihan: 'INV-TFL-20270110-0001',
        total_tagihan: 60000,
        status: 'menunggu_pembayaran',
        batas_bayar: null,
        pembayaran: [],
      },
    },
  ]);
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => []);

  const res = createResponse();
  await getTagihanToeflPeserta({ user: { id: 5 } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 1);
  assert.equal(res.body.data[0].rekening.bank, 'Dharma Andalas Laboratory (DAL) Bank');
});

// ─── updateStatusPendaftaran ──────────────────────────────────────────────────

test('updateStatusPendaftaran returns 400 for invalid registration id', async () => {
  const res = createResponse();
  await updateStatusPendaftaran({ user: { id: 1 }, params: { id: 'x' }, body: { status: 'terverifikasi' }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
});

test('updateStatusPendaftaran returns 400 for invalid status value', async () => {
  const res = createResponse();
  await updateStatusPendaftaran({ user: { id: 1 }, params: { id: '5' }, body: { status: 'status_salah' }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
});

test('updateStatusPendaftaran updates status successfully', async () => {
  replaceMethod(prisma.pendaftaran_toefl, 'update', async () => ({
    id_pendaftaran: 5,
    status: 'terverifikasi',
  }));

  const res = createResponse();
  await updateStatusPendaftaran({ user: { id: 1 }, params: { id: '5' }, body: { status: 'terverifikasi' }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'terverifikasi');
});

// ─── getPendaftarSesi ─────────────────────────────────────────────────────────

test('getPendaftarSesi returns 400 for invalid sesi id', async () => {
  const res = createResponse();
  await getPendaftarSesi({ params: { id: 'z' }, query: {}, user: { id: 1 } }, res);
  assert.equal(res.statusCode, 400);
});

test('getPendaftarSesi returns empty list when session has no participants', async () => {
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => []);

  const res = createResponse();
  await getPendaftarSesi({ params: { id: '99' }, query: {}, user: { id: 1 } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

test('getPendaftarSesi returns participant list for valid session', async () => {
  stubTandai();
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesi({ override_kuota: null }));
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      status: 'terverifikasi',
      status_kehadiran: null,
      tanggal_daftar: new Date('2027-01-10T00:00:00Z'),
      raw_listening: null, raw_structure: null, raw_reading: null,
      nilai_listening: null, nilai_structure: null, nilai_reading: null,
      skor_toefl: null, status_kelulusan: null, id_sertifikat: null,
      pengguna: { id_pengguna: 5, nama_lengkap: 'Mahasiswa Test', email: 'mhs@test.test', nim: '2020001', program_studi: 'TI', foto_profil: null, tipe_pengguna: 'civitas' },
      tagihan: { status: 'lunas', pembayaran: [] },
    },
  ]);

  const res = createResponse();
  await getPendaftarSesi({ params: { id: '1' }, query: {}, user: { id: 1 } }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data[0].id_pendaftaran, 10);
});
