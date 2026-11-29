// Controller Monitoring TOEFL khusus Super Admin (Issue #77) — bersifat read-only.
// Menyediakan agregasi KPI, data kapasitas per sesi, distribusi status sesi, dan tren pendaftaran
// tanpa mengubah alur operasional TOEFL dan tanpa mengekspos data pribadi peserta.
import prisma from '../lib/prisma.js';
import { fmtJam, fmtTanggal, parseTanggal, tanggalWIB } from '../utils/waktu.js';

export const STATUS_SESI_TOEFL_VALID = [
  'terbuka',
  'menunggu_override',
  'ujian_dibuka',
  'dijadwalkan',
  'selesai',
  'dibatalkan',
];

export const STATUS_SESI_TOEFL_AKTIF = [
  'terbuka',
  'menunggu_override',
  'ujian_dibuka',
  'dijadwalkan',
];

export const STATUS_PENDAFTARAN_AKTIF = [
  'terverifikasi',
  'menunggu_pembayaran',
];

const bulatkan2 = (angka) => Math.round(angka * 100) / 100;

const bacaParamString = (raw) => {
  if (raw === undefined || raw === null) return { ok: true, value: '' };
  if (typeof raw !== 'string') return { ok: false, value: '' };
  return { ok: true, value: raw.trim() };
};

/**
 * Validasi dan normalisasi query parameter monitoring TOEFL.
 */
export function parseFilterMonitoringToefl(query = {}) {
  const rawMulai = bacaParamString(query.tanggal_mulai);
  if (!rawMulai.ok) {
    return { ok: false, message: 'Parameter tanggal_mulai tidak valid' };
  }

  const rawSelesai = bacaParamString(query.tanggal_selesai);
  if (!rawSelesai.ok) {
    return { ok: false, message: 'Parameter tanggal_selesai tidak valid' };
  }

  const rawStatus = bacaParamString(query.status);
  if (!rawStatus.ok) {
    return { ok: false, message: 'Parameter status tidak valid' };
  }

  const rawQ = bacaParamString(query.q);
  if (!rawQ.ok) {
    return { ok: false, message: 'Parameter pencarian q tidak valid' };
  }

  let tanggalMulai = null;
  if (rawMulai.value) {
    tanggalMulai = parseTanggal(rawMulai.value);
    if (!tanggalMulai) {
      return { ok: false, message: 'Format tanggal_mulai harus YYYY-MM-DD yang valid' };
    }
  }

  let tanggalSelesai = null;
  if (rawSelesai.value) {
    tanggalSelesai = parseTanggal(rawSelesai.value);
    if (!tanggalSelesai) {
      return { ok: false, message: 'Format tanggal_selesai harus YYYY-MM-DD yang valid' };
    }
  }

  if (tanggalMulai && tanggalSelesai && tanggalMulai.getTime() > tanggalSelesai.getTime()) {
    return { ok: false, message: 'tanggal_mulai tidak boleh melebihi tanggal_selesai' };
  }

  let status = null;
  if (rawStatus.value) {
    if (!STATUS_SESI_TOEFL_VALID.includes(rawStatus.value)) {
      return {
        ok: false,
        message: `Status sesi tidak valid. Gunakan salah satu dari: ${STATUS_SESI_TOEFL_VALID.join(', ')}`,
      };
    }
    status = rawStatus.value;
  }

  const q = rawQ.value || null;

  return {
    ok: true,
    filter: {
      tanggal_mulai: tanggalMulai ? fmtTanggal(tanggalMulai) : null,
      tanggal_selesai: tanggalSelesai ? fmtTanggal(tanggalSelesai) : null,
      status,
      q,
    },
    parsed: {
      tanggalMulai,
      tanggalSelesai,
      status,
      q,
    },
  };
}

/**
 * Agregasi data monitoring (KPI, per sesi, distribusi status, dan tren pendaftaran)
 * dari hasil query sesi beserta pendaftaran aktifnya.
 */
