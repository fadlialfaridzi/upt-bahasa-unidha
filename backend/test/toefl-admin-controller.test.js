import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getMyPengajuanPindahJadwalToefl,
  getPesertaRelokasiToeflAdmin,
  relokasiPesertaToeflAdmin,
  getRiwayatRelokasiToeflAdmin,
  getPengajuanPindahJadwalToeflAdmin,
  putusanPengajuanPindahJadwalToefl,
  ajukanPindahJadwalToefl,
  getDaftarPengawasToefl,
  createSesi,
  updateSesi,
  rilisSesi,
  deleteSesi,
  getKuotaToefl,
  updateKuotaSesi,
  getRiwayatPembayaranToefl,
  getBuktiRiwayatPembayaranToefl,
  rilisSesiDariKuota,
  ajukanOverrideToefl,
  getDaftarOverrideToefl,
  putusanOverrideToefl,
} from '../src/controllers/toefl.controller.js';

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
    sentFile: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(k, v) { this.headers[k] = v; },
    sendFile(p) { this.sentFile = p; return this; },
  };
}

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

const FUTURE_DATE = new Date('2028-06-15T00:00:00Z');
const PAST_DATE = new Date('2020-01-01T00:00:00Z');
const JAM_MULAI = new Date('1970-01-01T08:00:00Z');
const JAM_SELESAI = new Date('1970-01-01T11:00:00Z');

const makeSesi = (overrides = {}) => ({
  id_sesi: 1,
  nama_sesi: 'TOEFL Batch 1',
  tanggal: FUTURE_DATE,
  jam_mulai: JAM_MULAI,
  jam_selesai: JAM_SELESAI,
  ruang: 'Aula Utama',
  id_pengawas: null,
  kuota_min: 5,
  kuota_maks: 20,
  batas_pendaftaran: new Date('2028-06-10T00:00:00Z'),
  status: 'terbuka',
  tanggal_rilis: null,
  _count: { pendaftaran_toefl: 5 },
  override_kuota: [],
  ...overrides,
});

const stubTandaiSelesai = () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'updateMany', async () => ({ count: 0 }));
};

// ─── getMyPengajuanPindahJadwalToefl & getPengajuanPindahJadwalToeflAdmin ─────

test('getMyPengajuanPindahJadwalToefl and getPengajuanPindahJadwalToeflAdmin serialize records', async () => {
  const row = {
    id_pengajuan: 1,
    id_pendaftaran: 10,
    id_sesi_asal: 1,
    id_sesi_tujuan: 2,
    alasan: 'Bentrok jadwal ujian kampus',
    status: 'diajukan',
    catatan_putusan: null,
    tanggal_ajuan: new Date(),
    tanggal_putusan: null,
    id_penyetuju: null,
    sesi_asal: { id_sesi: 1, nama_sesi: 'Sesi A' },
    sesi_tujuan: { id_sesi: 2, nama_sesi: 'Sesi B' },
    pendaftaran: { status: 'terverifikasi', pengguna: { id_pengguna: 7, nama_lengkap: 'Ani' } },
    penyetuju: null,
  };
  replaceMethod(prisma.pengajuan_pindah_jadwal_toefl, 'findMany', async () => [row]);

  const rMy = createResponse();
  await getMyPengajuanPindahJadwalToefl({ user: { id: 7 } }, rMy);
  assert.equal(rMy.statusCode, 200);
  assert.equal(rMy.body.data.length, 1);

  const rAdmin = createResponse();
  await getPengajuanPindahJadwalToeflAdmin({}, rAdmin);
  assert.equal(rAdmin.statusCode, 200);
  assert.equal(rAdmin.body.data[0].pendaftaran.peserta.nama_lengkap, 'Ani');
});

// ─── getPesertaRelokasiToeflAdmin ─────────────────────────────────────────────

