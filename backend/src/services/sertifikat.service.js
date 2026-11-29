// Layanan sertifikat UPT Bahasa UNIDHA:
//   - Validasi sertifikat publik (Issue #41)
//   - Daftar & cetak sertifikat peserta (Issue #37)
//   - Helper penerbitan sertifikat TOEFL oleh Admin (Issue #123)
import crypto from 'node:crypto';
import prisma from '../lib/prisma.js';
import { fmtTanggal, sekarangWIB, tanggalWIB } from '../utils/waktu.js';

export const STATUS_VALIDASI = {
  VALID: 'valid',
  TIDAK_DITEMUKAN: 'tidak_ditemukan',
  DICABUT: 'dicabut',
  KEDALUWARSA: 'kedaluwarsa',
};

const LABEL_JENIS_PELATIHAN = {
  toefl_preparation: 'TOEFL Preparation',
  toefl: 'TOEFL',
  ielts: 'IELTS',
  conversation: 'Conversation',
};

// Projection ketat: hanya mengambil field publik yang diperlukan.
// kode_verifikasi, file_path, email, no_hp, password_hash, dan data pribadi lain tidak pernah dipilih.
const SERTIFIKAT_PUBLIC_SELECT = {
  id_sertifikat: true,
  no_sertifikat: true,
  hasil_ringkas: true,
  tanggal_terbit: true,
  berlaku_sampai: true,
  status: true,
  pendaftaran_toefl: {
    select: {
      pengguna: { select: { nama_lengkap: true } },
      sesi_toefl: { select: { nama_sesi: true, tanggal: true } },
    },
  },
  pendaftaran_pelatihan: {
    select: {
      pengguna: { select: { nama_lengkap: true } },
      kelas_pelatihan: { select: { nama_kelas: true, jenis_pelatihan: true } },
    },
  },
};

/**
 * Normalisasi input nomor sertifikat atau kode verifikasi.
 * Jika input berupa URL hasil scan QR yang membawa query param kode/kode_verifikasi/no_sertifikat/q,
 * ekstrak nilai parameternya; nomor sertifikat biasa (termasuk yang mengandung '/') dipertahankan utuh.
 */
export function normalisasiInputValidasi(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      for (const key of ['kode_verifikasi', 'kode', 'no_sertifikat', 'q']) {
        const val = parsed.searchParams.get(key);
        if (val && val.trim()) return val.trim();
      }
      const matchPath = parsed.pathname.match(/\/validasi-sertifikat\/([^/]+)\/?$/i);
      if (matchPath?.[1]) {
        return decodeURIComponent(matchPath[1]).trim();
      }
    } catch {
      // Bukan URL valid -> gunakan nilai trimmed apa adanya
    }
  }

  return trimmed;
}

/**
 * Cek apakah tanggal berlaku_sampai (@db.Date, tersimpan sebagai UTC midnight)
 * sudah terlewati berdasarkan tanggal kalender WIB (UTC+7).
 * Sertifikat masih dianggap berlaku sepanjang hari pada tanggal berlaku_sampai (inklusif).
 */
export function cekKedaluwarsaWIB(berlakuSampai, nowWib = sekarangWIB()) {
  if (!berlakuSampai) return false;
  const tglBatas = berlakuSampai instanceof Date ? berlakuSampai : new Date(berlakuSampai);
  if (Number.isNaN(tglBatas.getTime())) return false;

  const hariBatas = fmtTanggal(tglBatas);
  const hariIniWib = fmtTanggal(nowWib.tanggal);
  return hariBatas < hariIniWib;
}

/**
 * Susun ringkasan informasi sertifikat publik yang aman untuk verifikator.
 */