export function bangunAgregasiMonitoringToefl(sesiList = []) {
  const distribusiMap = new Map(STATUS_SESI_TOEFL_VALID.map((st) => [st, 0]));
  const trenMap = new Map();

  let totalPendaftar = 0;
  let totalTerverifikasi = 0;
  let totalMenungguPembayaran = 0;
  let totalKapasitas = 0;
  let sesiAktif = 0;
  let sesiPenuh = 0;
  let sesiBelumMemenuhiMinimum = 0;

  const data = sesiList.map((sesi) => {
    const kuotaMin = Number(sesi.kuota_min) || 0;
    const kuotaMaks = Number(sesi.kuota_maks) || 0;
    const pendaftaran = Array.isArray(sesi.pendaftaran_toefl) ? sesi.pendaftaran_toefl : [];

    let jumlahTerverifikasi = 0;
    let jumlahMenungguPembayaran = 0;

    for (const p of pendaftaran) {
      if (p.status === 'terverifikasi') {
        jumlahTerverifikasi += 1;
      } else if (p.status === 'menunggu_pembayaran') {
        jumlahMenungguPembayaran += 1;
      } else {
        // Pendaftaran dibatalkan tidak dihitung sebagai pendaftar aktif maupun tren
        continue;
      }

      if (p.tanggal_daftar) {
        const tglDaftar = p.tanggal_daftar instanceof Date ? p.tanggal_daftar : new Date(p.tanggal_daftar);
        if (!Number.isNaN(tglDaftar.getTime())) {
          const kunciTanggal = fmtTanggal(tanggalWIB(tglDaftar));
          const bucket = trenMap.get(kunciTanggal) || {
            tanggal: kunciTanggal,
            total_pendaftar: 0,
            terverifikasi: 0,
            menunggu_pembayaran: 0,
          };
          bucket.total_pendaftar += 1;
          if (p.status === 'terverifikasi') bucket.terverifikasi += 1;
          else if (p.status === 'menunggu_pembayaran') bucket.menunggu_pembayaran += 1;
          trenMap.set(kunciTanggal, bucket);
        }
      }
    }

    const jumlahPendaftar = jumlahTerverifikasi + jumlahMenungguPembayaran;
    const sisaKuota = Math.max(0, kuotaMaks - jumlahTerverifikasi);
    const progressKuota = kuotaMaks > 0
      ? Math.min(100, bulatkan2((jumlahTerverifikasi / kuotaMaks) * 100))
      : 0;
    const kuotaPenuh = kuotaMaks > 0 && jumlahTerverifikasi >= kuotaMaks;
    const memenuhiMinimum = jumlahTerverifikasi >= kuotaMin;

    if (distribusiMap.has(sesi.status)) {
      distribusiMap.set(sesi.status, distribusiMap.get(sesi.status) + 1);
    }

    totalPendaftar += jumlahPendaftar;
    totalTerverifikasi += jumlahTerverifikasi;
    totalMenungguPembayaran += jumlahMenungguPembayaran;
    totalKapasitas += kuotaMaks;

    if (STATUS_SESI_TOEFL_AKTIF.includes(sesi.status)) {
      sesiAktif += 1;
    }
    if (kuotaPenuh) {
      sesiPenuh += 1;
    }
    if (sesi.status !== 'dibatalkan' && !memenuhiMinimum) {
      sesiBelumMemenuhiMinimum += 1;
    }

    const tglSesi = sesi.tanggal ? new Date(sesi.tanggal) : null;
    const jamMulai = sesi.jam_mulai ? new Date(sesi.jam_mulai) : null;
    const jamSelesai = sesi.jam_selesai ? new Date(sesi.jam_selesai) : null;

    return {
      id_sesi: sesi.id_sesi,
      nama_sesi: sesi.nama_sesi,
      tanggal: tglSesi && !Number.isNaN(tglSesi.getTime()) ? fmtTanggal(tglSesi) : null,
      jam_mulai: jamMulai && !Number.isNaN(jamMulai.getTime()) ? fmtJam(jamMulai) : null,
      jam_selesai: jamSelesai && !Number.isNaN(jamSelesai.getTime()) ? fmtJam(jamSelesai) : null,
      ruang: sesi.ruang ?? null,
      status: sesi.status,
      kuota_min: kuotaMin,
      kuota_maks: kuotaMaks,
      jumlah_pendaftar: jumlahPendaftar,
      jumlah_terverifikasi: jumlahTerverifikasi,
      jumlah_menunggu_pembayaran: jumlahMenungguPembayaran,
      sisa_kuota: sisaKuota,
      progress_kuota: progressKuota,
      kuota_penuh: kuotaPenuh,
      memenuhi_minimum: memenuhiMinimum,
    };
  });

  const ringkasan = {
    total_sesi: data.length,
    total_pendaftar: totalPendaftar,
    total_terverifikasi: totalTerverifikasi,
    total_menunggu_pembayaran: totalMenungguPembayaran,
    total_kapasitas: totalKapasitas,
    sesi_aktif: sesiAktif,
    sesi_penuh: sesiPenuh,
    sesi_belum_memenuhi_minimum: sesiBelumMemenuhiMinimum,
  };

  const distribusi_status = STATUS_SESI_TOEFL_VALID.map((status) => ({
    status,
    jumlah: distribusiMap.get(status) ?? 0,
  }));

  const tren_pendaftaran = Array.from(trenMap.values()).sort((a, b) =>
    a.tanggal.localeCompare(b.tanggal),
  );

  return {
    ringkasan,
    distribusi_status,
    tren_pendaftaran,
    data,
  };
}