test('getPesertaRelokasiToeflAdmin returns 400, 404, and relocatable participants & targets', async () => {
  const r400 = createResponse();
  await getPesertaRelokasiToeflAdmin({ params: { id: 'abc' } }, r400);
  assert.equal(r400.statusCode, 400);

  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);
  const r404 = createResponse();
  await getPesertaRelokasiToeflAdmin({ params: { id: '1' } }, r404);
  assert.equal(r404.statusCode, 404);

  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesi());
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    {
      id_pendaftaran: 101,
      id_pengguna: 11,
      status: 'terverifikasi',
      status_kehadiran: null,
      waktu_presensi: null,
      pengguna: { nama_lengkap: 'Ani', nim: '22001', program_studi: 'TI', email: 'ani@u.id' },
      tagihan: { kode_tagihan: 'INV-1', status: 'lunas', total_tagihan: 150000 },
      pengajuan_pindah_jadwal: [],
    },
    {
      id_pendaftaran: 102,
      id_pengguna: 12,
      status: 'terverifikasi',
      status_kehadiran: 'hadir',
      waktu_presensi: new Date(),
      pengguna: { nama_lengkap: 'Budi', nim: '22002', program_studi: 'SI', email: 'budi@u.id' },
      tagihan: null,
      pengajuan_pindah_jadwal: [],
    },
    {
      id_pendaftaran: 103,
      id_pengguna: 13,
      status: 'terverifikasi',
      status_kehadiran: null,
      waktu_presensi: null,
      pengguna: { nama_lengkap: 'Citra', nim: '22003', program_studi: 'SI', email: 'citra@u.id' },
      tagihan: null,
      pengajuan_pindah_jadwal: [{ id_pengajuan: 5 }],
    },
  ]);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => [
    makeSesi({ id_sesi: 2, nama_sesi: 'TOEFL Batch 2', kuota_maks: 20, _count: { pendaftaran_toefl: 5 } }),
  ]);

  const rOk = createResponse();
  await getPesertaRelokasiToeflAdmin({ params: { id: '1' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.peserta[0].dapat_direlokasi, true);
  assert.equal(rOk.body.data.peserta[1].dapat_direlokasi, false);
  assert.equal(rOk.body.data.peserta[2].dapat_direlokasi, false);
  assert.equal(rOk.body.data.sesi_tujuan.length, 1);
});

// ─── relokasiPesertaToeflAdmin ────────────────────────────────────────────────

test('relokasiPesertaToeflAdmin validates inputs and handles errors + happy path', async () => {
  const reqBase = { user: { id: 1, email: 'admin@u.id' }, params: { id: '1' } };

  const rSame = createResponse();
  await relokasiPesertaToeflAdmin({ ...reqBase, body: { id_sesi_tujuan: 1, id_pendaftaran: [10], alasan: 'Relokasi ruang' } }, rSame);
  assert.equal(rSame.statusCode, 400);

  const rNoIds = createResponse();
  await relokasiPesertaToeflAdmin({ ...reqBase, body: { id_sesi_tujuan: 2, id_pendaftaran: [], alasan: 'Relokasi ruang' } }, rNoIds);
  assert.equal(rNoIds.statusCode, 400);

  const rShortReason = createResponse();
  await relokasiPesertaToeflAdmin({ ...reqBase, body: { id_sesi_tujuan: 2, id_pendaftaran: [10], alasan: 'abc' } }, rShortReason);
  assert.equal(rShortReason.statusCode, 400);

  const makeRelokasiTx = (overrides = {}) => ({
    $queryRaw: async () => [],
    sesi_toefl: {
      findUnique: async ({ where }) => (where.id_sesi === 1 ? makeSesi({ id_sesi: 1 }) : makeSesi({ id_sesi: 2, nama_sesi: 'Sesi Tujuan' })),
      ...(overrides.sesi_toefl || {}),
    },
    pendaftaran_toefl: {
      findMany: async ({ where }) => {
        if (where.id_sesi === 2) return []; // no duplicates
        return [{ id_pendaftaran: 10, id_pengguna: 11, status: 'terverifikasi', status_kehadiran: null, waktu_presensi: null, pengguna: { id_pengguna: 11, nama_lengkap: 'Ani' }, pengajuan_pindah_jadwal: [] }];
      },
      count: async () => 5,
      updateMany: async () => ({ count: 1 }),
      ...(overrides.pendaftaran_toefl || {}),
    },
    notifikasi: { createMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  });

  // Session missing -> 404
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeRelokasiTx({ sesi_toefl: { findUnique: async () => null } })));
  const r404 = createResponse();
  await relokasiPesertaToeflAdmin({ ...reqBase, body: { id_sesi_tujuan: 2, id_pendaftaran: [10], alasan: 'Relokasi karena kuota' } }, r404);
  assert.equal(r404.statusCode, 404);

  // Target full -> 409
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeRelokasiTx({ pendaftaran_toefl: { count: async () => 20 } })));
  const rFull = createResponse();
  await relokasiPesertaToeflAdmin({ ...reqBase, body: { id_sesi_tujuan: 2, id_pendaftaran: [10], alasan: 'Relokasi karena kuota' } }, rFull);
  assert.equal(rFull.statusCode, 409);

  // Happy path -> 200
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeRelokasiTx()));
  const rOk = createResponse();
  await relokasiPesertaToeflAdmin({ ...reqBase, body: { id_sesi_tujuan: 2, id_pendaftaran: [10], alasan: 'Relokasi karena kuota' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.jumlah_direlokasi, 1);
});

