import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  daftarTes,
  createSesi,
  getAllJadwal,
  getJadwalById,
  getMyPendaftaran,
  ajukanPindahJadwalToefl,
  putusanPengajuanPindahJadwalToefl,
  updateSesi,
} from '../src/controllers/toefl.controller.js';

const restorers = [];

const createResponse = () => ({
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
});

const replaceMethod = (target, key, implementation) => {
  const original = target[key];
  target[key] = implementation;
  restorers.push(() => {
    target[key] = original;
  });
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

test('public TOEFL schedule list excludes full sessions and normalizes session fields', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async (args) => {
    if (args.where.status === 'dijadwalkan') return [];
    return [
      {
        id_sesi: 4,
        nama_sesi: 'TOEFL Mei',
        tanggal: new Date('2027-05-10T00:00:00.000Z'),
        jam_mulai: '08:00',
        jam_selesai: '11:00',
        ruang: 'Aula',
        batas_pendaftaran: null,
        kuota_maks: 20,
        _count: { pendaftaran_toefl: 12 },
      },
      {
        id_sesi: 5,
        nama_sesi: 'TOEFL Penuh',
        kuota_maks: 10,
        _count: { pendaftaran_toefl: 10 },
      },
    ];
  });
  const res = createResponse();

  await getAllJadwal({}, res);

  assert.deepEqual(res.body.data, [{
    id: 4,
    nama_sesi: 'TOEFL Mei',
    tanggal: new Date('2027-05-10T00:00:00.000Z'),
    waktu: '08:00',
    waktu_selesai: '11:00',
    lokasi: 'Aula',
    batas_pendaftaran: null,
    kuota: 20,
    kuotaTerisi: 12,
  }]);
});

test('TOEFL schedule detail rejects invalid ids and returns not-found for missing sessions', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  const invalid = createResponse();
  await getJadwalById({ params: { id: 'abc' } }, invalid);
  assert.equal(invalid.statusCode, 400);

  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);
  const missing = createResponse();
  await getJadwalById({ params: { id: '25' } }, missing);
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.body.message, 'Jadwal tidak ditemukan');
});

test('TOEFL registration rejects invalid session ids and missing sessions before profile or payment writes', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  const invalid = createResponse();
  await daftarTes({ user: { id: 8 }, body: { id_sesi: '0' } }, invalid);
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.body.message, 'Sesi TOEFL wajib dipilih');

  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);
  const missing = createResponse();
  await daftarTes({ user: { id: 8 }, body: { id_sesi: 44 } }, missing);
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.body.message, 'Sesi TOEFL tidak ditemukan');
});

