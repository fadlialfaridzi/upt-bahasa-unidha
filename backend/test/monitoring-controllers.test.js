import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bangunAgregasiMonitoringToefl,
  getMonitoringToefl,
  parseFilterMonitoringToefl,
} from '../src/controllers/toefl.monitoring.controller.js';
import {
  bangunAgregasiMonitoringTerjemahan,
  bangunWhereMonitoringTerjemahan,
  evaluasiStatusJobPesanan,
  getMonitoringTerjemahan,
  parseFilterMonitoringTerjemahan,
} from '../src/controllers/terjemahan.monitoring.controller.js';
import {
  bangunAgregasiMonitoringPelatihan,
  bangunWhereMonitoringPelatihan,
  getMonitoringPelatihan,
  parseFilterMonitoringPelatihan,
  targetPertemuanKelas,
} from '../src/controllers/pelatihan.monitoring.controller.js';
import { parseTanggal } from '../src/utils/waktu.js';

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('TOEFL monitoring validates and normalizes filters before building a query', async () => {
  const parsed = parseFilterMonitoringToefl({
    tanggal_mulai: ' 2026-12-01 ',
    tanggal_selesai: '2026-12-09',
    status: 'terbuka',
    q: '  Desember  ',
  });

  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.filter, {
    tanggal_mulai: '2026-12-01',
    tanggal_selesai: '2026-12-09',
    status: 'terbuka',
    q: 'Desember',
  });
  assert.equal(parseFilterMonitoringToefl({ status: 'unknown' }).ok, false);
  assert.equal(parseFilterMonitoringToefl({ tanggal_mulai: '2026-02-30' }).ok, false);
  assert.equal(parseFilterMonitoringToefl({
    tanggal_mulai: '2026-12-10',
    tanggal_selesai: '2026-12-09',
  }).ok, false);

  const denied = createResponse();
  await getMonitoringToefl({ user: { role: 'staf_upt' }, query: {} }, denied);
  assert.equal(denied.statusCode, 403);
});

test('TOEFL monitoring aggregation counts active registrations and caps quota progress', () => {
  const result = bangunAgregasiMonitoringToefl([
    {
      id_sesi: 1,
      nama_sesi: 'TOEFL Desember',
      status: 'terbuka',
      kuota_min: 2,
      kuota_maks: 2,
      tanggal: new Date('2026-12-20T00:00:00.000Z'),
      pendaftaran_toefl: [
        { status: 'terverifikasi', tanggal_daftar: '2026-12-01T04:00:00.000Z' },
        { status: 'terverifikasi', tanggal_daftar: '2026-12-01T05:00:00.000Z' },
        { status: 'menunggu_pembayaran', tanggal_daftar: '2026-12-02T04:00:00.000Z' },
        { status: 'dibatalkan', tanggal_daftar: '2026-12-02T05:00:00.000Z' },
      ],
    },
    {
      id_sesi: 2,
      nama_sesi: 'TOEFL Januari',
      status: 'selesai',
      kuota_min: 3,
      kuota_maks: 5,
      pendaftaran_toefl: [{ status: 'terverifikasi' }],
    },
  ]);

  assert.deepEqual(
    {
      sesi: result.ringkasan.total_sesi,
      pendaftar: result.ringkasan.total_pendaftar,
      terverifikasi: result.ringkasan.total_terverifikasi,
      menunggu: result.ringkasan.total_menunggu_pembayaran,
      penuh: result.ringkasan.sesi_penuh,
      belumMinimum: result.ringkasan.sesi_belum_memenuhi_minimum,
    },
    { sesi: 2, pendaftar: 4, terverifikasi: 3, menunggu: 1, penuh: 1, belumMinimum: 1 },
  );
  assert.equal(result.data[0].sisa_kuota, 0);
  assert.equal(result.data[0].progress_kuota, 100);
  assert.equal(result.data[0].kuota_penuh, true);
  assert.equal(result.tren_pendaftaran.reduce((total, item) => total + item.total_pendaftar, 0), 3);
});

