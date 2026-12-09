import test from 'node:test';
import assert from 'node:assert/strict';
import { catatAudit, catatAuditAuth } from '../src/utils/audit.js';

function createTransaction() {
  const calls = [];
  return {
    calls,
    audit_log: {
      create: async (args) => {
        calls.push(args);
        return args;
      },
    },
  };
}

test('catatAudit records the authenticated actor, IP, entity, and serialized detail', async () => {
  const tx = createTransaction();
  const req = {
    user: { id: 12, email: 'user@example.com' },
    ip: '192.0.2.10',
  };

  await catatAudit(tx, req, {
    aksi: 'ubah_profil',
    entitas: 'pengguna',
    idEntitas: 12,
    detail: { bidang: 'no_hp' },
  });

  assert.deepEqual(tx.calls[0].data, {
    id_pengguna: 12,
    email_aktor: 'user@example.com',
    aksi: 'ubah_profil',
    entitas: 'pengguna',
    id_entitas: '12',
    detail: '{"bidang":"no_hp"}',
    alamat_ip: '192.0.2.10',
  });
});

test('catatAuditAuth supports anonymous events and bounds stored IP length', async () => {
  const tx = createTransaction();
  const longIp = '2001:db8:'.padEnd(60, 'a');

  await catatAuditAuth(tx, { ip: longIp }, {
    aksi: 'login_gagal',
    entitas: 'auth',
    idEntitas: 'login',
    emailAktor: 'unknown@example.com',
  });

  assert.deepEqual(tx.calls[0].data, {
    id_pengguna: null,
    email_aktor: 'unknown@example.com',
    aksi: 'login_gagal',
    entitas: 'auth',
    id_entitas: 'login',
    detail: null,
    alamat_ip: longIp.slice(0, 45),
  });
});
