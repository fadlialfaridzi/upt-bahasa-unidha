import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { getRingkasanAdmin } from '../src/controllers/admin.pelatihan.controller.js';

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

// ─── Helper to stub all prisma calls needed by getRingkasanAdmin ──────────────

function stubAllPrismaForAdmin() {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.kelas_pelatihan, 'updateMany', async () => ({ count: 0 }));
  replaceMethod(prisma.pendaftaran_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => []);
  replaceMethod(prisma.pembayaran, 'findMany', async () => []);
  replaceMethod(prisma.tagihan, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.pesanan_terjemahan, 'findMany', async () => []);
  replaceMethod(prisma.sertifikat, 'count', async () => 0);
  replaceMethod(prisma.parameter_sistem, 'findUnique', async () => null);
  replaceMethod(prisma.kegiatan_dosen, 'findMany', async () => []);
  replaceMethod(prisma.pertemuan_kelas, 'findMany', async () => []);
}

// ─── getRingkasanAdmin — empty state ─────────────────────────────────────────

test('getRingkasanAdmin returns structured dashboard with all zero metrics when no data', async () => {
  stubAllPrismaForAdmin();

  const res = createResponse();
  await getRingkasanAdmin({ user: { id: 1, role: 'staf_upt' } }, res);

  assert.equal(res.statusCode, 200);
  const d = res.body.data;
  assert.ok(d.stats);
  assert.equal(d.stats.kelas_aktif, 0);
  assert.equal(d.stats.sertifikat_aktif, 0);
  assert.ok(Array.isArray(d.kelas));
  assert.ok(d.toefl);
  assert.ok(d.penerjemahan);
  assert.ok(Array.isArray(d.perhatian));
  assert.ok(d.analitik);
  assert.ok(Array.isArray(d.analitik.kalender));
  assert.equal(d.analitik.kalender.length, 14); // HARI_KALENDER = 14
  assert.ok(Array.isArray(d.analitik.tren_pendaftaran));
  assert.equal(d.analitik.tren_pendaftaran.length, 8); // JUMLAH_MINGGU_TREN = 8
});

// ─── perhatian items — payment waiting ────────────────────────────────────────

test('getRingkasanAdmin adds verifikasi perhatian item when payments are pending', async () => {
  stubAllPrismaForAdmin();

  // Override pembayaran to return 2 pending payments
  replaceMethod(prisma.pembayaran, 'findMany', async (opts) => {
    if (opts?.where?.status === 'menunggu') {
      return [
        {
          id_pembayaran: 1,
          nominal: 60000,
          tanggal_unggah: new Date('2026-12-01T08:00:00Z'),
          cicilan: null,
          tagihan: { kode_tagihan: 'T-001', jenis_layanan: 'toefl' },
        },
        {
          id_pembayaran: 2,
          nominal: 50000,
          tanggal_unggah: new Date('2026-12-02T08:00:00Z'),
          cicilan: null,
          tagihan: { kode_tagihan: 'P-001', jenis_layanan: 'pelatihan' },
        },
      ];
    }
    return [];
  });

  const res = createResponse();
  await getRingkasanAdmin({ user: { id: 1, role: 'staf_upt' } }, res);

  assert.equal(res.statusCode, 200);
  const verifikasi = res.body.data.perhatian.filter((p) => p.jenis === 'verifikasi');
  assert.equal(verifikasi.length, 1);
  assert.match(verifikasi[0].pesan, /2 bukti pembayaran/);
  assert.equal(res.body.data.stats.pembayaran_menunggu, 2);
});

// ─── perhatian items — TOEFL override pending ────────────────────────────────

test('getRingkasanAdmin adds toefl perhatian item for sessions awaiting override', async () => {
  stubAllPrismaForAdmin();

  replaceMethod(prisma.sesi_toefl, 'findMany', async () => [
    {
      id_sesi: 1,
      nama_sesi: 'TOEFL Override',
      tanggal: new Date('2027-01-15T00:00:00Z'),
      jam_mulai: new Date('1970-01-01T08:00:00Z'),
      jam_selesai: new Date('1970-01-01T12:00:00Z'),
      ruang: 'Ruang A',
      kuota_min: 5,
      kuota_maks: 20,
      status: 'menunggu_override',
      pendaftaran_toefl: [],
    },
  ]);

  const res = createResponse();
  await getRingkasanAdmin({ user: { id: 1, role: 'staf_upt' } }, res);

  assert.equal(res.statusCode, 200);
  const toeflPerhatian = res.body.data.perhatian.filter((p) => p.layanan === 'toefl');
  assert.ok(toeflPerhatian.some((p) => /override/.test(p.pesan)));
  assert.equal(res.body.data.toefl.menunggu_override, 1);
});

// ─── pendapatan tren — 6 months ───────────────────────────────────────────────

test('getRingkasanAdmin correctly aggregates verified payments into monthly income trend', async () => {
  stubAllPrismaForAdmin();

  const now = new Date();
  const thisMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  replaceMethod(prisma.pembayaran, 'findMany', async (opts) => {
    // terverifikasi query
    if (opts?.where?.status === 'terverifikasi') {
      return [
        {
          nominal: 150000,
          tanggal_verifikasi: now,
          tagihan: { jenis_layanan: 'toefl' },
        },
      ];
    }
    return [];
  });

  const res = createResponse();
  await getRingkasanAdmin({ user: { id: 1, role: 'staf_upt' } }, res);

  assert.equal(res.statusCode, 200);
  const pendapatan = res.body.data.analitik.pendapatan;
  assert.ok(Array.isArray(pendapatan));
  assert.equal(pendapatan.length, 6); // JUMLAH_BULAN_PENDAPATAN = 6
  const bulanIni = pendapatan.find((b) => b.bulan === thisMonth);
  assert.ok(bulanIni);
  assert.equal(bulanIni.total, 150000);
});
