import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../src/lib/prisma.js';
import {
  buatTokenToefl,
  listSesiAbsensiToefl,
  getAbsensiSesiToefl,
  bukaAbsensiToefl,
  tutupAbsensiToefl,
  updateKehadiranManualToefl,
  simpanKehadiranMassalToefl,
  getAbsensiToeflSaya,
  scanAbsensiToefl,
} from '../src/controllers/toefl-absensi.controller.js';

const restorers = [];
const replaceMethod = (target, key, impl) => {
  const original = target[key];
  target[key] = impl;
  restorers.push(() => { target[key] = original; });
};

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

afterEach(() => {
  while (restorers.length) restorers.pop()();
});

const futureDate = () => new Date(Date.now() + 30 * 60 * 1000);
const pastDate = () => new Date(Date.now() - 5 * 60 * 1000);

const makeSesiDetail = (overrides = {}) => ({
  id_sesi: 1,
  nama_sesi: 'TOEFL Batch 1',
  tanggal: new Date('2026-12-20T00:00:00Z'),
  jam_mulai: new Date('1970-01-01T08:00:00Z'),
  jam_selesai: new Date('1970-01-01T10:00:00Z'),
  ruang: 'Aula',
  id_pengawas: 5,
  pengawas: { id_pengguna: 5, nama_lengkap: 'Dr. Pengawas', email: 'pengawas@unidha.ac.id' },
  kuota_min: 5,
  kuota_maks: 30,
  status: 'dijadwalkan',
  tanggal_rilis: new Date('2026-12-10T00:00:00Z'),
  token_qr: 'TFL-ABCD-EFGH',
  status_presensi: 'dibuka',
  waktu_buka_presensi: new Date(),
  waktu_tutup_presensi: futureDate(),
  ...overrides,
});

const makePendaftaranList = () => ([
  {
    id_pendaftaran: 101,
    id_pengguna: 11,
    status_kehadiran: 'hadir',
    waktu_presensi: new Date(),
    pengguna: { id_pengguna: 11, nama_lengkap: 'Ani', nim: '22001', email: 'ani@u.id', program_studi: 'TI', foto_profil: null },
  },
  {
    id_pendaftaran: 102,
    id_pengguna: 12,
    status_kehadiran: null,
    waktu_presensi: null,
    pengguna: { id_pengguna: 12, nama_lengkap: 'Budi', nim: '22002', email: 'budi@u.id', program_studi: 'SI', foto_profil: null },
  },
]);

const makeTx = (overrides = {}) => ({
  sesi_toefl: {
    findUnique: async () => makeSesiDetail(),
    updateMany: async () => ({ count: 1 }),
    update: async () => ({}),
    ...(overrides.sesi_toefl || {}),
  },
  pendaftaran_toefl: {
    findUnique: async () => ({ id_pendaftaran: 101, id_sesi: 1, id_pengguna: 11, status: 'terverifikasi', status_kehadiran: null }),
    findFirst: async () => ({ id_pendaftaran: 101, status_kehadiran: null, waktu_presensi: null }),
    findMany: async () => [{ id_pendaftaran: 101, id_pengguna: 11, status_kehadiran: null }],
    update: async (args) => ({ id_pendaftaran: 101, id_sesi: 1, status_kehadiran: args.data.status_kehadiran, waktu_presensi: args.data.waktu_presensi }),
    updateMany: async () => ({ count: 1 }),
    count: async () => 1,
    ...(overrides.pendaftaran_toefl || {}),
  },
  audit_log: {
    create: async () => ({}),
    ...(overrides.audit_log || {}),
  },
});

// ─── buatTokenToefl ───────────────────────────────────────────────────────────

