import test, { afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import prisma from '../src/lib/prisma.js';
import {
  createUser,
  deleteUser,
  getAllUsers,
  toggleUserStatus,
} from '../src/controllers/admin.user.controller.js';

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

const roles = [
  { id_role: 1, nama_role: 'super_admin' },
  { id_role: 2, nama_role: 'peserta' },
  { id_role: 3, nama_role: 'pengajar' },
  { id_role: 4, nama_role: 'staf_upt' },
];

afterEach(() => {
  mock.restoreAll();
  while (restorers.length) restorers.pop()();
});

test('admin user list applies status, role, and search filters and omits password hashes', async () => {
  let listQuery;
  replaceMethod(prisma.pengguna, 'findMany', async (args) => {
    listQuery = args;
    return [{
      id_pengguna: 8,
      nama_lengkap: 'Dosen Uji',
      email: 'dosen@example.test',
      status_aktif: true,
      id_role: 3,
      role: { nama_role: 'pengajar' },
      password_hash: 'must-not-leak',
    }];
  });
  replaceMethod(prisma.pengguna, 'count', async () => 1);
  replaceMethod(prisma.role, 'findMany', async (args) => {
    if (args.select) return [{ nama_role: 'pengajar', _count: { pengguna_utama: 1 } }];
    return roles;
  });
  const res = createResponse();

  await getAllUsers({ query: { status: 'aktif', role: 'pengajar', search: '  Dosen  ' } }, res);

  assert.deepEqual(listQuery.where, {
    status_aktif: true,
    role: { nama_role: 'pengajar' },
    OR: [
      { nama_lengkap: { contains: 'Dosen', mode: 'insensitive' } },
      { email: { contains: 'Dosen', mode: 'insensitive' } },
      { nim: { contains: 'Dosen', mode: 'insensitive' } },
      { username: { contains: 'Dosen', mode: 'insensitive' } },
    ],
  });
  assert.equal(res.body.data[0].password_hash, undefined);
  assert.equal(res.body.stats.byRole.pengajar, 1);
});

test('admin can create an allowed staff account with a hashed password and audit event', async () => {
  replaceMethod(prisma.role, 'findMany', async () => roles);
  replaceMethod(prisma.pengguna, 'findUnique', async () => null);
  let createdData;
  let auditEvent;
  const tx = {
    pengguna: {
      create: async ({ data }) => {
        createdData = data;
        return {
          id_pengguna: 25,
          nama_lengkap: data.nama_lengkap,
          email: data.email,
          status_aktif: data.status_aktif,
          role: { nama_role: 'pengajar' },
          role_ekstra: { nama_role: 'staf_upt' },
        };
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await createUser({
    user: { id: 2, email: 'admin@example.test' },
    ip: '127.0.0.1',
    body: {
      nama_lengkap: 'Dosen Baru',
      email: 'dosen@example.test',
      password: 'Password123!',
      id_role: '3',
      id_role_ekstra: '4',
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.data.role, 'pengajar');
  assert.equal(res.body.data.role_ekstra, 'staf_upt');
  assert.equal(await bcrypt.compare('Password123!', createdData.password_hash), true);
  assert.equal(createdData.id_role, 3);
  assert.equal(createdData.id_role_ekstra, 4);
  assert.equal(auditEvent.aksi, 'BUAT_PENGGUNA');
});

test('admin cannot deactivate or delete the current account', async () => {
  const statusResponse = createResponse();
  await toggleUserStatus({ params: { id: '2' }, user: { id: 2 } }, statusResponse);
  assert.equal(statusResponse.statusCode, 400);
  assert.match(statusResponse.body.message, /akun sendiri/);

  const deleteResponse = createResponse();
  await deleteUser({ params: { id: '2' }, user: { id: 2 } }, deleteResponse);
  assert.equal(deleteResponse.statusCode, 400);
  assert.match(deleteResponse.body.message, /akun sendiri/);
});

test('admin toggles another user status with a matching audit event', async () => {
  replaceMethod(prisma.pengguna, 'findUnique', async () => ({
    id_pengguna: 5,
    email: 'user@example.test',
    status_aktif: true,
  }));
  let updateData;
  let auditEvent;
  const tx = {
    pengguna: {
      update: async ({ data }) => {
        updateData = data;
      },
    },
    audit_log: {
      create: async ({ data }) => {
        auditEvent = data;
      },
    },
  };
  mock.method(prisma, '$transaction', async (callback) => callback(tx));
  const res = createResponse();

  await toggleUserStatus({
    params: { id: '5' },
    user: { id: 2, email: 'admin@example.test' },
    ip: '127.0.0.1',
  }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(updateData, { status_aktif: false });
  assert.equal(res.body.status_aktif, false);
  assert.equal(auditEvent.aksi, 'NONAKTIFKAN_PENGGUNA');
});
