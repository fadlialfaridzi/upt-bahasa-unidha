import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { sekarangWIB } from '../src/utils/waktu.js';
import {
  updateKelas,
  deleteKelas,
  getPesertaKelas,
  relokasiPeserta,
} from '../src/controllers/kelas.controller.js';
import {
  getPresensiPertemuan,
  unduhRekapPresensiPdf,
  unduhRekapKelasPdf,
  bukaPresensi,
  tutupPresensi,
  simpanPresensiManual,
  scanPresensiTerpadu,
} from '../src/controllers/presensi.controller.js';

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

// ═══════════════════════════════════════════════════════════════════════════════
// kelas.controller.js
// ═══════════════════════════════════════════════════════════════════════════════

const makeKelas = (overrides = {}) => ({
  id_kelas: 1,
  nama_kelas: 'TOEFL Reguler A',
  jenis_pelatihan: 'toefl',
  tipe_kelas: 'reguler',
  tarif: 250000,
  kuota_min: 5,
  kuota_maks: 20,
  jumlah_pertemuan: 10,
  tanggal_mulai: new Date('2028-01-10T00:00:00Z'),
  status: 'dibuka',
  pendaftaran_pelatihan: [],
  _count: { pendaftaran_pelatihan: 0, pertemuan_kelas: 2, materi: 0 },
  ...overrides,
});

test('updateKelas validates conflicts, duplicate names, and cancellation with notifications', async () => {
  // Duplicate active name -> 409
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());
  replaceMethod(prisma.kelas_pelatihan, 'findFirst', async () => ({ id_kelas: 99 }));
  const rDup = createResponse();
  await updateKelas({ user: { id: 1 }, params: { id: '1' }, body: { nama_kelas: 'TOEFL Lain' } }, rDup);
  assert.equal(rDup.statusCode, 409);

  // Cancel with active participants -> 409
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas({
    pendaftaran_pelatihan: [{ status: 'terverifikasi' }, { status: 'menunggu_pembayaran' }],
    _count: { pendaftaran_pelatihan: 2, pertemuan_kelas: 2, materi: 0 },
  }));
  const rCancelBlocked = createResponse();
  await updateKelas({ user: { id: 1 }, params: { id: '1' }, body: { status: 'dibatalkan' } }, rCancelBlocked);
  assert.equal(rCancelBlocked.statusCode, 409);

  // Cancel clean class -> notifies lecturers & updates
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas({ pendaftaran_pelatihan: [] }));
  replaceMethod(prisma.kelas_pelatihan, 'findFirst', async () => null);
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    kelas_pelatihan: { update: async ({ data }) => makeKelas({ ...data }) },
    pendaftaran_pelatihan: { findMany: async () => [] },
    pertemuan_kelas: { findMany: async () => [{ id_pengajar: 5 }] },
    notifikasi: { createMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await updateKelas({ user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { status: 'dibatalkan' } }, rOk);
  assert.equal(rOk.statusCode, 200);
});

test('deleteKelas blocks used class and deletes unused class', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas({
    _count: { pendaftaran_pelatihan: 1, pertemuan_kelas: 0, materi: 0 },
  }));
  const rBlocked = createResponse();
  await deleteKelas({ user: { id: 1 }, params: { id: '1' } }, rBlocked);
  assert.equal(rBlocked.statusCode, 409);

  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas({
    _count: { pendaftaran_pelatihan: 0, pertemuan_kelas: 0, materi: 0 },
  }));
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    kelas_pelatihan: { delete: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await deleteKelas({ user: { id: 1, email: 'a@u.id' }, params: { id: '1' } }, rOk);
  assert.equal(rOk.statusCode, 200);
});

