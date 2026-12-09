import test, { mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import { kirimPengingatTerjemahan } from '../src/services/pengingat-terjemahan.service.js';

const restorers = [];

const replaceMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  restorers.push(() => { target[key] = original; });
};

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

function makeJob({ status = 'dikerjakan', statusPesanan = 'dikerjakan', tenggat, versi = 0 } = {}) {
  return {
    id_job: 1,
    id_penerjemah: 5,
    tenggat: tenggat ?? new Date(Date.now() + 86400000), // default: tomorrow
    tanggal_alokasi: new Date(Date.now() - 3 * 86400000),
    status,
    versi_hasil: versi,
    pesanan_terjemahan: {
      status: statusPesanan,
      riwayat_status_terjemahan: [],
    },
  };
}

// ─── kirimPengingatTerjemahan ─────────────────────────────────────────────────

test('kirimPengingatTerjemahan returns 0 when no active jobs exist', async () => {
  replaceMethod(prisma.job_order, 'findMany', async () => []);
  replaceMethod(prisma.notifikasi, 'findFirst', async () => null);
  replaceMethod(prisma.notifikasi, 'create', async () => ({}));

  const result = await kirimPengingatTerjemahan();
  assert.equal(result, 0);
});

test('kirimPengingatTerjemahan returns 0 when job has ample time remaining', async () => {
  // Deadline 10 days away — above the SISA_DIINGATKAN threshold of 2
  const job = makeJob({ tenggat: new Date(Date.now() + 10 * 86400000) });
  replaceMethod(prisma.job_order, 'findMany', async () => [job]);
  let createCalled = false;
  replaceMethod(prisma.notifikasi, 'findFirst', async () => null);
  replaceMethod(prisma.notifikasi, 'create', async () => { createCalled = true; return {}; });

  const result = await kirimPengingatTerjemahan();
  assert.equal(result, 0);
  assert.equal(createCalled, false);
});

test('kirimPengingatTerjemahan sends reminder when deadline is overdue', async () => {
  const job = makeJob({ tenggat: new Date(Date.now() - 86400000) }); // yesterday
  replaceMethod(prisma.job_order, 'findMany', async () => [job]);
  replaceMethod(prisma.notifikasi, 'findFirst', async () => null); // not yet sent
  let created = null;
  replaceMethod(prisma.notifikasi, 'create', async ({ data }) => { created = data; return data; });

  const result = await kirimPengingatTerjemahan();
  assert.equal(result, 1);
  assert.ok(created);
  assert.equal(created.id_pengguna, 5);
  assert.match(created.judul, /tenggat|terlambat/i);
});

test('kirimPengingatTerjemahan sends reminder when 1 day remains', async () => {
  // 1 day left — within SISA_DIINGATKAN threshold
  const tenggat = new Date(Date.now() + 1 * 86400000);
  const job = makeJob({ tenggat });
  replaceMethod(prisma.job_order, 'findMany', async () => [job]);
  replaceMethod(prisma.notifikasi, 'findFirst', async () => null);
  replaceMethod(prisma.notifikasi, 'create', async (opts) => opts.data);

  const result = await kirimPengingatTerjemahan();
  assert.equal(result, 1);
});

test('kirimPengingatTerjemahan skips job when identical reminder already sent', async () => {
  const job = makeJob({ tenggat: new Date(Date.now() - 86400000) }); // overdue
  replaceMethod(prisma.job_order, 'findMany', async () => [job]);
  // Simulate: reminder already exists in DB
  replaceMethod(prisma.notifikasi, 'findFirst', async () => ({ id_notifikasi: 42 }));
  let createCalled = false;
  replaceMethod(prisma.notifikasi, 'create', async () => { createCalled = true; return {}; });

  const result = await kirimPengingatTerjemahan();
  assert.equal(result, 0);
  assert.equal(createCalled, false);
});

test('kirimPengingatTerjemahan counts multiple new reminders correctly', async () => {
  const jobs = [
    makeJob({ id: 1, tenggat: new Date(Date.now() - 86400000) }),  // overdue
    makeJob({ id: 2, tenggat: new Date(Date.now() + 1 * 86400000) }),  // 1 day left
    makeJob({ id: 3, tenggat: new Date(Date.now() + 10 * 86400000) }), // 10 days left → no reminder
  ];
  jobs[0].id_job = 1;
  jobs[0].id_penerjemah = 5;
  jobs[1].id_job = 2;
  jobs[1].id_penerjemah = 6;
  jobs[2].id_job = 3;
  jobs[2].id_penerjemah = 7;

  replaceMethod(prisma.job_order, 'findMany', async () => jobs);
  replaceMethod(prisma.notifikasi, 'findFirst', async () => null);
  replaceMethod(prisma.notifikasi, 'create', async (opts) => opts.data);

  const result = await kirimPengingatTerjemahan();
  assert.equal(result, 2);
});