// ─── getRiwayatRelokasiToeflAdmin ─────────────────────────────────────────────

test('getRiwayatRelokasiToeflAdmin resolves missing session and participant names from DB', async () => {
  replaceMethod(prisma.audit_log, 'findMany', async () => [
    {
      id_log: 1,
      waktu: new Date(),
      pengguna: { nama_lengkap: 'Admin A', email: 'a@u.id' },
      detail: JSON.stringify({ id_sesi_asal: 1, id_sesi_tujuan: 2, id_pendaftaran: [10], alasan: 'Gabung sesi' }),
    },
    {
      id_log: 2,
      waktu: new Date(),
      pengguna: null,
      detail: '{bad-json',
    },
  ]);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => [
    { id_sesi: 1, nama_sesi: 'Sesi 1' },
    { id_sesi: 2, nama_sesi: 'Sesi 2' },
  ]);
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    { id_pendaftaran: 10, pengguna: { nama_lengkap: 'Ani' } },
  ]);

  const res = createResponse();
  await getRiwayatRelokasiToeflAdmin({}, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.length, 2);
  assert.equal(res.body.data[0].sesi_asal.nama_sesi, 'Sesi 1');
  assert.deepEqual(res.body.data[0].peserta, ['Ani']);
});

// ─── putusanPengajuanPindahJadwalToefl & ajukanPindahJadwalToefl ──────────────