/**
 * GET /api/toefl/monitoring
 * Query params opsional:
 *   - tanggal_mulai   (YYYY-MM-DD, filter berdasarkan tanggal pelaksanaan sesi)
 *   - tanggal_selesai (YYYY-MM-DD, filter berdasarkan tanggal pelaksanaan sesi)
 *   - status          (enum status_sesi_toefl)
 *   - q               (pencarian case-insensitive pada nama_sesi)
 */
export const getMonitoringToefl = async (req, res) => {
  try {
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({ message: 'Akses ditolak, hanya untuk Super Admin' });
    }

    const hasilFilter = parseFilterMonitoringToefl(req.query);
    if (!hasilFilter.ok) {
      return res.status(400).json({ message: hasilFilter.message });
    }

    const { tanggalMulai, tanggalSelesai, status, q } = hasilFilter.parsed;
    const where = {};

    if (tanggalMulai || tanggalSelesai) {
      where.tanggal = {};
      if (tanggalMulai) where.tanggal.gte = tanggalMulai;
      if (tanggalSelesai) where.tanggal.lte = tanggalSelesai;
    }

    if (status) {
      where.status = status;
    }

    if (q) {
      where.nama_sesi = { contains: q, mode: 'insensitive' };
    }

    // Satu query teragregasi tanpa N+1 dan tanpa mengambil data pribadi peserta
    const sesiList = await prisma.sesi_toefl.findMany({
      where,
      select: {
        id_sesi: true,
        nama_sesi: true,
        tanggal: true,
        jam_mulai: true,
        jam_selesai: true,
        ruang: true,
        status: true,
        kuota_min: true,
        kuota_maks: true,
        pendaftaran_toefl: {
          where: { status: { in: STATUS_PENDAFTARAN_AKTIF } },
          select: {
            status: true,
            tanggal_daftar: true,
          },
        },
      },
      orderBy: [{ tanggal: 'desc' }, { id_sesi: 'desc' }],
    });

    const agregasi = bangunAgregasiMonitoringToefl(sesiList);

    return res.json({
      message: 'Data monitoring TOEFL berhasil diambil',
      filter: hasilFilter.filter,
      ...agregasi,
    });
  } catch (error) {
    console.error('[getMonitoringToefl] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil data monitoring TOEFL' });
  }
};