test('buatTokenToefl generates token matching TFL-XXXX-XXXX', () => {
  const token = buatTokenToefl();
  assert.match(token, /^TFL-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

// ─── listSesiAbsensiToefl ─────────────────────────────────────────────────────

test('listSesiAbsensiToefl rejects unauthorized roles and lists for admin & pengajar', async () => {
  const resDenied = createResponse();
  await listSesiAbsensiToefl({ user: { id: 1, role: 'mahasiswa' } }, resDenied);
  assert.equal(resDenied.statusCode, 403);

  let capturedWhere = null;
  replaceMethod(prisma.sesi_toefl, 'findMany', async ({ where }) => {
    capturedWhere = where;
    return [
      {
        ...makeSesiDetail({ status_presensi: 'dibuka', waktu_tutup_presensi: futureDate() }),
        pendaftaran_toefl: [
          { status_kehadiran: 'hadir' },
          { status_kehadiran: 'alpha' },
          { status_kehadiran: null },
        ],
      },
      {
        ...makeSesiDetail({ id_sesi: 2, status_presensi: 'dibuka', waktu_tutup_presensi: pastDate() }),
        pendaftaran_toefl: [],
      },
    ];
  });

  const resPengajar = createResponse();
  await listSesiAbsensiToefl({ user: { id: 5, role: 'pengajar' } }, resPengajar);
  assert.equal(resPengajar.statusCode, 200);
  assert.equal(capturedWhere.id_pengawas, 5);
  assert.equal(resPengajar.body.data.length, 2);
  assert.equal(resPengajar.body.data[0].status_presensi, 'dibuka');
  assert.equal(resPengajar.body.data[0].jumlah_hadir, 1);
  assert.equal(resPengajar.body.data[0].jumlah_alpha, 1);
  assert.equal(resPengajar.body.data[0].jumlah_belum, 1);
  assert.equal(resPengajar.body.data[1].status_presensi, 'ditutup');

  const resAdmin = createResponse();
  await listSesiAbsensiToefl({ user: { id: 1, role: 'staf_upt' } }, resAdmin);
  assert.equal(resAdmin.statusCode, 200);
  assert.equal(capturedWhere.id_pengawas, undefined);
});

// ─── getAbsensiSesiToefl ──────────────────────────────────────────────────────

test('getAbsensiSesiToefl validates id, role, pengawas ownership, 404, and auto-finalizes expired QR', async () => {
  const rBad = createResponse();
  await getAbsensiSesiToefl({ params: { id: 'abc' }, user: { id: 1, role: 'staf_upt' } }, rBad);
  assert.equal(rBad.statusCode, 400);

  const rRole = createResponse();
  await getAbsensiSesiToefl({ params: { id: '1' }, user: { id: 1, role: 'mahasiswa' } }, rRole);
  assert.equal(rRole.statusCode, 403);

  // Pengajar not assigned
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => ({ id_sesi: 1, id_pengawas: 99 }));
  const rWrongPengajar = createResponse();
  await getAbsensiSesiToefl({ params: { id: '1' }, user: { id: 5, role: 'pengajar' } }, rWrongPengajar);
  assert.equal(rWrongPengajar.statusCode, 403);

  // Pengajar session not found
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => null);
  const rNotFoundPengajar = createResponse();
  await getAbsensiSesiToefl({ params: { id: '1' }, user: { id: 5, role: 'pengajar' } }, rNotFoundPengajar);
  assert.equal(rNotFoundPengajar.statusCode, 404);

  // Admin session not found
  const rNotFoundAdmin = createResponse();
  await getAbsensiSesiToefl({ params: { id: '1' }, user: { id: 1, role: 'super_admin' } }, rNotFoundAdmin);
  assert.equal(rNotFoundAdmin.statusCode, 404);

  // Expired session triggers finalisasiJikaLewat transaction and returns detail
  let txCalled = false;
  let findCount = 0;
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => {
    findCount += 1;
    if (findCount === 1) return { id_sesi: 1, id_pengawas: 5 };
    if (findCount === 2) return { id_sesi: 1, status_presensi: 'dibuka', waktu_tutup_presensi: pastDate() };
    return makeSesiDetail({ status_presensi: 'ditutup', waktu_tutup_presensi: pastDate() });
  });
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => makePendaftaranList());
  replaceMethod(prisma, '$transaction', async (fn) => {
    txCalled = true;
    return fn(makeTx());
  });

  const rOk = createResponse();
  await getAbsensiSesiToefl({ params: { id: '1' }, user: { id: 5, role: 'pengajar' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(txCalled, true);
  assert.equal(rOk.body.data.sesi.token_qr, null);
  assert.equal(rOk.body.data.ringkasan.total, 2);
});

// ─── bukaAbsensiToefl ─────────────────────────────────────────────────────────

test('bukaAbsensiToefl handles validation, non-dijadwalkan, P2002 retry, and reopen', async () => {
  const rBadMin = createResponse();
  await bukaAbsensiToefl({ params: { id: '1' }, body: { berlaku_menit: 999 }, user: { id: 1, role: 'staf_upt' } }, rBadMin);
  assert.equal(rBadMin.statusCode, 400);

  // Not found
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeTx({ sesi_toefl: { findUnique: async () => null } })));
  const r404 = createResponse();
  await bukaAbsensiToefl({ params: { id: '1' }, body: {}, user: { id: 1, role: 'staf_upt' } }, r404);
  assert.equal(r404.statusCode, 404);

  // Wrong status
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ sesi_toefl: { findUnique: async () => makeSesiDetail({ status: 'terbuka' }) } }))
  );
  const r400 = createResponse();
  await bukaAbsensiToefl({ params: { id: '1' }, body: { berlaku_menit: 15 }, user: { id: 1, role: 'staf_upt' } }, r400);
  assert.equal(r400.statusCode, 400);

  // Race condition (klaim.count === 0)
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ sesi_toefl: { updateMany: async () => ({ count: 0 }) } }))
  );
  const r409 = createResponse();
  await bukaAbsensiToefl({ params: { id: '1' }, body: { berlaku_menit: 15 }, user: { id: 1, role: 'staf_upt' } }, r409);
  assert.equal(r409.statusCode, 409);

  // P2002 collision on first attempt, succeeds on second attempt (reopen)
  let attempts = 0;
  replaceMethod(prisma, '$transaction', async (fn) => {
    attempts += 1;
    if (attempts === 1) {
      const err = new Error('Unique constraint');
      err.code = 'P2002';
      throw err;
    }
    return fn(makeTx());
  });
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesiDetail());
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => makePendaftaranList());

  const rOk = createResponse();
  await bukaAbsensiToefl({ params: { id: '1' }, body: { berlaku_menit: 45 }, user: { id: 1, role: 'staf_upt' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(attempts, 2);
  assert.match(rOk.body.message, /dibuka ulang/i);
});

// ─── tutupAbsensiToefl ────────────────────────────────────────────────────────

test('tutupAbsensiToefl handles 404, 409 not open, and happy path', async () => {
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeTx({ sesi_toefl: { findUnique: async () => null } })));
  const r404 = createResponse();
  await tutupAbsensiToefl({ params: { id: '1' }, user: { id: 1, role: 'staf_upt' } }, r404);
  assert.equal(r404.statusCode, 404);

  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ sesi_toefl: { findUnique: async () => makeSesiDetail({ status_presensi: 'ditutup' }) } }))
  );
  const r409 = createResponse();
  await tutupAbsensiToefl({ params: { id: '1' }, user: { id: 1, role: 'staf_upt' } }, r409);
  assert.equal(r409.statusCode, 409);

  replaceMethod(prisma, '$transaction', async (fn) => fn(makeTx()));
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesiDetail({ status_presensi: 'ditutup' }));
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => makePendaftaranList());

  const rOk = createResponse();
  await tutupAbsensiToefl({ params: { id: '1' }, user: { id: 1, role: 'staf_upt' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.match(rOk.body.message, /berhasil ditutup/i);
});

// ─── updateKehadiranManualToefl ───────────────────────────────────────────────

test('updateKehadiranManualToefl validates input, checks session/registration state, and updates', async () => {
  const rBadStatus = createResponse();
  await updateKehadiranManualToefl(
    { params: { id: '1', idPendaftaran: '101' }, body: { status_kehadiran: 'izin' }, user: { id: 1, role: 'staf_upt' } },
    rBadStatus,
  );
  assert.equal(rBadStatus.statusCode, 400);

  // Sesi selesai -> 409
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ sesi_toefl: { findUnique: async () => makeSesiDetail({ status: 'selesai' }) } }))
  );
  const rReadOnly = createResponse();
  await updateKehadiranManualToefl(
    { params: { id: '1', idPendaftaran: '101' }, body: { status_kehadiran: 'hadir' }, user: { id: 1, role: 'staf_upt' } },
    rReadOnly,
  );
  assert.equal(rReadOnly.statusCode, 409);

  // Peserta not in session -> 404
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ pendaftaran_toefl: { findUnique: async () => ({ id_pendaftaran: 101, id_sesi: 999, status: 'terverifikasi' }) } }))
  );
  const rWrongSesi = createResponse();
  await updateKehadiranManualToefl(
    { params: { id: '1', idPendaftaran: '101' }, body: { status_kehadiran: 'hadir' }, user: { id: 1, role: 'staf_upt' } },
    rWrongSesi,
  );
  assert.equal(rWrongSesi.statusCode, 404);

  // Peserta not verified -> 400
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ pendaftaran_toefl: { findUnique: async () => ({ id_pendaftaran: 101, id_sesi: 1, status: 'menunggu_pembayaran' }) } }))
  );
  const rUnverified = createResponse();
  await updateKehadiranManualToefl(
    { params: { id: '1', idPendaftaran: '101' }, body: { status_kehadiran: 'hadir' }, user: { id: 1, role: 'staf_upt' } },
    rUnverified,
  );
  assert.equal(rUnverified.statusCode, 400);

  // Happy path (alpa -> alpha)
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeTx()));
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesiDetail());
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => makePendaftaranList());
  const rOk = createResponse();
  await updateKehadiranManualToefl(
    { params: { id: '1', idPendaftaran: '101' }, body: { status_kehadiran: 'alpa' }, user: { id: 1, role: 'staf_upt' } },
    rOk,
  );
  assert.equal(rOk.statusCode, 200);
});