function bentukInfoPublik(sertifikat) {
  let namaPemilik = null;
  let jenisLayanan = 'UPT Bahasa';
  let program = null;

  if (sertifikat.pendaftaran_toefl) {
    namaPemilik = sertifikat.pendaftaran_toefl.pengguna?.nama_lengkap ?? null;
    jenisLayanan = 'TOEFL';
    program = sertifikat.pendaftaran_toefl.sesi_toefl?.nama_sesi ?? 'Tes TOEFL';
  } else if (sertifikat.pendaftaran_pelatihan) {
    namaPemilik = sertifikat.pendaftaran_pelatihan.pengguna?.nama_lengkap ?? null;
    jenisLayanan = 'Pelatihan';
    const kelas = sertifikat.pendaftaran_pelatihan.kelas_pelatihan;
    program = kelas?.nama_kelas
      ?? LABEL_JENIS_PELATIHAN[kelas?.jenis_pelatihan]
      ?? 'Pelatihan Bahasa';
  }

  const berlakuSampaiDate = sertifikat.berlaku_sampai ? new Date(sertifikat.berlaku_sampai) : null;
  const berlakuSampaiFmt = berlakuSampaiDate && !Number.isNaN(berlakuSampaiDate.getTime())
    ? fmtTanggal(berlakuSampaiDate)
    : null;

  return {
    no_sertifikat: sertifikat.no_sertifikat,
    nama_pemilik: namaPemilik,
    jenis_layanan: jenisLayanan,
    program,
    hasil_ringkas: sertifikat.hasil_ringkas,
    tanggal_terbit: sertifikat.tanggal_terbit,
    berlaku_sampai: berlakuSampaiFmt,
    status_sertifikat: sertifikat.status,
  };
}

/**
 * Validasi sertifikat berdasarkan nomor sertifikat atau kode verifikasi QR.
 *
 * @param {{ kode?: string, no_sertifikat?: string, kode_verifikasi?: string }} params
 * @param {{ nowWib?: { tanggal: Date, menit: number } }} [options]
 */
export async function validasiSertifikatPublik(params = {}, options = {}) {
  const noSertifikat = normalisasiInputValidasi(params.no_sertifikat);
  const kodeVerifikasi = normalisasiInputValidasi(params.kode_verifikasi);
  const kodeUmum = normalisasiInputValidasi(params.kode);

  let where = null;

  if (kodeVerifikasi) {
    if (kodeVerifikasi.length > 64) {
      return {
        valid: false,
        status: STATUS_VALIDASI.TIDAK_DITEMUKAN,
        message: 'Sertifikat tidak ditemukan atau tidak valid',
        data: null,
      };
    }
    where = { kode_verifikasi: kodeVerifikasi };
  } else if (noSertifikat) {
    if (noSertifikat.length > 40) {
      return {
        valid: false,
        status: STATUS_VALIDASI.TIDAK_DITEMUKAN,
        message: 'Sertifikat tidak ditemukan atau tidak valid',
        data: null,
      };
    }
    where = { no_sertifikat: { equals: noSertifikat, mode: 'insensitive' } };
  } else if (kodeUmum) {
    const orConditions = [];
    if (kodeUmum.length <= 40) {
      orConditions.push({ no_sertifikat: { equals: kodeUmum, mode: 'insensitive' } });
    }
    if (kodeUmum.length <= 64) {
      orConditions.push({ kode_verifikasi: kodeUmum });
    }
    if (orConditions.length === 0) {
      return {
        valid: false,
        status: STATUS_VALIDASI.TIDAK_DITEMUKAN,
        message: 'Sertifikat tidak ditemukan atau tidak valid',
        data: null,
      };
    }
    where = orConditions.length === 1 ? orConditions[0] : { OR: orConditions };
  } else {
    return {
      valid: false,
      status: STATUS_VALIDASI.TIDAK_DITEMUKAN,
      message: 'Sertifikat tidak ditemukan atau tidak valid',
      data: null,
    };
  }

  const sertifikat = await prisma.sertifikat.findFirst({
    where,
    select: SERTIFIKAT_PUBLIC_SELECT,
  });

  if (!sertifikat) {
    return {
      valid: false,
      status: STATUS_VALIDASI.TIDAK_DITEMUKAN,
      message: 'Sertifikat tidak ditemukan atau tidak valid',
      data: null,
    };
  }

  const infoPublik = bentukInfoPublik(sertifikat);

  // Prioritas 1: Sertifikat dicabut oleh UPT Bahasa
  if (sertifikat.status === 'dicabut') {
    return {
      valid: false,
      status: STATUS_VALIDASI.DICABUT,
      message: 'Sertifikat ini telah dicabut dan tidak lagi berlaku',
      data: infoPublik,
    };
  }

  // Prioritas 2: Sertifikat melewati tanggal masa berlaku (berdasarkan WIB)
  const nowWib = options.nowWib ?? sekarangWIB();
  if (cekKedaluwarsaWIB(sertifikat.berlaku_sampai, nowWib)) {
    return {
      valid: false,
      status: STATUS_VALIDASI.KEDALUWARSA,
      message: 'Sertifikat ini telah melewati masa berlaku (kedaluwarsa)',
      data: infoPublik,
    };
  }

  // Sertifikat aktif dan belum melewati masa berlaku
  return {
    valid: true,
    status: STATUS_VALIDASI.VALID,
    message: 'Sertifikat valid dan terdaftar resmi di UPT Bahasa Universitas Dharma Andalas',
    data: infoPublik,
  };
}

