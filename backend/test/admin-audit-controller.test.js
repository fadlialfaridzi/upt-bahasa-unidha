import test from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import prisma from '../src/lib/prisma.js';
import { getAuditLogs } from '../src/controllers/admin.audit.controller.js';

// ─── helpers ──────────────────────────────────────────────────────────────────

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

const makeReq = (query = {}) => ({ query });

// ─── Pagination parsing ───────────────────────────────────────────────────────

test('getAuditLogs rejects non-numeric page parameter', async () => {
  const res = createResponse();
  await getAuditLogs(makeReq({ page: 'abc' }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /paginasi/);
});

test('getAuditLogs rejects negative limit', async () => {
  const res = createResponse();
  await getAuditLogs(makeReq({ limit: '-5' }), res);
  assert.equal(res.statusCode, 400);
});

test('getAuditLogs rejects invalid tanggal_mulai format', async () => {
  const res = createResponse();
  await getAuditLogs(makeReq({ tanggal_mulai: 'kemarin' }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /YYYY-MM-DD/);
});

test('getAuditLogs rejects impossible date (Feb 30)', async () => {
  const res = createResponse();
  await getAuditLogs(makeReq({ tanggal_mulai: '2026-02-30' }), res);
  assert.equal(res.statusCode, 400);
});

test('getAuditLogs rejects when tanggal_mulai is after tanggal_selesai', async () => {
  const res = createResponse();
  await getAuditLogs(makeReq({ tanggal_mulai: '2026-12-31', tanggal_selesai: '2026-12-01' }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /lebih besar/);
});

test('getAuditLogs rejects invalid tanggal_selesai format', async () => {
  const res = createResponse();
  await getAuditLogs(makeReq({ tanggal_selesai: '01/12/2026' }), res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /YYYY-MM-DD/);
});

// ─── Successful query (all prisma methods mocked) ─────────────────────────────

test('getAuditLogs returns paginated data with valid parameters', async () => {
  const stubLog = {
    id_log: 1,
    waktu: new Date('2026-12-01T08:00:00Z'),
    aksi: 'tambah',
    entitas: 'kelas_pelatihan',
    id_entitas: '5',
    detail: JSON.stringify({ nama_kelas: 'TOEFL A' }),
    alamat_ip: '127.0.0.1',
    email_aktor: 'admin@example.test',
    pengguna: {
      id_pengguna: 2,
      nama_lengkap: 'Admin Test',
      email: 'admin@example.test',
      foto_profil: null,
      role: { nama_role: 'staf_upt' },
      role_ekstra: null,
    },
  };

  const originalFindMany = prisma.audit_log.findMany;
  const originalCount = prisma.audit_log.count;
  const originalGroupBy = prisma.audit_log.groupBy;
  const originalRoleFindMany = prisma.role.findMany;
  const originalPenggunaFindMany = prisma.pengguna.findMany;

  prisma.audit_log.findMany = async (opts) => {
    // distinct requests return field arrays; include requests return rows
    if (opts?.distinct) return [{ aksi: 'tambah' }];
    return [stubLog];
  };
  prisma.audit_log.count = async () => 1;
  prisma.audit_log.groupBy = async () => [{ id_pengguna: 2 }];
  prisma.role.findMany = async () => [{ nama_role: 'staf_upt' }];
  prisma.pengguna.findMany = async () => [];
  prisma.sesi_toefl = { ...prisma.sesi_toefl, findMany: async () => [] };
  prisma.kelas_pelatihan = { ...prisma.kelas_pelatihan, findMany: async () => [] };
  prisma.pendaftaran_toefl = { ...prisma.pendaftaran_toefl, findMany: async () => [] };

  const res = createResponse();
  await getAuditLogs(makeReq({ page: '1', limit: '10' }), res);

  prisma.audit_log.findMany = originalFindMany;
  prisma.audit_log.count = originalCount;
  prisma.audit_log.groupBy = originalGroupBy;
  prisma.role.findMany = originalRoleFindMany;
  prisma.pengguna.findMany = originalPenggunaFindMany;

  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.data));
  assert.equal(res.body.data[0].id_log, 1);
  assert.ok(res.body.pagination);
  assert.equal(res.body.pagination.page, 1);
  assert.ok(res.body.ringkasan);
  assert.ok(res.body.filter_options);
});
