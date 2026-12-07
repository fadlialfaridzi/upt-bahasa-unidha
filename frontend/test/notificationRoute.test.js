import { describe, expect, it } from 'vitest';
import {
  resolveNotificationIcon,
  resolveNotificationTarget,
} from '../src/utils/notificationRoute.js';

describe('rute notifikasi', () => {
  it('mengarahkan notifikasi sesuai jenis layanan dan peran', () => {
    expect(resolveNotificationTarget({ jenis: 'override_toefl' }, 'super_admin'))
      .toBe('/dashboard/super-admin/override-toefl');
    expect(resolveNotificationTarget({ jenis: 'terjemahan_tugas' }, 'pengajar'))
      .toBe('/dashboard/dosen/penerjemahan');
    expect(resolveNotificationTarget({ jenis: 'pembayaran_toefl' }, 'staf_upt'))
      .toBe('/dashboard/admin/pembayaran?jenis_layanan=toefl');
  });

  it('menangani payload kosong dan menentukan ikon berdasarkan jenis', () => {
    expect(resolveNotificationTarget(null, null)).toBe('/dashboard/mahasiswa');
    expect(resolveNotificationIcon({ jenis: 'kelas:4:materi' })).toBe('book');
    expect(resolveNotificationIcon({ jenis: 'override_toefl' })).toBe('shield');
  });
});
