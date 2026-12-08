import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { batalkanPesananTerjemahan } from '../src/controllers/pesanan-terjemahan.controller.js';
import { tolakDokumenPesananTerjemahan } from '../src/controllers/terjemahan.controller.js';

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

function mockTransaction(tx) {
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
}

afterEach(() => {
  mock.restoreAll();
});

test('pemohon dapat membatalkan pesanan yang belum dibayar dan tagihannya ikut dibatalkan', async () => {
  const calls = [];
  const tx = {
    pesanan_terjemahan: {
      findFirst: async () => ({
        id_pesanan: 12,
        id_pemohon: 7,
        id_tagihan: 20,
        status: 'menunggu_pembayaran',
        tagihan: { id_tagihan: 20, status: 'menunggu_pembayaran', pembayaran: [] },
      }),
      updateMany: async (args) => {
        calls.push(['pesanan', args]);
        return { count: 1 };
      },
    },
    tagihan: {
      updateMany: async (args) => {
        calls.push(['tagihan', args]);
        return { count: 1 };
      },
    },
    riwayat_status_terjemahan: {
      create: async ({ data }) => calls.push(['riwayat', data]),
    },
    audit_log: {
      create: async ({ data }) => calls.push(['audit', data]),
    },
  };
  mockTransaction(tx);
  const res = createResponse();

  await batalkanPesananTerjemahan({ params: { id: '12' }, user: { id: 7 }, ip: '127.0.0.1' }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'dibatalkan');
  assert.deepEqual(calls.find(([kind]) => kind === 'tagihan')[1].data, { status: 'dibatalkan' });
  assert.equal(calls.find(([kind]) => kind === 'riwayat')[1].status, 'dibatalkan');
});

test('pemohon tidak dapat membatalkan pesanan setelah bukti pembayaran diunggah', async () => {
  let updated = false;
  const tx = {
    pesanan_terjemahan: {
      findFirst: async () => ({
        id_pesanan: 12,
        id_pemohon: 7,
        id_tagihan: 20,
        status: 'menunggu_pembayaran',
        tagihan: {
          id_tagihan: 20,
          status: 'menunggu_pembayaran',
          pembayaran: [{ id_pembayaran: 30 }],
        },
      }),
      updateMany: async () => {
        updated = true;
        return { count: 1 };
      },
    },
  };
  mockTransaction(tx);
  const res = createResponse();

  await batalkanPesananTerjemahan({ params: { id: '12' }, user: { id: 7 } }, res);

  assert.equal(res.statusCode, 409);
  assert.match(res.body.message, /bukti pembayaran diunggah/i);
  assert.equal(updated, false);
});

test('admin dapat menolak dokumen pesanan baru tanpa mengisi alasan', async () => {
  const calls = [];
  const tx = {
    pesanan_terjemahan: {
      findUnique: async () => ({
        id_pesanan: 12,
        id_pemohon: 7,
        id_tagihan: null,
        status: 'menunggu_pengecekan',
      }),
      updateMany: async () => ({ count: 1 }),
    },
    riwayat_status_terjemahan: {
      create: async ({ data }) => calls.push(['riwayat', data]),
    },
    notifikasi: {
      create: async ({ data }) => calls.push(['notifikasi', data]),
    },
    audit_log: {
      create: async ({ data }) => calls.push(['audit', data]),
    },
  };
  mockTransaction(tx);
  const res = createResponse();

  await tolakDokumenPesananTerjemahan({
    params: { id: '12' },
    body: {},
    user: { id: 3 },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.status, 'dibatalkan');
  assert.equal(calls.find(([kind]) => kind === 'riwayat')[1].keterangan, 'Dokumen ditolak oleh Admin.');
  assert.equal(calls.find(([kind]) => kind === 'notifikasi')[1].id_pengguna, 7);
});