test('putusanPengajuanPindahJadwalToefl approves and rejects reschedule requests', async () => {
  const reqBase = { user: { id: 1, email: 'admin@u.id' }, params: { id: '5' } };

  const rBad = createResponse();
  await putusanPengajuanPindahJadwalToefl({ ...reqBase, body: { keputusan: 'invalid' } }, rBad);
  assert.equal(rBad.statusCode, 400);

  const rRejectShort = createResponse();
  await putusanPengajuanPindahJadwalToefl({ ...reqBase, body: { keputusan: 'ditolak', catatan_putusan: 'no' } }, rRejectShort);
  assert.equal(rRejectShort.statusCode, 400);

  const pengajuanRow = {
    id_pengajuan: 5,
    id_pendaftaran: 10,
    id_sesi_asal: 1,
    id_sesi_tujuan: 2,
    status: 'diajukan',
    alasan: 'Ada kegiatan kampus penting',
    pendaftaran: { id_pendaftaran: 10, id_pengguna: 7, id_sesi: 1, status: 'terverifikasi', pengguna: { id_pengguna: 7, nama_lengkap: 'Ani' } },
    sesi_asal: makeSesi({ id_sesi: 1 }),
    sesi_tujuan: makeSesi({ id_sesi: 2, nama_sesi: 'Sesi 2' }),
    penyetuju: { id_pengguna: 1, nama_lengkap: 'Admin' },
  };

  replaceMethod(prisma, '$transaction', async (fn) => fn({
    $queryRaw: async () => [],
    pengajuan_pindah_jadwal_toefl: {
      findUnique: async () => pengajuanRow,
      update: async ({ data }) => ({ ...pengajuanRow, ...data }),
    },
    sesi_toefl: {
      findUnique: async ({ where }) => (where.id_sesi === 1 ? makeSesi({ id_sesi: 1 }) : makeSesi({ id_sesi: 2, nama_sesi: 'Sesi 2' })),
    },
    pendaftaran_toefl: {
      findFirst: async () => null,
      count: async () => 5,
      update: async () => ({}),
    },
    notifikasi: { create: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));

  const rApprove = createResponse();
  await putusanPengajuanPindahJadwalToefl({ ...reqBase, body: { keputusan: 'disetujui', catatan_putusan: 'Disetujui admin' } }, rApprove);
  assert.equal(rApprove.statusCode, 200);
  assert.equal(rApprove.body.data.status, 'disetujui');

  const rReject = createResponse();
  await putusanPengajuanPindahJadwalToefl({ ...reqBase, body: { keputusan: 'ditolak', catatan_putusan: 'Jadwal tidak sesuai' } }, rReject);
  assert.equal(rReject.statusCode, 200);
  assert.equal(rReject.body.data.status, 'ditolak');
});

test('ajukanPindahJadwalToefl validates input and creates reschedule request', async () => {
  const rBad = createResponse();
  await ajukanPindahJadwalToefl({ user: { id: 7 }, params: { id: '10' }, body: { id_sesi_tujuan: 2, alasan: 'pendek' } }, rBad);
  assert.equal(rBad.statusCode, 400);

  replaceMethod(prisma, '$transaction', async (fn) => fn({
    $queryRaw: async () => [],
    pendaftaran_toefl: {
      findFirst: async ({ where }) => {
        if (where.id_sesi === 2) return null;
        return { id_pendaftaran: 10, id_pengguna: 7, id_sesi: 1, status: 'terverifikasi', sesi_toefl: makeSesi({ id_sesi: 1 }) };
      },
      count: async () => 5,
    },
    pengajuan_pindah_jadwal_toefl: {
      findFirst: async () => null,
      create: async ({ data }) => ({ id_pengajuan: 9, ...data, status: 'diajukan', sesi_asal: { id_sesi: 1 }, sesi_tujuan: { id_sesi: 2 } }),
    },
    sesi_toefl: { findUnique: async () => makeSesi({ id_sesi: 2, nama_sesi: 'Sesi 2' }) },
    pengguna: { findMany: async () => [{ id_pengguna: 1 }] },
    notifikasi: { createMany: async () => ({ count: 1 }) },
    audit_log: { create: async () => ({}) },
  }));

  const rOk = createResponse();
  await ajukanPindahJadwalToefl(
    { user: { id: 7, email: 'mhs@u.id' }, params: { id: '10' }, body: { id_sesi_tujuan: 2, alasan: 'Saya ada jadwal sidang skripsi pada hari tersebut' } },
    rOk,
  );
  assert.equal(rOk.statusCode, 201);
});

// ─── getDaftarPengawasToefl ───────────────────────────────────────────────────

test('getDaftarPengawasToefl lists supervisors sorted by availability', async () => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pengguna, 'findMany', async () => [
    { id_pengguna: 2, nama_lengkap: 'Dr. Budi', email: 'budi@u.id', _count: { kegiatan_dosen: 0 } },
    { id_pengguna: 3, nama_lengkap: 'Dr. Ani', email: 'ani@u.id', _count: { kegiatan_dosen: 1 } },
  ]);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);

  const res = createResponse();
  await getDaftarPengawasToefl(
    { query: { tanggal: '2028-06-15', jam_mulai: '08:00', jam_selesai: '10:00' } },
    res,
  );
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.dicek_jadwal, true);
  assert.equal(res.body.data.length, 2);
  assert.equal(res.body.data[0].nama_lengkap, 'Dr. Ani');
});

// ─── createSesi & updateSesi ──────────────────────────────────────────────────