// ============================================================================
// SERTIFIKAT PESERTA (ISSUE #37 — CETAK SERTIFIKAT)
// ============================================================================

export const STATUS_SERTIFIKAT_EFEKTIF = {
  AKTIF: 'aktif',
  KEDALUWARSA: 'kedaluwarsa',
  DICABUT: 'dicabut',
};

const SERTIFIKAT_PESERTA_SELECT = {
  id_sertifikat: true,
  no_sertifikat: true,
  hasil_ringkas: true,
  tanggal_terbit: true,
  berlaku_sampai: true,
  status: true,
  pendaftaran_toefl: {
    select: {
      id_pendaftaran: true,
      id_pengguna: true,
      raw_listening: true,
      raw_structure: true,
      raw_reading: true,
      nilai_listening: true,
      nilai_structure: true,
      nilai_reading: true,
      skor_toefl: true,
      status_kelulusan: true,
      pengguna: { select: { nama_lengkap: true, nim: true, program_studi: true } },
      sesi_toefl: { select: { id_sesi: true, nama_sesi: true, tanggal: true } },
    },
  },
  pendaftaran_pelatihan: {
    select: {
      id_pendaftaran: true,
      id_pengguna: true,
      nilai_akhir: true,
      status_kelulusan: true,
      pengguna: { select: { nama_lengkap: true, nim: true, program_studi: true } },
      kelas_pelatihan: {
        select: {
          id_kelas: true,
          nama_kelas: true,
          jenis_pelatihan: true,
          tipe_kelas: true,
          tanggal_mulai: true,
        },
      },
    },
  },
};

const SERTIFIKAT_CETAK_SELECT = {
  ...SERTIFIKAT_PESERTA_SELECT,
  kode_verifikasi: true,
};

/**
 * Bangun URL validasi publik yang kompatibel dengan Issue #41 (/validasi-sertifikat/:kode).
 */
export function buatUrlValidasiQr(kodeVerifikasi) {
  const kode = String(kodeVerifikasi ?? '').trim();
  if (!kode) return null;
  const baseUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  return `${baseUrl}/validasi-sertifikat/${encodeURIComponent(kode)}`;
}

/**
 * Tentukan status efektif dan izin cetak sertifikat berdasarkan status DB & tanggal berlaku WIB:
 * - dicabut     -> tidak boleh dicetak
 * - kedaluwarsa -> tetap boleh dilihat & dicetak dengan penanda expired
 * - aktif       -> boleh dilihat & dicetak
 */
export function evaluasiStatusSertifikat(sertifikat, nowWib = sekarangWIB()) {
  if (sertifikat.status === 'dicabut') {
    return {
      status_efektif: STATUS_SERTIFIKAT_EFEKTIF.DICABUT,
      is_expired: false,
      bisa_dicetak: false,
      alasan_tidak_bisa_cetak: 'Sertifikat ini telah dicabut dan tidak dapat dicetak',
    };
  }

  if (cekKedaluwarsaWIB(sertifikat.berlaku_sampai, nowWib)) {
    return {
      status_efektif: STATUS_SERTIFIKAT_EFEKTIF.KEDALUWARSA,
      is_expired: true,
      bisa_dicetak: true,
      alasan_tidak_bisa_cetak: null,
    };
  }

  return {
    status_efektif: STATUS_SERTIFIKAT_EFEKTIF.AKTIF,
    is_expired: false,
    bisa_dicetak: true,
    alasan_tidak_bisa_cetak: null,
  };
}

