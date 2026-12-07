import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { authenticate, authorizeAdmin, authorizeSuperAdmin } from '../src/middlewares/auth.middleware.js';
import { authorizeRole } from '../src/middlewares/role.middleware.js';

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

test('authenticate rejects missing and invalid bearer tokens', () => {
  const res = createResponse();
  let nextCalled = false;
  authenticate({ headers: {} }, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(nextCalled, false);

  const invalidRes = createResponse();
  authenticate({ headers: { authorization: 'Bearer invalid' } }, invalidRes, () => { nextCalled = true; });
  assert.equal(invalidRes.statusCode, 401);
  assert.equal(nextCalled, false);
});

test('authenticate attaches verified claims and continues', () => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'unit-test-secret';
  try {
    const token = jwt.sign({ id_pengguna: 7, role: 'peserta' }, process.env.JWT_SECRET);
    const req = { headers: { authorization: `Bearer ${token}` } };
    const res = createResponse();
    let nextCalled = false;

    authenticate(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.equal(req.user.id_pengguna, 7);
    assert.equal(req.user.role, 'peserta');
  } finally {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test('role middleware allows matching roles and denies others', () => {
  const res = createResponse();
  let nextCalled = false;
  authorizeRole('staf_upt', 'super_admin')({ user: { role: 'staf_upt' } }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  const deniedRes = createResponse();
  authorizeRole('super_admin')({ user: { role: 'peserta' } }, deniedRes, () => { nextCalled = true; });
  assert.equal(deniedRes.statusCode, 403);
});

test('admin middleware distinguishes admin and super-admin permissions', () => {
  const adminRes = createResponse();
  let adminNext = false;
  authorizeAdmin({ user: { role: 'staf_upt' } }, adminRes, () => { adminNext = true; });
  assert.equal(adminNext, true);

  const superRes = createResponse();
  authorizeSuperAdmin({ user: { role: 'staf_upt' } }, superRes, () => {});
  assert.equal(superRes.statusCode, 403);
});