test('createSesi validates input and creates new session with pengawas notification', async () => {
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => []);

  const rBad = createResponse();
  await createSesi({ user: { id: 1 }, body: { nama_sesi: '' } }, rBad);
  assert.equal(rBad.statusCode, 400);

  replaceMethod(prisma, '$transaction', async (fn) => fn({
    kelas_pelatihan: { findMany: async () => [], updateMany: async () => ({ count: 0 }) },
    pengguna: {
      findFirst: async () => ({ id_pengguna: 5, nama_lengkap: 'Dr. Pengawas' }),
      findMany: async () => [{ id_pengguna: 5, nama_lengkap: 'Dr. Pengawas', email: 'p@u.id', _count: { kegiatan_dosen: 0 } }],
    },
    pertemuan_kelas: { findMany: async () => [] },
    kegiatan_dosen: { findMany: async () => [] },
    sesi_toefl: {
      findMany: async () => [],
      create: async ({ data }) => makeSesi({ ...data, id_sesi: 12 }),
    },
    notifikasi: { create: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesi({ id_sesi: 12, id_pengawas: 5 }));
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 0);

  const rOk = createResponse();
  await createSesi(
    {
      user: { id: 1, email: 'admin@u.id' },
      body: {
        nama_sesi: 'TOEFL Juni 2028',
        tanggal: '2028-06-15',
        jam_mulai: '08:00',
        jam_selesai: '11:00',
        ruang: 'Aula',
        id_pengawas: 5,
      },
    },
    rOk,
  );
  assert.equal(rOk.statusCode, 201);
  assert.equal(rOk.body.data.id_sesi, 12);
});

test('updateSesi handles 400, 404, 409 guards, normal update, and release via status=dijadwalkan', async () => {
  const rBadId = createResponse();
  await updateSesi({ user: { id: 1 }, params: { id: 'abc' }, body: { nama_sesi: 'Baru' } }, rBadId);
  assert.equal(rBadId.statusCode, 400);

  const rNoChanges = createResponse();
  await updateSesi({ user: { id: 1 }, params: { id: '1' }, body: {} }, rNoChanges);
  assert.equal(rNoChanges.statusCode, 400);

  // Already selesai -> 409
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: { findUnique: async () => makeSesi({ status: 'selesai' }) },
  }));
  const rSelesai = createResponse();
  await updateSesi({ user: { id: 1 }, params: { id: '1' }, body: { ruang: 'Lab 2' } }, rSelesai);
  assert.equal(rSelesai.statusCode, 409);

  // Cancel with verified participants -> 409
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: { findUnique: async () => makeSesi({ status: 'terbuka' }) },
    pendaftaran_toefl: { count: async () => 3 },
  }));
  const rCancelBlocked = createResponse();
  await updateSesi({ user: { id: 1 }, params: { id: '1' }, body: { status: 'dibatalkan' } }, rCancelBlocked);
  assert.equal(rCancelBlocked.statusCode, 409);

  // Release via status='dijadwalkan' -> 200
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: {
      findUnique: async () => makeSesi({ status: 'terbuka', kuota_min: 5 }),
      update: async () => makeSesi({ status: 'terbuka' }),
      updateMany: async () => ({ count: 1 }),
    },
    pendaftaran_toefl: {
      count: async () => 6,
      findMany: async () => [{ id_pengguna: 11 }],
    },
    notifikasi: { createMany: async () => ({ count: 1 }), create: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesi({ status: 'dijadwalkan' }));
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 6);

  const rRelease = createResponse();
  await updateSesi({ user: { id: 1, email: 'admin@u.id' }, params: { id: '1' }, body: { status: 'dijadwalkan' } }, rRelease);
  assert.equal(rRelease.statusCode, 200);
  assert.match(rRelease.body.message, /berhasil dirilis/i);
});

// ─── rilisSesi & rilisSesiDariKuota ───────────────────────────────────────────