/**
 * Bentuk payload sertifikat untuk peserta (daftar maupun detail preview/cetak).
 */
function bentukSertifikatPeserta(sertifikat, { includeQr = false, nowWib = sekarangWIB() } = {}) {
  const infoDasar = bentukInfoPublik(sertifikat);
  const statusInfo = evaluasiStatusSertifikat(sertifikat, nowWib);

  let nim = null;
  let programStudi = null;
  let idPendaftaran = null;
  let tanggalKegiatan = null;
  let skorAtauNilai = null;
  let statusKelulusan = null;

  if (sertifikat.pendaftaran_toefl) {
    const p = sertifikat.pendaftaran_toefl;
    idPendaftaran = p.id_pendaftaran ?? null;
    nim = p.pengguna?.nim ?? null;
    programStudi = p.pengguna?.program_studi ?? null;
    skorAtauNilai = p.skor_toefl != null ? Number(p.skor_toefl) : null;
    statusKelulusan = p.status_kelulusan ?? null;
    const tglSesi = p.sesi_toefl?.tanggal ? new Date(p.sesi_toefl.tanggal) : null;
    tanggalKegiatan = tglSesi && !Number.isNaN(tglSesi.getTime()) ? fmtTanggal(tglSesi) : null;
  } else if (sertifikat.pendaftaran_pelatihan) {
    const p = sertifikat.pendaftaran_pelatihan;
    idPendaftaran = p.id_pendaftaran ?? null;
    nim = p.pengguna?.nim ?? null;
    programStudi = p.pengguna?.program_studi ?? null;
    skorAtauNilai = p.nilai_akhir != null ? Number(p.nilai_akhir) : null;
    statusKelulusan = p.status_kelulusan ?? null;
    const tglMulai = p.kelas_pelatihan?.tanggal_mulai ? new Date(p.kelas_pelatihan.tanggal_mulai) : null;
    tanggalKegiatan = tglMulai && !Number.isNaN(tglMulai.getTime()) ? fmtTanggal(tglMulai) : null;
  }

  const hasil = {
    id_sertifikat: sertifikat.id_sertifikat,
    id_pendaftaran: idPendaftaran,
    ...infoDasar,
    nim,
    program_studi: programStudi,
    tanggal_kegiatan: tanggalKegiatan,
    skor_atau_nilai: skorAtauNilai,
    status_kelulusan: statusKelulusan,
    tersedia_pdf: Boolean(sertifikat.pendaftaran_toefl),
    ...statusInfo,
  };

  if (sertifikat.pendaftaran_toefl) {
    const p = sertifikat.pendaftaran_toefl;
    hasil.nilai_toefl = {
      raw_listening: p.raw_listening != null ? Number(p.raw_listening) : null,
      raw_structure: p.raw_structure != null ? Number(p.raw_structure) : null,
      raw_reading: p.raw_reading != null ? Number(p.raw_reading) : null,
      nilai_listening: p.nilai_listening != null ? Number(p.nilai_listening) : null,
      nilai_structure: p.nilai_structure != null ? Number(p.nilai_structure) : null,
      nilai_reading: p.nilai_reading != null ? Number(p.nilai_reading) : null,
      skor_toefl: p.skor_toefl != null ? Number(p.skor_toefl) : null,
    };
  }

  if (includeQr && statusInfo.bisa_dicetak && sertifikat.kode_verifikasi) {
    const kodeBersih = String(sertifikat.kode_verifikasi).trim();
    hasil.qr_validasi = {
      url: buatUrlValidasiQr(kodeBersih),
      kode_verifikasi: kodeBersih,
    };
  }

  return hasil;
}

/**
 * Ambil seluruh sertifikat yang dimiliki peserta tertentu (TOEFL & Pelatihan).
 */
