import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { terbitkanSertifikatToefl } from '../src/controllers/sertifikat-admin.controller.js';

const restorers = [];

const createResponse = () => ({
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
});

const replaceMethod = (target, key, implementation) => {
  const original = target[key];
  target[key] = implementation;
  restorers.push(() => {
    target[key] = original;
  });
};

const eligibleParticipant = {
  id_pendaftaran: 50,
  id_pengguna: 17,
  status: 'terverifikasi',
  status_kehadiran: 'hadir',
  waktu_presensi: new Date('2027-01-15T03:00:00.000Z'),
  raw_listening: 50,
  raw_structure: 40,
  raw_reading: 50,
  nilai_listening: 68,
  nilai_structure: 68,
  nilai_reading: 67,
  skor_toefl: 677,
  id_sertifikat: null,
  pengguna: {
    id_pengguna: 17,
    nama_lengkap: 'Peserta Uji',
    nim: '2311523001',
    email: 'peserta@example.test',
    program_studi: 'Sastra Inggris',
    foto_profil: 'uploads/foto.jpg',
  },
  sertifikat: null,
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

test('certificate issuance requires a completed session, attendance, and all score fields', async () => {
  const tx = {
    sesi_toefl: {
      findUnique: async () => ({
        id_sesi: 22,
        nama_sesi: 'TOEFL Desember',
        status: 'selesai',
      }),
    },
    pendaftaran_toefl: {
      findMany: async () => [{
        ...eligibleParticipant,
        status_kehadiran: 'alpha',
        nilai_reading: null,
        skor_toefl: null,
      }],
    },
    sertifikat: {
      findMany: async () => [],
      create: async () => {
        throw new Error('ineligible participants must not receive certificates');
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await terbitkanSertifikatToefl({
    user: { id: 2, email: 'admin@example.test', role: 'staf_upt' },
    params: { id: '22' },
    body: { id_pendaftaran: 50 },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /belum memenuhi syarat/);
});

test('eligible attendee receives a certificate without changing TOEFL scores', async () => {
  let createdCertificate;
  let registrationLink;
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
      updateMany: async ({ data }) => {
        registrationLink = data;
        return { count: 1 };
      },
    },
    sertifikat: {
      findMany: async () => [],
      create: async ({ data }) => {
        createdCertificate = data;
        return {
          id_sertifikat: 81,
          no_sertifikat: data.no_sertifikat,
          kode_verifikasi: data.kode_verifikasi,
          hasil_ringkas: data.hasil_ringkas,
          tanggal_terbit: data.tanggal_terbit,
          berlaku_sampai: data.berlaku_sampai,
          status: data.status,
        };
      },
    },
    audit_log: { create: async () => ({}) },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({
    id_sesi: 22,
    nama_sesi: 'TOEFL Desember',
    tanggal: new Date('2027-01-15T00:00:00.000Z'),
    jam_mulai: new Date('1970-01-01T08:00:00.000Z'),
    jam_selesai: new Date('1970-01-01T11:00:00.000Z'),
    ruang: 'Aula',
    status: 'selesai',
  }));
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [{
    ...eligibleParticipant,
    id_sertifikat: 81,
    sertifikat: {
      id_sertifikat: 81,
      no_sertifikat: createdCertificate.no_sertifikat,
      kode_verifikasi: createdCertificate.kode_verifikasi,
      hasil_ringkas: createdCertificate.hasil_ringkas,
      tanggal_terbit: createdCertificate.tanggal_terbit,
      berlaku_sampai: createdCertificate.berlaku_sampai,
      status: 'aktif',
    },
  }]);
  const res = createResponse();

  await terbitkanSertifikatToefl({
    user: { id: 2, email: 'admin@example.test', role: 'super_admin' },
    params: { id: '22' },
    body: { pendaftaran_ids: [50] },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.diterbitkan[0].id_sertifikat, 81);
  assert.equal(createdCertificate.hasil_ringkas, 'Skor TOEFL: 677');
  assert.match(createdCertificate.no_sertifikat, /^\d{3}\/SPTFT\/MB\/UPT-BAHASA\/UNIDHA\//);
  assert.equal(registrationLink.id_sertifikat, 81);
  assert.deepEqual(Object.keys(registrationLink), ['id_sertifikat']);
  assert.equal(res.body.data.peserta[0].skor_toefl, 677);
});

test('certificate issuance rejects duplicate participant identifiers before opening a transaction', async () => {
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await terbitkanSertifikatToefl({
    user: { id: 2, role: 'staf_upt' },
    params: { id: '22' },
    body: { pendaftaran_ids: [50, '50'] },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /Duplikasi ID pendaftaran/);
  assert.equal(transaction.mock.callCount(), 0);
});
