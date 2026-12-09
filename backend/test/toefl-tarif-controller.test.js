import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { getTarif, updateTarif } from '../src/controllers/toefl-tarif.controller.js';

const restorers = [];

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

const replaceMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  restorers.push(() => { target[key] = original; });
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

// ─── updateTarif validation ────────────────────────────────────────────────────

test('updateTarif rejects non-integer civitas tarif', async () => {
  const res = createResponse();
  await updateTarif({ body: { civitas: 'gratis', umum: 60000 }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /civitas akademika/i);
});

test('updateTarif rejects tarif below minimum threshold (< 1000)', async () => {
  const res = createResponse();
  await updateTarif({ body: { civitas: 500, umum: 60000 }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /1\.000/);
});

test('updateTarif rejects tarif above maximum threshold (> 100_000_000)', async () => {
  const res = createResponse();
  await updateTarif({ body: { civitas: 200000000, umum: 60000 }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /100\.000\.000/);
});

test('updateTarif rejects non-integer umum tarif', async () => {
  const res = createResponse();
  await updateTarif({ body: { civitas: 50000, umum: 'berbayar' }, user: { id: 1 }, ip: '127.0.0.1' }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /umum/i);
});

test('updateTarif rejects kuota_min > kuota_maks', async () => {
  const res = createResponse();
  await updateTarif({
    body: { civitas: 50000, umum: 60000, kuota_min: 30, kuota_maks: 10 },
    user: { id: 1 },
    ip: '127.0.0.1',
  }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /minimum.*maksimum/i);
});

test('updateTarif rejects kuota_maks of 0', async () => {
  const res = createResponse();
  await updateTarif({
    body: { civitas: 50000, umum: 60000, kuota_min: 0, kuota_maks: 0 },
    user: { id: 1 },
    ip: '127.0.0.1',
  }, res);
  assert.equal(res.statusCode, 400);
});

// ─── updateTarif success path ─────────────────────────────────────────────────

test('updateTarif persists new tarif and returns updated values via transaction', async () => {
  const upserted = [];
  const tx = {
    parameter_sistem: {
      findMany: async () => [
        { kunci: 'tarif_toefl_civitas', nilai: '50000' },
        { kunci: 'tarif_toefl_umum', nilai: '60000' },
        { kunci: 'kuota_min_toefl', nilai: '8' },
        { kunci: 'kuota_maks_toefl', nilai: '24' },
      ],
      upsert: async (opts) => {
        upserted.push(opts.create);
        return opts.create;
      },
    },
    audit_log: { create: async () => ({}) },
  };
  mock.method(prisma, '$transaction', async (fn) => fn(tx));

  const res = createResponse();
  await updateTarif({
    body: { civitas: 55000, umum: 65000, kuota_min: 10, kuota_maks: 30 },
    user: { id: 1, email: 'admin@test.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.match(res.body.message, /berhasil/);
  // 2 tarif + 2 kuota = 4 upserts
  assert.equal(upserted.length, 4);
});

// ─── getTarif ─────────────────────────────────────────────────────────────────

test('getTarif returns current tarif and kuota with user category', async () => {
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => [
    { kunci: 'tarif_toefl_civitas', nilai: '50000' },
    { kunci: 'tarif_toefl_umum', nilai: '70000' },
    { kunci: 'kuota_min_toefl', nilai: '8' },
    { kunci: 'kuota_maks_toefl', nilai: '24' },
  ]);
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({ tipe_pengguna: 'civitas' }));

  const res = createResponse();
  await getTarif({ user: { id: 3 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.civitas, 50000);
  assert.equal(res.body.data.umum, 70000);
  assert.equal(res.body.data.kuota_min, 8);
  assert.equal(res.body.data.kuota_maks, 24);
  assert.ok(res.body.data.saya);
  assert.equal(res.body.data.saya.nominal, 50000); // civitas = 50000
});

test('getTarif returns umum rate for peserta with tipe_pengguna umum', async () => {
  replaceMethod(prisma.parameter_sistem, 'findMany', async () => [
    { kunci: 'tarif_toefl_civitas', nilai: '50000' },
    { kunci: 'tarif_toefl_umum', nilai: '70000' },
    { kunci: 'kuota_min_toefl', nilai: '8' },
    { kunci: 'kuota_maks_toefl', nilai: '24' },
  ]);
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({ tipe_pengguna: 'umum' }));

  const res = createResponse();
  await getTarif({ user: { id: 7 } }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.data.saya.nominal, 70000);
});