export async function getDaftarSertifikatPeserta(idPengguna, options = {}) {
  const rows = await prisma.sertifikat.findMany({
    where: {
      OR: [
        { pendaftaran_toefl: { is: { id_pengguna: idPengguna } } },
        { pendaftaran_pelatihan: { is: { id_pengguna: idPengguna } } },
      ],
    },
    select: SERTIFIKAT_PESERTA_SELECT,
    orderBy: [{ tanggal_terbit: 'desc' }, { id_sertifikat: 'desc' }],
  });

  const nowWib = options.nowWib ?? sekarangWIB();
  return rows.map((row) => bentukSertifikatPeserta(row, { includeQr: false, nowWib }));
}

/**
 * Ambil detail 1 sertifikat milik peserta untuk kebutuhan preview dan pencetakan.
 * Memvalidasi keberadaan, kepemilikan, serta melarang pencetakan sertifikat yang dicabut.
 */
export async function getDetailSertifikatPeserta(idSertifikat, idPengguna, options = {}) {
  const sertifikat = await prisma.sertifikat.findUnique({
    where: { id_sertifikat: idSertifikat },
    select: SERTIFIKAT_CETAK_SELECT,
  });

  if (!sertifikat) {
    return {
      ok: false,
      statusCode: 404,
      message: 'Sertifikat tidak ditemukan',
    };
  }

  const pemilikIds = [
    sertifikat.pendaftaran_toefl?.id_pengguna,
    sertifikat.pendaftaran_pelatihan?.id_pengguna,
  ].filter((id) => id !== undefined && id !== null);

  if (!pemilikIds.includes(idPengguna)) {
    return {
      ok: false,
      statusCode: 403,
      message: 'Akses ditolak. Sertifikat ini bukan milik Anda',
    };
  }

  const nowWib = options.nowWib ?? sekarangWIB();
  const statusInfo = evaluasiStatusSertifikat(sertifikat, nowWib);

  if (!statusInfo.bisa_dicetak) {
    return {
      ok: false,
      statusCode: 403,
      message: statusInfo.alasan_tidak_bisa_cetak,
      meta: {
        status: statusInfo.status_efektif,
        bisa_dicetak: false,
      },
    };
  }

  return {
    ok: true,
    statusCode: 200,
    data: bentukSertifikatPeserta(sertifikat, { includeQr: true, nowWib }),
  };
}

/**
 * Ambil data sertifikat TOEFL milik peserta untuk generator PDF resmi (sertifikat-pdf.service.js).
 * Memvalidasi keberadaan, kepemilikan peserta, status bukan dicabut, dan hanya membaca data terbitan Admin.
 */
export async function getDataPdfSertifikatToeflPeserta(idSertifikat, idPengguna, options = {}) {
  const sertifikat = await prisma.sertifikat.findUnique({
    where: { id_sertifikat: idSertifikat },
    select: SERTIFIKAT_CETAK_SELECT,
  });

  if (!sertifikat) {
    return {
      ok: false,
      statusCode: 404,
      message: 'Sertifikat tidak ditemukan atau belum diterbitkan',
    };
  }

  const pemilikIds = [
    sertifikat.pendaftaran_toefl?.id_pengguna,
    sertifikat.pendaftaran_pelatihan?.id_pengguna,
  ].filter((id) => id !== undefined && id !== null);

  if (!pemilikIds.includes(idPengguna)) {
    return {
      ok: false,
      statusCode: 403,
      message: 'Akses ditolak. Sertifikat ini bukan milik Anda',
    };
  }

  if (!sertifikat.pendaftaran_toefl) {
    return {
      ok: false,
      statusCode: 400,
      message: 'PDF sertifikat resmi hanya tersedia untuk sertifikat TOEFL',
    };
  }

  const nowWib = options.nowWib ?? sekarangWIB();
  const statusInfo = evaluasiStatusSertifikat(sertifikat, nowWib);

  if (!statusInfo.bisa_dicetak) {
    return {
      ok: false,
      statusCode: 403,
      message: statusInfo.alasan_tidak_bisa_cetak,
      meta: {
        status: statusInfo.status_efektif,
        bisa_dicetak: false,
      },
    };
  }

  const p = sertifikat.pendaftaran_toefl;
  return {
    ok: true,
    statusCode: 200,
    data: {
      no_sertifikat: sertifikat.no_sertifikat,
      kode_verifikasi: sertifikat.kode_verifikasi,
      nama_peserta: p.pengguna?.nama_lengkap ?? '',
      nama_sesi: p.sesi_toefl?.nama_sesi ?? null,
      tanggal_ujian: p.sesi_toefl?.tanggal ?? null,
      tanggal_terbit: sertifikat.tanggal_terbit,
      berlaku_sampai: sertifikat.berlaku_sampai,
      raw_listening: p.raw_listening != null ? Number(p.raw_listening) : null,
      raw_structure: p.raw_structure != null ? Number(p.raw_structure) : null,
      raw_reading: p.raw_reading != null ? Number(p.raw_reading) : null,
      nilai_listening: p.nilai_listening != null ? Number(p.nilai_listening) : null,
      nilai_structure: p.nilai_structure != null ? Number(p.nilai_structure) : null,
      nilai_reading: p.nilai_reading != null ? Number(p.nilai_reading) : null,
      skor_toefl: p.skor_toefl != null ? Number(p.skor_toefl) : null,
      status: sertifikat.status,
    },
  };
}

