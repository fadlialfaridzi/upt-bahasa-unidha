import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aturanTenggat,
  durasiPengerjaan,
  validasiTenggatManual,
} from '../src/services/aturan-terjemahan.service.js';

test('aturanTenggat returns automatic and maximum dates using working days', () => {
  const result = aturanTenggat('legal', 10, new Date('2026-01-05T00:00:00.000Z'));
  assert.equal(result.durasi, 3);
  assert.equal(result.tenggat_otomatis, '2026-01-08');
  assert.equal(result.tenggat_maksimal, '2026-01-20');
});

test('durasiPengerjaan returns null for manual-deadline sizes and invalid counts', () => {
  assert.equal(durasiPengerjaan('legal', 51), null);
  assert.equal(durasiPengerjaan('legal', 0), null);
});

test('validasiTenggatManual rejects non-working and over-limit deadlines', () => {
  const base = new Date('2026-01-05T00:00:00.000Z');
  assert.equal(validasiTenggatManual(new Date('2026-01-10T00:00:00.000Z'), base), 'Tanggal tenggat harus jatuh pada hari kerja');
  assert.equal(validasiTenggatManual(new Date('2026-01-21T00:00:00.000Z'), base), 'Tenggat maksimal 10 hari kerja sejak penugasan');
  assert.equal(validasiTenggatManual(new Date('2026-01-20T00:00:00.000Z'), base), null);
});
