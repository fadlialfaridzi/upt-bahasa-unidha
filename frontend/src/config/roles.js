// Pemetaan role (tabel `role` di database) ke dashboard frontend.

export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  staf_upt: 'Admin UPT',
  pengajar: 'Dosen',
  peserta: 'Mahasiswa',
};

// Item menu:
// - Link langsung (General): { label, icon, path?, exact? }
// - Dropdown kategori (TOEFL / Pelatihan / Penerjemahan): { key, label, icon, children: [...] }
export const DASHBOARDS = {
  superadmin: {
    path: '/dashboard/super-admin',
    label: 'Super Admin',
    menu: [
      { label: 'Ringkasan', icon: 'grid', path: '/dashboard/super-admin' },
      { label: 'Akun & role', icon: 'users', path: '/dashboard/super-admin/users' },
      { label: 'Audit log', icon: 'history', path: '/dashboard/super-admin/audit-log' },
      {
        key: 'toefl',
        label: 'TOEFL',
        icon: 'graduation',
        children: [
          { label: 'Override TOEFL', icon: 'shield', path: '/dashboard/super-admin/override-toefl' },
          { label: 'Monitoring TOEFL', icon: 'chart', path: '/dashboard/super-admin/monitoring-toefl' },
        ],
      },
      {
        key: 'pelatihan',
        label: 'Pelatihan',
        icon: 'book',
        children: [
          { label: 'Monitoring Pelatihan', icon: 'book', path: '/dashboard/super-admin/monitoring-pelatihan' },
        ],
      },
      {
        key: 'penerjemahan',
        label: 'Penerjemahan',
        icon: 'languages',
        children: [
          { label: 'Monitoring Penerjemahan', icon: 'languages', path: '/dashboard/super-admin/monitoring-terjemahan' },
        ],
      },
      { label: 'Laporan keuangan', icon: 'wallet', path: '/dashboard/super-admin/laporan-keuangan' },
      { label: 'Parameter sistem', icon: 'sliders', path: '/dashboard/super-admin/parameter' },
      { label: 'Info akun', icon: 'user', path: '/dashboard/super-admin/akun' },
    ],
  },
  admin: {
    path: '/dashboard/admin',
    label: 'Admin UPT',
    menu: [
      { label: 'Ringkasan', icon: 'grid', path: '/dashboard/admin' },
      {
        key: 'toefl',
        label: 'TOEFL',
        icon: 'graduation',
        children: [
          { label: 'Sesi TOEFL', icon: 'calendar', path: '/dashboard/admin/toefl/sesi' },
          { label: 'Manajemen Pendaftar', icon: 'users', path: '/dashboard/admin/toefl/pendaftar' },
          { label: 'Pindah Jadwal TOEFL', icon: 'calendar', path: '/dashboard/admin/toefl/pindah-jadwal' },
          { label: 'Nilai TOEFL', icon: 'clipboard', path: '/dashboard/admin/toefl/nilai' },
        ],
      },
      {
        key: 'pelatihan',
        label: 'Pelatihan',
        icon: 'book',
        children: [
          { label: 'Kelas pelatihan', icon: 'book', path: '/dashboard/admin/kelas' },
          { label: 'Kuesioner pelatihan', icon: 'clipboard', path: '/dashboard/admin/kuesioner' },
        ],
      },
      {
        key: 'penerjemahan',
        label: 'Penerjemahan',
        icon: 'languages',
        children: [
          { label: 'Kelola terjemahan', icon: 'languages', path: '/dashboard/admin/terjemahan', exact: true },
          { label: 'Hasil terjemahan', icon: 'file', path: '/dashboard/admin/terjemahan/hasil' },
        ],
      },
      { label: 'Tagihan & pembayaran', icon: 'wallet', path: '/dashboard/admin/pembayaran' },
      { label: 'Sertifikat', icon: 'award', path: '/dashboard/admin/sertifikat' },
      { label: 'Analitik', icon: 'chart', path: '/dashboard/admin/analitik' },
      { label: 'Info akun', icon: 'user', path: '/dashboard/admin/akun' },
    ],
  },
  dosen: {
    path: '/dashboard/dosen',
    label: 'Dosen',
    menu: [
      { label: 'Ringkasan', icon: 'grid', path: '/dashboard/dosen' },
      { label: 'Jadwal kegiatan', icon: 'calendar', path: '/dashboard/dosen/jadwal' },
      {
        key: 'pelatihan',
        label: 'Pelatihan',
        icon: 'book',
        children: [
          { label: 'Kelas saya', icon: 'graduation', path: '/dashboard/dosen/kelas' },
          { label: 'Kuesioner evaluasi', icon: 'award', path: '/dashboard/dosen/kuesioner' },
        ],
      },
      {
        key: 'toefl',
        label: 'TOEFL',
        icon: 'graduation',
        children: [
          { label: 'Absensi TOEFL', icon: 'qr', path: '/dashboard/dosen/toefl/absensi' },
          { label: 'Nilai TOEFL', icon: 'clipboard', path: '/dashboard/dosen/toefl/nilai' },
        ],
      },
      {
        key: 'penerjemahan',
        label: 'Penerjemahan',
        icon: 'languages',
        children: [
          { label: 'Job order terjemahan', icon: 'languages', path: '/dashboard/dosen/penerjemahan' },
        ],
      },
      { label: 'Info akun', icon: 'user', path: '/dashboard/dosen/akun' },
    ],
  },
  mahasiswa: {
    path: '/dashboard/mahasiswa',
    label: 'Mahasiswa',
    menu: [
      { label: 'Ringkasan', icon: 'grid', path: '/dashboard/mahasiswa' },
      {
        key: 'toefl',
        label: 'TOEFL',
        icon: 'graduation',
        children: [
          { label: 'Tes TOEFL', icon: 'graduation', path: '/dashboard/mahasiswa/toefl', exact: true },
          { label: 'Riwayat TOEFL', icon: 'history', path: '/dashboard/mahasiswa/toefl/riwayat' },
          { label: 'Pindah Jadwal', icon: 'calendar', path: '/dashboard/mahasiswa/toefl/pindah-jadwal' },
        ],
      },
      {
        key: 'pelatihan',
        label: 'Pelatihan',
        icon: 'book',
        children: [
          { label: 'Daftar pelatihan', icon: 'book', path: '/dashboard/mahasiswa/pelatihan' },
          { label: 'Kelas saya', icon: 'users', path: '/dashboard/mahasiswa/kelas' },
        ],
      },
      {
        key: 'penerjemahan',
        label: 'Penerjemahan',
        icon: 'languages',
        children: [
          { label: 'Ajukan terjemahan', icon: 'plus', path: '/dashboard/mahasiswa/terjemahan/ajukan' },
          { label: 'Penerjemahan saya', icon: 'languages', path: '/dashboard/mahasiswa/terjemahan', exact: true },
        ],
      },
      { label: 'Tagihan', icon: 'wallet', path: '/dashboard/mahasiswa/tagihan' },
      { label: 'Sertifikat', icon: 'award', path: '/dashboard/mahasiswa/sertifikat' },
      { label: 'Info akun', icon: 'user', path: '/dashboard/mahasiswa/akun' },
      { label: 'Presensi & Absensi', icon: 'qr', path: '/dashboard/mahasiswa/presensi', highlight: true },
    ],
  },
};

const ROLE_TO_DASHBOARD = {
  super_admin: 'superadmin',
  staf_upt: 'admin',
  pengajar: 'dosen',
  peserta: 'mahasiswa',
};

export const dashboardKeyFor = (role) => ROLE_TO_DASHBOARD[role] ?? 'mahasiswa';
export const dashboardPathFor = (role) => DASHBOARDS[dashboardKeyFor(role)].path;
