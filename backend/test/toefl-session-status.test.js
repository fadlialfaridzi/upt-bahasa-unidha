import test from 'node:test';
import assert from 'node:assert/strict';
import { tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses } from '../src/services/toefl-session-status.service.js';

const req = { user: { id: 8 }, ip: '127.0.0.1' };

function createTransaction({ sesi, peserta, updateCount = 1 }) {
  const calls = { update: null, audit: null };
  return {
    calls,
    tx: {
      sesi_toefl: {
        findUnique: async () => sesi,
        updateMany: async (args) => {
          calls.update = args;
          return { count: updateCount };
        },
      },
      pendaftaran_toefl: {
        findMany: async () => peserta,
      },
      audit_log: {
        create: async (args) => { calls.audit = args; },
      },
    },
  };
}

const sesi = { id_sesi: 3, nama_sesi: 'TOEFL Juni', status: 'dijadwalkan' };
const pesertaHadirDinilai = {
  id_pendaftaran: 1,
  status_kehadiran: 'hadir',
  raw_listening: 30,
  raw_structure: 25,
  raw_reading: 28,
  nilai_listening: 51,
  nilai_structure: 49,
  nilai_reading: 46,
  skor_toefl: 487,
};

test('does not complete a missing session or a session outside the scheduled state', async () => {
  const missing = createTransaction({ sesi: null, peserta: [] });
  assert.equal(await tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses(missing.tx, req, 3), false);

  const wrongStatus = createTransaction({
    sesi: { ...sesi, status: 'terbuka' },
    peserta: [],
  });
  assert.equal(await tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses(wrongStatus.tx, req, 3), false);
});

test('waits until all verified participants have attendance and present participants have scores', async () => {
  for (const peserta of [
    [],
    [{ ...pesertaHadirDinilai, status_kehadiran: null }],
    [{ ...pesertaHadirDinilai, skor_toefl: null }],
  ]) {
    const tx = createTransaction({ sesi, peserta });
    assert.equal(await tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses(tx.tx, req, 3), false);
    assert.equal(tx.calls.update, null);
  }
});

test('marks the session complete and records an audit event after all participants are processed', async () => {
  const tx = createTransaction({
    sesi,
    peserta: [
      pesertaHadirDinilai,
      { ...pesertaHadirDinilai, id_pendaftaran: 2, status_kehadiran: 'izin' },
    ],
  });

  assert.equal(await tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses(tx.tx, req, 3), true);
  assert.deepEqual(tx.calls.update, {
    where: { id_sesi: 3, status: 'dijadwalkan' },
    data: { status: 'selesai' },
  });
  assert.equal(tx.calls.audit.data.aksi, 'selesai_otomatis_sesi_toefl');
  assert.equal(JSON.parse(tx.calls.audit.data.detail).peserta_hadir_dinilai, 1);
});

test('does not report success when the guarded update did not update a row', async () => {
  const tx = createTransaction({ sesi, peserta: [pesertaHadirDinilai], updateCount: 0 });
  assert.equal(await tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses(tx.tx, req, 3), false);
  assert.equal(tx.calls.audit, null);
});
