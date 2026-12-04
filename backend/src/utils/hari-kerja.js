// Hitungan hari kerja: Sabtu, Minggu, dan tanggal merah tidak dihitung.
// Semua tanggal memakai Date UTC tengah malam (lihat utils/waktu.js).
import { fmtTanggal, tambahHari } from './waktu.js';

// Hari libur nasional menurut SKB 3 Menteri (cuti bersama tidak dimasukkan).
// Perbarui daftar ini setiap pemerintah menerbitkan SKB tahun berikutnya.
export const HARI_LIBUR_NASIONAL = new Set([
  // 2026
  '2026-01-01', '2026-01-16', '2026-02-17', '2026-03-19', '2026-03-21', '2026-03-22',
  '2026-04-03', '2026-04-05', '2026-05-01', '2026-05-14', '2026-05-27', '2026-05-31',
  '2026-06-01', '2026-06-16', '2026-08-17', '2026-08-25', '2026-12-25',
  // 2027
  '2027-01-01', '2027-01-05', '2027-02-06', '2027-03-08', '2027-03-10', '2027-03-11',
  '2027-03-26', '2027-03-28', '2027-05-01', '2027-05-06', '2027-05-17', '2027-05-20',
  '2027-06-01', '2027-06-06', '2027-08-15', '2027-08-17', '2027-12-25', '2027-12-26',
]);

export const isHariKerja = (tgl) => {
  const hari = tgl.getUTCDay();
  return hari !== 0 && hari !== 6 && !HARI_LIBUR_NASIONAL.has(fmtTanggal(tgl));
};

/** Tanggal hari kerja ke-`jumlah` setelah `mulai` (hari `mulai` sendiri tidak dihitung). */
export const tambahHariKerja = (mulai, jumlah) => {
  let tgl = mulai;
  let sisa = jumlah;
  while (sisa > 0) {
    tgl = tambahHari(tgl, 1);
    if (isHariKerja(tgl)) sisa -= 1;
  }
  return tgl;
};

/** Banyaknya hari kerja setelah `dari` sampai dengan `sampai`; 0 jika `sampai` tidak lewat dari `dari`. */
export const hitungHariKerja = (dari, sampai) => {
  let jumlah = 0;
  for (let tgl = tambahHari(dari, 1); tgl <= sampai; tgl = tambahHari(tgl, 1)) {
    if (isHariKerja(tgl)) jumlah += 1;
  }
  return jumlah;
};
