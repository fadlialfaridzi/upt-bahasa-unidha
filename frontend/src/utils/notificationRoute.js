import { dashboardPathFor } from '../config/roles.js';

/**
 * Menentukan rute tujuan ketika pengguna mengklik item notifikasi pada topbar dashboard.
 * Aman terhadap payload notifikasi yang tidak lengkap (null/undefined/field kosong).
 */
export function resolveNotificationTarget(item, role) {
  const jenis = typeof item?.jenis === 'string' ? item.jenis : '';
  const judul = typeof item?.judul === 'string' ? item.judul : '';
  const isAdmin = role === 'staf_upt';

  // Notifikasi override kuota TOEFL (Issue #80)
  if (jenis === 'override_toefl') {
    if (role === 'super_admin') return '/dashboard/super-admin/override-toefl';
    if (role === 'staf_upt') return '/dashboard/admin/toefl/sesi';
    return role ? dashboardPathFor(role) : '/dashboard/mahasiswa';
  }

  // Notifikasi ruang kelas: jenis 'kelas:<id_kelas>:<pengumuman|materi>'
  const kelasNotif = /^kelas:(\d+):/.exec(jenis);
  if (kelasNotif) {
    return `/dashboard/mahasiswa/kelas/${kelasNotif[1]}`;
  }

  // Notifikasi penerjemahan
  if (jenis.startsWith('terjemahan_')) {
    if (role === 'pengajar') return '/dashboard/dosen/penerjemahan';
    if (role === 'staf_upt') return '/dashboard/admin/terjemahan';
    return '/dashboard/mahasiswa/terjemahan';
  }

  // Notifikasi pembayaran TOEFL
  if (jenis === 'pembayaran_toefl') {
    return isAdmin ? '/dashboard/admin/pembayaran?jenis_layanan=toefl' : '/dashboard/mahasiswa/toefl?mode=lanjut';
  }

  if (jenis === 'pengawas_toefl') {
    return role === 'pengajar' ? '/dashboard/dosen/toefl/absensi' : '/dashboard/admin/toefl/sesi';
  }

  if (jenis === 'jadwal_toefl') {
    return role === 'peserta' ? '/dashboard/mahasiswa/toefl?mode=lanjut' : role ? dashboardPathFor(role) : '/dashboard/mahasiswa';
  }

  // Notifikasi angsuran / cicilan
  if (jenis.startsWith('angsuran:')) {
    return '/dashboard/mahasiswa/tagihan';
  }

  if (jenis === 'pindah_jadwal_toefl') {
    if (role === 'staf_upt') return '/dashboard/admin/toefl/pindah-jadwal';
    return role === 'peserta' ? '/dashboard/mahasiswa/toefl/pindah-jadwal' : role ? dashboardPathFor(role) : '/dashboard/mahasiswa';
  }

  // Notifikasi pembayaran / verifikasi umum
  const isPaymentNotification = jenis === 'pembayaran'
    || judul.includes('verifikasi')
    || judul.includes('pembayaran');
  if (isPaymentNotification) {
    return isAdmin ? '/dashboard/admin/pembayaran' : '/dashboard/mahasiswa/tagihan';
  }

  return '/dashboard/mahasiswa';
}

export function resolveNotificationIcon(item) {
  const jenis = typeof item?.jenis === 'string' ? item.jenis : '';
  if (jenis === 'override_toefl') return 'shield';
  if (jenis === 'pengawas_toefl') return 'qr';
  if (jenis === 'jadwal_toefl' || jenis === 'pindah_jadwal_toefl') return 'calendar';
  if (jenis.startsWith('angsuran:')) return 'wallet';
  if (jenis.startsWith('terjemahan_')) return 'languages';
  if (jenis.startsWith('kelas:')) {
    if (jenis.endsWith(':materi')) return 'book';
    if (jenis.endsWith(':nilai')) return 'clipboard';
    return 'megaphone';
  }
  return 'wallet';
}