test('rilisSesi and rilisSesiDariKuota handle role, quota, approved override, and release', async () => {
  const r403 = createResponse();
  await rilisSesi({ user: { role: 'mahasiswa' }, params: { id: '1' } }, r403);
  assert.equal(r403.statusCode, 403);

  // Below kuota_min with pending override -> 400
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: { findUnique: async () => makeSesi({ status: 'menunggu_override', kuota_min: 10 }) },
    pendaftaran_toefl: { count: async () => 3 },
    override_kuota: { findFirst: async () => ({ id_override: 1, id_sesi: 1, status: 'diajukan' }) },
  }));
  const rPending = createResponse();
  await rilisSesi({ user: { id: 1, role: 'staf_upt' }, params: { id: '1' } }, rPending);
  assert.equal(rPending.statusCode, 400);
  assert.match(rPending.body.message, /menunggu persetujuan/i);

  // Below kuota_min with approved override -> 200 via rilisSesiDariKuota
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: {
      findUnique: async () => makeSesi({ status: 'menunggu_override', kuota_min: 10 }),
      updateMany: async () => ({ count: 1 }),
    },
    pendaftaran_toefl: {
      count: async () => 3,
      findMany: async () => [{ id_pengguna: 11 }],
    },
    override_kuota: { findFirst: async () => ({ id_override: 9, id_sesi: 1, status: 'disetujui' }) },
    audit_log: { create: async () => ({}) },
    notifikasi: { createMany: async () => ({ count: 1 }) },
  }));
  const rOverrideOk = createResponse();
  await rilisSesiDariKuota({ user: { id: 1, role: 'staf_upt', email: 'staf@u.id' }, params: { id: '1' } }, rOverrideOk);
  assert.equal(rOverrideOk.statusCode, 200);
});

// ─── deleteSesi ───────────────────────────────────────────────────────────────

test('deleteSesi blocks deletion when related records exist and deletes clean sessions', async () => {
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 1,
    nama_sesi: 'Sesi Ada Peserta',
    _count: { pendaftaran_toefl: 2, override_kuota: 1, pengajuan_pindah_jadwal_asal: 0, pengajuan_pindah_jadwal_tujuan: 0 },
  }));
  const rBlocked = createResponse();
  await deleteSesi({ user: { id: 1 }, params: { id: '1' } }, rBlocked);
  assert.equal(rBlocked.statusCode, 409);

  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 1,
    nama_sesi: 'Sesi Kosong',
    _count: { pendaftaran_toefl: 0, override_kuota: 0, pengajuan_pindah_jadwal_asal: 0, pengajuan_pindah_jadwal_tujuan: 0 },
  }));
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: { delete: async () => ({}) },
    audit_log: { create: async () => ({}) },
  }));
  const rOk = createResponse();
  await deleteSesi({ user: { id: 1, email: 'a@u.id' }, params: { id: '1' } }, rOk);
  assert.equal(rOk.statusCode, 200);
});

// ─── getKuotaToefl & updateKuotaSesi ──────────────────────────────────────────

test('getKuotaToefl returns quota list with summary and updateKuotaSesi updates quota', async () => {
  stubTandaiSelesai();
  replaceMethod(prisma.sesi_toefl, 'findMany', async (opts) => {
    if (opts?.where?.tanggal?.lt) return [];
    return [
      makeSesi({
        override_kuota: [{ id_override: 1, id_sesi: 1, status: 'disetujui', alasan: 'Ok', tanggal_ajuan: new Date() }],
      }),
    ];
  });
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 5);
  replaceMethod(prisma.sesi_toefl, 'count', async () => 1);
  replaceMethod(prisma.sesi_toefl, 'aggregate', async () => ({ _sum: { kuota_maks: 20 } }));

  const rKuota = createResponse();
  await getKuotaToefl({ query: { status: 'terbuka', q: 'TOEFL' } }, rKuota);
  assert.equal(rKuota.statusCode, 200);
  assert.equal(rKuota.body.data.length, 1);
  assert.equal(rKuota.body.ringkasan.kapasitas, 20);

  // updateKuotaSesi
  const rStatusForbidden = createResponse();
  await updateKuotaSesi({ params: { id: '1' }, body: { status: 'selesai' } }, rStatusForbidden);
  assert.equal(rStatusForbidden.statusCode, 400);

  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesi());
  replaceMethod(prisma.pendaftaran_toefl, 'count', async () => 8);
  const rTooSmall = createResponse();
  await updateKuotaSesi({ params: { id: '1' }, body: { kuota_min: 5, kuota_maks: 7 } }, rTooSmall);
  assert.equal(rTooSmall.statusCode, 400);

  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: { update: async ({ data }) => ({ id_sesi: 1, ...data }) },
    audit_log: { create: async () => ({}) },
  }));
  const rUpdated = createResponse();
  await updateKuotaSesi(
    { user: { id: 1, email: 'a@u.id' }, params: { id: '1' }, body: { kuota_min: 5, kuota_maks: 15, batas_pendaftaran: '2028-06-10' } },
    rUpdated,
  );
  assert.equal(rUpdated.statusCode, 200);
  assert.equal(rUpdated.body.data.kuota_maks, 15);
});