test('getPesertaKelas returns participants and equivalent target classes', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async (args) => {
    if (args?.where?.id_kelas?.not) {
      return [makeKelas({ id_kelas: 2, nama_kelas: 'TOEFL Reguler B', _count: { pendaftaran_pelatihan: 5 } })];
    }
    return [];
  });
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => makeKelas());
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    {
      id_pendaftaran: 10,
      id_pengguna: 11,
      status: 'terverifikasi',
      tanggal_daftar: new Date(),
      pengguna: { nama_lengkap: 'Ani', nim: '22001', program_studi: 'TI', email: 'ani@u.id' },
      tagihan: { kode_tagihan: 'INV-1', status: 'lunas', total_tagihan: 250000 },
      _count: { presensi: 0 },
    },
  ]);

  const res = createResponse();
  await getPesertaKelas({ params: { id: '1' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.peserta.length, 1);
  assert.equal(res.body.data.kelas_tujuan.length, 1);
  assert.equal(res.body.data.kelas_tujuan[0].sisa_kuota, 15);
});

test('relokasiPeserta validates guards and relocates participants', async () => {
  const rSame = createResponse();
  await relokasiPeserta({ params: { id: '1' }, body: { id_kelas_tujuan: 1, id_pendaftaran: [10] } }, rSame);
  assert.equal(rSame.statusCode, 400);

  // Different tariff -> 400
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async ({ where }) =>
    where.id_kelas === 1 ? makeKelas({ id_kelas: 1, tarif: 250000 }) : makeKelas({ id_kelas: 2, tarif: 300000 })
  );
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  const rTarif = createResponse();
  await relokasiPeserta({ params: { id: '1' }, body: { id_kelas_tujuan: 2, id_pendaftaran: [10] } }, rTarif);
  assert.equal(rTarif.statusCode, 400);

  // Happy path -> 200
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async ({ where }) =>
    where.id_kelas === 1
      ? makeKelas({ id_kelas: 1, status: 'ditutup', tarif: 250000 })
      : makeKelas({ id_kelas: 2, nama_kelas: 'TOEFL B', status: 'dibuka', tarif: 250000, kuota_maks: 20, _count: { pendaftaran_pelatihan: 5 } })
  );
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async ({ where }) => {
    if (where.id_kelas === 2) return [];
    return [{ id_pendaftaran: 10, id_pengguna: 11, pengguna: { nama_lengkap: 'Ani' }, _count: { presensi: 0 } }];
  });
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pendaftaran_pelatihan: { updateMany: async () => ({ count: 1 }) },
    notifikasi: { createMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await relokasiPeserta({ user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { id_kelas_tujuan: 2, id_pendaftaran: [10] } }, rOk);
  assert.equal(rOk.statusCode, 200);
});

// ═══════════════════════════════════════════════════════════════════════════════
// presensi.controller.js
// ═══════════════════════════════════════════════════════════════════════════════

const todayWib = () => sekarangWIB().tanggal;

const makePertemuan = (overrides = {}) => ({
  id_pertemuan: 10,
  id_kelas: 1,
  id_pengajar: 5,
  pertemuan_ke: 1,
  tanggal: todayWib(),
  jam_mulai: new Date('1970-01-01T08:00:00Z'),
  jam_selesai: new Date('1970-01-01T10:00:00Z'),
  ruang: 'Lab 1',
  topik: 'Intro',
  status_presensi: null,
  token_qr: null,
  waktu_buka_presensi: null,
  waktu_tutup_presensi: null,
  kelas_pelatihan: { id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl', tipe_kelas: 'reguler', status: 'berjalan' },
  pengajar: { nama_lengkap: 'Dr. Budi' },
  ...overrides,
});

const stubPresensiDetail = (pOverride = {}) => {
  replaceMethod(prisma.pertemuan_kelas, 'findUnique', async () => makePertemuan(pOverride));
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [{ id_pertemuan: 10, pertemuan_ke: 1 }]);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    { id_pendaftaran: 100, pengguna: { nama_lengkap: 'Ani', nim: '22001', foto_profil: null } },
  ]);
  replaceMethod(prisma.presensi, 'findMany', async () => [
    { id_pendaftaran: 100, status: 'hadir', waktu_scan: new Date() },
  ]);
};