// ─── simpanKehadiranMassalToefl ───────────────────────────────────────────────

test('simpanKehadiranMassalToefl validates payload and saves bulk changes', async () => {
  const rEmpty = createResponse();
  await simpanKehadiranMassalToefl({ params: { id: '1' }, body: { daftar: [] }, user: { id: 1, role: 'staf_upt' } }, rEmpty);
  assert.equal(rEmpty.statusCode, 400);

  const rBadItem = createResponse();
  await simpanKehadiranMassalToefl(
    { params: { id: '1' }, body: { daftar: [{ id_pendaftaran: 'x', status: 'hadir' }] }, user: { id: 1, role: 'staf_upt' } },
    rBadItem,
  );
  assert.equal(rBadItem.statusCode, 400);

  const rBadStat = createResponse();
  await simpanKehadiranMassalToefl(
    { params: { id: '1' }, body: { daftar: [{ id_pendaftaran: 101, status: 'sakit' }] }, user: { id: 1, role: 'staf_upt' } },
    rBadStat,
  );
  assert.equal(rBadStat.statusCode, 400);

  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({
      pendaftaran_toefl: {
        findMany: async () => [
          { id_pendaftaran: 101, id_pengguna: 11, status_kehadiran: null },
          { id_pendaftaran: 102, id_pengguna: 12, status_kehadiran: 'hadir' },
        ],
        update: async () => ({}),
        count: async () => 1,
      },
    }))
  );
  replaceMethod(prisma.sesi_toefl, 'findUnique', async () => makeSesiDetail());
  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => makePendaftaranList());

  const rOk = createResponse();
  await simpanKehadiranMassalToefl(
    {
      params: { id: '1' },
      body: {
        daftar: [
          { id_pendaftaran: 101, status: 'hadir' },
          { id_pendaftaran: 102, status: 'hadir' }, // unchanged
          { id_pendaftaran: 999, status: null }, // not in existing
        ],
      },
      user: { id: 1, role: 'staf_upt' },
    },
    rOk,
  );
  assert.equal(rOk.statusCode, 200);
  assert.match(rOk.body.message, /1 perubahan kehadiran/);
});

