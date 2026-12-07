import { describe, expect, it } from 'vitest';
import { validasiDataDiri } from '../src/utils/dataDiriToefl.js';

const dataValid = {
  nama_lengkap: 'Siti Aminah',
  nik: '1234567890123456',
  tempat_lahir: 'Padang',
  tanggal_lahir: '1995-04-12',
  jenis_kelamin: 'P',
  no_hp: '+628123456789',
  nim: '2311523003',
  program_studi: 'Sastra Inggris',
};

describe('validasi data diri TOEFL frontend', () => {
  it('menerima data peserta civitas lengkap', () => {
    expect(validasiDataDiri(dataValid, 'mahasiswa')).toEqual({});
  });

  it('tidak mewajibkan NIM dan program studi untuk peserta umum', () => {
    const { nim, program_studi, ...umum } = dataValid;
    expect(validasiDataDiri(umum, 'umum')).toEqual({});
  });

  it('menolak tanggal kalender yang tidak valid', () => {
    expect(validasiDataDiri({ ...dataValid, tanggal_lahir: '2001-02-31' }, 'umum'))
      .toHaveProperty('tanggal_lahir');
  });
});