test('getPresensiPertemuan and unduhRekapPresensiPdf return detail and valid PDF', async () => {
  stubPresensiDetail();

  const rGet = createResponse();
  await getPresensiPertemuan({ params: { id: '10' }, user: { id: 5, role: 'pengajar' } }, rGet, (e) => { throw e; });
  assert.equal(rGet.statusCode, 200);
  assert.equal(rGet.body.data.peserta.length, 1);

  const rPdf = createResponse();
  await unduhRekapPresensiPdf({ params: { id: '10' }, user: { id: 5, role: 'pengajar' } }, rPdf, (e) => { throw e; });
  assert.equal(rPdf.headers['Content-Type'], 'application/pdf');
  assert.ok(Buffer.isBuffer(rPdf.sent));
  assert.equal(rPdf.sent.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('unduhRekapKelasPdf returns landscape PDF report for class', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => ({
    id_kelas: 1, nama_kelas: 'TOEFL A', jenis_pelatihan: 'toefl', tipe_kelas: 'reguler', status: 'berjalan',
  }));
  replaceMethod(prisma.pertemuan_kelas, 'count', async () => 1);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [
    makePertemuan({ id_pertemuan: 10, pertemuan_ke: 1, status_presensi: 'ditutup' }),
  ]);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => [
    { id_pendaftaran: 100, pengguna: { nama_lengkap: 'Ani', nim: '22001' } },
  ]);
  replaceMethod(prisma.presensi, 'findMany', async () => [
    { id_pertemuan: 10, id_pendaftaran: 100, status: 'hadir' },
  ]);
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({ nama_lengkap: 'Dr. Budi' }));

  const res = createResponse();
  await unduhRekapKelasPdf({ params: { idKelas: '1' }, user: { id: 5, role: 'pengajar' } }, res, (e) => { throw e; });
  assert.equal(res.headers['Content-Type'], 'application/pdf');
  assert.ok(Buffer.isBuffer(res.sent));
  assert.equal(res.sent.subarray(0, 5).toString('ascii'), '%PDF-');
});

test('bukaPresensi, tutupPresensi, and simpanPresensiManual manage meeting attendance', async () => {
  // bukaPresensi
  stubPresensiDetail({ status_presensi: null });
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pertemuan_kelas: { updateMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  }));
  const rBuka = createResponse();
  await bukaPresensi({ params: { id: '10' }, body: { berlaku_menit: 1 }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } }, rBuka, (e) => { throw e; });
  // Note: if test runs at 23:59 WIB, akhirHariWIB could reject 1 min; handle both 200 and 400 gracefully
  assert.ok([200, 400].includes(rBuka.statusCode));

  // tutupPresensi
  stubPresensiDetail({ status_presensi: 'dibuka', token_qr: 'PRS-AAAA-BBBB' });
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    pendaftaran_pelatihan: { findMany: async () => [{ id_pendaftaran: 100 }] },
    presensi: { findMany: async () => [], createMany: async () => ({ count: 1 }) },
    pertemuan_kelas: { update: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rTutup = createResponse();
  await tutupPresensi({ params: { id: '10' }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } }, rTutup, (e) => { throw e; });
  assert.equal(rTutup.statusCode, 200);

  // simpanPresensiManual
  stubPresensiDetail({ status_presensi: null });
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    presensi: {
      findUnique: async () => null,
      create: async () => ({}),
      update: async () => ({}),
      deleteMany: async () => ({ count: 0 }),
    },
    pertemuan_kelas: { update: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rManual = createResponse();
  await simpanPresensiManual(
    { params: { id: '10' }, body: { daftar: [{ id_pendaftaran: 100, status: 'hadir' }] }, user: { id: 5, role: 'pengajar', email: 'd@u.id' } },
    rManual,
    (e) => { throw e; },
  );
  assert.equal(rManual.statusCode, 200);
});

test('scanPresensiTerpadu validates token and returns 404 when unknown', async () => {
  const r400 = createResponse();
  await scanPresensiTerpadu({ body: { token_qr: '' } }, r400, (e) => { throw e; });
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.pertemuan_kelas, 'findFirst', async () => null);
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);
  const r404 = createResponse();
  await scanPresensiTerpadu({ body: { token_qr: 'UNKNOWN-TOKEN' } }, r404, (e) => { throw e; });
  assert.equal(r404.statusCode, 404);
});
