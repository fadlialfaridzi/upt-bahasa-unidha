// Aturan Layanan Penerjemahan: lama pengerjaan (hari kerja) dan countdown job order.
import { hitungHariKerja, isHariKerja, tambahHariKerja } from '../utils/hari-kerja.js';
import { fmtTanggal, sekarangWIB, tanggalWIB } from '../utils/waktu.js';
import { hitungEstimasiTerjemahan } from '../utils/terjemahan-aturan.js';

export const MAKS_HARI_PENGERJAAN = 10;
export const HARI_PENGERJAAN_REVISI = 3;

/** Lama pengerjaan dalam hari kerja, atau null jika harus ditentukan manual oleh admin. */
export const durasiPengerjaan = (jenisDokumen, jumlahLembar) =>
  hitungEstimasiTerjemahan({ jenisDokumen, jumlahHalaman: jumlahLembar })?.estimasi_hari ?? null;

/** Tenggat otomatis & tanggal manual terjauh jika job dialokasikan pada `hariIni`. */
export const aturanTenggat = (jenisDokumen, jumlahLembar, hariIni = sekarangWIB().tanggal) => {
  const durasi = durasiPengerjaan(jenisDokumen, jumlahLembar);
  return {
    durasi,
    tenggat_otomatis: durasi ? fmtTanggal(tambahHariKerja(hariIni, durasi)) : null,
    tenggat_maksimal: fmtTanggal(tambahHariKerja(hariIni, MAKS_HARI_PENGERJAAN)),
  };
};

export const validasiTenggatManual = (tenggat, hariIni = sekarangWIB().tanggal) => {
  if (!isHariKerja(tenggat)) return 'Tanggal tenggat harus jatuh pada hari kerja';
  if (hitungHariKerja(hariIni, tenggat) > MAKS_HARI_PENGERJAAN) {
    return `Tenggat maksimal ${MAKS_HARI_PENGERJAAN} hari kerja sejak penugasan`;
  }
  return null;
};

const waktuRevisiTerakhir = (riwayat, sebelum) => (riwayat || [])
  .filter((item) => item.status === 'revisi' && (!sebelum || item.waktu <= sebelum))
  .reduce((terbaru, item) => (!terbaru || item.waktu > terbaru ? item.waktu : terbaru), null);

const tenggatRevisi = (waktuAjuan) => tambahHariKerja(tanggalWIB(waktuAjuan), HARI_PENGERJAAN_REVISI);

/**
 * Countdown satu job order. `job` perlu menyertakan pesanan_terjemahan.status
 * dan pesanan_terjemahan.riwayat_status_terjemahan.
 */
export const infoWaktuJob = (job, hariIni = sekarangWIB().tanggal) => {
  const pesanan = job.pesanan_terjemahan;
  const riwayat = pesanan.riwayat_status_terjemahan;
  const selesai = pesanan.status === 'selesai';
  const revisiAjuan = selesai
    ? waktuRevisiTerakhir(riwayat, job.tanggal_unggah_hasil)
    : job.catatan_revisi ? waktuRevisiTerakhir(riwayat) : null;
  const tenggat = revisiAjuan ? tenggatRevisi(revisiAjuan) : job.tenggat;
  const dasar = { tenggat: fmtTanggal(tenggat), revisi: Boolean(revisiAjuan) };
  const jenisKerja = revisiAjuan ? 'revisi' : 'pengerjaan';

  if (selesai) {
    const terlambat = Boolean(job.tanggal_unggah_hasil) && tanggalWIB(job.tanggal_unggah_hasil) > tenggat;
    return {
      ...dasar,
      sisa_hari: null,
      tingkat: terlambat ? 'terlambat' : 'selesai',
      label: terlambat ? 'Selesai terlambat' : 'Selesai tepat waktu',
    };
  }

  if (hariIni > tenggat) {
    const lewat = hitungHariKerja(tenggat, hariIni);
    return {
      ...dasar,
      sisa_hari: -lewat,
      tingkat: 'terlambat',
      label: lewat ? `Terlambat ${lewat} hari kerja` : 'Melewati tenggat',
    };
  }

  const sisa = hitungHariKerja(hariIni, tenggat);
  const hariTerakhir = sisa === 0;
  return {
    ...dasar,
    sisa_hari: sisa,
    tingkat: sisa <= 1 ? 'peringatan' : 'aman',
    label: hariTerakhir ? `Hari terakhir ${jenisKerja}` : `Sisa ${sisa} hari ${jenisKerja}`,
  };
};
