import { describe, expect, it } from 'vitest';
import {
  formatDurasiTerjemahan,
  hitungEstimasiTerjemahan,
  resolveKategoriTerjemahan,
} from '../src/utils/terjemahanAturan.js';

describe('aturan estimasi penerjemahan frontend', () => {
  it('mengategorikan nama dokumen resmi dan nama lama', () => {
    expect(resolveKategoriTerjemahan('Transkrip nilai').key).toBe('dokumen_legal');
    expect(resolveKategoriTerjemahan('Abstrak penelitian').key).toBe('abstract_questionnaire');
    expect(resolveKategoriTerjemahan('Jurnal').key).toBe('artikel_buku');
  });

  it('menghitung tarif dan perpindahan tier durasi', () => {
    expect(hitungEstimasiTerjemahan({ jenisDokumen: 'legal', jumlahHalaman: 10 })).toMatchObject({
      estimasi_biaya: 1000000,
      estimasi_hari: 3,
      perlu_tenggat_manual: false,
    });
    expect(hitungEstimasiTerjemahan({ jenisDokumen: 'legal', jumlahHalaman: 11 }).estimasi_hari).toBe(5);
  });

  it('meminta tenggat manual setelah batas otomatis dan menolak jumlah halaman invalid', () => {
    expect(hitungEstimasiTerjemahan({ jenisDokumen: 'legal', jumlahHalaman: 51 })).toMatchObject({
      estimasi_hari: null,
      perlu_tenggat_manual: true,
    });
    expect(hitungEstimasiTerjemahan({ jumlahHalaman: 0 })).toBeNull();
    expect(formatDurasiTerjemahan(null)).toBe('Ditentukan manual oleh Admin');
  });
});
