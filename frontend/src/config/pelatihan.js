// Label & pilihan enum modul pelatihan (sesuai enum di backend/prisma/schema.prisma).

export const JENIS_PELATIHAN = {
  toefl_preparation: 'TOEFL Preparation',
  toefl: 'TOEFL',
  ielts: 'IELTS',
  conversation: 'Conversation',
};

export const TIPE_KELAS = {
  kelas: 'Kelas reguler',
  intensif: 'Kelas intensif',
};

// Sama dengan backend/src/config/pelatihan.js
export const ATURAN_TIPE_KELAS = {
  kelas: {
    jumlahPertemuan: 20,
    minHariPerMinggu: 2,
    maxPertemuanPerMinggu: 3,
    keterangan: 'Reguler: tetap 20 pertemuan, 2–3 kali seminggu.',
  },
  intensif: {
    jumlahPertemuan: null,
    minHariPerMinggu: 1,
    maxPertemuanPerMinggu: null,
    keterangan: 'Intensif: jumlah & frekuensi pertemuan menyesuaikan kebutuhan peserta.',
  },
};

export const STATUS_KELAS = {
  dibuka: { label: 'Dibuka', badge: 'badge-success' },
  ditutup: { label: 'Pendaftaran ditutup', badge: 'badge-warning' },
  berjalan: { label: 'Berjalan', badge: 'badge-accent' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

export const toOptions = (map) =>
  Object.entries(map).map(([value, v]) => ({ value, label: typeof v === 'string' ? v : v.label }));

export const formatRupiah = (value) =>
  `Rp${Number(value || 0).toLocaleString('id-ID', { maximumFractionDigits: 0 })}`;

// Tanggal dari kolom @db.Date dikirim sebagai ISO UTC tengah malam -> format dengan zona UTC agar tidak bergeser.
export const formatTanggal = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  iso ? new Date(iso).toLocaleDateString('id-ID', { ...opts, timeZone: 'UTC' }) : '—';

export const toDateInput = (iso) => (iso ? iso.slice(0, 10) : '');

// Urutan tampilan hari (Senin dulu); value = Date.getUTCDay()
export const HARI = [
  { value: 1, label: 'Sen' },
  { value: 2, label: 'Sel' },
  { value: 3, label: 'Rab' },
  { value: 4, label: 'Kam' },
  { value: 5, label: 'Jum' },
  { value: 6, label: 'Sab' },
  { value: 0, label: 'Min' },
];

export const STATUS_PRESENSI = {
  dibuka: { label: 'Presensi dibuka', badge: 'badge-success' },
  ditutup: { label: 'Presensi ditutup', badge: 'badge-muted' },
};

export const STATUS_KEHADIRAN = {
  hadir: { label: 'Hadir', badge: 'badge-success' },
  izin: { label: 'Izin', badge: 'badge-warning' },
  sakit: { label: 'Sakit', badge: 'badge-accent' },
  alpha: { label: 'Alpha', badge: 'badge-danger' },
};

export function skalaNilaiPelatihan(jenis) {
  if (jenis === 'toefl_preparation' || jenis === 'toefl') {
    return { min: 217, maks: 677, step: 1, label: '217–677', mode: 'toefl' };
  }
  if (jenis === 'ielts') {
    return { min: 0, maks: 9, step: 0.5, label: '0–9', mode: 'angka' };
  }
  return { min: 0, maks: 100, step: 0.01, label: '0–100', mode: 'angka' };
}

/**
 * Status pencatatan nilai evaluasi pelatihan (tanpa indikator Lulus / Tidak lulus,
 * karena pelatihan bersifat persiapan/bimbel opsional).
 */
export function statusEvaluasi(nilaiPretest, nilaiAkhir) {
  const adaAkhir = nilaiAkhir !== null && nilaiAkhir !== undefined && nilaiAkhir !== '';
  const adaPre = nilaiPretest !== null && nilaiPretest !== undefined && nilaiPretest !== '';
  if (adaAkhir) {
    return { key: 'sudah_dinilai', label: 'Sudah dinilai', badge: 'badge-success' };
  }
  if (adaPre) {
    return { key: 'pretest', label: 'Pre-test tercatat', badge: 'badge-accent' };
  }
  return { key: 'belum_dinilai', label: 'Belum dinilai', badge: 'badge-muted' };
}

/**
 * Isi QR presensi (1 pertemuan = 1 QR): tautan ke halaman Presensi & EWS mahasiswa.
 * Pemindai di aplikasi membaca parameter `token`; kamera HP biasa membuka halaman ini lalu presensi
 * dikirim otomatis ke POST /api/pelatihan/presensi/scan.
 */
export const urlPresensiQr = (token) => `${window.location.origin}/dashboard/mahasiswa/presensi-ews?token=${encodeURIComponent(token)}`;

export const JENIS_BENTROK ={ pengajar: 'Pengajar', kegiatan: 'Kegiatan dosen', ruang: 'Ruang', kelas: 'Kelas' };

// Preset jadwal default pelatihan
export const PRESET_POLA_HARI = [
  { id: 'kelas_1', label: 'Kelas 1 (Senin, Rabu, Jumat)', shortLabel: 'Kelas 1 (Sen, Rab, Jum)', hari: [1, 3, 5] },
  { id: 'kelas_2', label: 'Kelas 2 (Selasa, Kamis, Sabtu)', shortLabel: 'Kelas 2 (Sel, Kam, Sab)', hari: [2, 4, 6] },
];

export const PRESET_SESI = [
  { id: 'sesi_1', label: 'Sesi 1 (09.00 – 11.00 Pagi)', shortLabel: 'Sesi 1: 09.00–11.00', jam_mulai: '09:00', jam_selesai: '11:00' },
  { id: 'sesi_2', label: 'Sesi 2 (13.30 – 15.30 Siang)', shortLabel: 'Sesi 2: 13.30–15.30', jam_mulai: '13:30', jam_selesai: '15:30' },
];

export const STATUS_WAKTU = {
  selesai: { label: 'Selesai', badge: 'badge-muted' },
  berlangsung: { label: 'Berlangsung', badge: 'badge-success' },
  akan_datang: { label: 'Akan datang', badge: 'badge-accent' },
};

/** "Hari ini" / "Besok" / "Sen, 24 Nov" untuk tanggal YYYY-MM-DD. */
export const tanggalRelatif = (iso, hari) => {
  const today = todayInput();
  const besok = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  if (iso === today) return 'Hari ini';
  if (iso === besok) return 'Besok';
  return `${hari ? `${hari.slice(0, 3)}, ` : ''}${formatTanggal(iso, { day: 'numeric', month: 'short' })}`;
};

export const todayInput = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
