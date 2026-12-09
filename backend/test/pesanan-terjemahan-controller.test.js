import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  ajukanRevisiTerjemahan,
  konfirmasiSelesaiTerjemahan,
} from '../src/controllers/pesanan-terjemahan.controller.js';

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

afterEach(() => mock.restoreAll());

test('participant can request an eligible translation revision with history, notification, and audit', async () => {
  const calls = [];
  const job = {
    id_job: 31,
    id_penerjemah: 12,
    status: 'selesai',
    file_hasil_path: 'private/hasil/terjemahan-v1.pdf',
    versi_hasil: 1,
    tanggal_unggah_hasil: new Date(),
  };
  const tx = {
    pesanan_terjemahan: {
      findFirst: async () => ({
        id_pesanan: 99,
        id_pemohon: 8,
        status: 'selesai',
        job_order: job,
        riwayat_status_terjemahan: [],
      }),
      updateMany: async ({ data }) => {
        calls.push(['order', data]);
        return { count: 1 };
      },
    },
    job_order: {
      updateMany: async ({ data }) => {
        calls.push(['job', data]);
        return { count: 1 };
      },
    },
    riwayat_status_terjemahan: {
      create: async ({ data }) => calls.push(['history', data]),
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

  await ajukanRevisiTerjemahan({
    params: { id: '99' },
    user: { id: 8, email: 'peserta@example.test' },
    ip: '127.0.0.1',
    body: { alasan: 'Mohon koreksi istilah pada halaman kedua.' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'revisi');
  assert.equal(calls.find(([kind]) => kind === 'job')[1].catatan_revisi, 'Mohon koreksi istilah pada halaman kedua.');
  assert.equal(calls.find(([kind]) => kind === 'order')[1].status, 'revisi');
  assert.equal(calls.find(([kind]) => kind === 'history')[1].status, 'revisi');
  assert.equal(calls.find(([kind]) => kind === 'notification')[1].id_pengguna, 12);
  assert.equal(calls.find(([kind]) => kind === 'audit')[1].aksi, 'pengajuan_revisi_terjemahan');
});

test('participant can confirm a completed translation and the confirmation becomes history', async () => {
  const calls = [];
  const job = {
    id_job: 31,
    id_penerjemah: 12,
    status: 'selesai',
    file_hasil_path: 'private/hasil/terjemahan-v1.pdf',
    versi_hasil: 1,
  };
  const tx = {
    pesanan_terjemahan: {
      findFirst: async () => ({
        id_pesanan: 99,
        id_pemohon: 8,
        status: 'selesai',
        job_order: job,
        riwayat_status_terjemahan: [],
      }),
    },
    riwayat_status_terjemahan: {
      create: async ({ data }) => {
        calls.push(['history', data]);
        return { waktu: new Date('2027-01-03T00:00:00.000Z') };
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

  await konfirmasiSelesaiTerjemahan({
    params: { id: '99' },
    user: { id: 8, email: 'peserta@example.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.dikonfirmasi_selesai, true);
  assert.equal(res.body.data.tanggal_konfirmasi.toISOString(), '2027-01-03T00:00:00.000Z');
  assert.equal(calls.find(([kind]) => kind === 'history')[1].status, 'selesai');
  assert.equal(calls.find(([kind]) => kind === 'notification')[1].id_pengguna, 12);
  assert.equal(calls.find(([kind]) => kind === 'audit')[1].aksi, 'konfirmasi_selesai_terjemahan');
});

test('revision requests reject invalid identifiers and short reasons without opening a transaction', async () => {
  const transaction = mock.method(prisma, '$transaction', async () => {
    throw new Error('transaction should not be reached');
  });
  const invalidId = createResponse();
  await ajukanRevisiTerjemahan({ params: { id: '0' }, body: { alasan: 'Mohon perbaiki ini' } }, invalidId);
  assert.equal(invalidId.statusCode, 400);

  const shortReason = createResponse();
  await ajukanRevisiTerjemahan({ params: { id: '99' }, body: { alasan: 'Tolong' } }, shortReason);
  assert.equal(shortReason.statusCode, 400);
  assert.equal(transaction.mock.callCount(), 0);
});
