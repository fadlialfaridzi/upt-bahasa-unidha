// Controller Monitoring Penerjemahan khusus Super Admin (Issue #76) — bersifat read-only.
// Menyediakan agregasi KPI, tren permintaan, distribusi status & layanan, status SLA/tenggat,
// dan daftar monitoring pesanan tanpa mengekspos PII, path file dokumen, maupun catatan revisi.
import prisma from '../lib/prisma.js';
import { fmtTanggal, parseTanggal, sekarangWIB, tanggalWIB } from '../utils/waktu.js';

const OFFSET_WIB_MS = 7 * 3600000;
const SATU_HARI_MS = 24 * 3600000;

export const STATUS_PESANAN_VALID = [
  'menunggu_pengecekan',
  'menunggu_pembayaran',
  'menunggu_verifikasi',
  'terverifikasi',
  'dialokasikan',
  'dikerjakan',
  'selesai',
  'revisi',
  'dibatalkan',
];

export const STATUS_MENUNGGU_ADMIN = [
  'menunggu_pengecekan',
  'menunggu_pembayaran',
  'menunggu_verifikasi',
  'terverifikasi',
];

export const STATUS_PROSES_PENERJEMAHAN = [
  'dialokasikan',
  'dikerjakan',
  'revisi',
];

export const STATUS_JOB_VALID = [
  'ditugaskan',
  'diterima',
  'dikerjakan',
  'selesai',
];

export const FILTER_STATUS_JOB_VALID = [
  ...STATUS_JOB_VALID,
  'revisi',
  'belum_dialokasikan',
];

export const STATUS_TAGIHAN_VALID = [
  'menunggu_pembayaran',
  'menunggu_verifikasi',
  'menunggu_persetujuan_angsuran',
  'sebagian',
  'lunas',
  'kedaluwarsa',
  'dibatalkan',
];

export const FILTER_STATUS_TAGIHAN_VALID = [
  ...STATUS_TAGIHAN_VALID,
  'belum_terbit',
];

export const TAHAP_LAYANAN_DEF = [
  {
    tahap: 'pengecekan_dan_bayar',
    label: 'Pengecekan & Pembayaran',
    statuses: ['menunggu_pengecekan', 'menunggu_pembayaran', 'menunggu_verifikasi'],
  },
  {
    tahap: 'siap_alokasi',
    label: 'Siap Dialokasikan',
    statuses: ['terverifikasi'],
  },
  {
    tahap: 'proses_penerjemahan',
    label: 'Proses Penerjemahan',
    statuses: ['dialokasikan', 'dikerjakan'],
  },
  {
    tahap: 'revisi',
    label: 'Revisi',
    statuses: ['revisi'],
  },
  {
    tahap: 'selesai',
    label: 'Selesai',
    statuses: ['selesai'],
  },
  {
    tahap: 'dibatalkan',
    label: 'Dibatalkan',
    statuses: ['dibatalkan'],
  },
];

export const KATEGORI_JOB_ORDER = [
  'belum_dialokasikan',
  'ditugaskan',
  'diterima',
  'dikerjakan',
  'revisi',
  'selesai',
];

const bulatkan2 = (angka) => Math.round(angka * 100) / 100;

const bacaParamString = (raw) => {
  if (raw === undefined || raw === null) return { ok: true, value: '' };
  if (typeof raw !== 'string') return { ok: false, value: '' };
  return { ok: true, value: raw.trim() };
};

/** Konversi tanggal YYYY-MM-DD (Date UTC midnight) ke batas awal & akhir hari WIB dalam UTC. */
export const batasHariWIB = (tanggalUtcMidnight, akhirHari = false) => {
  const awalUtc = tanggalUtcMidnight.getTime() - OFFSET_WIB_MS;
  return new Date(akhirHari ? awalUtc + SATU_HARI_MS - 1 : awalUtc);
};

/**
 * Validasi dan normalisasi query parameter monitoring penerjemahan.
 */