// ============================================================================
// PENERBITAN SERTIFIKAT TOEFL (ADMIN - ISSUE #123)
// ============================================================================

const BULAN_ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const MAX_NO_SERTIFIKAT_LEN = 40;
const SEGMEN_RESMI_TOEFL = 'SPTFT/MB/UPT-BAHASA/UNIDHA';
const SEGMEN_RINGKAS_TOEFL = 'SPTFT/UPT-BAHASA/UNIDHA';

/**
 * Buat kode verifikasi QR kriptografis 64 karakter heksadesimal (sesuai @db.Char(64)).
 */
export function buatKodeVerifikasi() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hitung tanggal berlaku_sampai = 2 tahun dari tanggal penerbitan (berbasis tanggal kalender WIB).
 * Disimpan sebagai Date UTC midnight agar konsisten dengan @db.Date dan cekKedaluwarsaWIB (Issue #41).
 */
export function hitungBerlakuSampaiDuaTahun(tanggalTerbit = new Date()) {
  const tglWib = tanggalWIB(tanggalTerbit instanceof Date ? tanggalTerbit : new Date(tanggalTerbit));
  const tahunBaru = tglWib.getUTCFullYear() + 2;
  const bulan = tglWib.getUTCMonth();
  const hari = tglWib.getUTCDate();
  const hariMaks = new Date(Date.UTC(tahunBaru, bulan + 1, 0)).getUTCDate();
  return new Date(Date.UTC(tahunBaru, bulan, Math.min(hari, hariMaks)));
}

/**
 * Format nomor sertifikat TOEFL mengikuti template resmi:
 *   001/SPTFT/MB/UPT-BAHASA/UNIDHA/XII/2025
 * Menjamin panjang akhir <= 40 karakter (@db.VarChar(40)) termasuk pada bulan 4 huruf (VIII)
 * maupun nomor urut >= 1000.
 */
export function formatNomorSertifikatToefl(urutan, tanggalTerbit = new Date()) {
  const seq = Number(urutan);
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error('Nomor urut sertifikat harus bilangan bulat positif');
  }

  const tglWib = tanggalWIB(tanggalTerbit instanceof Date ? tanggalTerbit : new Date(tanggalTerbit));
  const bulanRomawi = BULAN_ROMAWI[tglWib.getUTCMonth()];
  const tahun = tglWib.getUTCFullYear();
  const nomorUrut = String(seq).padStart(3, '0');

  const kandidatUtama = `${nomorUrut}/${SEGMEN_RESMI_TOEFL}/${bulanRomawi}/${tahun}`;
  if (kandidatUtama.length <= MAX_NO_SERTIFIKAT_LEN) {
    return kandidatUtama;
  }

  const kandidatRingkas = `${nomorUrut}/${SEGMEN_RINGKAS_TOEFL}/${bulanRomawi}/${tahun}`;
  if (kandidatRingkas.length <= MAX_NO_SERTIFIKAT_LEN) {
    return kandidatRingkas;
  }

  return `${nomorUrut}/SPTFT/UNIDHA/${bulanRomawi}/${tahun}`.slice(0, MAX_NO_SERTIFIKAT_LEN);
}