// ─── getAbsensiToeflSaya ──────────────────────────────────────────────────────

test('getAbsensiToeflSaya returns participant sessions without token_qr and auto-closes expired', async () => {
  const rUnauth = createResponse();
  await getAbsensiToeflSaya({ user: {} }, rUnauth);
  assert.equal(rUnauth.statusCode, 401);

  replaceMethod(prisma.pendaftaran_toefl, 'findMany', async () => [
    {
      id_pendaftaran: 101,
      id_sesi: 1,
      status: 'terverifikasi',
      tanggal_daftar: new Date(),
      status_kehadiran: null,
      waktu_presensi: null,
      sesi_toefl: makeSesiDetail({ status_presensi: 'dibuka', waktu_tutup_presensi: futureDate() }),
    },
    {
      id_pendaftaran: 102,
      id_sesi: 2,
      status: 'terverifikasi',
      tanggal_daftar: new Date(),
      status_kehadiran: 'hadir',
      waktu_presensi: new Date(),
      sesi_toefl: makeSesiDetail({ id_sesi: 2, status_presensi: 'dibuka', waktu_tutup_presensi: pastDate() }),
    },
  ]);
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeTx()));

  const rOk = createResponse();
  await getAbsensiToeflSaya({ user: { id: 11, role: 'mahasiswa' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.data.length, 2);
  assert.equal(rOk.body.data[0].sesi.sedang_dibuka, true);
  assert.equal(rOk.body.data[0].sesi.token_qr, undefined);
  assert.equal(rOk.body.data[1].sesi.status_presensi, 'ditutup');
  assert.equal(rOk.body.data[1].sesi.sedang_dibuka, false);
});