export function parseFilterMonitoringTerjemahan(query = {}) {
  const rawMulai = bacaParamString(query.tanggal_mulai);
  if (!rawMulai.ok) return { ok: false, message: 'Parameter tanggal_mulai tidak valid' };

  const rawSelesai = bacaParamString(query.tanggal_selesai);
  if (!rawSelesai.ok) return { ok: false, message: 'Parameter tanggal_selesai tidak valid' };

  const rawStatus = bacaParamString(query.status);
  if (!rawStatus.ok) return { ok: false, message: 'Parameter status tidak valid' };

  const rawStatusTagihan = bacaParamString(query.status_tagihan);
  if (!rawStatusTagihan.ok) return { ok: false, message: 'Parameter status_tagihan tidak valid' };

  const rawStatusJob = bacaParamString(query.status_job);
  if (!rawStatusJob.ok) return { ok: false, message: 'Parameter status_job tidak valid' };

  const rawJenisDokumen = bacaParamString(query.jenis_dokumen);
  if (!rawJenisDokumen.ok) return { ok: false, message: 'Parameter jenis_dokumen tidak valid' };

  const rawQ = bacaParamString(query.q);
  if (!rawQ.ok) return { ok: false, message: 'Parameter pencarian q tidak valid' };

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
    if (!STATUS_PESANAN_VALID.includes(rawStatus.value)) {
      return {
        ok: false,
        message: `Status pesanan tidak valid. Gunakan salah satu dari: ${STATUS_PESANAN_VALID.join(', ')}`,
      };
    }
    status = rawStatus.value;
  }

  let statusTagihan = null;
  if (rawStatusTagihan.value) {
    if (!FILTER_STATUS_TAGIHAN_VALID.includes(rawStatusTagihan.value)) {
      return {
        ok: false,
        message: `Status tagihan tidak valid. Gunakan salah satu dari: ${FILTER_STATUS_TAGIHAN_VALID.join(', ')}`,
      };
    }
    statusTagihan = rawStatusTagihan.value;
  }

  let statusJob = null;
  if (rawStatusJob.value) {
    if (!FILTER_STATUS_JOB_VALID.includes(rawStatusJob.value)) {
      return {
        ok: false,
        message: `Status job order tidak valid. Gunakan salah satu dari: ${FILTER_STATUS_JOB_VALID.join(', ')}`,
      };
    }
    statusJob = rawStatusJob.value;
  }

  const jenisDokumen = rawJenisDokumen.value || null;
  const q = rawQ.value || null;

  return {
    ok: true,
    filter: {
      tanggal_mulai: tanggalMulai ? fmtTanggal(tanggalMulai) : null,
      tanggal_selesai: tanggalSelesai ? fmtTanggal(tanggalSelesai) : null,
      status,
      status_tagihan: statusTagihan,
      status_job: statusJob,
      jenis_dokumen: jenisDokumen,
      q,
    },
    parsed: {
      tanggalMulai,
      tanggalSelesai,
      status,
      statusTagihan,
      statusJob,
      jenisDokumen,
      q,
    },
  };
}