/**
 * Ekstrak nomor urut awal (sebelum '/' pertama) dari nomor sertifikat yang sudah ada.
 */
export function ekstrakUrutanNomorSertifikat(noSertifikat) {
  if (typeof noSertifikat !== 'string') return 0;
  const match = noSertifikat.trim().match(/^(\d+)\//);
  if (!match) return 0;
  const angka = Number.parseInt(match[1], 10);
  return Number.isInteger(angka) && angka > 0 ? angka : 0;
}

/**
 * Format hasil_ringkas langsung dari skor_toefl tersimpan (Issue #122) tanpa menghitung ulang formula.
 */
export function buatHasilRingkasToefl(skorToefl) {
  const angka = Number(skorToefl);
  if (!Number.isFinite(angka)) {
    throw new Error('Skor TOEFL tidak valid untuk ringkasan sertifikat');
  }
  const teksSkor = Number.isInteger(angka) ? String(angka) : String(Math.round(angka * 100) / 100);
  return `Skor TOEFL: ${teksSkor}`;
}

/**
 * Path virtual konsisten untuk kolom file_path (NOT NULL) sampai fitur cetak/PDF di Issue #37.
 */
export function buatVirtualFilePathToefl(idSesi, idPendaftaran) {
  return `virtual://sertifikat/toefl/sesi-${idSesi}/pendaftaran-${idPendaftaran}`;
}

/**
 * Evaluasi kelayakan penerbitan sertifikat TOEFL untuk satu pendaftaran peserta.
 * Seluruh 6 kriteria wajib terpenuhi:
 *   1. Sesi TOEFL berstatus 'selesai'
 *   2. Pendaftaran berstatus 'terverifikasi'
 *   3. Status kehadiran 'hadir'
 *   4. Nilai raw & converted Listening, Structure, Reading seluruhnya tersedia
 *   5. Final Score (skor_toefl) tersedia
 *   6. Peserta belum memiliki sertifikat (id_sertifikat === null)
 */
export function evaluasiKelayakanSertifikatToefl(sesi, pendaftaran) {
  const sudahTerbit = pendaftaran?.id_sertifikat !== null && pendaftaran?.id_sertifikat !== undefined;
  if (sudahTerbit) {
    return {
      eligible: false,
      sudah_terbit: true,
      alasan_tidak_eligible: 'Sertifikat sudah diterbitkan',
      daftar_alasan: ['Sertifikat sudah diterbitkan'],
    };
  }

  const alasan = [];

  if (!sesi || sesi.status !== 'selesai') {
    alasan.push(`Sesi TOEFL belum berstatus selesai (status saat ini: "${sesi?.status ?? '-'}")`);
  }

  if (pendaftaran?.status !== 'terverifikasi') {
    alasan.push('Pendaftaran belum terverifikasi');
  }

  if (pendaftaran?.status_kehadiran !== 'hadir') {
    alasan.push('Peserta tidak berstatus hadir');
  }

  const adaNilaiNull = (v) => v === null || v === undefined;
  const komponenLengkap = (
    !adaNilaiNull(pendaftaran?.raw_listening)
    && !adaNilaiNull(pendaftaran?.raw_structure)
    && !adaNilaiNull(pendaftaran?.raw_reading)
    && !adaNilaiNull(pendaftaran?.nilai_listening)
    && !adaNilaiNull(pendaftaran?.nilai_structure)
    && !adaNilaiNull(pendaftaran?.nilai_reading)
  );
  if (!komponenLengkap) {
    alasan.push('Nilai komponen Listening, Structure, dan Reading (raw & converted) belum lengkap');
  }

  if (adaNilaiNull(pendaftaran?.skor_toefl)) {
    alasan.push('Final Score TOEFL belum tersedia');
  }

  const eligible = alasan.length === 0;
  return {
    eligible,
    sudah_terbit: false,
    alasan_tidak_eligible: eligible ? null : alasan.join('; '),
    daftar_alasan: alasan,
  };
}
