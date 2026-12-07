import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { getTarifToefl, kategoriTarifToefl } from '../src/services/tarif-toefl.service.js';
import { ambangEws, persen, pertemuanRingkas, sinkronStatusKelas } from '../src/services/pelatihan.service.js';
import { parseJam, parseTanggal } from '../src/utils/waktu.js';

afterEach(() => mock.restoreAll());

test('getTarifToefl uses configured values and defaults for missing or invalid parameters', async () => {
  const db = {
    parameter_sistem: {
      findMany: async () => [
        { kunci: 'tarif_toefl_civitas', nilai: '75000' },
        { kunci: 'tarif_toefl_umum', nilai: 'invalid' },
      ],
    },
  };

  assert.deepEqual(await getTarifToefl(db), { civitas: 75000, umum: 60000 });
  assert.equal(kategoriTarifToefl('umum'), 'umum');
  assert.equal(kategoriTarifToefl('dosen'), 'civitas');
});

test('ambangEws falls back for missing, invalid, and non-positive configuration', async () => {
  assert.equal(await ambangEws({ parameter_sistem: { findUnique: async () => null } }), 75);
  assert.equal(await ambangEws({ parameter_sistem: { findUnique: async () => ({ nilai: '-1' }) } }), 75);
  assert.equal(await ambangEws({ parameter_sistem: { findUnique: async () => ({ nilai: '80' }) } }), 80);
});

test('persen handles zero denominator and rounds calculated values', () => {
  assert.equal(persen(2, 0), null);
  assert.equal(persen(1, 3), 33);
  assert.equal(persen(2, 3), 67);
});

test('pertemuanRingkas maps dates, time, nested display labels, and current status', () => {
  const now = { tanggal: parseTanggal('2026-06-08'), menit: 8 * 60 };
  const result = pertemuanRingkas({
    id_pertemuan: 9,
    id_kelas: 4,
    kelas_pelatihan: { nama_kelas: 'TOEFL A' },
    pertemuan_ke: 2,
    tanggal: parseTanggal('2026-06-08'),
    jam_mulai: parseJam('09:00'),
    jam_selesai: parseJam('10:00'),
    ruang: 'Aula',
    topik: 'Reading',
    pengajar: { nama_lengkap: 'Dosen A' },
    status_presensi: 'dibuka',
  }, now);

  assert.deepEqual(result, {
    id_pertemuan: 9,
    id_kelas: 4,
    nama_kelas: 'TOEFL A',
    pertemuan_ke: 2,
    tanggal: '2026-06-08',
    hari: 'Senin',
    jam_mulai: '09:00',
    jam_selesai: '10:00',
    ruang: 'Aula',
    topik: 'Reading',
    pengajar: 'Dosen A',
    status_presensi: 'dibuka',
    status: 'akan_datang',
  });
});

test('sinkronStatusKelas marks only fully scheduled classes whose meetings have ended', async () => {
  mock.method(Date, 'now', () => Date.parse('2026-06-08T05:00:00.000Z'));
  let update;
  const db = {
    kelas_pelatihan: {
      findMany: async () => [
        {
          id_kelas: 1,
          jumlah_pertemuan: 1,
          pertemuan_kelas: [{
            tanggal: parseTanggal('2026-06-08'),
            jam_mulai: parseJam('08:00'),
            jam_selesai: parseJam('09:00'),
          }],
        },
        {
          id_kelas: 2,
          jumlah_pertemuan: 2,
          pertemuan_kelas: [{
            tanggal: parseTanggal('2026-06-08'),
            jam_mulai: parseJam('08:00'),
            jam_selesai: parseJam('09:00'),
          }],
        },
        {
          id_kelas: 3,
          jumlah_pertemuan: 1,
          pertemuan_kelas: [{
            tanggal: parseTanggal('2026-06-08'),
            jam_mulai: parseJam('13:00'),
            jam_selesai: parseJam('14:00'),
          }],
        },
      ],
      updateMany: async (args) => { update = args; },
    },
  };

  await sinkronStatusKelas(db);

  assert.deepEqual(update, {
    where: { id_kelas: { in: [1] } },
    data: { status: 'selesai' },
  });
});
