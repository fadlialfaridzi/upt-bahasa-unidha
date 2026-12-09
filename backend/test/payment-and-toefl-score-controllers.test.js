import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  getDaftarPembayaran,
  getLaporanKeuangan,
  verifikasiPembayaran,
} from '../src/controllers/pembayaran.controller.js';
import {
  getNilaiSesiToefl,
  listSesiNilaiToefl,
  simpanNilaiSesiToefl,
} from '../src/controllers/toefl-nilai.controller.js';

const methodRestorers = [];

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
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

function replaceMethod(target, key, implementation) {
  const original = target[key];
  target[key] = implementation;
  methodRestorers.push(() => {
    target[key] = original;
  });
}

afterEach(() => {
  mock.restoreAll();
  while (methodRestorers.length) methodRestorers.pop()();
});

test('payment verification validates decision, identifier, rejection reason, and note length before a transaction', async () => {
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const cases = [
    [{ params: { id: '0' }, body: { keputusan: 'terima' } }, /ID pembayaran tidak valid/i],
    [{ params: { id: '5' }, body: { keputusan: 'abaikan' } }, /Keputusan harus/i],
    [{ params: { id: '5' }, body: { keputusan: 'tolak', catatan: 'no' } }, /minimal 5 karakter/i],
    [{ params: { id: '5' }, body: { keputusan: 'terima', catatan: 'x'.repeat(201) } }, /maksimal 200/i],
  ];

  for (const [req, expectedMessage] of cases) {
    const res = createResponse();
    await verifikasiPembayaran(req, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, expectedMessage);
  }
  assert.equal(transaction.mock.callCount(), 0);
});

test('payment listing builds status, service, date, and search filters and returns summary counts', async () => {
  let listQuery;
  let groupQuery;
  replaceMethod(prisma.pembayaran, 'findMany', async (args) => {
    listQuery = args;
    return [];
  });
  replaceMethod(prisma.pembayaran, 'groupBy', async (args) => {
    groupQuery = args;
    return [{ status: 'menunggu', _count: { _all: 4 } }, { status: 'ditolak', _count: { _all: 2 } }];
  });
  replaceMethod(prisma.pembayaran, 'aggregate', async () => ({ _sum: { nominal: '125000' } }));
  const res = createResponse();

  await getDaftarPembayaran({
    query: {
      status: 'ditolak',
      jenis_layanan: 'toefl',
      bulan: '2026-12',
      q: ' Ayu ',
    },
  }, res);

  assert.equal(listQuery.where.status, 'ditolak');
  assert.equal(listQuery.where.AND[0].OR[0].tagihan.kode_tagihan.contains, 'Ayu');
  assert.equal(listQuery.where.AND[1].tagihan.jenis_layanan, 'toefl');
  assert.ok(listQuery.where.AND[2].tanggal_verifikasi.gte instanceof Date);
  assert.equal(groupQuery.where.AND[0].tagihan.jenis_layanan, 'toefl');
  assert.deepEqual(res.body.jumlah, { menunggu: 4, terverifikasi: 0, ditolak: 2 });
  assert.equal(res.body.total_nominal_menunggu, 125000);
});

