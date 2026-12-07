import test from 'node:test';
import assert from 'node:assert/strict';
import {
  awalMinggu,
  fmtTanggal,
  namaHari,
  parseJam,
  parseTanggal,
  statusWaktu,
} from '../src/utils/waktu.js';
import { hitungHariKerja, isHariKerja, tambahHariKerja } from '../src/utils/hari-kerja.js';

test('parseTanggal and parseJam accept valid values and reject invalid calendar/time values', () => {
  assert.equal(fmtTanggal(parseTanggal('2026-02-28')), '2026-02-28');
  assert.equal(parseTanggal('2026-02-29'), null);
  assert.equal(parseTanggal('2026/02/28'), null);
  assert.equal(parseJam('23:59').toISOString(), '1970-01-01T23:59:00.000Z');
  assert.equal(parseJam('24:00'), null);
});

test('date helpers use UTC dates and Monday as the start of the week', () => {
  const date = parseTanggal('2026-12-06');
  assert.equal(namaHari(date), 'Minggu');
  assert.equal(fmtTanggal(awalMinggu(date)), '2026-11-30');
});

test('meeting status uses the WIB minute window and date boundaries', () => {
  const date = parseTanggal('2026-06-08');
  const previous = parseTanggal('2026-06-07');
  const next = parseTanggal('2026-06-09');
  const now = { tanggal: date, menit: 9 * 60 + 30 };

  assert.equal(statusWaktu({
    tanggal: previous,
    jam_mulai: parseJam('09:00'),
    jam_selesai: parseJam('10:00'),
  }, now), 'selesai');
  assert.equal(statusWaktu({
    tanggal: date,
    jam_mulai: parseJam('09:00'),
    jam_selesai: parseJam('10:00'),
  }, now), 'berlangsung');
  assert.equal(statusWaktu({
    tanggal: date,
    jam_mulai: parseJam('10:00'),
    jam_selesai: parseJam('11:00'),
  }, now), 'akan_datang');
  assert.equal(statusWaktu({
    tanggal: next,
    jam_mulai: parseJam('09:00'),
    jam_selesai: parseJam('10:00'),
  }, now), 'akan_datang');
});

test('working-day helpers skip weekends and national holidays', () => {
  assert.equal(isHariKerja(parseTanggal('2026-01-01')), false);
  assert.equal(isHariKerja(parseTanggal('2026-01-02')), true);
  assert.equal(fmtTanggal(tambahHariKerja(parseTanggal('2026-01-02'), 1)), '2026-01-05');
  assert.equal(hitungHariKerja(parseTanggal('2026-01-02'), parseTanggal('2026-01-05')), 1);
  assert.equal(hitungHariKerja(parseTanggal('2026-01-05'), parseTanggal('2026-01-04')), 0);
});