test('TOEFL registration creates an invoice and pending registration atomically for a complete participant', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 22,
    nama_sesi: 'TOEFL Desember',
    status: 'terbuka',
    kuota_maks: 20,
    batas_pendaftaran: null,
  }));
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 17,
    nama_lengkap: 'Peserta Uji',
    email: 'peserta@example.test',
    tipe_pengguna: 'mahasiswa',
    foto_profil: 'uploads/foto.jpg',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('1995-01-01T00:00:00.000Z'),
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2311523001',
    program_studi: 'Sastra Inggris',
  }));
  const calls = [];
  const tx = {
    $queryRaw: async () => [],
    pendaftaran_toefl: {
      findFirst: async () => null,
      count: async () => 3,
      create: async ({ data }) => ({
        id_pendaftaran: 50,
        id_sertifikat: null,
        status: data.status,
        status_kehadiran: null,
        tanggal_daftar: new Date('2026-12-09T00:00:00.000Z'),
        pengguna: { id_pengguna: 17, nama_lengkap: 'Peserta Uji', password_hash: 'secret' },
        sesi_toefl: { id_sesi: 22, nama_sesi: 'TOEFL Desember', token_qr: 'private-token' },
        tagihan: {
          id_tagihan: 80,
          kode_tagihan: 'INV-TFL-20261209-0001',
          total_tagihan: 50000,
          status: 'menunggu_pembayaran',
          pembayaran: [],
        },
      }),
    },
    pengguna: {
      update: async ({ data }) => calls.push(['profile-update', data]),
    },
    parameter_sistem: {
      findMany: async () => [{ kunci: 'tarif_toefl_civitas', nilai: '50000' }],
    },
    tagihan: {
      count: async () => 0,
      findUnique: async () => null,
      create: async ({ data }) => {
        calls.push(['invoice', data]);
        return { id_tagihan: 80, kode_tagihan: data.kode_tagihan };
      },
    },
    audit_log: { create: async ({ data }) => calls.push(['audit', data]) },
    notifikasi: { create: async ({ data }) => calls.push(['notification', data]) },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await daftarTes({
    user: { id: 17, email: 'peserta@example.test' },
    ip: '127.0.0.1',
    body: {
      id_sesi: 22,
      data_peserta: {
        nama_lengkap: 'Peserta Uji',
        nik: '1234567890123456',
        tempat_lahir: 'Padang',
        tanggal_lahir: '1995-01-01',
        jenis_kelamin: 'L',
        no_hp: '08123456789',
        nim: '2311523001',
        program_studi: 'Sastra Inggris',
      },
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.status, 'menunggu_pembayaran');
  assert.equal(res.body.data.tagihan.total_tagihan, 50000);
  assert.equal(res.body.data.pengguna.password_hash, undefined);
  assert.equal(res.body.data.sesi_toefl, undefined);
  assert.equal(calls.find(([kind]) => kind === 'profile-update')[1].nama_lengkap, 'Peserta Uji');
  assert.equal(calls.find(([kind]) => kind === 'audit')[1].aksi, 'daftar_toefl');
});

test('TOEFL registration rejects an existing registration in the selected session', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 22,
    status: 'terbuka',
    kuota_maks: 20,
  }));
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 17,
    nama_lengkap: 'Peserta Uji',
    email: 'peserta@example.test',
    tipe_pengguna: 'mahasiswa',
    foto_profil: 'uploads/foto.jpg',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('1995-01-01T00:00:00.000Z'),
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2311523001',
    program_studi: 'Sastra Inggris',
  }));
  const existing = {
    id_pendaftaran: 50,
    id_sertifikat: null,
    status: 'menunggu_pembayaran',
    status_kehadiran: null,
    tanggal_daftar: new Date('2026-12-01T00:00:00.000Z'),
    pengguna: { id_pengguna: 17, nama_lengkap: 'Peserta Uji', password_hash: 'secret' },
    sesi_toefl: { id_sesi: 22, nama_sesi: 'TOEFL Desember', token_qr: 'private-token' },
    tagihan: {
      id_tagihan: 80,
      kode_tagihan: 'INV-TFL-0080',
      total_tagihan: 50000,
      status: 'menunggu_pembayaran',
      pembayaran: [],
    },
  };
  const tx = {
    $queryRaw: async () => [],
    pendaftaran_toefl: {
      findFirst: async () => existing,
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await daftarTes({
    user: { id: 17 },
    body: { id_sesi: 22 },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'TOEFL_ALREADY_REGISTERED');
  assert.equal(res.body.data.id_pendaftaran, 50);
});

test('TOEFL registration rejects a full session without creating an invoice', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 22,
    status: 'terbuka',
    kuota_maks: 20,
  }));
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 17,
    nama_lengkap: 'Peserta Uji',
    email: 'peserta@example.test',
    tipe_pengguna: 'mahasiswa',
    foto_profil: 'uploads/foto.jpg',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: new Date('1995-01-01T00:00:00.000Z'),
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2311523001',
    program_studi: 'Sastra Inggris',
  }));
  let invoiceCreated = false;
  const tx = {
    $queryRaw: async () => [],
    pendaftaran_toefl: {
      findFirst: async () => null,
      count: async () => 20,
    },
    tagihan: {
      create: async () => {
        invoiceCreated = true;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await daftarTes({
    user: { id: 17 },
    body: { id_sesi: 22 },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Kuota sesi sudah penuh');
  assert.equal(invoiceCreated, false);
});

test('participant TOEFL registration response serializes scores and omits credentials and QR tokens', async () => {
  replaceMethod(prisma.sesi_toefl, 'findMany', async () => []);
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async (args) => {
    assert.deepEqual(args.where, { id_pengguna: 17 });
    return [{
      id_pendaftaran: 50,
      id_sertifikat: null,
      status: 'terverifikasi',
      status_kehadiran: 'hadir',
      raw_listening: '40',
      raw_structure: null,
      raw_reading: '35',
      nilai_listening: '48',
      nilai_structure: null,
      nilai_reading: '47',
      skor_toefl: '467',
      status_kelulusan: null,
      pengguna: {
        id_pengguna: 17,
        nama_lengkap: 'Peserta Uji',
        password_hash: 'must-not-leak',
      },
      sesi_toefl: {
        id_sesi: 22,
        nama_sesi: 'TOEFL Desember',
        token_qr: 'private-qr-token',
      },
      tagihan: {
        id_tagihan: 80,
        kode_tagihan: 'INV-TFL-0080',
        total_tagihan: '75000',
        status: 'lunas',
        pembayaran: [{
          id_pembayaran: 70,
          status: 'terverifikasi',
          nominal: '75000',
          bukti_path: 'uploads/proof.pdf',
        }],
      },
    }];
  });
  const res = createResponse();

  await getMyPendaftaran({ user: { id: 17 } }, res);

  const registration = res.body.data[0];
  assert.equal(registration.raw_listening, 40);
  assert.equal(registration.nilai_reading, 47);
  assert.equal(registration.tagihan.total_tagihan, 75000);
  assert.equal(registration.pengguna.password_hash, undefined);
  assert.equal(registration.sesi.token_qr, undefined);
  assert.equal(registration.tagihan.pembayaran[0], undefined);
  assert.equal(registration.tagihan.pembayaran.status, 'terverifikasi');
});

test('TOEFL session create and update reject invalid inputs before opening a transaction', async () => {
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => []);
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });

  const invalidCreate = createResponse();
  await createSesi({ body: { nama_sesi: 'AB' } }, invalidCreate);
  assert.equal(invalidCreate.statusCode, 400);
  assert.match(invalidCreate.body.message, /Nama sesi harus 3-100 karakter/);

  const invalidUpdateId = createResponse();
  await updateSesi({ params: { id: 'invalid' }, body: { nama_sesi: 'Nama sesi valid' } }, invalidUpdateId);
  assert.equal(invalidUpdateId.statusCode, 400);
  assert.equal(invalidUpdateId.body.message, 'ID sesi tidak valid');

  const invalidUpdateTime = createResponse();
  await updateSesi({ params: { id: '3' }, body: { jam_mulai: '8:00' } }, invalidUpdateTime);
  assert.equal(invalidUpdateTime.statusCode, 400);
  assert.match(invalidUpdateTime.body.message, /HH:MM/);
  assert.equal(transaction.mock.callCount(), 0);
});

