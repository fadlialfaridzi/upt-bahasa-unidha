import { describe, expect, it } from 'vitest';
import {
  formatRupiah,
  skalaNilaiPelatihan,
  statusEvaluasi,
} from '../src/config/pelatihan.js';

describe('konfigurasi pelatihan', () => {
  it('mengembalikan skala nilai sesuai jenis pelatihan', () => {
    expect(skalaNilaiPelatihan('toefl')).toMatchObject({ min: 217, maks: 677, mode: 'toefl' });
    expect(skalaNilaiPelatihan('ielts')).toMatchObject({ min: 0, maks: 9, step: 0.5 });
    expect(skalaNilaiPelatihan('lainnya')).toMatchObject({ min: 0, maks: 100, mode: 'angka' });
  });

  it('memformat nilai uang dan mengevaluasi status nilai', () => {
    expect(formatRupiah(50000)).toBe('Rp50.000');
    expect(statusEvaluasi(null, null)).toMatchObject({ key: 'belum_dinilai' });
    expect(statusEvaluasi(60, null)).toMatchObject({ key: 'pretest' });
    expect(statusEvaluasi(60, 75)).toMatchObject({ key: 'sudah_dinilai' });
  });
});
