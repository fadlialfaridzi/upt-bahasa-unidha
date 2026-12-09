import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  ajukanTerjemahan,
  getDaftarTarifTerjemahan,
  uploadBuktiTerjemahan,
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
  mock.restoreAll();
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

test('translation application creates an order, initial status, audit record, and staff notifications atomically', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => completeUser);
  replaceMethod(prisma.tarif_penerjemahan, 'findFirst', async () => ({
    id_tarif: 4,
    jenis_dokumen: 'Ijazah',
    tarif_per_halaman: '25000',
  }));
  const calls = [];
  const tx = {
    pesanan_terjemahan: {
      create: async ({ data }) => {
        calls.push(['order', data]);
        return {
          id_pesanan: 99,
          jumlah_halaman: data.jumlah_halaman,
          estimasi_biaya: data.estimasi_biaya,
          estimasi_hari: data.estimasi_hari,
          status: data.status,
          tanggal_ajuan: new Date('2026-12-09T00:00:00.000Z'),
          tarif_penerjemahan: { jenis_dokumen: 'Ijazah', bahasa_asal: 'Indonesia', bahasa_tujuan: 'Inggris' },
          pemohon: { nama_lengkap: 'Peserta Uji' },
        };
      },
    },
    riwayat_status_terjemahan: {
      create: async ({ data }) => calls.push(['history', data]),
    },
    audit_log: {
      create: async ({ data }) => calls.push(['audit', data]),
    },
    pengguna: {
      findMany: async () => [{ id_pengguna: 2 }, { id_pengguna: 3 }],
    },
    notifikasi: {
      createMany: async ({ data }) => calls.push(['notifications', data]),
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await ajukanTerjemahan({
    user: { id: 8, email: 'peserta@example.test' },
    ip: '127.0.0.1',
    body: {
      id_tarif: '4',
      jumlah_halaman: '2',
      judul_dokumen: '  Ijazah  ',
      catatan: 'Terjemahkan untuk pendaftaran',
    },
    file: { path: 'uploads\\dokumen-sumber.pdf' },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.id_pesanan, 99);
  assert.equal(res.body.data.jumlah_halaman, 2);
  assert.equal(res.body.data.estimasi_biaya, 50000);
  assert.equal(calls.find(([kind]) => kind === 'order')[1].file_asli_path, 'uploads/dokumen-sumber.pdf');
  assert.equal(calls.find(([kind]) => kind === 'history')[1].keterangan, 'Dokumen: Ijazah | Catatan: Terjemahkan untuk pendaftaran');
  assert.equal(calls.find(([kind]) => kind === 'audit')[1].aksi, 'ajukan_terjemahan');
  assert.equal(calls.find(([kind]) => kind === 'notifications')[1].length, 2);
});

test('translation payment-proof upload creates a pending payment and advances order and invoice statuses', async () => {
  replaceMethod(prisma.pesanan_terjemahan, 'findFirst', async (args) => {
    assert.deepEqual(args.where, { id_pesanan: 99, id_pemohon: 8 });
    return {
      id_pesanan: 99,
      id_pemohon: 8,
      status: 'menunggu_pembayaran',
      pemohon: { nama_lengkap: 'Peserta Uji' },
      tagihan: {
        id_tagihan: 55,
        kode_tagihan: 'INV-TRJ-0055',
        total_tagihan: '50000',
        status: 'menunggu_pembayaran',
      },
    };
  });
  const calls = [];
  const tx = {
    pembayaran: {
      findFirst: async () => null,
      create: async ({ data }) => {
        calls.push(['payment', data]);
        return { id_pembayaran: 70, status: 'menunggu', nominal: data.nominal };
      },
    },
    tagihan: {
      update: async ({ data }) => calls.push(['invoice', data]),
    },
    pesanan_terjemahan: {
      updateMany: async ({ data }) => {
        calls.push(['order', data]);
        return { count: 1 };
      },
    },
    riwayat_status_terjemahan: {
      create: async ({ data }) => calls.push(['history', data]),
    },
    audit_log: {
      create: async ({ data }) => calls.push(['audit', data]),
    },
    notifikasi: {
      create: async ({ data }) => calls.push(['notification', data]),
      createMany: async ({ data }) => calls.push(['staff-notifications', data]),
    },
    pengguna: {
      findMany: async () => [{ id_pengguna: 3 }],
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await uploadBuktiTerjemahan({
    user: { id: 8, email: 'peserta@example.test' },
    params: { id: '99' },
    ip: '127.0.0.1',
    file: { path: 'uploads\\bukti-terjemahan.pdf' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.id_pembayaran, 70);
  assert.equal(res.body.data.nominal, 50000);
  assert.equal(calls.find(([kind]) => kind === 'payment')[1].bukti_path, 'uploads/bukti-terjemahan.pdf');
  assert.equal(calls.find(([kind]) => kind === 'invoice')[1].status, 'menunggu_verifikasi');
  assert.equal(calls.find(([kind]) => kind === 'order')[1].status, 'menunggu_verifikasi');
  assert.equal(calls.find(([kind]) => kind === 'history')[1].status, 'menunggu_verifikasi');
  assert.equal(calls.find(([kind]) => kind === 'staff-notifications')[1].length, 1);
});

test('translation payment-proof upload rejects missing files and malformed order ids before database access', async () => {
  const missingFile = createResponse();
  await uploadBuktiTerjemahan({ params: { id: '99' }, user: { id: 8 } }, missingFile);
  assert.equal(missingFile.statusCode, 400);
  assert.equal(missingFile.body.message, 'Bukti pembayaran wajib diunggah');

  const invalidId = createResponse();
  await uploadBuktiTerjemahan({
    params: { id: 'invalid' },
    user: { id: 8 },
    file: { path: 'uploads/nonexistent-test-proof.pdf' },
  }, invalidId);
  assert.equal(invalidId.statusCode, 400);
  assert.equal(invalidId.body.message, 'ID pesanan penerjemahan tidak valid');
});
