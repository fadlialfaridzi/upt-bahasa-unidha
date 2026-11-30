// Helper bersama untuk dashboard pelatihan (dosen & peserta).
import { fmtJam, fmtTanggal, namaHari, sekarangWIB, statusWaktu } from '../utils/waktu.js';

const AMBANG_EWS_DEFAULT = 75;

const bacaParamAngka = async (db, kunci, fallback) => {
  const p = await db.parameter_sistem.findUnique({ where: { kunci } });
  const n = Number(p?.nilai);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Ambang kehadiran EWS (%) dari parameter_sistem, default 75. */
export const ambangEws = (db) => bacaParamAngka(db, 'ambang_ews_persen', AMBANG_EWS_DEFAULT);

/**
 * Sinkronisasi otomatis status kelas pelatihan:
 * 1. `dibuka` -> `berjalan` jika `tanggal_mulai` sudah tiba (<= hari ini WIB).
 * 2. `dibuka` / `ditutup` / `berjalan` -> `selesai` jika seluruh pertemuan yang dijadwalkan
 *    sudah genap (>= `jumlah_pertemuan`) dan semuanya telah terlaksana (`statusWaktu === 'selesai'`).
 */
export async function sinkronStatusKelas(db) {
  const now = sekarangWIB();
  await db.kelas_pelatihan.updateMany({
    where: {
      status: 'dibuka',
      tanggal_mulai: { not: null, lte: now.tanggal },
    },
    data: { status: 'berjalan' },
  });

  const kelasAktif = await db.kelas_pelatihan.findMany({
    where: { status: { in: ['dibuka', 'ditutup', 'berjalan'] } },
    select: {
      id_kelas: true,
      jumlah_pertemuan: true,
      pertemuan_kelas: { select: { tanggal: true, jam_mulai: true, jam_selesai: true } },
    },
  });

  const idsSelesai = kelasAktif
    .filter((k) => (
      k.jumlah_pertemuan > 0
      && k.pertemuan_kelas.length >= k.jumlah_pertemuan
      && k.pertemuan_kelas.every((p) => statusWaktu(p, now) === 'selesai')
    ))
    .map((k) => k.id_kelas);

  if (idsSelesai.length > 0) {
    await db.kelas_pelatihan.updateMany({
      where: { id_kelas: { in: idsSelesai } },
      data: { status: 'selesai' },
    });
  }
}

/** Bentuk respons satu pertemuan untuk dashboard. */
export const pertemuanRingkas = (p, now) => ({
  id_pertemuan: p.id_pertemuan,
  id_kelas: p.id_kelas,
  nama_kelas: p.kelas_pelatihan?.nama_kelas,
  pertemuan_ke: p.pertemuan_ke,
  tanggal: fmtTanggal(p.tanggal),
  hari: namaHari(p.tanggal),
  jam_mulai: fmtJam(p.jam_mulai),
  jam_selesai: fmtJam(p.jam_selesai),
  ruang: p.ruang,
  topik: p.topik,
  pengajar: p.pengajar?.nama_lengkap,
  status_presensi: p.status_presensi,
  status: statusWaktu(p, now),
});

/** Persentase dibulatkan, atau null jika penyebut 0. */
export const persen = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