// ─── getRiwayatPembayaranToefl & getBuktiRiwayatPembayaranToefl ───────────────

test('getRiwayatPembayaranToefl and getBuktiRiwayatPembayaranToefl handle missing and valid logs', async () => {
  replaceMethod(prisma.pendaftaran_toefl, 'findUnique', async () => ({
    tagihan: { pembayaran: [{ id_pembayaran: 50, bukti_path: 'uploads/nonexistent.jpg' }] },
  }));
  replaceMethod(prisma.audit_log, 'findMany', async () => [
    { id_log: 10, aksi: 'unggah_bukti_toefl', detail: JSON.stringify({ bukti_path: 'uploads/a.jpg' }), waktu: new Date(), pengguna: { nama_lengkap: 'Ani' } },
    { id_log: 11, aksi: 'verifikasi_pembayaran', detail: JSON.stringify({ catatan: 'Valid' }), waktu: new Date(), pengguna: { nama_lengkap: 'Admin' } },
  ]);

  const rRiwayat = createResponse();
  await getRiwayatPembayaranToefl({ params: { id: '10' } }, rRiwayat);
  assert.equal(rRiwayat.statusCode, 200);
  assert.equal(rRiwayat.body.data.length, 2);
  assert.equal(rRiwayat.body.data[0].bukti_tersedia, true);

  replaceMethod(prisma.audit_log, 'findFirst', async () => ({ detail: JSON.stringify({ bukti_path: 'uploads/nonexistent.jpg' }) }));
  const rBukti404 = createResponse();
  await getBuktiRiwayatPembayaranToefl({ params: { id: '10', idLog: '10' } }, rBukti404);
  assert.equal(rBukti404.statusCode, 404);
});

// ─── ajukanOverrideToefl, getDaftarOverrideToefl, putusanOverrideToefl ─────────

test('ajukanOverrideToefl enforces role, validations, claim checks, and creates override', async () => {
  const rRole = createResponse();
  await ajukanOverrideToefl({ user: { id: 1, role: 'super_admin' }, body: { id_sesi: 1, alasan: 'Butuh segera' } }, rRole);
  assert.equal(rRole.statusCode, 403);

  const rShort = createResponse();
  await ajukanOverrideToefl({ user: { id: 2, role: 'staf_upt' }, body: { id_sesi: 1, alasan: 'abc' } }, rShort);
  assert.equal(rShort.statusCode, 400);

  // Already waiting -> 409
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: {
      updateMany: async () => ({ count: 0 }),
      findUnique: async () => ({ id_sesi: 1, status: 'menunggu_override' }),
    },
  }));
  const rWait = createResponse();
  await ajukanOverrideToefl({ user: { id: 2, role: 'staf_upt' }, body: { id_sesi: 1, alasan: 'Peserta butuh wisuda' } }, rWait);
  assert.equal(rWait.statusCode, 409);

  // Happy path -> 201
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    sesi_toefl: {
      updateMany: async () => ({ count: 1 }),
      findUnique: async () => makeSesi({ kuota_min: 10 }),
    },
    override_kuota: {
      findFirst: async () => null,
      create: async ({ data }) => ({ id_override: 7, ...data }),
    },
    pendaftaran_toefl: { count: async () => 4 },
    audit_log: { create: async () => ({}) },
    pengguna: { findMany: async () => [{ id_pengguna: 1 }] },
    notifikasi: { createMany: async () => ({ count: 1 }) },
  }));
  const rOk = createResponse();
  await ajukanOverrideToefl({ user: { id: 2, role: 'staf_upt', email: 'staf@u.id' }, body: { id_sesi: 1, alasan: 'Peserta butuh sertifikat untuk wisuda' } }, rOk);
  assert.equal(rOk.statusCode, 201);
});

