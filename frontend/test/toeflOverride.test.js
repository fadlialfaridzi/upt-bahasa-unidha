import { describe, expect, it } from 'vitest';
import { evaluasiRilisSesi, getOverrideSesi } from '../src/utils/toeflOverride.js';

const sesiLengkap = {
  id_sesi: 12,
  status: 'terbuka',
  kuota_min: 5,
  tanggal: '2026-12-10',
  jam_mulai: '08:00',
  jam_selesai: '10:00',
  ruang: 'Aula',
};

describe('kelayakan rilis sesi TOEFL', () => {
  it('mengizinkan rilis saat kuota terpenuhi dan jadwal valid', () => {
    expect(evaluasiRilisSesi(sesiLengkap, 5)).toMatchObject({
      canRelease: true,
      viaOverride: false,
      reason: null,
    });
  });

  it('mensyaratkan persetujuan override saat kuota belum terpenuhi', () => {
    expect(evaluasiRilisSesi(sesiLengkap, 4).canRelease).toBe(false);
    expect(evaluasiRilisSesi({
      ...sesiLengkap,
      override_terakhir: { id_sesi: 12, status: 'disetujui' },
    }, 4)).toMatchObject({ canRelease: true, viaOverride: true });
  });

  it('tidak memakai override milik sesi lain dan tetap menolak jadwal tidak valid', () => {
    expect(getOverrideSesi({
      ...sesiLengkap,
      override_terakhir: { id_sesi: 99, status: 'disetujui' },
    })).toBeNull();
    expect(evaluasiRilisSesi({ ...sesiLengkap, jam_selesai: '07:00' }, 5)).toMatchObject({
      canRelease: false,
      reason: 'Waktu selesai harus setelah waktu mulai.',
    });
  });
});
