// Layanan validasi sertifikat publik UPT Bahasa UNIDHA (Issue #41).
// Mendukung pencarian berdasarkan no_sertifikat atau kode_verifikasi (QR Code)
// tanpa pernah mengekspos kode_verifikasi maupun data pribadi sensitif pemilik.
import prisma from '../lib/prisma.js';
import { fmtTanggal, sekarangWIB } from '../utils/waktu.js';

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
    ...statusInfo,
  };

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
