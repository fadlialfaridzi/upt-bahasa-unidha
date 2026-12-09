import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { getJadwalMengajar, getRingkasanDosen } from '../src/controllers/dosen.controller.js';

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

// ─── getJadwalMengajar — input validation ─────────────────────────────────────

test('getJadwalMengajar returns 400 when dari is missing', async () => {
  const res = createResponse();
  await getJadwalMengajar({ user: { id: 1 }, query: {} }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak valid/);
});

test('getJadwalMengajar returns 400 when dari is invalid date string', async () => {
  const res = createResponse();
  await getJadwalMengajar({ user: { id: 1 }, query: { dari: 'kemarin', sampai: '2027-02-01' } }, res);
  assert.equal(res.statusCode, 400);
});

test('getJadwalMengajar returns 400 when dari > sampai', async () => {
  const res = createResponse();
  await getJadwalMengajar({ user: { id: 1 }, query: { dari: '2027-06-01', sampai: '2027-01-01' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /tidak valid/);
});

test('getJadwalMengajar returns 400 when range exceeds 62 days', async () => {
  const res = createResponse();
  await getJadwalMengajar({ user: { id: 1 }, query: { dari: '2027-01-01', sampai: '2027-05-01' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /maksimal/);
});

// ─── getJadwalMengajar — success path ─────────────────────────────────────────

test('getJadwalMengajar returns pertemuan list for valid range', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => [
    {
      id_pertemuan: 1,
      id_kelas: 2,
      id_pengajar: 1,
      pertemuan_ke: 1,
      tanggal: new Date('2027-02-10T00:00:00Z'),
      jam_mulai: new Date('1970-01-01T08:00:00Z'),
      jam_selesai: new Date('1970-01-01T10:00:00Z'),
      ruang: 'Ruang A',
      status_presensi: null,
      kelas_pelatihan: { nama_kelas: 'TOEFL Intensif B' },
    },
  ]);

  const res = createResponse();
  await getJadwalMengajar({ user: { id: 1 }, query: { dari: '2027-02-01', sampai: '2027-02-28' } }, res);

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data.length, 1);
});

test('getJadwalMengajar returns empty list when no classes in range', async () => {
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);

  const res = createResponse();
  await getJadwalMengajar({ user: { id: 1 }, query: { dari: '2027-02-01', sampai: '2027-02-28' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.data, []);
});

// ─── getRingkasanDosen — full mock ────────────────────────────────────────────

test('getRingkasanDosen returns structured dashboard data with no classes', async () => {
  // All DB queries return empty arrays so the aggregation logic runs with zero data
  // sinkronStatusKelas needs kelas_pelatihan.findMany + updateMany
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.job_order, 'findMany', async () => []);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => []);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  // ambangEws uses parameter_sistem
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getRingkasanDosen({ user: { id: 7 } }, res);

  assert.equal(res.statusCode, 200);
  const d = res.body.data;
  assert.ok(d.stats);
  assert.equal(d.stats.kelas_diampu, 0);
  assert.ok(Array.isArray(d.kelas));
  assert.ok(d.toefl);
  assert.ok(d.penerjemahan);
  assert.ok(d.kuesioner);
});

test('getRingkasanDosen computes beban mengajar correctly for given meetings', async () => {
  const now = new Date();
  const bulanIni = now.toISOString().slice(0, 7);
  const tglBulanIni = new Date(`${bulanIni}-05T00:00:00Z`);
  const pertemuan = {
    id_pertemuan: 11,
    id_kelas: 1,
    id_pengajar: 7,
    pertemuan_ke: 1,
    tanggal: tglBulanIni,
    jam_mulai: new Date('1970-01-01T08:00:00Z'),
    jam_selesai: new Date('1970-01-01T10:00:00Z'),
    ruang: 'Ruang A',
    status_presensi: null,
    kelas_pelatihan: {
      id_kelas: 1,
      nama_kelas: 'TOEFL A',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      status: 'berjalan',
      jumlah_pertemuan: 8,
      _count: { pendaftaran_pelatihan: 0 },
    },
    _count: { presensi: 0 },
  };

  // sinkronStatusKelas uses kelas_pelatihan.findMany with status in [dibuka,ditutup,berjalan]
  // The first findMany call will come from sinkronStatusKelas, we return empty to skip sync
  let pertemuanCallCount = 0;
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async (opts) => {
    // For the second call (pertemuan aktif for idKelasAktif), return empty
    if (opts?.where?.kelas_pelatihan?.status?.notIn) return [];
    return [pertemuan];
  });
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.job_order, 'findMany', async () => []);
  replaceMethod(prisma.kuesioner_pengajar, 'findMany', async () => []);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);

  const res = createResponse();
  await getRingkasanDosen({ user: { id: 7 } }, res);

  assert.equal(res.statusCode, 200);
  // beban.jam_bulan_ini should be 2 (08:00 - 10:00 = 2 hours)
  assert.equal(res.body.data.beban.jam_bulan_ini, 2);
});
