import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { daftarPelatihan, uploadBuktiPembayaran } from '../src/controllers/pelatihan.controller.js';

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

const completeProfile = {
  nama_lengkap: 'Peserta Uji',
  nik: '1234567890123456',
  tempat_lahir: 'Padang',
  tanggal_lahir: '2000-01-01',
  jenis_kelamin: 'L',
  no_hp: '081234567890',
  nim: '2311523001',
  program_studi: 'Sastra Inggris',
  foto_profil: 'uploads/foto.jpg',
  tipe_pengguna: 'mahasiswa',
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

const stubOpenClass = (classData) => {
  replaceMethod(prisma.kelas_pelatihan, 'findMany', async () => []);
  replaceMethod(prisma.pengguna, 'findUnique', async () => completeProfile);
  replaceMethod(prisma.kelas_pelatihan, 'findUnique', async () => classData);
};

test('training enrollment rejects a full class before checking duplicate enrollment or creating invoices', async () => {
  stubOpenClass({
    id_kelas: 9,
    status: 'dibuka',
    kuota_maks: 10,
    tarif: 250000,
    _count: { pendaftaran_pelatihan: 10 },
    pertemuan_kelas: [],
  });
  let duplicateChecks = 0;
  replaceMethod(prisma.pendaftaran_pelatihan, 'findFirst', async () => {
    duplicateChecks += 1;
    return null;
  });
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await daftarPelatihan({
    user: { id: 17, email: 'peserta@example.test' },
    body: { id_kelas: 9 },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Kuota kelas pelatihan sudah penuh/);
  assert.equal(duplicateChecks, 0);
  assert.equal(transaction.mock.callCount(), 0);
});

test('training enrollment creates an installment plan and puts rounding remainder in the final installment', async () => {
  const firstMeeting = new Date('2027-01-15T00:00:00.000Z');
  const middleMeeting = new Date('2027-01-29T00:00:00.000Z');
  const finalMeeting = new Date('2027-02-12T00:00:00.000Z');
  stubOpenClass({
    id_kelas: 9,
    nama_kelas: 'TOEFL Intensif',
    status: 'dibuka',
    kuota_maks: 10,
    tarif: 100000,
    jumlah_pertemuan: 3,
    _count: { pendaftaran_pelatihan: 2 },
    pertemuan_kelas: [
      { pertemuan_ke: 1, tanggal: firstMeeting },
      { pertemuan_ke: 2, tanggal: middleMeeting },
      { pertemuan_ke: 3, tanggal: finalMeeting },
    ],
  });
  replaceMethod(prisma.pendaftaran_pelatihan, 'findFirst', async () => null);

  let invoice;
  let registration;
  const installments = [];
  let auditEvent;
  const tx = {
    tagihan: {
      create: async ({ data }) => {
        invoice = data;
        return { id_tagihan: 81, ...data };
      },
    },
    pendaftaran_pelatihan: {
      create: async ({ data }) => {
        registration = data;
        return { id_pendaftaran: 91, ...data };
      },
    },
    cicilan: {
      create: async ({ data }) => {
        installments.push(data);
        return { id_cicilan: installments.length, ...data };
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
        return data;
      },
    },
  };
  const transaction = mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await daftarPelatihan({
    user: { id: 17, email: 'peserta@example.test' },
    ip: '127.0.0.1',
    body: {
      id_kelas: '9',
      metode_pembayaran: 'cicilan',
      jumlah_cicilan: '3',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(transaction.mock.callCount(), 1);
  assert.equal(invoice.total_tagihan, 100000);
  assert.equal(invoice.batas_bayar.toISOString(), firstMeeting.toISOString());
  assert.equal(registration.id_tagihan, 81);
  assert.equal(installments.length, 3);
  assert.ok(installments.every(({ id_tagihan }) => id_tagihan === 81));
  assert.deepEqual(installments.map(({ nominal }) => nominal), [33333, 33333, 33334]);
  assert.deepEqual(installments.map(({ jatuh_tempo }) => jatuh_tempo), [
    firstMeeting,
    middleMeeting,
    finalMeeting,
  ]);
  assert.deepEqual(installments.map(({ status }) => status), [
    'menunggu_pembayaran',
    'belum_terbit',
    'belum_terbit',
  ]);
  assert.equal(auditEvent.aksi, 'daftar_pelatihan');
  assert.equal(res.body.data.pendaftaran.id_pendaftaran, 91);
});

test('training enrollment rejects an existing active enrollment without opening a transaction', async () => {
  stubOpenClass({
    id_kelas: 9,
    nama_kelas: 'TOEFL Intensif',
    status: 'dibuka',
    kuota_maks: 10,
    tarif: 250000,
    _count: { pendaftaran_pelatihan: 2 },
    pertemuan_kelas: [],
  });
  let lookupCount = 0;
  replaceMethod(prisma.pendaftaran_pelatihan, 'findFirst', async () => {
    lookupCount += 1;
    return lookupCount === 1 ? null : {
      kelas_pelatihan: { nama_kelas: 'Kelas Aktif', status: 'berjalan' },
    };
  });
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await daftarPelatihan({
    user: { id: 17, email: 'peserta@example.test' },
    body: { id_kelas: 9 },
  }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /Kelas Aktif/);
  assert.equal(transaction.mock.callCount(), 0);
});

test('upload bukti cicilan menolak id_cicilan yang bukan milik tagihan tersebut', async () => {
  let transaksiDipanggil = false;
  replaceMethod(prisma.tagihan, 'findFirst', async () => ({
    id_tagihan: 7,
    total_tagihan: '300000',
    cicilan: [{ id_cicilan: 11 }, { id_cicilan: 12 }],
  }));
  replaceMethod(prisma, '$transaction', async () => {
    transaksiDipanggil = true;
  });

  const res = createResponse();
  await uploadBuktiPembayaran({
    user: { id: 5 },
    file: { path: 'private_uploads/bukti.jpg' },
    body: { id_tagihan: '7', id_cicilan: '99' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Cicilan tidak termasuk/);
  assert.equal(transaksiDipanggil, false);
});

test('upload bukti cicilan menolak tagihan lunas yang tidak punya cicilan', async () => {
  replaceMethod(prisma.tagihan, 'findFirst', async () => ({
    id_tagihan: 8,
    total_tagihan: '300000',
    cicilan: [],
  }));

  const res = createResponse();
  await uploadBuktiPembayaran({
    user: { id: 5 },
    file: { path: 'private_uploads/bukti.jpg' },
    body: { id_tagihan: '8', id_cicilan: '11' },
  }, res);

  assert.equal(res.statusCode, 400);
});