test('schedule-change decision validates ids, decisions, and rejection reasons before a transaction', async () => {
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const invalidId = createResponse();
  await putusanPengajuanPindahJadwalToefl({
    params: { id: 'invalid' },
    body: { keputusan: 'ditolak', catatan_putusan: 'Alasan penolakan' },
  }, invalidId);
  assert.equal(invalidId.statusCode, 400);

  const invalidDecision = createResponse();
  await putusanPengajuanPindahJadwalToefl({
    params: { id: '8' },
    body: { keputusan: 'pending' },
  }, invalidDecision);
  assert.equal(invalidDecision.statusCode, 400);

  const shortReason = createResponse();
  await putusanPengajuanPindahJadwalToefl({
    params: { id: '8' },
    body: { keputusan: 'ditolak', catatan_putusan: 'No' },
  }, shortReason);
  assert.equal(shortReason.statusCode, 400);
  assert.equal(transaction.mock.callCount(), 0);
});

test('admin can reject a schedule-change request and notify and audit the participant', async () => {
  const updates = [];
  let notification;
  let auditEvent;
  const tx = {
    $queryRaw: async () => [],
    pengajuan_pindah_jadwal_toefl: {
      findUnique: async () => ({
        id_pendaftaran: 50,
        id_sesi_asal: 22,
        id_sesi_tujuan: 24,
        status: 'diajukan',
        pendaftaran: {
          id_pendaftaran: 50,
          status: 'terverifikasi',
          pengguna: { id_pengguna: 17, nama_lengkap: 'Peserta Uji' },
        },
        sesi_asal: { id_sesi: 22, nama_sesi: 'Sesi Asal' },
        sesi_tujuan: { id_sesi: 24, nama_sesi: 'Sesi Tujuan' },
      }),
      update: async ({ data }) => {
        updates.push(data);
        return {
          id_pengajuan: 8,
          id_pendaftaran: 50,
          id_sesi_asal: 22,
          id_sesi_tujuan: 24,
          status: data.status,
          alasan: 'Ada keperluan keluarga mendadak',
          catatan_putusan: data.catatan_putusan,
          tanggal_ajuan: new Date('2026-12-01T00:00:00.000Z'),
          tanggal_putusan: data.tanggal_putusan,
          sesi_asal: { id_sesi: 22, nama_sesi: 'Sesi Asal' },
          sesi_tujuan: { id_sesi: 24, nama_sesi: 'Sesi Tujuan' },
          pendaftaran: {
            status: 'terverifikasi',
            pengguna: { id_pengguna: 17, nama_lengkap: 'Peserta Uji' },
          },
          penyetuju: { id_pengguna: 2, nama_lengkap: 'Admin Uji' },
          id_penyetuju: 2,
        };
      },
    },
    notifikasi: {
      create: async ({ data }) => {
        notification = data;
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await putusanPengajuanPindahJadwalToefl({
    params: { id: '8' },
    body: { keputusan: 'ditolak', catatan_putusan: 'Jadwal tidak dapat dipindah' },
    user: { id: 2, email: 'admin@example.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'ditolak');
  assert.equal(updates[0].id_penyetuju, 2);
  assert.equal(notification.id_pengguna, 17);
  assert.equal(notification.judul, 'Pindah jadwal TOEFL ditolak');
  assert.equal(auditEvent.aksi, 'tolak_pindah_jadwal_toefl');
  assert.equal(JSON.parse(auditEvent.detail).pendaftaran_dipindahkan, false);
});

test('participant cannot submit a second schedule-change request while one is pending', async () => {
  const tx = {
    $queryRaw: async () => [],
    pendaftaran_toefl: {
      findFirst: async () => ({
        id_pendaftaran: 50,
        id_pengguna: 17,
        id_sesi: 22,
        status: 'terverifikasi',
        sesi_toefl: {
          id_sesi: 22,
          nama_sesi: 'TOEFL Januari',
          status: 'terbuka',
          tanggal: new Date('2027-01-15T00:00:00.000Z'),
        },
      }),
    },
    pengajuan_pindah_jadwal_toefl: {
      findFirst: async () => ({ id_pengajuan: 8 }),
      create: async () => {
        throw new Error('request should not be created');
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await ajukanPindahJadwalToefl({
    params: { id: '50' },
    body: { id_sesi_tujuan: 24, alasan: 'Ada keperluan keluarga mendadak' },
    user: { id: 17 },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /menunggu keputusan/);
});

test('admin approval moves a verified registration to an available session atomically', async () => {
  let registrationUpdate;
  let notification;
  let auditEvent;
  let requestUpdate;
  const sourceSession = {
    id_sesi: 22,
    status: 'terbuka',
    tanggal: new Date('2027-01-15T00:00:00.000Z'),
    jam_mulai: new Date('1970-01-01T10:00:00.000Z'),
  };
  const targetSession = {
    id_sesi: 24,
    nama_sesi: 'TOEFL Februari',
    status: 'terbuka',
    tanggal: new Date('2027-02-15T00:00:00.000Z'),
    jam_mulai: new Date('1970-01-01T10:00:00.000Z'),
    kuota_maks: 20,
  };
  const metadata = { id_pendaftaran: 50, id_sesi_asal: 22, id_sesi_tujuan: 24 };
  const request = {
    id_pengajuan: 8,
    id_pendaftaran: 50,
    id_sesi_asal: 22,
    id_sesi_tujuan: 24,
    status: 'diajukan',
    alasan: 'Ada keperluan keluarga mendadak',
    pendaftaran: {
      id_pendaftaran: 50,
      id_pengguna: 17,
      id_sesi: 22,
      status: 'terverifikasi',
      pengguna: { id_pengguna: 17, nama_lengkap: 'Peserta Uji' },
    },
    sesi_asal: { id_sesi: 22, nama_sesi: 'TOEFL Januari' },
    sesi_tujuan: { id_sesi: 24, nama_sesi: 'TOEFL Februari' },
  };
  let requestLookups = 0;
  const tx = {
    $queryRaw: async () => [],
    pengajuan_pindah_jadwal_toefl: {
      findUnique: async () => {
        requestLookups += 1;
        return requestLookups === 1 ? metadata : request;
      },
      update: async ({ data }) => {
        requestUpdate = data;
        return {
          ...request,
          status: data.status,
          catatan_putusan: data.catatan_putusan,
          tanggal_ajuan: new Date('2026-12-01T00:00:00.000Z'),
          tanggal_putusan: data.tanggal_putusan,
          id_penyetuju: data.id_penyetuju,
          penyetuju: { id_pengguna: 2, nama_lengkap: 'Admin Uji' },
        };
      },
    },
    sesi_toefl: {
      findUnique: async ({ where }) => (where.id_sesi === 22 ? sourceSession : targetSession),
    },
    pendaftaran_toefl: {
      findFirst: async () => null,
      count: async () => 3,
      update: async ({ data }) => {
        registrationUpdate = data;
      },
    },
    notifikasi: {
      create: async ({ data }) => {
        notification = data;
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await putusanPengajuanPindahJadwalToefl({
    params: { id: '8' },
    body: { keputusan: 'disetujui', catatan_putusan: 'Jadwal tersedia' },
    user: { id: 2, email: 'admin@example.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(registrationUpdate.id_sesi, 24);
  assert.equal(requestUpdate.status, 'disetujui');
  assert.equal(notification.id_pengguna, 17);
  assert.equal(notification.judul, 'Pindah jadwal TOEFL disetujui');
  assert.equal(auditEvent.aksi, 'setujui_pindah_jadwal_toefl');
  assert.equal(JSON.parse(auditEvent.detail).pendaftaran_dipindahkan, true);
});