const parseDateSafe = (value) => {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/**
 * Evaluasi status penyelesaian & kategori job order yang konsisten dengan alur revisi.
 * Order dianggap selesai HANYA jika status pesanan DAN status job order sama-sama 'selesai'.
 */
export function evaluasiStatusJobPesanan(statusPesanan, job) {
  if (!job) {
    return {
      selesaiValid: false,
      kategoriJob: statusPesanan === 'dibatalkan' ? 'dibatalkan' : 'belum_dialokasikan',
    };
  }
  if (statusPesanan === 'dibatalkan') {
    return { selesaiValid: false, kategoriJob: 'dibatalkan' };
  }
  // Saat peserta mengajukan revisi, pesanan.status = 'revisi' sementara job.status tetap 'selesai'.
  // Kasus ini WAJIB dikategorikan sebagai 'revisi', BUKAN 'selesai'.
  if (statusPesanan === 'revisi') {
    return { selesaiValid: false, kategoriJob: 'revisi' };
  }
  if (statusPesanan === 'selesai' && job.status === 'selesai') {
    return { selesaiValid: true, kategoriJob: 'selesai' };
  }
  if (job.status === 'dikerjakan' || statusPesanan === 'dikerjakan') {
    return { selesaiValid: false, kategoriJob: 'dikerjakan' };
  }
  if (job.status === 'diterima') {
    return { selesaiValid: false, kategoriJob: 'diterima' };
  }
  return { selesaiValid: false, kategoriJob: 'ditugaskan' };
}

/**
 * Agregasi data monitoring penerjemahan (KPI, tren WIB, distribusi status/tahap/job/layanan,
 * dan baris tabel monitoring non-PII) dari hasil query pesanan_terjemahan.
 */
export function bangunAgregasiMonitoringTerjemahan(
  pesananList = [],
  hariIniWibDate = sekarangWIB().tanggal,
) {
  const hariIniMs = hariIniWibDate.getTime();
  const distribusiStatusMap = new Map(STATUS_PESANAN_VALID.map((st) => [st, 0]));
  const distribusiJobMap = new Map(KATEGORI_JOB_ORDER.map((st) => [st, 0]));
  const trenMap = new Map();
  const layananMap = new Map();

  let permintaanAktif = 0;
  let menungguProsesAdmin = 0;
  let menungguPengecekan = 0;
  let menungguPembayaran = 0;
  let menungguVerifikasi = 0;
  let siapDialokasikan = 0;
  let dalamProsesPenerjemahan = 0;
  let jobBelumDialokasikan = 0;
  let jobDialokasikan = 0;
  let jobDikerjakan = 0;
  let permintaanRevisi = 0;
  let permintaanSelesai = 0;
  let permintaanDibatalkan = 0;
  let jobTerlambatAktif = 0;
  let selesaiMelewatiTenggat = 0;
  let totalPernahRevisi = 0;

  const data = pesananList.map((pesanan) => {
    const statusPesanan = pesanan.status;
    const job = pesanan.job_order || null;
    const tagihan = pesanan.tagihan || null;
    const tarif = pesanan.tarif_penerjemahan || null;

    const { selesaiValid, kategoriJob } = evaluasiStatusJobPesanan(statusPesanan, job);
    const isDibatalkan = statusPesanan === 'dibatalkan';
    const isRevisi = statusPesanan === 'revisi';
    const isAktif = !isDibatalkan && !selesaiValid;
    const versiHasil = job ? Number(job.versi_hasil) || 0 : 0;
    const pernahRevisi = isRevisi || versiHasil > 1;

    // Tanggal berbasis WIB/UTC yang aman
    const tglAjuanDate = parseDateSafe(pesanan.tanggal_ajuan);
    const tglAjuanWib = tglAjuanDate ? tanggalWIB(tglAjuanDate) : null;
    const tglAjuanStr = tglAjuanWib ? fmtTanggal(tglAjuanWib) : null;
    const tahunKode = tglAjuanWib ? tglAjuanWib.getUTCFullYear() : hariIniWibDate.getUTCFullYear();

    const tglAlokasiDate = parseDateSafe(job?.tanggal_alokasi);
    const tglAlokasiStr = tglAlokasiDate ? fmtTanggal(tanggalWIB(tglAlokasiDate)) : null;

    // job_order.tenggat adalah @db.Date (UTC midnight)
    const tenggatRaw = parseDateSafe(job?.tenggat);
    const tenggatDate = tenggatRaw
      ? new Date(Date.UTC(tenggatRaw.getUTCFullYear(), tenggatRaw.getUTCMonth(), tenggatRaw.getUTCDate()))
      : null;
    const tenggatStr = tenggatDate ? fmtTanggal(tenggatDate) : null;

    const tglUnggahDate = parseDateSafe(job?.tanggal_unggah_hasil);
    const tglUnggahWib = tglUnggahDate ? tanggalWIB(tglUnggahDate) : null;
    const tglUnggahStr = tglUnggahWib ? fmtTanggal(tglUnggahWib) : null;

    // Evaluasi tenggat/keterlambatan
    let terlambatAktif = false;
    let hariTerlambat = 0;
    let selesaiLewatTenggat = false;
    let statusTenggat = 'belum_ada_job';

    if (isDibatalkan) {
      statusTenggat = 'dibatalkan';
    } else if (job && tenggatDate) {
      const tenggatMs = tenggatDate.getTime();
      if (selesaiValid) {
        if (tglUnggahWib && tglUnggahWib.getTime() > tenggatMs) {
          selesaiLewatTenggat = true;
          hariTerlambat = Math.round((tglUnggahWib.getTime() - tenggatMs) / SATU_HARI_MS);
          statusTenggat = 'selesai_melewati_tenggat';
        } else {
          statusTenggat = 'selesai_tepat_waktu';
        }
      } else if (tenggatMs < hariIniMs) {
        terlambatAktif = true;
        hariTerlambat = Math.round((hariIniMs - tenggatMs) / SATU_HARI_MS);
        statusTenggat = 'terlambat';
      } else if (tenggatMs === hariIniMs) {
        statusTenggat = 'tenggat_hari_ini';
      } else {
        statusTenggat = 'dalam_tenggat';
      }
    }

    // Akumulasi distribusi status pesanan
    if (distribusiStatusMap.has(statusPesanan)) {
      distribusiStatusMap.set(statusPesanan, distribusiStatusMap.get(statusPesanan) + 1);
    }

    // Akumulasi distribusi job order (pesanan non-batal)
    if (!isDibatalkan && distribusiJobMap.has(kategoriJob)) {
      distribusiJobMap.set(kategoriJob, distribusiJobMap.get(kategoriJob) + 1);
    }

    // Akumulasi KPI
    if (isAktif) permintaanAktif += 1;
    if (STATUS_MENUNGGU_ADMIN.includes(statusPesanan)) menungguProsesAdmin += 1;
    if (statusPesanan === 'menunggu_pengecekan') menungguPengecekan += 1;
    if (statusPesanan === 'menunggu_pembayaran') menungguPembayaran += 1;
    if (statusPesanan === 'menunggu_verifikasi') menungguVerifikasi += 1;
    if (statusPesanan === 'terverifikasi') siapDialokasikan += 1;
    if (STATUS_PROSES_PENERJEMAHAN.includes(statusPesanan)) dalamProsesPenerjemahan += 1;
    if (!isDibatalkan && !selesaiValid && !job) jobBelumDialokasikan += 1;
    if (!isDibatalkan && (kategoriJob === 'ditugaskan' || kategoriJob === 'diterima')) jobDialokasikan += 1;
    if (!isDibatalkan && kategoriJob === 'dikerjakan') jobDikerjakan += 1;
    if (isRevisi) permintaanRevisi += 1;
    if (selesaiValid) permintaanSelesai += 1;
    if (isDibatalkan) permintaanDibatalkan += 1;
    if (terlambatAktif) jobTerlambatAktif += 1;
    if (selesaiLewatTenggat) selesaiMelewatiTenggat += 1;
    if (pernahRevisi) totalPernahRevisi += 1;

    // Akumulasi tren permintaan berdasarkan tanggal ajuan (WIB)
    if (tglAjuanStr) {
      const bucket = trenMap.get(tglAjuanStr) || {
        tanggal: tglAjuanStr,
        total_permintaan: 0,
        aktif: 0,
        selesai: 0,
        revisi: 0,
        dibatalkan: 0,
      };
      bucket.total_permintaan += 1;
      if (isDibatalkan) bucket.dibatalkan += 1;
      else if (selesaiValid) bucket.selesai += 1;
      else bucket.aktif += 1;
      if (isRevisi) bucket.revisi += 1;
      trenMap.set(tglAjuanStr, bucket);
    }

    // Akumulasi distribusi jenis dokumen & pasangan bahasa
    const jenisDokumen = tarif?.jenis_dokumen || 'Tidak diketahui';
    const bahasaAsal = tarif?.bahasa_asal || '—';
    const bahasaTujuan = tarif?.bahasa_tujuan || '—';
    const pasanganBahasa = `${bahasaAsal} → ${bahasaTujuan}`;
    const kunciLayanan = `${jenisDokumen}||${bahasaAsal}||${bahasaTujuan}`;
    const layananBucket = layananMap.get(kunciLayanan) || {
      jenis_dokumen: jenisDokumen,
      bahasa_asal: bahasaAsal,
      bahasa_tujuan: bahasaTujuan,
      pasangan_bahasa: pasanganBahasa,
      total_permintaan: 0,
      aktif: 0,
      selesai: 0,
      revisi: 0,
      dibatalkan: 0,
    };
    layananBucket.total_permintaan += 1;
    if (isDibatalkan) layananBucket.dibatalkan += 1;
    else if (selesaiValid) layananBucket.selesai += 1;
    else layananBucket.aktif += 1;
    if (isRevisi) layananBucket.revisi += 1;
    layananMap.set(kunciLayanan, layananBucket);

    return {
      id_pesanan: pesanan.id_pesanan,
      kode_pesanan: `TR-${tahunKode}-${String(pesanan.id_pesanan).padStart(4, '0')}`,
      tanggal_ajuan: tglAjuanStr,
      jenis_dokumen: jenisDokumen,
      bahasa_asal: bahasaAsal,
      bahasa_tujuan: bahasaTujuan,
      pasangan_bahasa: pasanganBahasa,
      jumlah_halaman: pesanan.jumlah_halaman ?? null,
      estimasi_hari: pesanan.estimasi_hari ?? null,
      status_pesanan: statusPesanan,
      status_tagihan: tagihan?.status || 'belum_terbit',
      kode_tagihan: tagihan?.kode_tagihan || null,
      status_job: job?.status || null,
      kategori_job: kategoriJob,
      tanggal_alokasi: tglAlokasiStr,
      tenggat: tenggatStr,
      tanggal_unggah_hasil: tglUnggahStr,
      versi_hasil: versiHasil,
      pernah_revisi: pernahRevisi,
      selesai_valid: selesaiValid,
      terlambat_aktif: terlambatAktif,
      hari_terlambat: hariTerlambat,
      status_tenggat: statusTenggat,
    };
  });

  const totalPermintaan = data.length;
  const totalNonBatal = Math.max(0, totalPermintaan - permintaanDibatalkan);
  const tingkatPenyelesaian = totalNonBatal > 0
    ? bulatkan2((permintaanSelesai / totalNonBatal) * 100)
    : 0;

  const ringkasan = {
    total_permintaan: totalPermintaan,
    permintaan_aktif: permintaanAktif,
    menunggu_proses_admin: menungguProsesAdmin,
    menunggu_pengecekan: menungguPengecekan,
    menunggu_pembayaran: menungguPembayaran,
    menunggu_verifikasi: menungguVerifikasi,
    siap_dialokasikan: siapDialokasikan,
    dalam_proses_penerjemahan: dalamProsesPenerjemahan,
    job_belum_dialokasikan: jobBelumDialokasikan,
    job_dialokasikan: jobDialokasikan,
    job_dikerjakan: jobDikerjakan,
    permintaan_revisi: permintaanRevisi,
    permintaan_selesai: permintaanSelesai,
    permintaan_dibatalkan: permintaanDibatalkan,
    tingkat_penyelesaian: tingkatPenyelesaian,
    job_terlambat_aktif: jobTerlambatAktif,
    selesai_melewati_tenggat: selesaiMelewatiTenggat,
    total_pernah_revisi: totalPernahRevisi,
  };

  const distribusi_status = STATUS_PESANAN_VALID.map((status) => ({
    status,
    jumlah: distribusiStatusMap.get(status) ?? 0,
  }));

  const distribusi_tahap = TAHAP_LAYANAN_DEF.map(({ tahap, label, statuses }) => ({
    tahap,
    label,
    jumlah: statuses.reduce((acc, st) => acc + (distribusiStatusMap.get(st) ?? 0), 0),
  }));

  const distribusi_job = KATEGORI_JOB_ORDER.map((status) => ({
    status,
    jumlah: distribusiJobMap.get(status) ?? 0,
  }));

  const distribusi_layanan = Array.from(layananMap.values())
    .map((item) => {
      const nonBatal = Math.max(0, item.total_permintaan - item.dibatalkan);
      return {
        ...item,
        tingkat_penyelesaian: nonBatal > 0 ? bulatkan2((item.selesai / nonBatal) * 100) : 0,
      };
    })
    .sort((a, b) => (
      b.total_permintaan - a.total_permintaan
      || a.jenis_dokumen.localeCompare(b.jenis_dokumen, 'id-ID')
      || a.pasangan_bahasa.localeCompare(b.pasangan_bahasa, 'id-ID')
    ));

  const tren_permintaan = Array.from(trenMap.values()).sort((a, b) =>
    a.tanggal.localeCompare(b.tanggal),
  );

  return {
    ringkasan,
    distribusi_status,
    distribusi_tahap,
    distribusi_job,
    distribusi_layanan,
    tren_permintaan,
    data,
  };
}

/**
 * Bangun klausa Prisma `where` dari filter tervalidasi (hanya field non-PII).
 */
export function bangunWhereMonitoringTerjemahan(parsed) {
  const {
    tanggalMulai,
    tanggalSelesai,
    status,
    statusTagihan,
    statusJob,
    jenisDokumen,
    q,
  } = parsed;

  const conditions = [];

  if (tanggalMulai || tanggalSelesai) {
    const tanggalAjuan = {};
    if (tanggalMulai) tanggalAjuan.gte = batasHariWIB(tanggalMulai, false);
    if (tanggalSelesai) tanggalAjuan.lte = batasHariWIB(tanggalSelesai, true);
    conditions.push({ tanggal_ajuan: tanggalAjuan });
  }

  if (status) {
    conditions.push({ status });
  }

  if (statusTagihan) {
    if (statusTagihan === 'belum_terbit') {
      conditions.push({ id_tagihan: null });
    } else {
      conditions.push({ tagihan: { is: { status: statusTagihan } } });
    }
  }

  if (statusJob) {
    if (statusJob === 'belum_dialokasikan') {
      conditions.push({ status: { not: 'dibatalkan' }, job_order: { is: null } });
    } else if (statusJob === 'selesai') {
      // Order dianggap selesai HANYA jika status pesanan DAN status job order sama-sama 'selesai'
      conditions.push({ status: 'selesai', job_order: { is: { status: 'selesai' } } });
    } else if (statusJob === 'revisi') {
      conditions.push({ status: 'revisi', job_order: { isNot: null } });
    } else {
      conditions.push({
        status: { notIn: ['dibatalkan', 'revisi'] },
        job_order: { is: { status: statusJob } },
      });
    }
  }

  if (jenisDokumen) {
    conditions.push({
      tarif_penerjemahan: {
        is: { jenis_dokumen: { equals: jenisDokumen, mode: 'insensitive' } },
      },
    });
  }

  if (q) {
    const orList = [
      { tarif_penerjemahan: { is: { jenis_dokumen: { contains: q, mode: 'insensitive' } } } },
      { tarif_penerjemahan: { is: { bahasa_asal: { contains: q, mode: 'insensitive' } } } },
      { tarif_penerjemahan: { is: { bahasa_tujuan: { contains: q, mode: 'insensitive' } } } },
      { tagihan: { is: { kode_tagihan: { contains: q, mode: 'insensitive' } } } },
    ];

    // Izinkan pencarian ID pesanan lewat angka ("12") atau kode ("TR-2026-0012" / "#12")
    const matchKode = /^(?:TR-\d{4}-|#)?0*(\d+)$/i.exec(q);
    if (matchKode) {
      const idNum = Number(matchKode[1]);
      if (Number.isSafeInteger(idNum) && idNum > 0 && idNum <= 2147483647) {
        orList.push({ id_pesanan: idNum });
      }
    }

    conditions.push({ OR: orList });
  }

  return conditions.length ? { AND: conditions } : {};
}

/**
 * GET /api/terjemahan/monitoring
 * Query params opsional:
 *   - tanggal_mulai   (YYYY-MM-DD, batas awal tanggal_ajuan WIB)
 *   - tanggal_selesai (YYYY-MM-DD, batas akhir tanggal_ajuan WIB)
 *   - status          (enum status_pesanan)
 *   - status_tagihan  (enum status_tagihan | 'belum_terbit')
 *   - status_job      (enum status_job | 'belum_dialokasikan')
 *   - jenis_dokumen   (tarif_penerjemahan.jenis_dokumen, case-insensitive)
 *   - q               (pencarian non-PII: jenis dokumen, bahasa, kode tagihan, atau kode/ID pesanan)
 */
export const getMonitoringTerjemahan = async (req, res) => {
  try {
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({ message: 'Akses ditolak, hanya untuk Super Admin' });
    }

    const hasilFilter = parseFilterMonitoringTerjemahan(req.query);
    if (!hasilFilter.ok) {
      return res.status(400).json({ message: hasilFilter.message });
    }

    const where = bangunWhereMonitoringTerjemahan(hasilFilter.parsed);

    // Query paralel tanpa N+1, tanpa relasi 1:N (bebas double counting), dan explicit select non-PII
    const [pesananList, daftarJenisDokumen] = await Promise.all([
      prisma.pesanan_terjemahan.findMany({
        where,
        select: {
          id_pesanan: true,
          jumlah_halaman: true,
          estimasi_hari: true,
          status: true,
          tanggal_ajuan: true,
          tarif_penerjemahan: {
            select: {
              jenis_dokumen: true,
              bahasa_asal: true,
              bahasa_tujuan: true,
            },
          },
          tagihan: {
            select: {
              kode_tagihan: true,
              status: true,
            },
          },
          job_order: {
            select: {
              id_job: true,
              status: true,
              tanggal_alokasi: true,
              tenggat: true,
              versi_hasil: true,
              tanggal_unggah_hasil: true,
            },
          },
        },
        orderBy: [{ tanggal_ajuan: 'desc' }, { id_pesanan: 'desc' }],
      }),
      prisma.tarif_penerjemahan.findMany({
        select: { jenis_dokumen: true },
        distinct: ['jenis_dokumen'],
        orderBy: { jenis_dokumen: 'asc' },
      }),
    ]);

    const agregasi = bangunAgregasiMonitoringTerjemahan(pesananList);

    return res.json({
      message: 'Data monitoring penerjemahan berhasil diambil',
      filter: hasilFilter.filter,
      opsi_filter: {
        jenis_dokumen: daftarJenisDokumen.map((item) => item.jenis_dokumen),
      },
      ...agregasi,
    });
  } catch (error) {
    console.error('[getMonitoringTerjemahan] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil data monitoring penerjemahan' });
  }
};
