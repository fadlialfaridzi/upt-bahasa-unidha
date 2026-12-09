import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  createUser,
  resetUserPassword,
} from '../src/controllers/admin.user.controller.js';
import {
  getDataDiri,
  getDataPeserta,
  updateDataDiri,
} from '../src/controllers/toefl-data-diri.controller.js';
import {
  getBuktiTagihanSaya,
  getTagihanSaya,
} from '../src/controllers/tagihan.controller.js';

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
    setHeader(name, value) {
      this.headers[name] = value;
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

test('admin account endpoints reject incomplete and weak-password requests before database access', async () => {
  const missingFields = createResponse();
  await createUser({ body: {} }, missingFields);
  assert.equal(missingFields.statusCode, 400);
  assert.match(missingFields.body.message, /wajib diisi/i);

  const weakPassword = createResponse();
  await createUser({
    body: { nama_lengkap: 'Ayu', email: 'ayu@example.test', password: 'short', id_role: '2' },
  }, weakPassword);
  assert.equal(weakPassword.statusCode, 400);
  assert.match(weakPassword.body.message, /minimal 8 karakter/i);

  const resetWeakPassword = createResponse();
  await resetUserPassword({ params: { id: '2' }, body: { password_baru: '123' } }, resetWeakPassword);
  assert.equal(resetWeakPassword.statusCode, 400);
  assert.match(resetWeakPassword.body.message, /minimal 8 karakter/i);
});

test('TOEFL identity endpoints handle missing users, normalize birth dates, and reject invalid participant ids', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async (args) => {
    if (args.where.id_pengguna === 91) {
      return {
        email: 'peserta@example.test',
        tipe_pengguna: 'mahasiswa',
        foto_profil: null,
        nama_lengkap: 'Ayu',
        nik: '1234567890123456',
        tanggal_lahir: new Date('2000-02-03T00:00:00.000Z'),
      };
    }
    return null;
  });

  const missing = createResponse();
  await getDataDiri({ user: { id: 90 } }, missing);
  assert.equal(missing.statusCode, 404);

  const profile = createResponse();
  await getDataDiri({ user: { id: 91 } }, profile);
  assert.equal(profile.body.data.tanggal_lahir, '2000-02-03');
  assert.equal(profile.body.data.email, 'peserta@example.test');

  const invalidParticipant = createResponse();
  await getDataPeserta({ params: { id: '0' } }, invalidParticipant);
  assert.equal(invalidParticipant.statusCode, 400);
});

test('TOEFL identity update returns field validation errors without opening a transaction', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({ tipe_pengguna: 'mahasiswa' }));
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const res = createResponse();

  await updateDataDiri({ user: { id: 12 }, body: {} }, res);

  assert.equal(res.statusCode, 400);
  assert.ok(res.body.errors.nama_lengkap);
  assert.equal(transaction.mock.callCount(), 0);
});

test('unified billing endpoint summarizes owned service invoices and approved installments', async () => {
  let query;
  replaceMethod(prisma.tagihan, 'findMany', async (args) => {
    query = args;
    return [{
      id_tagihan: 8,
      kode_tagihan: 'INV-TEST-0008',
      jenis_layanan: 'pelatihan',
      status: 'sebagian',
      total_tagihan: '100000',
      tanggal_terbit: new Date('2026-12-01T00:00:00.000Z'),
      batas_bayar: new Date('2026-12-31T00:00:00.000Z'),
      pendaftaran_pelatihan: {
        status: 'terverifikasi',
        kelas_pelatihan: { id_kelas: 4, nama_kelas: 'TOEFL A', jumlah_pertemuan: 20 },
      },
      pendaftaran_toefl: null,
      pesanan_terjemahan: null,
      skema_angsuran: [{
        status: 'disetujui',
        jumlah_cicilan: 2,
        cicilan: [{
          id_cicilan: 41,
          cicilan_ke: 1,
          nominal: '50000',
          jatuh_tempo: new Date('2026-12-15T00:00:00.000Z'),
          kode_tagihan_termin: 'INV-TEST-0008-T1',
          status: 'menunggu_pembayaran',
          pembayaran: null,
        }],
      }],
      pembayaran: [{
        id_pembayaran: 30,
        id_cicilan: null,
        status: 'terverifikasi',
        nominal: '25000',
        tanggal_unggah: new Date('2026-12-02T00:00:00.000Z'),
        tanggal_verifikasi: new Date('2026-12-03T00:00:00.000Z'),
        catatan: null,
      }],
    }];
  });
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => []);
  const res = createResponse();

  await getTagihanSaya({ user: { id: 17 } }, res, (error) => { throw error; });

  assert.deepEqual(query.where.OR, [
    { pendaftaran_pelatihan: { id_pengguna: 17 } },
    { pendaftaran_toefl: { id_pengguna: 17 } },
    { pesanan_terjemahan: { id_pemohon: 17 } },
  ]);
  assert.equal(res.body.data[0].terbayar, 25000);
  assert.equal(res.body.data[0].harus_dibayar, 50000);
  assert.equal(res.body.data[0].layanan.nama, 'TOEFL A');
  assert.equal(res.body.data[0].cicilan[0].kode_termin, 'INV-TEST-0008-T1');
  assert.equal(res.body.ringkasan.perlu_dibayar, 1);
  assert.equal(res.body.rekening.nomor, null);
});

test('billing proof endpoint rejects malformed invoice ids before querying records', async () => {
  const res = createResponse();

  await getBuktiTagihanSaya({ params: { id: '../1' }, query: {}, user: { id: 17 } }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /ID tagihan tidak valid/i);
});