test('translation monitoring validates filter values and builds non-PII Prisma predicates', async () => {
  const parsed = parseFilterMonitoringTerjemahan({
    tanggal_mulai: '2026-12-01',
    tanggal_selesai: '2026-12-09',
    status: 'revisi',
    status_tagihan: 'belum_terbit',
    status_job: 'selesai',
    jenis_dokumen: 'Dokumen Legal',
    q: 'TR-2026-0012',
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.filter.status, 'revisi');
  assert.equal(parseFilterMonitoringTerjemahan({ status_job: 'invalid' }).ok, false);
  assert.equal(parseFilterMonitoringTerjemahan({ tanggal_mulai: 20261201 }).ok, false);

  const where = bangunWhereMonitoringTerjemahan(parsed.parsed);
  assert.ok(where.AND.some((item) => item.id_tagihan === null));
  assert.ok(where.AND.some((item) => item.status === 'selesai' && item.job_order.is.status === 'selesai'));
  const search = where.AND.find((item) => item.OR);
  assert.ok(search.OR.some((item) => item.id_pesanan === 12));
  assert.ok(!JSON.stringify(where).includes('nama_pemohon'));

  const denied = createResponse();
  await getMonitoringTerjemahan({ user: { role: 'pengajar' }, query: {} }, denied);
  assert.equal(denied.statusCode, 403);
});

test('translation monitoring aggregates revisions and only considers an order complete when both statuses match', () => {
  assert.deepEqual(
    evaluasiStatusJobPesanan('revisi', { status: 'selesai' }),
    { selesaiValid: false, kategoriJob: 'revisi' },
  );
  assert.deepEqual(
    evaluasiStatusJobPesanan('selesai', { status: 'selesai' }),
    { selesaiValid: true, kategoriJob: 'selesai' },
  );

  const result = bangunAgregasiMonitoringTerjemahan([
    {
      id_pesanan: 12,
      status: 'revisi',
      tanggal_ajuan: '2026-12-01T04:00:00.000Z',
      job_order: { status: 'selesai', versi_hasil: 2, tenggat: '2026-12-08T00:00:00.000Z' },
      tarif_penerjemahan: { jenis_dokumen: 'Dokumen Legal', bahasa_asal: 'Indonesia', bahasa_tujuan: 'Inggris' },
    },
    {
      id_pesanan: 13,
      status: 'selesai',
      tanggal_ajuan: '2026-12-02T04:00:00.000Z',
      job_order: { status: 'selesai', versi_hasil: 1, tenggat: '2026-12-01T00:00:00.000Z', tanggal_unggah_hasil: '2026-12-03T04:00:00.000Z' },
    },
    {
      id_pesanan: 14,
      status: 'dibatalkan',
      tanggal_ajuan: '2026-12-03T04:00:00.000Z',
    },
  ], parseTanggal('2026-12-09'));

  assert.equal(result.ringkasan.total_permintaan, 3);
  assert.equal(result.ringkasan.permintaan_revisi, 1);
  assert.equal(result.ringkasan.permintaan_selesai, 1);
  assert.equal(result.ringkasan.permintaan_dibatalkan, 1);
  assert.equal(result.data[0].pernah_revisi, true);
  assert.equal(result.data[1].status_tenggat, 'selesai_melewati_tenggat');
  assert.equal(result.data[2].status_tenggat, 'dibatalkan');
  assert.equal(Object.hasOwn(result.data[0], 'nama_pemohon'), false);
});

test('training monitoring parses filters, limits search to class and teacher fields, and derives meeting targets', async () => {
  const parsed = parseFilterMonitoringPelatihan({
    jenis_pelatihan: 'toefl',
    status: 'berjalan',
    tipe_kelas: 'intensif',
    id_pengajar: '7',
    q: '  Kelas A ',
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.filter.id_pengajar, 7);
  assert.equal(parseFilterMonitoringPelatihan({ id_pengajar: '-1' }).ok, false);
  assert.equal(parseFilterMonitoringPelatihan({ jenis_pelatihan: 'unknown' }).ok, false);

  const where = bangunWhereMonitoringPelatihan(parsed.parsed);
  assert.ok(where.AND.some((item) => item.pertemuan_kelas?.some?.id_pengajar === 7));
  const search = where.AND.find((item) => item.OR);
  assert.equal(search.OR.length, 2);
  assert.ok(!JSON.stringify(where).includes('nim'));
  assert.equal(targetPertemuanKelas({ tipe_kelas: 'kelas', jumlah_pertemuan: 5 }), 20);
  assert.equal(targetPertemuanKelas({ tipe_kelas: 'intensif', jumlah_pertemuan: 5 }), 5);

  const denied = createResponse();
  await getMonitoringPelatihan({ user: { role: 'staf_upt' }, query: {} }, denied);
  assert.equal(denied.statusCode, 403);
});

test('training monitoring aggregation excludes cancelled enrollments and deduplicates repeated records', () => {
  const result = bangunAgregasiMonitoringPelatihan({
    kelasList: [{
      id_kelas: 4,
      nama_kelas: 'Kelas TOEFL',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      status: 'dibuka',
      jumlah_pertemuan: 2,
      kuota_maks: 10,
      tanggal_mulai: '2026-12-10T00:00:00.000Z',
      _count: { materi: 1 },
      pertemuan_kelas: [],
    }],
    pendaftaranList: [
      { id_pendaftaran: 1, id_kelas: 4, status: 'terverifikasi', tanggal_daftar: '2026-12-01T04:00:00.000Z', tagihan: { status: 'lunas' }, nilai_pretest: 300, nilai_akhir: 350, presensi: [] },
      { id_pendaftaran: 1, id_kelas: 4, status: 'terverifikasi', tanggal_daftar: '2026-12-01T04:00:00.000Z', tagihan: { status: 'lunas' }, nilai_pretest: 300, nilai_akhir: 350, presensi: [] },
      { id_pendaftaran: 2, id_kelas: 4, status: 'menunggu_pembayaran', tanggal_daftar: '2026-12-02T04:00:00.000Z', tagihan: { status: 'menunggu_pembayaran' } },
      { id_pendaftaran: 3, id_kelas: 4, status: 'dibatalkan', tanggal_daftar: '2026-12-03T04:00:00.000Z' },
    ],
    now: { tanggal: parseTanggal('2026-12-09'), menit: 12 * 60 },
  });

  assert.equal(result.ringkasan.total_kelas, 1);
  assert.equal(result.ringkasan.total_pendaftar, 2);
  assert.equal(result.ringkasan.total_terverifikasi, 1);
  assert.equal(result.ringkasan.total_menunggu_pembayaran, 1);
  assert.equal(result.data[0].evaluasi.sudah_dinilai, 1);
  assert.equal(result.data[0].jumlah_materi, 1);
  assert.equal(result.tren_pendaftaran.reduce((total, item) => total + item.total_pendaftar, 0), 2);
});
