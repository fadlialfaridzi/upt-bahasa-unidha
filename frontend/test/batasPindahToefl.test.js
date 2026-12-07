import { describe, expect, it } from 'vitest';
import {
  batasPengajuanPindah,
  formatBatasPindah,
  masihDalamBatasPindah,
} from '../src/utils/batasPindahToefl.js';

describe('batas pengajuan pindah jadwal TOEFL', () => {
  it('menetapkan batas pada hari kerja sebelum ujian, pukul 15 WIB', () => {
    expect(batasPengajuanPindah('2026-06-07').toISOString()).toBe('2026-06-05T08:00:00.000Z');
    expect(batasPengajuanPindah('invalid')).toBeNull();
  });

  it('menganggap batas waktu sebagai eksklusif dan memformat tanggal', () => {
    expect(masihDalamBatasPindah('2026-06-07', new Date('2026-06-05T07:59:59.999Z'))).toBe(true);
    expect(masihDalamBatasPindah('2026-06-07', new Date('2026-06-05T08:00:00.000Z'))).toBe(false);
    expect(formatBatasPindah('invalid')).toBe('tanggal ujian belum ditentukan');
  });
});
