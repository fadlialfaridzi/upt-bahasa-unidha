import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  ajukanTerjemahan,
  getDaftarTarifTerjemahan,
} from '../src/controllers/terjemahan.controller.js';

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

const completeUser = {
  nama_lengkap: 'Peserta Uji',
  nik: '1234567890123456',
  tempat_lahir: 'Padang',
  tanggal_lahir: new Date('1995-01-01T00:00:00.000Z'),
  jenis_kelamin: 'L',
  no_hp: '08123456789',
  nim: '2311523001',
  program_studi: 'Sastra Inggris',
  tipe_pengguna: 'mahasiswa',
  foto_profil: 'uploads/foto-peserta.jpg',
};

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

test('translation tariffs expose active price and deadline metadata', async () => {
  replaceMethod(prisma.tarif_penerjemahan, 'findMany', async () => [{
    id_tarif: 4,
    jenis_dokumen: 'Ijazah',
    bahasa_asal: 'Indonesia',
    bahasa_tujuan: 'Inggris',
    tarif_per_halaman: '25000',
    estimasi_hari_per_halaman: '1',
  }]);
  const res = createResponse();

  await getDaftarTarifTerjemahan({}, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data[0].tarif_per_halaman, 25000);
  assert.equal(res.body.data[0].estimasi_hari_per_halaman, 1);
  assert.ok(Array.isArray(res.body.data[0].tier_durasi));
});

test('translation application requires a complete profile and an uploaded document', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => null);
  const incompleteProfile = createResponse();
  await ajukanTerjemahan({ user: { id: 8 }, body: {} }, incompleteProfile);
  assert.equal(incompleteProfile.statusCode, 400);
  assert.match(incompleteProfile.body.message, /Lengkapi Info Akun/);

  replaceMethod(prisma.pengguna, 'findUnique', async () => completeUser);
  const missingFile = createResponse();
  await ajukanTerjemahan({ user: { id: 8 }, body: {} }, missingFile);
  assert.equal(missingFile.statusCode, 400);
  assert.equal(missingFile.body.message, 'Dokumen yang akan diterjemahkan wajib diunggah');
});

test('translation application rejects invalid page counts before querying tariffs', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => completeUser);
  const res = createResponse();

  await ajukanTerjemahan({
    user: { id: 8 },
    body: { jumlah_halaman: '1.5' },
    file: { path: 'uploads/no-such-test-upload.pdf' },
  }, res);

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.message, 'Jumlah halaman harus berupa bilangan bulat antara 1 hingga 500');
});