test('getDaftarOverrideToefl sorts pending first and attaches verified counts', async () => {
  replaceMethod(prisma.override_kuota, 'findMany', async () => [
    {
      id_override: 1,
      id_sesi: 1,
      status: 'disetujui',
      tanggal_ajuan: new Date('2026-12-02T00:00:00Z'),
      tanggal_putusan: new Date('2026-12-03T00:00:00Z'),
      alasan: 'Alasan 1',
      catatan_putusan: 'OK',
      sesi_toefl: makeSesi({ id_sesi: 1 }),
      pengaju: { id_pengguna: 2, nama_lengkap: 'Staf', email: 'staf@u.id', role: { nama_role: 'staf_upt' } },
      penyetuju: { id_pengguna: 1, nama_lengkap: 'Kepala', email: 'kepala@u.id' },
    },
    {
      id_override: 2,
      id_sesi: 2,
      status: 'diajukan',
      tanggal_ajuan: new Date('2026-12-01T00:00:00Z'),
      tanggal_putusan: null,
      alasan: 'Alasan 2',
      catatan_putusan: null,
      sesi_toefl: makeSesi({ id_sesi: 2 }),
      pengaju: { id_pengguna: 2, nama_lengkap: 'Staf', email: 'staf@u.id', role: { nama_role: 'staf_upt' } },
      penyetuju: null,
    },
  ]);
  replaceMethod(prisma.pendaftaran_toefl, 'groupBy', async () => [{ id_sesi: 1, _count: { _all: 4 } }]);

  const res = createResponse();
  await getDaftarOverrideToefl({ query: { status: 'diajukan' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data[0].status, 'diajukan');
  assert.equal(res.body.data[1].jumlah_terverifikasi, 4);
});

test('putusanOverrideToefl enforces super_admin, four-eyes, and processes setuju/tolak', async () => {
  const rRole = createResponse();
  await putusanOverrideToefl({ user: { id: 1, role: 'staf_upt' }, params: { id: '7' }, body: { keputusan: 'setuju' } }, rRole);
  assert.equal(rRole.statusCode, 403);

  const rRejectShort = createResponse();
  await putusanOverrideToefl({ user: { id: 1, role: 'super_admin' }, params: { id: '7' }, body: { keputusan: 'tolak', catatan_putusan: 'no' } }, rRejectShort);
  assert.equal(rRejectShort.statusCode, 400);

  // Four-eyes violation -> 403
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    override_kuota: {
      findUnique: async () => ({ id_override: 7, id_sesi: 1, id_pengaju: 1, status: 'diajukan', sesi_toefl: makeSesi() }),
    },
  }));
  const rFourEyes = createResponse();
  await putusanOverrideToefl({ user: { id: 1, role: 'super_admin' }, params: { id: '7' }, body: { keputusan: 'setuju' } }, rFourEyes);
  assert.equal(rFourEyes.statusCode, 403);

  // Approve & Reject happy paths
  let sesiReopened = false;
  replaceMethod(prisma, '$transaction', async (fn) => fn({
    override_kuota: {
      findUnique: async () => ({ id_override: 7, id_sesi: 1, id_pengaju: 2, status: 'diajukan', sesi_toefl: makeSesi() }),
      updateMany: async () => ({ count: 1 }),
    },
    sesi_toefl: { update: async () => { sesiReopened = true; return {}; } },
    audit_log: { create: async () => ({}) },
    notifikasi: { create: async () => ({}) },
  }));

  const rApprove = createResponse();
  await putusanOverrideToefl({ user: { id: 1, role: 'super_admin', email: 'k@u.id' }, params: { id: '7' }, body: { keputusan: 'setuju', catatan_putusan: 'Silakan rilis' } }, rApprove);
  assert.equal(rApprove.statusCode, 200);
  assert.equal(sesiReopened, false);

  const rReject = createResponse();
  await putusanOverrideToefl({ user: { id: 1, role: 'super_admin', email: 'k@u.id' }, params: { id: '7' }, body: { keputusan: 'tolak', catatan_putusan: 'Tunggu pendaftar tambahan' } }, rReject);
  assert.equal(rReject.statusCode, 200);
  assert.equal(sesiReopened, true);
});
