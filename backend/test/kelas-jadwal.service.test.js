import test from 'node:test';
import assert from 'node:assert/strict';
import { aksesKelas, notifikasiPesertaKelas } from '../src/services/ruang-kelas.service.js';
import { cekBatasMingguan, cekBentrok, daftarRuang, tanggalDariPola } from '../src/services/jadwal.service.js';
import { parseJam, parseTanggal } from '../src/utils/waktu.js';

test('aksesKelas grants only the role-specific class permissions', async () => {
  const db = {
    pertemuan_kelas: { count: async () => 1 },
    pendaftaran_pelatihan: { count: async () => 0 },
  };
  assert.equal(await aksesKelas(db, { role: 'pengajar', id: 2 }, 9), 'kelola');
  assert.equal(await aksesKelas(db, { role: 'peserta', id: 3 }, 9), null);
  assert.equal(await aksesKelas(db, { role: 'staf_upt' }, 9), 'lihat');
  assert.equal(await aksesKelas(db, { role: 'super_admin' }, 9), 'lihat');
  assert.equal(await aksesKelas(db, { role: 'unknown' }, 9), null);
});

test('notifikasiPesertaKelas skips empty classes and trims/truncates notification text', async () => {
  let created;
  const db = {
    pendaftaran_pelatihan: {
      findMany: async () => [{ id_pengguna: 4 }, { id_pengguna: 5 }],
    },
    notifikasi: { createMany: async (args) => { created = args; } },
  };
  const title = 'T'.repeat(120);
  const message = `  ${'Pesan '.repeat(60)}   `;

  assert.equal(await notifikasiPesertaKelas(db, 12, {
    tipe: 'materi',
    judul: title,
    pesan: message,
  }), 2);
  assert.equal(created.data[0].jenis, 'kelas:12:materi');
  assert.equal(created.data[0].judul.length, 100);
  assert.equal(created.data[0].pesan.length, 255);
  assert.equal(created.data[0].pesan.includes('  '), false);
});

test('tanggalDariPola returns the requested weekdays in chronological order', () => {
  const dates = tanggalDariPola(parseTanggal('2026-06-08'), [1, 3], 3);
  assert.deepEqual(dates.map((date) => date.toISOString().slice(0, 10)), [
    '2026-06-08',
    '2026-06-10',
    '2026-06-15',
  ]);
});

test('cekBatasMingguan counts existing and proposed meetings by Monday-based week', async () => {
  const db = {
    pertemuan_kelas: {
      findMany: async () => [
        { tanggal: parseTanggal('2026-06-08') },
        { tanggal: parseTanggal('2026-06-10') },
      ],
    },
  };
  const overLimit = await cekBatasMingguan(db, 1, [parseTanggal('2026-06-12')], 2);
  assert.deepEqual(overLimit, { minggu: '2026-06-08', jumlah: 3 });
  assert.equal(await cekBatasMingguan(db, 1, [], 2), null);
});

test('daftarRuang merges standard and stored rooms without case-insensitive duplicates', async () => {
  const db = {
    pertemuan_kelas: { findMany: async () => [{ ruang: ' lab bahasa 1 ' }, { ruang: 'Ruang Baru' }] },
    sesi_toefl: { findMany: async () => [{ ruang: 'RUANG BARU' }] },
  };
  const rooms = await daftarRuang(db);
  assert.equal(rooms.filter((room) => room.toLowerCase() === 'lab bahasa 1').length, 1);
  assert.equal(rooms.filter((room) => room.toLowerCase() === 'ruang baru').length, 1);
});

test('cekBentrok identifies overlapping class, teacher, and room reservations', async () => {
  const date = parseTanggal('2026-06-08');
  const start = parseJam('09:00');
  const end = parseJam('10:00');
  const db = {
    kelas_pelatihan: { findMany: async () => [] },
    pertemuan_kelas: {
      findMany: async () => [{
        id_kelas: 4,
        id_pengajar: 9,
        pertemuan_ke: 2,
        tanggal: date,
        jam_mulai: parseJam('09:30'),
        jam_selesai: parseJam('10:30'),
        ruang: 'Lab 1',
        kelas_pelatihan: { nama_kelas: 'TOEFL A' },
        pengajar: { nama_lengkap: 'Dosen A' },
      }],
    },
    sesi_toefl: { findMany: async () => [] },
    kegiatan_dosen: { findMany: async () => [] },
    pengguna: { findMany: async () => [{ id_pengguna: 9, nama_lengkap: 'Dosen A' }] },
  };
  const [conflicts] = await cekBentrok(db, [{
    id_kelas: 4,
    id_pengajar: 9,
    tanggal: date,
    jam_mulai: start,
    jam_selesai: end,
    ruang: 'lab 1',
  }]);

  assert.deepEqual(conflicts.map((item) => item.jenis).sort(), ['kelas', 'pengajar', 'ruang']);
});
