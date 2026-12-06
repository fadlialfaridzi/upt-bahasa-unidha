import { describe, expect, it } from 'vitest';
import {
  hitungSkorToeflDariRaw,
  parseRawScore,
} from '../src/config/toeflConversion.js';

describe('konversi skor TOEFL', () => {
  it('menerima batas skor tiap section dan menolak skor di luar tabel resmi', () => {
    expect(parseRawScore('0', 'listening')).toMatchObject({ ok: true, nilai: 0 });
    expect(parseRawScore('40', 'structure')).toMatchObject({ ok: true, nilai: 40 });
    expect(parseRawScore('50', 'reading')).toMatchObject({ ok: true, nilai: 50 });
    expect(parseRawScore('41', 'structure').ok).toBe(false);
    expect(parseRawScore('1.5', 'reading').ok).toBe(false);
  });

  it('menghitung skor akhir dari raw score tiga section', () => {
    expect(hitungSkorToeflDariRaw({
      raw_listening: 50,
      raw_structure: 40,
      raw_reading: 50,
    })).toEqual({
      nilai_listening: 68,
      nilai_structure: 68,
      nilai_reading: 67,
      skor_toefl: 677,
    });
  });
});