// ─── scanAbsensiToefl ─────────────────────────────────────────────────────────

test('scanAbsensiToefl handles validation, expired QR, unauthorized, duplicate scan, and success', async () => {
  const rNoUser = createResponse();
  await scanAbsensiToefl({ user: {}, body: { token_qr: 'TFL-AAAA-BBBB' } }, rNoUser);
  assert.equal(rNoUser.statusCode, 401);

  const rNoToken = createResponse();
  await scanAbsensiToefl({ user: { id: 11 }, body: { token_qr: '   ' } }, rNoToken);
  assert.equal(rNoToken.statusCode, 400);

  // Invalid / closed QR
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ sesi_toefl: { findUnique: async () => null } }))
  );
  const rInvalid = createResponse();
  await scanAbsensiToefl({ user: { id: 11 }, body: { token_qr: 'TFL-XXXX-YYYY' } }, rInvalid);
  assert.equal(rInvalid.statusCode, 400);

  // Expired QR
  let txCalls = 0;
  replaceMethod(prisma, '$transaction', async (fn) => {
    txCalls += 1;
    if (txCalls === 1) {
      return fn(makeTx({
        sesi_toefl: { findUnique: async () => makeSesiDetail({ waktu_tutup_presensi: pastDate() }) },
      }));
    }
    return fn(makeTx());
  });
  const rExpired = createResponse();
  await scanAbsensiToefl({ user: { id: 11 }, body: { token_qr: 'TFL-ABCD-EFGH' } }, rExpired);
  assert.equal(rExpired.statusCode, 400);
  assert.match(rExpired.body.message, /berakhir/i);

  // Not registered
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ pendaftaran_toefl: { findFirst: async () => null } }))
  );
  const rNotReg = createResponse();
  await scanAbsensiToefl({ user: { id: 11 }, body: { token_qr: 'TFL-ABCD-EFGH' } }, rNotReg);
  assert.equal(rNotReg.statusCode, 403);

  // Already hadir
  replaceMethod(prisma, '$transaction', async (fn) =>
    fn(makeTx({ pendaftaran_toefl: { findFirst: async () => ({ id_pendaftaran: 101, status_kehadiran: 'hadir' }) } }))
  );
  const rDup = createResponse();
  await scanAbsensiToefl({ user: { id: 11 }, body: { token_qr: 'TFL-ABCD-EFGH' } }, rDup);
  assert.equal(rDup.statusCode, 409);

  // Happy path
  replaceMethod(prisma, '$transaction', async (fn) => fn(makeTx()));
  const rOk = createResponse();
  await scanAbsensiToefl({ user: { id: 11 }, body: { token_qr: 'tfl-abcd-efgh' } }, rOk);
  assert.equal(rOk.statusCode, 200);
  assert.equal(rOk.body.jenis, 'toefl');
  assert.equal(rOk.body.data.status_kehadiran, 'hadir');
});