test('financial report aggregates paid amounts, receivables, and inactive invoices by service', async () => {
  replaceMethod(prisma.tagihan, 'findMany', async () => [
    {
      id_tagihan: 1,
      kode_tagihan: 'INV-TOEFL-1',
      jenis_layanan: 'toefl',
      total_tagihan: '100000',
      status: 'sebagian',
      tanggal_terbit: new Date('2026-12-01T00:00:00.000Z'),
      pembayaran: [
        { nominal: '30000', status: 'terverifikasi', tanggal_verifikasi: new Date('2026-12-02T00:00:00.000Z') },
        { nominal: '50000', status: 'menunggu', tanggal_unggah: new Date('2026-12-03T00:00:00.000Z') },
      ],
      pendaftaran_toefl: {
        pengguna: { nama_lengkap: 'Ayu Peserta', nim: '2311523001' },
        sesi_toefl: { nama_sesi: 'TOEFL Desember' },
      },
    },
    {
      id_tagihan: 2,
      kode_tagihan: 'INV-TRJ-2',
      jenis_layanan: 'penerjemahan',
      total_tagihan: 75000,
      status: 'dibatalkan',
      pembayaran: [],
      pesanan_terjemahan: {
        pemohon: { nama_lengkap: 'Budi Peserta', nim: null, email: 'budi@example.test' },
        tarif_penerjemahan: { jenis_dokumen: 'Ijazah', bahasa_asal: 'Indonesia', bahasa_tujuan: 'Inggris' },
      },
    },
  ]);
  const res = createResponse();

  await getLaporanKeuangan({
    query: {
      tanggal_mulai: '2026-12-01',
      tanggal_selesai: '2026-12-31',
      jenis_layanan: 'toefl',
      status: 'lunas',
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ringkasan.total_semua_tagihan, 2);
  assert.equal(res.body.ringkasan.total_tagihan_aktif, 1);
  assert.equal(res.body.ringkasan.total_pendapatan_masuk, 30000);
  assert.equal(res.body.ringkasan.total_piutang, 70000);
  assert.equal(res.body.ringkasan.jumlah_batal_kedaluwarsa, 1);
  assert.equal(res.body.data[0].deskripsi, 'TOEFL Desember');
  assert.equal(res.body.data[0].terbayar, 30000);
  assert.equal(res.body.data[1].identitas_peserta, 'budi@example.test');
  assert.equal(res.body.data[1].sisa_tagihan, 0);
  assert.equal(res.body.per_layanan.find((item) => item.jenis_layanan === 'toefl').piutang, 70000);
});

test('accepting a pending TOEFL payment verifies registration and closes the invoice atomically', async () => {
  const calls = [];
  let paymentStatus = 'terverifikasi';
  let invoiceStatus = 'lunas';
  const payment = () => ({
    id_pembayaran: 70,
    id_cicilan: null,
    status: paymentStatus,
    nominal: '75000',
    bukti_path: 'uploads/bukti-toefl.pdf',
    tanggal_unggah: new Date('2026-12-01T00:00:00.000Z'),
    tanggal_verifikasi: new Date('2026-12-02T00:00:00.000Z'),
    catatan: null,
    cicilan: null,
    tagihan: {
      id_tagihan: 80,
      kode_tagihan: 'INV-TOEFL-80',
      jenis_layanan: 'toefl',
      total_tagihan: '75000',
      status: invoiceStatus,
      batas_bayar: null,
      skema_angsuran: [],
      pendaftaran_pelatihan: null,
      pendaftaran_toefl: {
        id_pendaftaran: 90,
        status: 'menunggu_pembayaran',
        pengguna: {
          id_pengguna: 17,
          nama_lengkap: 'Ayu Peserta',
          email: 'ayu@example.test',
          nim: '2311523001',
          no_hp: '08123456789',
        },
        sesi_toefl: { id_sesi: 22, nama_sesi: 'TOEFL Desember' },
      },
      pesanan_terjemahan: null,
    },
  });
  const tx = {
    pembayaran: {
      updateMany: async ({ data }) => {
        calls.push(['payment', data]);
        paymentStatus = data.status;
        return { count: 1 };
      },
      findUnique: async () => payment(),
    },
    pendaftaran_toefl: {
      update: async (args) => calls.push(['registration', args]),
    },
    tagihan: {
      update: async ({ data }) => {
        calls.push(['invoice', data]);
        invoiceStatus = data.status;
      },
    },
    notifikasi: {
      create: async ({ data }) => calls.push(['notification', data]),
    },
    audit_log: {
      create: async ({ data }) => calls.push(['audit', data]),
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await verifikasiPembayaran({
    params: { id: '70' },
    body: { keputusan: 'terima' },
    user: { id: 3, email: 'staff@example.test', role: 'staf_upt' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'terverifikasi');
  assert.equal(res.body.data.tagihan.status, 'lunas');
  assert.equal(res.body.data.layanan.nama, 'TOEFL Desember');
  assert.deepEqual(calls.find(([type]) => type === 'payment')[1], {
    status: 'terverifikasi',
    tanggal_verifikasi: calls.find(([type]) => type === 'payment')[1].tanggal_verifikasi,
    catatan: null,
  });
  assert.deepEqual(calls.find(([type]) => type === 'invoice')[1], { status: 'lunas' });
  assert.deepEqual(calls.find(([type]) => type === 'registration')[1].data, { status: 'terverifikasi' });
  assert.equal(calls.find(([type]) => type === 'notification')[1].id_pengguna, 17);
  assert.equal(calls.find(([type]) => type === 'audit')[1].aksi, 'verifikasi_pembayaran');
});

test('TOEFL score listing enforces staff roles and aggregates only verified attendee records', async () => {
  let query;
  let queries = 0;
  replaceMethod(prisma.sesi_toefl, 'findMany', async (args) => {
    queries += 1;
    query = args;
    return [{
      id_sesi: 22,
      nama_sesi: 'TOEFL Desember',
      status: 'selesai',
      status_presensi: 'ditutup',
      pendaftaran_toefl: [
        { id_pendaftaran: 1, status_kehadiran: 'hadir', skor_toefl: 500, id_sertifikat: null },
        { id_pendaftaran: 2, status_kehadiran: 'hadir', skor_toefl: null, id_sertifikat: 5 },
        { id_pendaftaran: 3, status_kehadiran: 'izin', skor_toefl: null, id_sertifikat: null },
      ],
    }];
  });

  const denied = createResponse();
  await listSesiNilaiToefl({ user: { role: 'peserta' }, query: {} }, denied);
  assert.equal(denied.statusCode, 403);
  assert.equal(queries, 0);

  const res = createResponse();
  await listSesiNilaiToefl({
    user: { role: 'pengajar' },
    query: { status: 'selesai', q: ' Desember ' },
  }, res);

  assert.deepEqual(query.where, {
    status: 'selesai',
    nama_sesi: { contains: 'Desember', mode: 'insensitive' },
  });
  assert.deepEqual(res.body.data[0], {
    id_sesi: 22,
    nama_sesi: 'TOEFL Desember',
    tanggal: undefined,
    jam_mulai: undefined,
    jam_selesai: undefined,
    ruang: undefined,
    status: 'selesai',
    status_presensi: 'ditutup',
    total_peserta: 3,
    total_hadir: 2,
    sudah_dinilai: 1,
    belum_dinilai: 1,
    sertifikat_terbit: 1,
    rerata_total: 500,
  });
  assert.equal(res.body.ringkasan.belum_dinilai, 1);
});

test('TOEFL score details map attendee eligibility and summarize only attended participants', async () => {
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 22,
    nama_sesi: 'TOEFL Desember',
    status: 'selesai',
  }));
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    {
      id_pendaftaran: 1,
      id_pengguna: 101,
      status_kehadiran: 'hadir',
      raw_listening: 40,
      raw_structure: 30,
      raw_reading: 35,
      nilai_listening: 48,
      nilai_structure: 45,
      nilai_reading: 47,
      skor_toefl: 467,
      id_sertifikat: null,
      pengguna: { nama_lengkap: 'Peserta Hadir' },
      sertifikat: null,
    },
    {
      id_pendaftaran: 2,
      id_pengguna: 102,
      status_kehadiran: 'alpha',
      skor_toefl: null,
      id_sertifikat: null,
      pengguna: { nama_lengkap: 'Peserta Alpha' },
      sertifikat: null,
    },
    {
      id_pendaftaran: 3,
      id_pengguna: 103,
      status_kehadiran: 'hadir',
      skor_toefl: 500,
      id_sertifikat: 9,
      pengguna: { nama_lengkap: 'Peserta Bersertifikat' },
      sertifikat: { no_sertifikat: 'TOEFL-9', status: 'aktif' },
    },
  ]);
  const res = createResponse();

  await getNilaiSesiToefl({ user: { role: 'staf_upt' }, params: { id: '22' } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.peserta[0].bisa_dinilai, true);
  assert.equal(res.body.data.peserta[1].alasan_terkunci, 'Hanya peserta berstatus hadir yang dapat dinilai');
  assert.equal(res.body.data.peserta[2].alasan_terkunci, 'Sertifikat sudah diterbitkan, nilai terkunci');
  assert.deepEqual(res.body.data.ringkasan, {
    total_peserta: 3,
    total_hadir: 2,
    tidak_hadir_atau_belum: 1,
    sudah_dinilai: 2,
    belum_dinilai: 0,
    sertifikat_terbit: 1,
    rerata_total: 483.5,
    rerata_listening: 48,
    rerata_structure: 45,
    rerata_reading: 47,
    nilai_tertinggi: 500,
    nilai_terendah: 467,
  });
});

test('TOEFL score write endpoints reject invalid session and duplicate participant identifiers without database work', async () => {
  const detail = createResponse();
  await getNilaiSesiToefl({ user: { role: 'staf_upt' }, params: { id: 'abc' } }, detail);
  assert.equal(detail.statusCode, 400);

  const emptyList = createResponse();
  await simpanNilaiSesiToefl({
    user: { role: 'staf_upt' },
    params: { id: '22' },
    body: { nilai: [] },
  }, emptyList);
  assert.equal(emptyList.statusCode, 400);
  assert.match(emptyList.body.message, /Daftar nilai peserta wajib diisi/i);

  const duplicateIds = createResponse();
  await simpanNilaiSesiToefl({
    user: { role: 'staf_upt' },
    params: { id: '22' },
    body: { nilai: [{ id_pendaftaran: 9 }, { id_pendaftaran: 9 }] },
  }, duplicateIds);
  assert.equal(duplicateIds.statusCode, 400);
  assert.match(duplicateIds.body.message, /Duplikasi ID pendaftaran 9/i);
});

test('TOEFL score submission converts complete raw scores and persists the official final score', async () => {
  const saved = [];
  const eligibleParticipant = {
    id_pendaftaran: 91,
    id_pengguna: 101,
    status: 'terverifikasi',
    status_kehadiran: 'hadir',
    raw_listening: null,
    raw_structure: null,
    raw_reading: null,
    nilai_listening: null,
    nilai_structure: null,
    nilai_reading: null,
    skor_toefl: null,
    id_sertifikat: null,
    pengguna: { nama_lengkap: 'Peserta Uji' },
  };
  const tx = {
    sesi_toefl: {
      findUnique: async () => ({
        id_sesi: 22,
        nama_sesi: 'TOEFL Desember',
        status: 'selesai',
      }),
    },
    pendaftaran_toefl: {
      findMany: async () => [eligibleParticipant],
      update: async ({ data }) => saved.push(data),
    },
    audit_log: {
      create: async () => ({}),
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 22,
    nama_sesi: 'TOEFL Desember',
    status: 'selesai',
  }));
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [{
    ...eligibleParticipant,
    raw_listening: 50,
    raw_structure: 40,
    raw_reading: 50,
    nilai_listening: 68,
    nilai_structure: 68,
    nilai_reading: 67,
    skor_toefl: 677,
  }]);
  const res = createResponse();

  await simpanNilaiSesiToefl({
    user: { id: 2, email: 'staff@example.test', role: 'staf_upt' },
    params: { id: '22' },
    ip: '127.0.0.1',
    body: {
      nilai: [{
        id_pendaftaran: 91,
        raw_listening: 50,
        raw_structure: 40,
        raw_reading: 50,
      }],
    },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(saved[0], {
    raw_listening: 50,
    raw_structure: 40,
    raw_reading: 50,
    nilai_listening: 68,
    nilai_structure: 68,
    nilai_reading: 67,
    skor_toefl: 677,
  });
  assert.equal(res.body.data.peserta[0].skor_toefl, 677);
});
