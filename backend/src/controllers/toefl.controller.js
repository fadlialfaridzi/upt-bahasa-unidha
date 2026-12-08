import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import { menit, sekarangWIB } from '../utils/waktu.js';
import { masihDalamBatasPindah } from '../utils/batas-pindah-toefl.js';
import { tandaiSesiToeflSelesai } from '../services/toefl-session-status.service.js';
import { getKuotaDefaultToefl, getTarifToefl, kategoriTarifToefl } from '../services/tarif-toefl.service.js';
import { FIELD_DATA_DIRI, validasiDataDiri } from '../services/data-diri-toefl.service.js';
import { ketersediaanPengajar } from '../services/jadwal.service.js';
import path from 'path';
import fs from 'fs';

const SESI_STATUS = ['terbuka', 'menunggu_override', 'ujian_dibuka', 'dijadwalkan', 'selesai', 'dibatalkan'];
const EDITABLE_SESI_STATUS = ['terbuka', 'dijadwalkan', 'dibatalkan'];
const RELEASEABLE_SESI_STATUS = ['terbuka', 'menunggu_override', 'ujian_dibuka'];
const OVERRIDE_REQUESTABLE_SESI_STATUS = ['terbuka', 'ujian_dibuka'];
const RELEASE_ALLOWED_ROLES = ['staf_upt', 'super_admin'];
const STATUS_PENDAFTARAN_RELOKASI_TOEFL = ['terverifikasi', 'menunggu_pembayaran'];
const STATUS_SESI_TUJUAN_RELOKASI_TOEFL = ['terbuka', 'menunggu_override', 'ujian_dibuka', 'dijadwalkan'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const waktuMulaiSesi = (sesi) => {
  if (!sesi?.tanggal || !sesi?.jam_mulai) return null;
  const tanggal = new Date(sesi.tanggal);
  const jam = new Date(sesi.jam_mulai);
  if (Number.isNaN(tanggal.getTime()) || Number.isNaN(jam.getTime())) return null;
  return new Date(`${tanggal.toISOString().slice(0, 10)}T${jam.toISOString().slice(11, 16)}:00+07:00`);
};

const parseAuditDetail = (detail) => {
  if (!detail) return {};
  return JSON.parse(detail);
};

const resolveUploadFile = (filePath) => {
  if (typeof filePath !== 'string' || !filePath) return null;
  const uploadsRoot = path.resolve('uploads');
  const resolvedPath = path.resolve(filePath);
  return resolvedPath.startsWith(uploadsRoot + path.sep) ? resolvedPath : null;
};

const getPembayaranPendaftaranToefl = (idPendaftaran) => prisma.pendaftaran_toefl.findUnique({
  where: { id_pendaftaran: idPendaftaran },
  select: {
    tagihan: {
      select: {
        pembayaran: {
          where: { id_cicilan: null },
          select: { id_pembayaran: true, bukti_path: true },
          orderBy: { tanggal_unggah: 'desc' },
          take: 1,
        },
      },
    },
  },
});

const includePendaftaran = {
  pengguna: true,
  sesi_toefl: true,
  tagihan: {
    include: {
      pembayaran: {
        orderBy: { tanggal_unggah: 'desc' },
        take: 1,
      },
    },
  },
};

const kodeTagihanToefl = async (tx) => {
  const prefix = `INV-TFL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
  const count = await tx.tagihan.count({ where: { kode_tagihan: { startsWith: prefix } } });
  return `${prefix}-${String(count + 1).padStart(4, '0')}`;
};

const serializePendaftaran = (item) => {
  const pembayaran = item.tagihan?.pembayaran?.[0] ?? null;
  // Jangan pernah kirim token_qr sesi kepada peserta melalui endpoint pendaftaran/tagihan
  const sesi = item.sesi_toefl
    ? (({ token_qr: _tokenQr, ...rest }) => rest)(item.sesi_toefl)
    : null;
  const pengguna = item.pengguna
    ? (({ password_hash: _passwordHash, ...rest }) => rest)(item.pengguna)
    : null;
  return {
    id_pendaftaran: item.id_pendaftaran,
    id_sertifikat: item.id_sertifikat,
    status: item.status,
    status_kehadiran: item.status_kehadiran,
    raw_listening: item.raw_listening == null ? null : Number(item.raw_listening),
    raw_structure: item.raw_structure == null ? null : Number(item.raw_structure),
    raw_reading: item.raw_reading == null ? null : Number(item.raw_reading),
    nilai_listening: item.nilai_listening == null ? null : Number(item.nilai_listening),
    nilai_structure: item.nilai_structure == null ? null : Number(item.nilai_structure),
    nilai_reading: item.nilai_reading == null ? null : Number(item.nilai_reading),
    skor_toefl: item.skor_toefl == null ? null : Number(item.skor_toefl),
    status_kelulusan: item.status_kelulusan,
    tanggal_daftar: item.tanggal_daftar,
    pengguna,
    sesi,
    tagihan: item.tagihan ? {
      id_tagihan: item.tagihan.id_tagihan,
      kode_tagihan: item.tagihan.kode_tagihan,
      total_tagihan: Number(item.tagihan.total_tagihan),
      status: item.tagihan.status,
      batas_bayar: item.tagihan.batas_bayar,
      pembayaran: pembayaran ? {
        id_pembayaran: pembayaran.id_pembayaran,
        status: pembayaran.status,
        nominal: Number(pembayaran.nominal),
        bukti_path: pembayaran.bukti_path,
        tanggal_unggah: pembayaran.tanggal_unggah,
        tanggal_verifikasi: pembayaran.tanggal_verifikasi,
        catatan: pembayaran.catatan,
      } : null,
    } : null,
  };
};

const serializePengajuanPindahJadwal = (item) => ({
  id_pengajuan: item.id_pengajuan,
  id_pendaftaran: item.id_pendaftaran,
  id_sesi_asal: item.id_sesi_asal,
  id_sesi_tujuan: item.id_sesi_tujuan,
  alasan: item.alasan,
  status: item.status,
  catatan_putusan: item.catatan_putusan,
  tanggal_ajuan: item.tanggal_ajuan,
  tanggal_putusan: item.tanggal_putusan,
  sesi_asal: item.sesi_asal,
  sesi_tujuan: item.sesi_tujuan,
});

const serializePengajuanPindahJadwalAdmin = (item) => ({
  ...serializePengajuanPindahJadwal(item),
  id_penyetuju: item.id_penyetuju,
  pendaftaran: item.pendaftaran ? {
    status: item.pendaftaran.status,
    peserta: item.pendaftaran.pengguna,
  } : null,
  penyetuju: item.penyetuju
    ? { id_pengguna: item.penyetuju.id_pengguna, nama_lengkap: item.penyetuju.nama_lengkap }
    : null,
});

const includePengajuanPindahJadwal = {
  sesi_asal: {
    select: { id_sesi: true, nama_sesi: true, tanggal: true, jam_mulai: true, ruang: true },
  },
  sesi_tujuan: {
    select: { id_sesi: true, nama_sesi: true, tanggal: true, jam_mulai: true, ruang: true },
  },
};

const includePengajuanPindahJadwalAdmin = {
  ...includePengajuanPindahJadwal,
  sesi_asal: {
    select: {
      id_sesi: true,
      nama_sesi: true,
      tanggal: true,
      jam_mulai: true,
      ruang: true,
      status: true,
    },
  },
  sesi_tujuan: {
    select: {
      id_sesi: true,
      nama_sesi: true,
      tanggal: true,
      jam_mulai: true,
      ruang: true,
      status: true,
      kuota_maks: true,
    },
  },
  pendaftaran: {
    select: {
      id_pendaftaran: true,
      id_pengguna: true,
      id_sesi: true,
      status: true,
      pengguna: {
        select: {
          id_pengguna: true,
          nama_lengkap: true,
          email: true,
          nim: true,
          program_studi: true,
        },
      },
    },
  },
  penyetuju: {
    select: { id_pengguna: true, nama_lengkap: true },
  },
};

const parseDate = (value, label, errors) => {
  if (value === undefined) return undefined;
  if (!value) return null;
  if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))) {
    errors.push(`${label} harus berformat YYYY-MM-DD`);
    return undefined;
  }
  return new Date(`${value}T00:00:00.000Z`);
};

const parseTime = (value, label, errors) => {
  if (value === undefined) return undefined;
  if (!value) return null;
  if (typeof value !== 'string' || !TIME_RE.test(value)) {
    errors.push(`${label} harus berformat HH:MM`);
    return undefined;
  }
  return new Date(`1970-01-01T${value}:00.000Z`);
};

const parseInteger = (value, label, min, max, errors) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (value === '' || value === null || !Number.isInteger(n) || n < min || n > max) {
    errors.push(`${label} harus bilangan bulat ${min}-${max}`);
    return undefined;
  }
  return n;
};

const parseDateTimeWib = (raw) => {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;
  // Jika string datetime-local tanpa zona waktu (YYYY-MM-DDTHH:mm atau YYYY-MM-DDTHH:mm:ss), anggap WIB (+07:00)
  const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(str);
  const normalized = !hasTz && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(str)
    ? `${str.replace(' ', 'T')}${str.length === 16 ? ':00' : ''}+07:00`
    : str;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDateWibYmd = (date) => {
  if (!date) return '';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
};

const validasiBatasTerhadapUjian = (batasPendaftaran, tanggalUjian) => {
  if (!batasPendaftaran || !tanggalUjian) return null;
  const batas = batasPendaftaran instanceof Date ? batasPendaftaran : parseDateTimeWib(batasPendaftaran);
  if (!batas) return null;
  const tanggalYmd = tanggalUjian instanceof Date
    ? tanggalUjian.toISOString().slice(0, 10)
    : String(tanggalUjian).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalYmd)) return null;

  const batasYmd = formatDateWibYmd(batas);
  if (batasYmd && batasYmd >= tanggalYmd) {
    return 'Batas pendaftaran paling lambat H-1 sebelum tanggal ujian';
  }
  return null;
};

const parseSesiInput = (body, { partial = false } = {}) => {
  const errors = [];
  const data = {};
  const required = (field, label) => {
    if (!partial && (body[field] === undefined || body[field] === null || body[field] === '')) {
      errors.push(`${label} wajib diisi`);
      return false;
    }
    return body[field] !== undefined;
  };
  if (required('nama_sesi', 'Nama sesi')) {
    const nama = String(body.nama_sesi ?? '').trim();
    if (nama.length < 3 || nama.length > 100) errors.push('Nama sesi harus 3-100 karakter');
    else data.nama_sesi = nama;
  }
  for (const [field, label] of [['batas_pendaftaran', 'Batas pendaftaran'], ['tanggal', 'Tanggal ujian']]) {
    if (field === 'batas_pendaftaran') {
      if (body[field] === undefined) continue;
      if (body[field] === null || body[field] === '') {
        data[field] = null;
      } else if (typeof body[field] === 'string' && body[field].length > 10) {
        const value = parseDateTimeWib(body[field]);
        if (!value) errors.push(`${label} tidak valid`);
        else data[field] = value;
      } else {
        const value = parseDate(body[field], label, errors);
        if (value !== undefined) data[field] = value;
      }
    } else {
      const value = parseDate(body[field], label, errors);
      if (value !== undefined) data[field] = value;
    }
  }
  for (const [field, label] of [['jam_mulai', 'Waktu mulai'], ['jam_selesai', 'Waktu selesai']]) {
    const value = parseTime(body[field], label, errors);
    if (value !== undefined) data[field] = value;
  }
  if (body.ruang !== undefined) {
    const ruang = String(body.ruang ?? '').trim();
    if (ruang && ruang.length > 50) errors.push('Ruang maksimal 50 karakter');
    else data.ruang = ruang || null;
  }
  if (body.id_pengawas !== undefined) {
    if (body.id_pengawas === null || body.id_pengawas === '') {
      data.id_pengawas = null;
    } else {
      const idPengawas = parseId(body.id_pengawas);
      if (!idPengawas) errors.push('ID pengawas tidak valid');
      else data.id_pengawas = idPengawas;
    }
  }
  const kuotaMin = parseInteger(body.kuota_min, 'Kuota minimum', 1, 100, errors);
  if (kuotaMin !== undefined) data.kuota_min = kuotaMin;
  const kuotaMaks = parseInteger(body.kuota_maks, 'Kuota maksimum', 1, 100, errors);
  if (kuotaMaks !== undefined) data.kuota_maks = kuotaMaks;
  if (kuotaMin !== undefined && kuotaMaks !== undefined && kuotaMin > kuotaMaks) errors.push('Kuota minimum tidak boleh lebih besar dari kuota maksimum');
  if (body.status !== undefined) {
    if (!EDITABLE_SESI_STATUS.includes(body.status)) {
      errors.push(body.status === 'selesai'
        ? 'Status selesai ditentukan otomatis setelah hari ujian berlalu'
        : 'Status sesi tidak valid');
    }
    else if (!partial && body.status !== 'terbuka') errors.push('Sesi baru harus dimulai dengan status pendaftaran dibuka');
    else data.status = body.status;
  }
  return { data, errors };
};

const includeCounts = {
  _count: { select: { pendaftaran_toefl: true } },
  override_kuota: { orderBy: [{ tanggal_ajuan: 'desc' }, { id_override: 'desc' }], take: 1 },
  pengawas: { select: { id_pengguna: true, nama_lengkap: true, email: true } },
};

const validasiPengawasToefl = async (tx, idPengawas, { tanggal = null, jam_mulai = null, jam_selesai = null, abaikanSesiToeflId = null } = {}) => {
  if (!idPengawas) return null;
  const dosen = await tx.pengguna.findFirst({
    where: {
      id_pengguna: idPengawas,
      status_aktif: true,
      OR: [
        { role: { nama_role: 'pengajar' } },
        { role_ekstra: { nama_role: 'pengajar' } },
      ],
    },
    select: { id_pengguna: true, nama_lengkap: true },
  });
  if (!dosen) {
    const error = new Error('Pengawas ujian harus merupakan akun dosen (pengajar) yang aktif');
    error.statusCode = 400;
    throw error;
  }

  if (tanggal && jam_mulai && jam_selesai && jam_mulai < jam_selesai) {
    const daftar = await ketersediaanPengajar(
      tx,
      [{ tanggal, jam_mulai, jam_selesai }],
      { abaikanSesiToeflId },
    );
    const info = daftar.find((item) => item.id_pengguna === idPengawas);
    if (info && !info.tersedia) {
      const error = new Error(`Jadwal pengawas ${dosen.nama_lengkap} bentrok (${info.alasan?.[0] || 'sudah memiliki agenda pada jam tersebut'})`);
      error.statusCode = 409;
      throw error;
    }
  }

  return dosen;
};

const toResponse = ({ _count, override_kuota, ...sesi }) => ({
  ...sesi,
  jumlah_pendaftar: _count?.pendaftaran_toefl ?? 0,
  jumlah_lunas: 0,
  override_terakhir: override_kuota?.[0] ?? null,
});

const getSesiResponse = async (id) => {
  const sesi = await prisma.sesi_toefl.findUnique({ where: { id_sesi: id }, include: includeCounts });
  if (!sesi) return null;
  const jumlahLunas = await prisma.pendaftaran_toefl.count({ where: { id_sesi: id, status: 'terverifikasi' } });
  return { ...toResponse(sesi), jumlah_lunas: jumlahLunas };
};

export const getAllJadwal = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const sesi = await prisma.sesi_toefl.findMany({
      where: {
        status: 'terbuka',
        OR: [{ batas_pendaftaran: null }, { batas_pendaftaran: { gte: new Date() } }],
      },
      orderBy: [{ tanggal: 'asc' }, { id_sesi: 'asc' }],
      include: {
        _count: { select: { pendaftaran_toefl: { where: { status: { not: 'dibatalkan' } } } } },
      },
    });
    res.json({
      data: sesi
        .filter((item) => item._count.pendaftaran_toefl < item.kuota_maks)
        .map((item) => ({
          id: item.id_sesi,
          nama_sesi: item.nama_sesi,
          tanggal: item.tanggal,
          waktu: item.jam_mulai,
          waktu_selesai: item.jam_selesai,
          lokasi: item.ruang,
          batas_pendaftaran: item.batas_pendaftaran,
          kuota: item.kuota_maks,
          kuotaTerisi: item._count.pendaftaran_toefl,
        })),
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil jadwal', error: error.message });
  }
};

export const getJadwalById = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID jadwal tidak valid' });
    const jadwal = await prisma.sesi_toefl.findUnique({
      where: { id_sesi: id },
      include: { _count: { select: { pendaftaran_toefl: { where: { status: { not: 'dibatalkan' } } } } } },
    });
    if (!jadwal) return res.status(404).json({ message: 'Jadwal tidak ditemukan' });
    res.json({
      data: {
        id: jadwal.id_sesi,
        nama_sesi: jadwal.nama_sesi,
        tanggal: jadwal.tanggal,
        waktu: jadwal.jam_mulai,
        waktu_selesai: jadwal.jam_selesai,
        lokasi: jadwal.ruang,
        kuota: jadwal.kuota_maks,
        kuota_min: jadwal.kuota_min,
        kuotaTerisi: jadwal._count.pendaftaran_toefl,
        batas_pendaftaran: jadwal.batas_pendaftaran,
        status: jadwal.status,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil detail jadwal', error: error.message });
  }
};

export const daftarTes = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const jadwalId = parseId(req.body.id_sesi ?? req.body.jadwalId);
    if (!jadwalId) return res.status(400).json({ message: 'Sesi TOEFL wajib dipilih' });
    const jadwal = await prisma.sesi_toefl.findUnique({ where: { id_sesi: jadwalId } });
    if (!jadwal) return res.status(404).json({ message: 'Sesi TOEFL tidak ditemukan' });
    if (!['terbuka', 'ujian_dibuka'].includes(jadwal.status)) {
      return res.status(400).json({ message: 'Sesi ini sudah tidak menerima pendaftaran' });
    }
    if (jadwal.batas_pendaftaran && new Date(jadwal.batas_pendaftaran) < new Date()) {
      return res.status(400).json({ message: 'Batas pendaftaran sesi telah berakhir' });
    }

    const akun = await prisma.pengguna.findUnique({ where: { id_pengguna: req.user.id } });
    if (!akun) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });
    // Data diri & pas foto formal wajib sudah dilengkapi di Info Akun
    const kiriman = req.body.data_peserta || {};
    const gabungan = Object.fromEntries(FIELD_DATA_DIRI.map((field) => [field, kiriman[field] ?? akun[field]]));
    const dataDiri = validasiDataDiri(gabungan, akun.tipe_pengguna);
    if (Object.keys(dataDiri.errors).length) {
      return res.status(400).json({
        message: `Lengkapi Info Akun terlebih dahulu: ${Object.values(dataDiri.errors)[0]}`,
        errors: dataDiri.errors,
      });
    }
    if (!String(akun.foto_profil ?? '').trim()) {
      return res.status(400).json({
        message: 'Lengkapi Info Akun terlebih dahulu: Pas foto formal wajib diunggah sebelum mendaftar.',
      });
    }

    const hasil = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_pengguna FROM pengguna WHERE id_pengguna = ${req.user.id} FOR UPDATE`;
      // Kunci baris sesi agar pengecekan duplikasi & kuota bersifat atomik terhadap request paralel
      await tx.$queryRaw`SELECT id_sesi FROM sesi_toefl WHERE id_sesi = ${jadwalId} FOR UPDATE`;

      const existing = await tx.pendaftaran_toefl.findFirst({
        where: { id_pengguna: req.user.id, id_sesi: jadwalId, status: { not: 'dibatalkan' } },
        include: includePendaftaran,
      });
      if (existing) {
        return { duplicate: true, pendaftaran: existing };
      }

      const inProgress = await tx.pendaftaran_toefl.findFirst({
        where: {
          id_pengguna: req.user.id,
          status: { not: 'dibatalkan' },
          sesi_toefl: {
            is: { status: { notIn: ['selesai', 'dibatalkan'] } },
          },
        },
        include: includePendaftaran,
        orderBy: { tanggal_daftar: 'desc' },
      });
      if (inProgress) return { inProgress: true, pendaftaran: inProgress };

      const terdaftar = await tx.pendaftaran_toefl.count({
        where: { id_sesi: jadwalId, status: { not: 'dibatalkan' } },
      });
      if (terdaftar >= jadwal.kuota_maks) {
        return { full: true };
      }

      await tx.pengguna.update({ where: { id_pengguna: req.user.id }, data: dataDiri.data });

      // Nominal disalin ke tagihan, sehingga perubahan tarif tidak mengubah tagihan yang sudah terbit
      const tarif = await getTarifToefl(tx);

      const tagihan = await tx.tagihan.create({
        data: {
          kode_tagihan: await kodeTagihanToefl(tx),
          jenis_layanan: 'toefl',
          total_tagihan: tarif[kategoriTarifToefl(akun.tipe_pengguna)],
          status: 'menunggu_pembayaran',
          batas_bayar: jadwal.batas_pendaftaran ?? new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        },
      });
      const pendaftaran = await tx.pendaftaran_toefl.create({
        data: {
          id_pengguna: req.user.id,
          id_sesi: jadwalId,
          id_tagihan: tagihan.id_tagihan,
          status: 'menunggu_pembayaran',
        },
        include: includePendaftaran,
      });
      await catatAudit(tx, req, {
        aksi: 'daftar_toefl',
        entitas: 'pendaftaran_toefl',
        idEntitas: pendaftaran.id_pendaftaran,
        detail: { id_sesi: jadwalId, kode_tagihan: tagihan.kode_tagihan },
      });
      await tx.notifikasi.create({
        data: {
          id_pengguna: req.user.id,
          jenis: 'pembayaran_toefl',
          judul: 'Tagihan TOEFL sudah tersedia',
          pesan: `Unduh slip tagihan ${tagihan.kode_tagihan}, lakukan pembayaran langsung di Dharma Andalas Laboratory (DAL) Bank, lalu unggah bukti pembayaran.`,
        },
      });
      return { pendaftaran };
    });

    if (hasil.duplicate) {
      return res.status(409).json({
        code: 'TOEFL_ALREADY_REGISTERED',
        message: 'Anda sudah terdaftar di sesi ini',
        data: serializePendaftaran(hasil.pendaftaran),
      });
    }
    if (hasil.inProgress) {
      return res.status(409).json({
        code: 'TOEFL_REGISTRATION_IN_PROGRESS',
        message: `Pendaftaran Anda pada sesi ${hasil.pendaftaran.sesi_toefl.nama_sesi} masih aktif. Selesaikan ujian tersebut sebelum mendaftar sesi lain.`,
        data: serializePendaftaran(hasil.pendaftaran),
      });
    }
    if (hasil.full) {
      return res.status(400).json({ message: 'Kuota sesi sudah penuh' });
    }

    res.status(201).json({
      message: 'Pendaftaran berhasil. Silakan lakukan pembayaran.',
      data: serializePendaftaran(hasil.pendaftaran),
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mendaftar', error: error.message });
  }
};

export const getMyPendaftaran = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const pendaftaran = await prisma.pendaftaran_toefl.findMany({
      where: { id_pengguna: req.user.id },
      include: includePendaftaran,
      orderBy: { tanggal_daftar: 'desc' },
    });
    res.json({ data: pendaftaran.map(serializePendaftaran) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data pendaftaran', error: error.message });
  }
};

export const getMyPengajuanPindahJadwalToefl = async (req, res) => {
  try {
    const pengajuan = await prisma.pengajuan_pindah_jadwal_toefl.findMany({
      where: { pendaftaran: { is: { id_pengguna: req.user.id } } },
      include: includePengajuanPindahJadwal,
      orderBy: [{ tanggal_ajuan: 'desc' }, { id_pengajuan: 'desc' }],
    });
    res.json({ data: pengajuan.map(serializePengajuanPindahJadwal) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil riwayat pindah jadwal TOEFL', error: error.message });
  }
};

export const getPesertaRelokasiToeflAdmin = async (req, res) => {
  const idSesi = parseId(req.params.id);
  if (!idSesi) return res.status(400).json({ message: 'ID sesi TOEFL tidak valid' });

  try {
    const sesiAsal = await prisma.sesi_toefl.findUnique({
      where: { id_sesi: idSesi },
      select: {
        id_sesi: true,
        nama_sesi: true,
        tanggal: true,
        jam_mulai: true,
        status: true,
      },
    });
    if (!sesiAsal) return res.status(404).json({ message: 'Sesi TOEFL tidak ditemukan' });

    const [pendaftaranList, kandidatTujuan] = await Promise.all([
      prisma.pendaftaran_toefl.findMany({
        where: { id_sesi: idSesi, status: { not: 'dibatalkan' } },
        select: {
          id_pendaftaran: true,
          id_pengguna: true,
          status: true,
          status_kehadiran: true,
          waktu_presensi: true,
          pengguna: { select: { nama_lengkap: true, nim: true, program_studi: true, email: true } },
          tagihan: { select: { kode_tagihan: true, status: true, total_tagihan: true } },
          pengajuan_pindah_jadwal: {
            where: { status: 'diajukan' },
            select: { id_pengajuan: true },
          },
        },
        orderBy: [{ status: 'asc' }, { pengguna: { nama_lengkap: 'asc' } }],
      }),
      prisma.sesi_toefl.findMany({
        where: {
          id_sesi: { not: idSesi },
          status: { in: STATUS_SESI_TUJUAN_RELOKASI_TOEFL },
        },
        include: {
          _count: {
            select: { pendaftaran_toefl: { where: { status: { not: 'dibatalkan' } } } },
          },
        },
        orderBy: [{ tanggal: 'asc' }, { jam_mulai: 'asc' }, { nama_sesi: 'asc' }],
      }),
    ]);

    const now = new Date();
    const mulaiAsal = waktuMulaiSesi(sesiAsal);
    let alasanSesiAsalTidakTersedia = '';
    if (['selesai', 'dibatalkan'].includes(sesiAsal.status)) {
      alasanSesiAsalTidakTersedia = 'Sesi selesai atau dibatalkan; relokasi harus dilakukan sebelum sesi dibatalkan.';
    } else if (mulaiAsal && mulaiAsal <= now) {
      alasanSesiAsalTidakTersedia = 'Sesi sudah dimulai.';
    }

    const peserta = pendaftaranList.map((item) => {
      let alasanTidakDapatDirelokasi = alasanSesiAsalTidakTersedia;
      if (!alasanTidakDapatDirelokasi && !STATUS_PENDAFTARAN_RELOKASI_TOEFL.includes(item.status)) {
        alasanTidakDapatDirelokasi = 'Status pendaftaran tidak aktif.';
      } else if (!alasanTidakDapatDirelokasi && (item.status_kehadiran || item.waktu_presensi)) {
        alasanTidakDapatDirelokasi = 'Peserta sudah memiliki catatan presensi.';
      } else if (!alasanTidakDapatDirelokasi && item.pengajuan_pindah_jadwal.length > 0) {
        alasanTidakDapatDirelokasi = 'Peserta masih memiliki pengajuan pindah jadwal yang menunggu keputusan.';
      }

      return {
        id_pendaftaran: item.id_pendaftaran,
        id_pengguna: item.id_pengguna,
        nama_lengkap: item.pengguna.nama_lengkap,
        nim: item.pengguna.nim,
        program_studi: item.pengguna.program_studi,
        email: item.pengguna.email,
        status: item.status,
        status_kehadiran: item.status_kehadiran,
        tagihan: item.tagihan
          ? {
              kode_tagihan: item.tagihan.kode_tagihan,
              status: item.tagihan.status,
              total_tagihan: Number(item.tagihan.total_tagihan),
            }
          : null,
        dapat_direlokasi: !alasanTidakDapatDirelokasi,
        alasan_tidak_dapat_direlokasi: alasanTidakDapatDirelokasi || null,
      };
    });

    const sesi_tujuan = kandidatTujuan
      .map((item) => {
        const jumlahPeserta = item._count.pendaftaran_toefl;
        const sisa_kuota = Math.max(0, item.kuota_maks - jumlahPeserta);
        return {
          id_sesi: item.id_sesi,
          nama_sesi: item.nama_sesi,
          tanggal: item.tanggal,
          jam_mulai: item.jam_mulai,
          ruang: item.ruang,
          status: item.status,
          batas_pendaftaran: item.batas_pendaftaran,
          pendaftaran_ditutup: Boolean(item.batas_pendaftaran && item.batas_pendaftaran < now),
          kuota_maks: item.kuota_maks,
          jumlah_peserta: jumlahPeserta,
          sisa_kuota,
          mulai: waktuMulaiSesi(item),
        };
      })
      .filter((item) => {
        const mulai = item.mulai;
        return item.sisa_kuota > 0
          && mulai
          && mulai > now;
      })
      .map(({ mulai: _mulai, ...item }) => item);

    res.json({
      data: {
        sesi_asal: sesiAsal,
        peserta,
        sesi_tujuan,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data relokasi peserta TOEFL', error: error.message });
  }
};

export const relokasiPesertaToeflAdmin = async (req, res) => {
  const idSesiAsal = parseId(req.params.id);
  const idSesiTujuan = parseId(req.body?.id_sesi_tujuan);
  const alasan = typeof req.body?.alasan === 'string' ? req.body.alasan.trim() : '';
  const idsRaw = req.body?.id_pendaftaran;

  if (!idSesiAsal || !idSesiTujuan) {
    return res.status(400).json({ message: 'ID sesi asal dan tujuan harus valid' });
  }
  if (idSesiAsal === idSesiTujuan) {
    return res.status(400).json({ message: 'Sesi tujuan harus berbeda dari sesi asal' });
  }
  if (!Array.isArray(idsRaw) || idsRaw.length === 0) {
    return res.status(400).json({ message: 'Pilih minimal satu peserta untuk direlokasi' });
  }

  const ids = idsRaw.map(parseId);
  if (ids.some((id) => !id) || new Set(ids).size !== ids.length) {
    return res.status(400).json({ message: 'Daftar pendaftaran harus berisi ID unik yang valid' });
  }
  if (alasan.length < 5 || alasan.length > 500) {
    return res.status(400).json({ message: 'Alasan relokasi wajib diisi (5-500 karakter)' });
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      for (const idPendaftaran of [...ids].sort((a, b) => a - b)) {
        await tx.$queryRaw`SELECT id_pendaftaran FROM pendaftaran_toefl WHERE id_pendaftaran = ${idPendaftaran} FOR UPDATE`;
      }

      const sessionIds = [idSesiAsal, idSesiTujuan].sort((a, b) => a - b);
      for (const idSesi of sessionIds) {
        await tx.$queryRaw`SELECT id_sesi FROM sesi_toefl WHERE id_sesi = ${idSesi} FOR UPDATE`;
      }

      const [sesiAsal, sesiTujuan, pendaftaran] = await Promise.all([
        tx.sesi_toefl.findUnique({ where: { id_sesi: idSesiAsal } }),
        tx.sesi_toefl.findUnique({ where: { id_sesi: idSesiTujuan } }),
        tx.pendaftaran_toefl.findMany({
          where: { id_pendaftaran: { in: ids }, id_sesi: idSesiAsal },
          include: {
            pengguna: { select: { id_pengguna: true, nama_lengkap: true } },
            pengajuan_pindah_jadwal: {
              where: { status: 'diajukan' },
              select: { id_pengajuan: true },
            },
          },
        }),
      ]);

      if (!sesiAsal || !sesiTujuan) return { sessionMissing: true };
      if (pendaftaran.length !== ids.length) return { registrationsChanged: true };
      if (['selesai', 'dibatalkan'].includes(sesiAsal.status)) return { sourceUnavailable: true };
      if (!STATUS_SESI_TUJUAN_RELOKASI_TOEFL.includes(sesiTujuan.status)) return { targetUnavailable: true };

      const now = new Date();
      const mulaiAsal = waktuMulaiSesi(sesiAsal);
      const mulaiTujuan = waktuMulaiSesi(sesiTujuan);
      if (mulaiAsal && mulaiAsal <= now) return { sourceStarted: true };
      if (!mulaiTujuan || mulaiTujuan <= now) return { targetStarted: true };
      // Batas pendaftaran tidak mengikat relokasi oleh admin, asalkan peserta sudah lunas
      const tujuanDitutup = sesiTujuan.batas_pendaftaran && sesiTujuan.batas_pendaftaran < now;
      if (tujuanDitutup && pendaftaran.some((item) => item.status !== 'terverifikasi')) {
        return { unpaidToClosedTarget: true };
      }

      const tidakLayak = pendaftaran.filter((item) =>
        !STATUS_PENDAFTARAN_RELOKASI_TOEFL.includes(item.status)
        || item.status_kehadiran
        || item.waktu_presensi
        || item.pengajuan_pindah_jadwal.length > 0
      );
      if (tidakLayak.length > 0) return { participantsUnavailable: true };

      const penggunaIds = pendaftaran.map((item) => item.id_pengguna);
      const duplikat = await tx.pendaftaran_toefl.findMany({
        where: {
          id_sesi: idSesiTujuan,
          id_pengguna: { in: penggunaIds },
          status: { not: 'dibatalkan' },
        },
        select: { id_pengguna: true },
      });
      if (duplikat.length > 0) {
        const nama = new Set(duplikat.map((item) =>
          pendaftaran.find((p) => p.id_pengguna === item.id_pengguna)?.pengguna.nama_lengkap
        ));
        return { alreadyRegistered: [...nama].filter(Boolean) };
      }

      const jumlahTujuan = await tx.pendaftaran_toefl.count({
        where: { id_sesi: idSesiTujuan, status: { not: 'dibatalkan' } },
      });
      if (jumlahTujuan + pendaftaran.length > sesiTujuan.kuota_maks) {
        return { targetFull: true, sisaKuota: Math.max(0, sesiTujuan.kuota_maks - jumlahTujuan) };
      }

      const updated = await tx.pendaftaran_toefl.updateMany({
        where: {
          id_pendaftaran: { in: ids },
          id_sesi: idSesiAsal,
          status: { in: STATUS_PENDAFTARAN_RELOKASI_TOEFL },
          status_kehadiran: null,
          waktu_presensi: null,
        },
        data: { id_sesi: idSesiTujuan },
      });
      if (updated.count !== ids.length) {
        const error = new Error('Data peserta berubah saat relokasi berlangsung. Muat ulang lalu coba lagi.');
        error.code = 'RELOKASI_STALE';
        throw error;
      }

      await tx.notifikasi.createMany({
        data: pendaftaran.map((item) => ({
          id_pengguna: item.id_pengguna,
          jenis: 'pindah_jadwal_toefl',
          judul: 'Jadwal TOEFL dipindahkan oleh admin',
          pesan: `Pendaftaran TOEFL Anda dipindahkan admin dari sesi "${sesiAsal.nama_sesi}" ke "${sesiTujuan.nama_sesi}". Alasan: ${alasan}`.slice(0, 255),
        })),
      });

      await catatAudit(tx, req, {
        aksi: 'relokasi_peserta_toefl',
        entitas: 'sesi_toefl',
        idEntitas: idSesiAsal,
        detail: {
          id_sesi_asal: idSesiAsal,
          nama_sesi_asal: sesiAsal.nama_sesi,
          id_sesi_tujuan: idSesiTujuan,
          nama_sesi_tujuan: sesiTujuan.nama_sesi,
          id_pendaftaran: ids,
          peserta: pendaftaran.map((item) => item.pengguna?.nama_lengkap).filter(Boolean),
          jumlah_peserta: ids.length,
          alasan,
        },
      });

      return { moved: pendaftaran.length, target: sesiTujuan.nama_sesi };
    });

    if (hasil.sessionMissing) return res.status(404).json({ message: 'Sesi asal atau tujuan tidak ditemukan' });
    if (hasil.registrationsChanged) return res.status(409).json({ message: 'Sebagian peserta sudah tidak berada di sesi asal. Muat ulang daftar peserta.' });
    if (hasil.sourceUnavailable) return res.status(409).json({ message: 'Sesi asal sudah selesai atau dibatalkan' });
    if (hasil.targetUnavailable) return res.status(409).json({ message: 'Sesi tujuan tidak lagi menerima peserta' });
    if (hasil.sourceStarted) return res.status(409).json({ message: 'Sesi asal sudah dimulai dan tidak dapat direlokasi' });
    if (hasil.targetStarted) return res.status(409).json({ message: 'Sesi tujuan sudah dimulai atau waktunya belum ditetapkan' });
    if (hasil.unpaidToClosedTarget) return res.status(409).json({ message: 'Pendaftaran sesi tujuan sudah ditutup. Hanya peserta yang sudah lunas yang dapat dipindahkan ke sesi ini.' });
    if (hasil.participantsUnavailable) return res.status(409).json({ message: 'Sebagian peserta sudah presensi, tidak aktif, atau masih memiliki pengajuan pindah jadwal. Muat ulang daftar peserta.' });
    if (hasil.alreadyRegistered) return res.status(409).json({ message: `${hasil.alreadyRegistered.join(', ')} sudah terdaftar di sesi tujuan` });
    if (hasil.targetFull) return res.status(409).json({ message: `Kuota sesi tujuan tidak mencukupi (tersisa ${hasil.sisaKuota})` });

    res.json({
      message: `${hasil.moved} peserta berhasil direlokasi ke sesi ${hasil.target}`,
      data: { jumlah_direlokasi: hasil.moved, nama_sesi_tujuan: hasil.target },
    });
  } catch (error) {
    if (error.code === 'RELOKASI_STALE') {
      return res.status(409).json({ message: error.message });
    }
    res.status(500).json({ message: 'Gagal merelokasi peserta TOEFL', error: error.message });
  }
};

export const getRiwayatRelokasiToeflAdmin = async (req, res) => {
  try {
    const logs = await prisma.audit_log.findMany({
      where: { aksi: 'relokasi_peserta_toefl' },
      include: {
        pengguna: { select: { nama_lengkap: true, email: true } },
      },
      orderBy: { waktu: 'desc' },
      take: 200,
    });

    const parsed = logs.map((log) => {
      let detail = {};
      if (log.detail) {
        try { detail = JSON.parse(log.detail); } catch { detail = {}; }
      }
      return { log, detail };
    });

    const sesiIds = new Set();
    const pendaftaranIds = new Set();
    for (const { detail } of parsed) {
      if (detail.id_sesi_asal && !detail.nama_sesi_asal) sesiIds.add(Number(detail.id_sesi_asal));
      if (detail.id_sesi_tujuan && !detail.nama_sesi_tujuan) sesiIds.add(Number(detail.id_sesi_tujuan));
      if (Array.isArray(detail.id_pendaftaran) && (!Array.isArray(detail.peserta) || detail.peserta.length === 0)) {
        detail.id_pendaftaran.forEach((id) => pendaftaranIds.add(Number(id)));
      }
    }

    const [sesiList, pendaftaranList] = await Promise.all([
      sesiIds.size > 0
        ? prisma.sesi_toefl.findMany({
            where: { id_sesi: { in: [...sesiIds].filter(Number.isInteger) } },
            select: { id_sesi: true, nama_sesi: true },
          })
        : [],
      pendaftaranIds.size > 0
        ? prisma.pendaftaran_toefl.findMany({
            where: { id_pendaftaran: { in: [...pendaftaranIds].filter(Number.isInteger) } },
            select: { id_pendaftaran: true, pengguna: { select: { nama_lengkap: true } } },
          })
        : [],
    ]);

    const sesiMap = new Map(sesiList.map((s) => [s.id_sesi, s.nama_sesi]));
    const pesertaMap = new Map(pendaftaranList.map((p) => [p.id_pendaftaran, p.pengguna?.nama_lengkap]));

    const data = parsed.map(({ log, detail }) => {
      const idAsal = Number(detail.id_sesi_asal) || null;
      const idTujuan = Number(detail.id_sesi_tujuan) || null;
      const namaPeserta = Array.isArray(detail.peserta) && detail.peserta.length > 0
        ? detail.peserta
        : Array.isArray(detail.id_pendaftaran)
          ? detail.id_pendaftaran.map((id) => pesertaMap.get(Number(id))).filter(Boolean)
          : [];

      return {
        id_log: log.id_log,
        waktu: log.waktu,
        admin: {
          nama_lengkap: log.pengguna?.nama_lengkap || 'Admin UPT',
          email: log.pengguna?.email || null,
        },
        sesi_asal: {
          id_sesi: idAsal,
          nama_sesi: detail.nama_sesi_asal || (idAsal ? sesiMap.get(idAsal) : null) || 'Sesi asal',
        },
        sesi_tujuan: {
          id_sesi: idTujuan,
          nama_sesi: detail.nama_sesi_tujuan || (idTujuan ? sesiMap.get(idTujuan) : null) || 'Sesi tujuan',
        },
        jumlah_peserta: Number(detail.jumlah_peserta) || namaPeserta.length || 0,
        peserta: namaPeserta,
        alasan: detail.alasan || '-',
      };
    });

    res.json({ data });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memuat riwayat relokasi peserta TOEFL', error: error.message });
  }
};

export const getPengajuanPindahJadwalToeflAdmin = async (req, res) => {
  try {
    const pengajuan = await prisma.pengajuan_pindah_jadwal_toefl.findMany({
      include: includePengajuanPindahJadwalAdmin,
      orderBy: [{ status: 'asc' }, { tanggal_ajuan: 'desc' }, { id_pengajuan: 'desc' }],
    });
    res.json({ data: pengajuan.map(serializePengajuanPindahJadwalAdmin) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil daftar pengajuan pindah jadwal TOEFL', error: error.message });
  }
};

export const putusanPengajuanPindahJadwalToefl = async (req, res) => {
  const idPengajuan = parseId(req.params.id);
  const body = req.body ?? {};
  const keputusan = body.keputusan;
  const catatan = typeof body.catatan_putusan === 'string' ? body.catatan_putusan.trim() : '';

  if (!idPengajuan) return res.status(400).json({ message: 'ID pengajuan pindah jadwal tidak valid' });
  if (!['disetujui', 'ditolak'].includes(keputusan)) {
    return res.status(400).json({ message: 'Keputusan harus disetujui atau ditolak' });
  }
  if (catatan.length > 500 || (keputusan === 'ditolak' && catatan.length < 5)) {
    return res.status(400).json({
      message: keputusan === 'ditolak'
        ? 'Alasan penolakan wajib diisi (5-500 karakter)'
        : 'Catatan keputusan maksimal 500 karakter',
    });
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      const metadata = await tx.pengajuan_pindah_jadwal_toefl.findUnique({
        where: { id_pengajuan: idPengajuan },
        select: { id_pendaftaran: true, id_sesi_asal: true, id_sesi_tujuan: true },
      });
      if (!metadata) return { notFound: true };

      await tx.$queryRaw`SELECT id_pendaftaran FROM pendaftaran_toefl WHERE id_pendaftaran = ${metadata.id_pendaftaran} FOR UPDATE`;
      await tx.$queryRaw`SELECT id_pengajuan FROM pengajuan_pindah_jadwal_toefl WHERE id_pengajuan = ${idPengajuan} FOR UPDATE`;

      const pengajuan = await tx.pengajuan_pindah_jadwal_toefl.findUnique({
        where: { id_pengajuan: idPengajuan },
        include: includePengajuanPindahJadwalAdmin,
      });
      if (!pengajuan) return { notFound: true };
      if (pengajuan.status !== 'diajukan') return { alreadyDecided: true };
      if (pengajuan.id_pendaftaran !== metadata.id_pendaftaran) return { staleRequest: true };

      let pendaftaranBerubah = false;
      if (keputusan === 'disetujui') {
        const sessionIds = [pengajuan.id_sesi_asal, pengajuan.id_sesi_tujuan].sort((a, b) => a - b);
        for (const idSesi of sessionIds) {
          await tx.$queryRaw`SELECT id_sesi FROM sesi_toefl WHERE id_sesi = ${idSesi} FOR UPDATE`;
        }

        const [sesiAsal, sesiTujuan] = await Promise.all([
          tx.sesi_toefl.findUnique({ where: { id_sesi: pengajuan.id_sesi_asal } }),
          tx.sesi_toefl.findUnique({ where: { id_sesi: pengajuan.id_sesi_tujuan } }),
        ]);
        if (!sesiAsal || !sesiTujuan) return { sessionMissing: true };

        const pendaftaran = pengajuan.pendaftaran;
        if (!pendaftaran || pendaftaran.id_sesi !== pengajuan.id_sesi_asal) return { registrationMoved: true };
        if (pendaftaran.status !== 'terverifikasi') return { registrationNotVerified: true };
        if (['selesai', 'dibatalkan'].includes(sesiAsal.status)) return { sourceUnavailable: true };
        if (!STATUS_SESI_TUJUAN_RELOKASI_TOEFL.includes(sesiTujuan.status)) return { targetUnavailable: true };

        const now = new Date();
        const sourceStart = waktuMulaiSesi(sesiAsal);
        const targetStart = waktuMulaiSesi(sesiTujuan);
        if (!sourceStart || sourceStart <= now) return { sourceStarted: true };
        if (!targetStart || targetStart <= now) return { targetStarted: true };

        const duplicateRegistration = await tx.pendaftaran_toefl.findFirst({
          where: {
            id_pengguna: pendaftaran.id_pengguna,
            id_sesi: sesiTujuan.id_sesi,
            id_pendaftaran: { not: pendaftaran.id_pendaftaran },
            status: { not: 'dibatalkan' },
          },
          select: { id_pendaftaran: true },
        });
        if (duplicateRegistration) return { alreadyRegistered: true };

        const targetCount = await tx.pendaftaran_toefl.count({
          where: { id_sesi: sesiTujuan.id_sesi, status: { not: 'dibatalkan' } },
        });
        if (targetCount >= sesiTujuan.kuota_maks) return { targetFull: true };

        await tx.pendaftaran_toefl.update({
          where: { id_pendaftaran: pendaftaran.id_pendaftaran },
          data: { id_sesi: sesiTujuan.id_sesi },
        });
        pendaftaranBerubah = true;
      }

      const updated = await tx.pengajuan_pindah_jadwal_toefl.update({
        where: { id_pengajuan: idPengajuan },
        data: {
          status: keputusan,
          id_penyetuju: req.user.id,
          catatan_putusan: catatan || null,
          tanggal_putusan: new Date(),
        },
        include: includePengajuanPindahJadwalAdmin,
      });

      await tx.notifikasi.create({
        data: {
          id_pengguna: pengajuan.pendaftaran.pengguna.id_pengguna,
          jenis: 'pindah_jadwal_toefl',
          judul: keputusan === 'disetujui' ? 'Pindah jadwal TOEFL disetujui' : 'Pindah jadwal TOEFL ditolak',
          pesan: (keputusan === 'disetujui'
            ? `Pengajuan pindah jadwal TOEFL Anda disetujui. Pendaftaran telah dipindahkan ke sesi "${pengajuan.sesi_tujuan.nama_sesi}".`
            : `Pengajuan pindah jadwal TOEFL Anda ditolak. Alasan: ${catatan}`).slice(0, 255),
        },
      });

      await catatAudit(tx, req, {
        aksi: keputusan === 'disetujui' ? 'setujui_pindah_jadwal_toefl' : 'tolak_pindah_jadwal_toefl',
        entitas: 'pengajuan_pindah_jadwal_toefl',
        idEntitas: idPengajuan,
        detail: {
          id_pendaftaran: pengajuan.id_pendaftaran,
          id_sesi_asal: pengajuan.id_sesi_asal,
          id_sesi_tujuan: pengajuan.id_sesi_tujuan,
          pendaftaran_dipindahkan: pendaftaranBerubah,
          catatan_putusan: catatan || null,
        },
      });

      return { pengajuan: updated };
    });

    if (hasil.notFound) return res.status(404).json({ message: 'Pengajuan pindah jadwal tidak ditemukan' });
    if (hasil.alreadyDecided) return res.status(409).json({ message: 'Pengajuan ini sudah diputuskan' });
    if (hasil.staleRequest) return res.status(409).json({ message: 'Data pengajuan berubah. Muat ulang lalu coba lagi.' });
    if (hasil.sessionMissing) return res.status(409).json({ message: 'Sesi asal atau sesi tujuan tidak lagi tersedia' });
    if (hasil.registrationMoved) return res.status(409).json({ message: 'Pendaftaran sudah tidak berada pada sesi asal' });
    if (hasil.registrationNotVerified) return res.status(409).json({ message: 'Pendaftaran tidak lagi berstatus terverifikasi' });
    if (hasil.sourceUnavailable) return res.status(409).json({ message: 'Sesi asal sudah selesai atau dibatalkan' });
    if (hasil.targetUnavailable) return res.status(409).json({ message: 'Sesi tujuan tidak lagi menerima peserta' });
    if (hasil.sourceStarted) return res.status(409).json({ message: 'Sesi asal sudah dimulai atau waktunya tidak valid' });
    if (hasil.targetStarted) return res.status(409).json({ message: 'Sesi tujuan sudah dimulai atau waktunya tidak valid' });
    if (hasil.alreadyRegistered) return res.status(409).json({ message: 'Peserta sudah terdaftar pada sesi tujuan' });
    if (hasil.targetFull) return res.status(409).json({ message: 'Kuota sesi tujuan sudah penuh' });

    res.json({
      message: keputusan === 'disetujui'
        ? 'Pengajuan disetujui dan pendaftaran peserta dipindahkan ke sesi tujuan'
        : 'Pengajuan pindah jadwal ditolak',
      data: serializePengajuanPindahJadwalAdmin(hasil.pengajuan),
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memutuskan pengajuan pindah jadwal TOEFL', error: error.message });
  }
};

export const ajukanPindahJadwalToefl = async (req, res) => {
  const idPendaftaran = parseId(req.params.id);
  const body = req.body ?? {};
  const idSesiTujuan = parseId(body.id_sesi_tujuan);
  const alasan = typeof body.alasan === 'string' ? body.alasan.trim() : '';

  if (!idPendaftaran) return res.status(400).json({ message: 'ID pendaftaran TOEFL tidak valid' });
  if (!idSesiTujuan) return res.status(400).json({ message: 'Sesi tujuan wajib dipilih' });
  if (alasan.length < 10 || alasan.length > 500) {
    return res.status(400).json({ message: 'Alasan pindah jadwal harus 10-500 karakter' });
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_pendaftaran FROM pendaftaran_toefl WHERE id_pendaftaran = ${idPendaftaran} FOR UPDATE`;
      const pendaftaran = await tx.pendaftaran_toefl.findFirst({
        where: { id_pendaftaran: idPendaftaran, id_pengguna: req.user.id },
        include: { sesi_toefl: true },
      });
      if (!pendaftaran) return { notFound: true };
      if (pendaftaran.status !== 'terverifikasi') return { notVerified: true };
      if (['selesai', 'dibatalkan'].includes(pendaftaran.sesi_toefl.status)) return { sourceUnavailable: true };

      const now = new Date();
      if (!masihDalamBatasPindah(pendaftaran.sesi_toefl.tanggal, now)) return { deadlinePassed: true };

      const pengajuanAktif = await tx.pengajuan_pindah_jadwal_toefl.findFirst({
        where: { id_pendaftaran: idPendaftaran, status: 'diajukan' },
        select: { id_pengajuan: true },
      });
      if (pengajuanAktif) return { pendingExists: true };

      await tx.$queryRaw`SELECT id_sesi FROM sesi_toefl WHERE id_sesi = ${idSesiTujuan} FOR UPDATE`;
      const sesiTujuan = await tx.sesi_toefl.findUnique({ where: { id_sesi: idSesiTujuan } });
      if (!sesiTujuan) return { targetNotFound: true };
      if (idSesiTujuan === pendaftaran.id_sesi) return { sameSession: true };
      if (!['terbuka', 'ujian_dibuka', 'dijadwalkan'].includes(sesiTujuan.status)) return { targetUnavailable: true };
      if (sesiTujuan.batas_pendaftaran && sesiTujuan.batas_pendaftaran < now) return { targetUnavailable: true };
      if (!masihDalamBatasPindah(sesiTujuan.tanggal, now)) return { targetDeadlinePassed: true };

      const sudahTerdaftarDiTujuan = await tx.pendaftaran_toefl.findFirst({
        where: {
          id_pengguna: req.user.id,
          id_sesi: idSesiTujuan,
          status: { not: 'dibatalkan' },
        },
        select: { id_pendaftaran: true },
      });
      if (sudahTerdaftarDiTujuan) return { alreadyRegistered: true };

      const terdaftar = await tx.pendaftaran_toefl.count({
        where: { id_sesi: idSesiTujuan, status: { not: 'dibatalkan' } },
      });
      if (terdaftar >= sesiTujuan.kuota_maks) return { targetFull: true };

      const pengajuan = await tx.pengajuan_pindah_jadwal_toefl.create({
        data: {
          id_pendaftaran: idPendaftaran,
          id_sesi_asal: pendaftaran.id_sesi,
          id_sesi_tujuan: idSesiTujuan,
          alasan,
        },
        include: includePengajuanPindahJadwal,
      });

      await catatAudit(tx, req, {
        aksi: 'ajukan_pindah_jadwal_toefl',
        entitas: 'pengajuan_pindah_jadwal_toefl',
        idEntitas: pengajuan.id_pengajuan,
        detail: {
          id_pendaftaran: idPendaftaran,
          id_sesi_asal: pendaftaran.id_sesi,
          id_sesi_tujuan: idSesiTujuan,
        },
      });

      const stafUpt = await tx.pengguna.findMany({
        where: {
          status_aktif: true,
          role: { nama_role: 'staf_upt' },
        },
        select: { id_pengguna: true },
      });
      if (stafUpt.length > 0) {
        await tx.notifikasi.createMany({
          data: stafUpt.map(({ id_pengguna }) => ({
            id_pengguna,
            jenis: 'pindah_jadwal_toefl',
            judul: 'Pengajuan pindah jadwal TOEFL baru',
            pesan: `Peserta mengajukan pindah jadwal dari "${pendaftaran.sesi_toefl.nama_sesi}" ke "${sesiTujuan.nama_sesi}". Silakan tinjau pengajuan TOEFL.`.slice(0, 255),
          })),
        });
      }

      return { pengajuan };
    });

    if (hasil.notFound) return res.status(404).json({ message: 'Pendaftaran TOEFL tidak ditemukan' });
    if (hasil.notVerified) return res.status(400).json({ message: 'Pindah jadwal hanya dapat diajukan setelah pembayaran terverifikasi' });
    if (hasil.sourceUnavailable) return res.status(400).json({ message: 'Sesi asal sudah selesai atau dibatalkan' });
    if (hasil.deadlinePassed) return res.status(400).json({ message: 'Batas pengajuan sudah lewat: paling lambat hari kerja sebelum ujian sesi asal, pukul 15.00 WIB' });
    if (hasil.pendingExists) return res.status(409).json({ message: 'Masih ada pengajuan pindah jadwal yang menunggu keputusan' });
    if (hasil.targetNotFound) return res.status(404).json({ message: 'Sesi tujuan tidak ditemukan' });
    if (hasil.sameSession) return res.status(400).json({ message: 'Pilih sesi tujuan yang berbeda dari sesi saat ini' });
    if (hasil.targetUnavailable) return res.status(400).json({ message: 'Sesi tujuan tidak menerima pengajuan pindah jadwal' });
    if (hasil.targetDeadlinePassed) return res.status(400).json({ message: 'Sesi tujuan terlalu dekat: batas pengajuannya sudah lewat' });
    if (hasil.alreadyRegistered) return res.status(409).json({ message: 'Anda sudah memiliki pendaftaran pada sesi tujuan' });
    if (hasil.targetFull) return res.status(409).json({ message: 'Kuota sesi tujuan sudah penuh' });

    res.status(201).json({
      message: 'Pengajuan pindah jadwal berhasil dikirim dan menunggu persetujuan admin',
      data: serializePengajuanPindahJadwal(hasil.pengajuan),
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengajukan pindah jadwal TOEFL', error: error.message });
  }
};

export const getTagihanToeflPeserta = async (req, res) => {
  try {
    const pendaftaran = await prisma.pendaftaran_toefl.findMany({
      where: {
        id_pengguna: req.user.id,
        status: { not: 'dibatalkan' },
      },
      include: includePendaftaran,
      orderBy: { tanggal_daftar: 'desc' },
    });

    const parameter = await prisma.parameter_sistem.findMany({
      where: {
        kunci: { in: ['bank_tujuan', 'no_rekening_tujuan', 'atas_nama_rekening', 'batas_bayar_hari'] },
      },
    });
    const rekening = Object.fromEntries(parameter.map((item) => [item.kunci, item.nilai]));

    const data = pendaftaran.map((item) => {
      const serialized = serializePendaftaran(item);
      return {
        ...serialized,
        rekening: {
          bank: !rekening.bank_tujuan || /syariah|nagari/i.test(rekening.bank_tujuan)
            ? 'Dharma Andalas Laboratory (DAL) Bank'
            : rekening.bank_tujuan,
          nomor_rekening: 'Pembayaran langsung di loket DAL Bank (tidak menerima transfer/QRIS)',
          atas_nama: rekening.atas_nama_rekening || 'UPT Bahasa UNIDHA',
        },
      };
    });

    res.json({ data });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil tagihan TOEFL', error: error.message });
  }
};

export const getBuktiToefl = async (req, res) => {
  try {
    const idPendaftaran = parseId(req.params.id);
    if (!idPendaftaran) return res.status(400).json({ message: 'Pendaftaran TOEFL tidak valid' });
    const pendaftaran = await prisma.pendaftaran_toefl.findFirst({
      where: { id_pendaftaran: idPendaftaran, id_pengguna: req.user.id },
      include: { tagihan: { include: { pembayaran: { take: 1, orderBy: { tanggal_unggah: 'desc' } } } } },
    });
    const buktiPath = pendaftaran?.tagihan?.pembayaran?.[0]?.bukti_path;
    if (!buktiPath) return res.status(404).json({ message: 'Bukti pembayaran belum tersedia' });
    const filePath = resolveUploadFile(buktiPath);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'File bukti tidak ditemukan' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(filePath);
  } catch (error) {
    res.status(500).json({ message: 'Gagal membuka bukti pembayaran', error: error.message });
  }
};

export const uploadBuktiToefl = async (req, res) => {
  const hapusBerkasUnggahan = async () => {
    if (!req.file?.path) return;
    try {
      await fs.promises.unlink(req.file.path);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  };

  try {
    if (!req.file) return res.status(400).json({ message: 'Bukti pembayaran wajib diunggah' });
    const idPendaftaran = parseId(req.body.id_pendaftaran);
    if (!idPendaftaran) {
      await hapusBerkasUnggahan();
      return res.status(400).json({ message: 'Pendaftaran TOEFL tidak valid' });
    }
    const pendaftaran = await prisma.pendaftaran_toefl.findFirst({
      where: { id_pendaftaran: idPendaftaran, id_pengguna: req.user.id },
      include: {
        tagihan: true,
        sesi_toefl: true,
        pengguna: { select: { nama_lengkap: true } },
      },
    });
    if (!pendaftaran?.tagihan) {
      await hapusBerkasUnggahan();
      return res.status(404).json({ message: 'Tagihan pendaftaran tidak ditemukan' });
    }
    if (pendaftaran.status === 'dibatalkan' || ['dibatalkan', 'kedaluwarsa', 'lunas'].includes(pendaftaran.tagihan.status)) {
      await hapusBerkasUnggahan();
      return res.status(400).json({ message: 'Tagihan ini tidak dapat menerima bukti pembayaran' });
    }

    const buktiPath = req.file.path.replace(/\\/g, '/');
    const pembayaran = await prisma.$transaction(async (tx) => {
      const lama = await tx.pembayaran.findFirst({
        where: { id_tagihan: pendaftaran.tagihan.id_tagihan, id_cicilan: null },
      });
      if (lama && lama.status !== 'ditolak') {
        throw Object.assign(
          new Error(lama.status === 'menunggu'
            ? 'Bukti pembayaran masih menunggu verifikasi'
            : 'Pembayaran telah terverifikasi'),
          { status: 409 },
        );
      }
      const nominal = Number(pendaftaran.tagihan.total_tagihan);
      const result = lama
        ? await tx.pembayaran.update({
            where: { id_pembayaran: lama.id_pembayaran },
            data: {
              bukti_path: buktiPath,
              tanggal_unggah: new Date(),
              nominal,
              status: 'menunggu',
              tanggal_verifikasi: null,
              catatan: null,
            },
          })
        : await tx.pembayaran.create({
            data: {
              id_tagihan: pendaftaran.tagihan.id_tagihan,
              nominal,
              bukti_path: buktiPath,
              status: 'menunggu',
            },
          });
      await tx.tagihan.update({
        where: { id_tagihan: pendaftaran.tagihan.id_tagihan },
        data: { status: 'menunggu_verifikasi' },
      });
      await catatAudit(tx, req, {
        aksi: 'unggah_bukti_toefl',
        entitas: 'pembayaran',
        idEntitas: result.id_pembayaran,
        detail: { kode_tagihan: pendaftaran.tagihan.kode_tagihan, bukti_path: buktiPath },
      });
      await tx.notifikasi.create({
        data: {
          id_pengguna: req.user.id,
          jenis: 'pembayaran_toefl',
          judul: 'Bukti pembayaran sedang diverifikasi',
          pesan: `Bukti pembayaran ${pendaftaran.tagihan.kode_tagihan} sudah dikirim dan menunggu validasi Staf UPT.`,
        },
      });
      const stafUpt = await tx.pengguna.findMany({
        where: { status_aktif: true, role: { nama_role: 'staf_upt' } },
        select: { id_pengguna: true },
      });
      if (stafUpt.length > 0) {
        await tx.notifikasi.createMany({
          data: stafUpt.map(({ id_pengguna }) => ({
            id_pengguna,
            jenis: 'pembayaran_toefl',
            judul: 'Bukti pembayaran TOEFL perlu divalidasi',
            pesan: `${pendaftaran.pengguna.nama_lengkap} mengunggah bukti pembayaran untuk tagihan ${pendaftaran.tagihan.kode_tagihan}. Buka Validasi TOEFL untuk meninjau.`,
          })),
        });
      }
      return result;
    });

    res.json({
      message: 'Bukti pembayaran berhasil diunggah dan menunggu verifikasi',
      data: pembayaran,
    });
  } catch (error) {
    try {
      await hapusBerkasUnggahan();
    } catch (cleanupError) {
      console.error('Gagal menghapus berkas bukti TOEFL yang tidak tersimpan:', cleanupError);
    }
    if (error.status) return res.status(error.status).json({ message: error.message });
    res.status(500).json({ message: 'Gagal mengunggah bukti pembayaran', error: error.message });
  }
};

export const updateStatusPendaftaran = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID pendaftaran tidak valid' });
    if (!['menunggu_pembayaran', 'terverifikasi', 'dibatalkan'].includes(req.body.status)) {
      return res.status(400).json({ message: 'Status pendaftaran tidak valid' });
    }
    const pendaftaran = await prisma.pendaftaran_toefl.update({
      where: { id_pendaftaran: id },
      data: { status: req.body.status },
    });
    res.json({ message: 'Status diperbarui', data: pendaftaran });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui status', error: error.message });
  }
};

export const getAllSesi = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const { status, q } = req.query;
    const where = {};
    if (status && status !== 'semua' && SESI_STATUS.includes(status)) where.status = status;
    if (q?.trim()) where.nama_sesi = { contains: q.trim(), mode: 'insensitive' };
    const sesi = await prisma.sesi_toefl.findMany({
      where,
      include: includeCounts,
      orderBy: [{ tanggal: 'desc' }, { id_sesi: 'desc' }],
    });
    const result = await Promise.all(sesi.map(async (item) => {
      const jumlahLunas = await prisma.pendaftaran_toefl.count({ where: { id_sesi: item.id_sesi, status: 'terverifikasi' } });
      return { ...toResponse(item), jumlah_lunas: jumlahLunas };
    }));
    res.json({ data: result });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data sesi TOEFL', error: error.message });
  }
};

export const getSesiById = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });
    const sesi = await prisma.sesi_toefl.findUnique({ where: { id_sesi: id }, include: includeCounts });
    if (!sesi) return res.status(404).json({ message: 'Sesi TOEFL tidak ditemukan' });
    const jumlahLunas = await prisma.pendaftaran_toefl.count({ where: { id_sesi: id, status: 'terverifikasi' } });
    res.json({ data: { ...toResponse(sesi), jumlah_lunas: jumlahLunas } });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil detail sesi TOEFL', error: error.message });
  }
};

export const getDaftarPengawasToefl = async (req, res) => {
  try {
    const { tanggal, jam_mulai, jam_selesai, exclude_sesi_id } = req.query;
    const errors = [];
    const tgl = tanggal ? parseDate(tanggal, 'Tanggal', errors) : null;
    const mulai = jam_mulai ? parseTime(jam_mulai, 'Waktu mulai', errors) : null;
    const selesai = jam_selesai ? parseTime(jam_selesai, 'Waktu selesai', errors) : null;
    const excludeId = exclude_sesi_id ? parseId(exclude_sesi_id) : null;

    const slots = (errors.length === 0 && tgl && mulai && selesai && mulai < selesai)
      ? [{ tanggal: tgl, jam_mulai: mulai, jam_selesai: selesai }]
      : [];

    const daftar = await ketersediaanPengajar(prisma, slots, { abaikanSesiToeflId: excludeId });
    const sorted = [...daftar].sort((a, b) => {
      if (a.tersedia !== b.tersedia) return a.tersedia ? -1 : 1;
      return a.nama_lengkap.localeCompare(b.nama_lengkap, 'id');
    });

    res.json({
      data: sorted.map((d) => ({
        id_pengguna: d.id_pengguna,
        nama_lengkap: d.nama_lengkap,
        email: d.email,
        tersedia: d.tersedia,
        jumlah_bentrok: d.jumlah_bentrok,
        alasan: d.alasan,
      })),
      dicek_jadwal: slots.length > 0,
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memuat daftar dosen pengawas', error: error.message });
  }
};

export const createSesi = async (req, res) => {
  try {
    const kuotaDefault = await getKuotaDefaultToefl(prisma);
    const { data, errors } = parseSesiInput({
      ...req.body,
      kuota_min: kuotaDefault.kuota_min,
      kuota_maks: kuotaDefault.kuota_maks,
    });
    if (data.tanggal && data.jam_mulai && data.jam_selesai && data.jam_mulai >= data.jam_selesai) errors.push('Waktu selesai harus setelah waktu mulai');
    const batasError = validasiBatasTerhadapUjian(data.batas_pendaftaran, data.tanggal, data.jam_mulai);
    if (batasError) errors.push(batasError);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });
    const sesi = await prisma.$transaction(async (tx) => {
      if (data.id_pengawas) {
        await validasiPengawasToefl(tx, data.id_pengawas, {
          tanggal: data.tanggal,
          jam_mulai: data.jam_mulai,
          jam_selesai: data.jam_selesai,
        });
      }
      const created = await tx.sesi_toefl.create({
        data: { ...data, kuota_min: kuotaDefault.kuota_min, kuota_maks: kuotaDefault.kuota_maks },
        include: includeCounts,
      });
      if (created.id_pengawas) {
        await tx.notifikasi.create({
          data: {
            id_pengguna: created.id_pengawas,
            jenis: 'pengawas_toefl',
            judul: 'Penugasan Pengawas TOEFL',
            pesan: `Anda ditugaskan sebagai pengawas sesi TOEFL "${created.nama_sesi}". Anda dapat mengelola absensi QR pada sesi ini setelah jadwal dirilis.`.slice(0, 255),
          },
        });
      }
      await catatAudit(tx, req, { aksi: 'tambah', entitas: 'sesi_toefl', idEntitas: created.id_sesi, detail: { nama_sesi: created.nama_sesi, id_pengawas: created.id_pengawas ?? null } });
      return created;
    });
    res.status(201).json({ message: 'Sesi TOEFL berhasil dibuat', data: await getSesiResponse(sesi.id_sesi) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : 'Gagal membuat sesi TOEFL', error: error.message });
  }
};

export const updateSesi = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });
    const { data, errors } = parseSesiInput(req.body, { partial: true });
    if (!errors.length && Object.keys(data).length === 0) errors.push('Tidak ada data yang diubah');
    if (errors.length) return res.status(400).json({ message: errors[0], errors });
    const hasil = await prisma.$transaction(async (tx) => {
      const existing = await tx.sesi_toefl.findUnique({ where: { id_sesi: id } });
      if (!existing) {
        const error = new Error('Sesi TOEFL tidak ditemukan');
        error.statusCode = 404;
        throw error;
      }

      const kuotaMin = data.kuota_min ?? existing.kuota_min;
      const kuotaMaks = data.kuota_maks ?? existing.kuota_maks;
      if (kuotaMin > kuotaMaks) {
        const error = new Error('Kuota minimum tidak boleh lebih besar dari kuota maksimum');
        error.statusCode = 400;
        throw error;
      }

      const effectiveBatas = data.batas_pendaftaran !== undefined ? data.batas_pendaftaran : existing.batas_pendaftaran;
      const effectiveTanggal = data.tanggal !== undefined ? data.tanggal : existing.tanggal;
      const effectiveJamMulai = data.jam_mulai !== undefined ? data.jam_mulai : existing.jam_mulai;
      const effectiveJamSelesai = data.jam_selesai !== undefined ? data.jam_selesai : existing.jam_selesai;
      if (effectiveTanggal && effectiveJamMulai && effectiveJamSelesai && effectiveJamMulai >= effectiveJamSelesai) {
        const error = new Error('Waktu selesai harus setelah waktu mulai');
        error.statusCode = 400;
        throw error;
      }
      const batasError = validasiBatasTerhadapUjian(effectiveBatas, effectiveTanggal, effectiveJamMulai);
      if (batasError) {
        const error = new Error(batasError);
        error.statusCode = 400;
        throw error;
      }

      const effectivePengawas = data.id_pengawas !== undefined ? data.id_pengawas : existing.id_pengawas;
      if (effectivePengawas && data.status !== 'dibatalkan') {
        await validasiPengawasToefl(tx, effectivePengawas, {
          tanggal: effectiveTanggal,
          jam_mulai: effectiveJamMulai,
          jam_selesai: effectiveJamSelesai,
          abaikanSesiToeflId: id,
        });
      }

      const requestedStatus = data.status;
      const sesiData = { ...data };
      delete sesiData.status;

      if (existing.status === 'selesai') {
        const error = new Error('Sesi yang sudah selesai tidak dapat diubah lagi');
        error.statusCode = 409;
        throw error;
      }
      if (existing.status === 'dibatalkan') {
        const error = new Error('Sesi yang sudah dibatalkan tidak dapat diubah atau dibuka kembali');
        error.statusCode = 409;
        throw error;
      }

      if (requestedStatus === 'dibatalkan' && existing.status !== 'dibatalkan') {
        const jumlahLunas = await tx.pendaftaran_toefl.count({
          where: { id_sesi: id, status: 'terverifikasi' },
        });
        if (jumlahLunas > 0) {
          const error = new Error(`Sesi belum dapat dibatalkan. Pindahkan ${jumlahLunas} peserta dengan pembayaran terverifikasi ke sesi lain terlebih dahulu.`);
          error.statusCode = 409;
          throw error;
        }
      }

      if (requestedStatus === 'terbuka' && ['dijadwalkan', 'ujian_dibuka'].includes(existing.status)) {
        const jumlahLunas = await tx.pendaftaran_toefl.count({
          where: { id_sesi: id, status: 'terverifikasi' },
        });
        if (jumlahLunas > 0) {
          const error = new Error('Pendaftaran tidak dapat dibuka kembali selama peserta terverifikasi masih terikat pada jadwal ini');
          error.statusCode = 409;
          throw error;
        }
        sesiData.tanggal_rilis = null;
      }

      let sesi;
      let jadwalDirilis = false;
      if (requestedStatus === 'dijadwalkan' && existing.status !== 'dijadwalkan') {
        if (Object.keys(sesiData).length > 0) {
          await tx.sesi_toefl.update({ where: { id_sesi: id }, data: sesiData });
        }
        sesi = await prosesRilisSesi(tx, req, {
          id,
          pesanJadwalBelumLengkap: 'Tanggal, waktu, dan ruang ujian wajib dilengkapi sebelum rilis',
          formatPesanKuota: (jumlahLunas, minKuota) => `Belum memenuhi kuota minimum. Terverifikasi ${jumlahLunas}/${minKuota} peserta`,
          buatAuditDetail: ({ sesi: sesiRilis, jumlahTerverifikasi, overrideDisetujui }) => ({
            nama_sesi: sesiRilis.nama_sesi,
            jumlah_peserta: jumlahTerverifikasi,
            via_override: Boolean(overrideDisetujui),
            ...(overrideDisetujui ? { id_override: overrideDisetujui.id_override } : {}),
          }),
        });
        jadwalDirilis = true;
      } else {
        sesi = await tx.sesi_toefl.update({
          where: { id_sesi: id },
          data: { ...sesiData, ...(requestedStatus ? { status: requestedStatus } : {}) },
        });
      }
      if (sesi.id_pengawas && sesi.id_pengawas !== existing.id_pengawas) {
        await tx.notifikasi.create({
          data: {
            id_pengguna: sesi.id_pengawas,
            jenis: 'pengawas_toefl',
            judul: 'Penugasan Pengawas TOEFL',
            pesan: `Anda ditugaskan sebagai pengawas sesi TOEFL "${sesi.nama_sesi}". Anda dapat mengelola absensi QR pada sesi ini.`.slice(0, 255),
          },
        });
      }
      await catatAudit(tx, req, { aksi: 'ubah', entitas: 'sesi_toefl', idEntitas: id, detail: { nama_sesi: sesi.nama_sesi, id_pengawas: sesi.id_pengawas ?? null } });
      return { sesi, jadwalDirilis };
    });
    const tanggalUjian = hasil.jadwalDirilis
      ? new Intl.DateTimeFormat('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'Asia/Jakarta',
        }).format(hasil.sesi.tanggal)
      : null;
    res.json({
      message: hasil.jadwalDirilis
        ? `Jadwal ${hasil.sesi.nama_sesi} berhasil dirilis untuk ${tanggalUjian}. Status sesi kini Terjadwal dan peserta terverifikasi telah diberi notifikasi.`
        : 'Sesi TOEFL berhasil diperbarui',
      data: await getSesiResponse(hasil.sesi.id_sesi),
    });
  } catch (error) {
    const statusCode = error.statusCode || error.status || 500;
    if (statusCode === 500) console.error('[updateSesi] Internal Error:', error);
    res.status(statusCode).json({
      message: statusCode !== 500 ? error.message : 'Gagal memperbarui sesi TOEFL',
    });
  }
};

/**
 * Helper internal UC-21 & UC-28:
 * Memvalidasi kelayakan rilis jadwal sesi TOEFL dan melakukan update atomik di dalam transaksi.
 * - Override berstatus 'disetujui' untuk sesi terkait hanya menjadi izin melewati kuota minimum,
 *   tidak melewati validasi kelengkapan/validitas jadwal maupun status sesi.
 */
const prosesRilisSesi = async (tx, req, { id, pesanJadwalBelumLengkap, formatPesanKuota, buatAuditDetail }) => {
  const sesi = await tx.sesi_toefl.findUnique({ where: { id_sesi: id } });
  if (!sesi) {
    const err = new Error('Sesi TOEFL tidak ditemukan');
    err.statusCode = 404;
    throw err;
  }

  if (!RELEASEABLE_SESI_STATUS.includes(sesi.status)) {
    const err = new Error(
      sesi.status === 'dijadwalkan'
        ? 'Jadwal sesi TOEFL sudah dirilis sebelumnya'
        : `Sesi dengan status "${sesi.status || 'tidak diketahui'}" tidak dapat dirilis`,
    );
    err.statusCode = sesi.status === 'dijadwalkan' ? 409 : 400;
    throw err;
  }

  if (
    !Number.isInteger(sesi.kuota_min)
    || sesi.kuota_min < 1
    || !Number.isInteger(sesi.kuota_maks)
    || sesi.kuota_maks < sesi.kuota_min
  ) {
    const err = new Error('Konfigurasi kuota minimum atau maksimum sesi tidak valid');
    err.statusCode = 400;
    throw err;
  }

  const ruang = typeof sesi.ruang === 'string' ? sesi.ruang.trim() : '';
  if (!sesi.tanggal || !sesi.jam_mulai || !sesi.jam_selesai || !ruang) {
    const err = new Error(pesanJadwalBelumLengkap);
    err.statusCode = 400;
    throw err;
  }

  const waktuSekarang = sekarangWIB();
  const tanggalSamaDenganHariIni = sesi.tanggal.getTime() === waktuSekarang.tanggal.getTime();
  if (
    sesi.tanggal < waktuSekarang.tanggal
    || (tanggalSamaDenganHariIni && menit(sesi.jam_mulai) <= waktuSekarang.menit)
  ) {
    const err = new Error('Jadwal sesi tidak dapat dirilis karena waktu ujian sudah berlalu atau sedang berlangsung');
    err.statusCode = 400;
    throw err;
  }

  if (sesi.jam_mulai >= sesi.jam_selesai) {
    const err = new Error('Waktu selesai harus setelah waktu mulai');
    err.statusCode = 400;
    throw err;
  }

  const jumlahTerverifikasi = await tx.pendaftaran_toefl.count({
    where: { id_sesi: id, status: 'terverifikasi' },
  });

  let overrideDisetujui = null;
  if (jumlahTerverifikasi < sesi.kuota_min) {
    const overrideTerakhir = await tx.override_kuota.findFirst({
      where: { id_sesi: id },
      orderBy: [{ tanggal_ajuan: 'desc' }, { id_override: 'desc' }],
    });

    if (
      overrideTerakhir
      && overrideTerakhir.id_sesi === id
      && overrideTerakhir.status === 'disetujui'
    ) {
      overrideDisetujui = overrideTerakhir;
    } else {
      let detailOverride = '';
      if (overrideTerakhir?.id_sesi === id && overrideTerakhir.status === 'diajukan') {
        detailOverride = ' (pengajuan override masih menunggu persetujuan Kepala UPT Bahasa)';
      } else if (overrideTerakhir?.id_sesi === id && overrideTerakhir.status === 'ditolak') {
        detailOverride = ' (pengajuan override ditolak)';
      }
      const err = new Error(`${formatPesanKuota(jumlahTerverifikasi, sesi.kuota_min)}${detailOverride}`);
      err.statusCode = 400;
      throw err;
    }
  }

  const tanggalRilis = new Date();
  const klaimRilis = await tx.sesi_toefl.updateMany({
    where: {
      id_sesi: id,
      status: { in: RELEASEABLE_SESI_STATUS },
    },
    data: {
      status: 'dijadwalkan',
      tanggal_rilis: tanggalRilis,
    },
  });

  if (klaimRilis.count === 0) {
    const err = new Error('Jadwal sesi TOEFL sudah dirilis atau status sesi telah berubah');
    err.statusCode = 409;
    throw err;
  }

  await catatAudit(tx, req, {
    aksi: 'rilis',
    entitas: 'sesi_toefl',
    idEntitas: id,
    detail: buatAuditDetail({ sesi, jumlahTerverifikasi, overrideDisetujui }),
  });

  const pesertaTerdaftar = await tx.pendaftaran_toefl.findMany({
    where: { id_sesi: id, status: 'terverifikasi' },
    select: { id_pengguna: true },
    distinct: ['id_pengguna'],
  });
  if (pesertaTerdaftar.length > 0) {
    const tanggalUjian = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }).format(sesi.tanggal);
    const jamUjian = new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(sesi.jam_mulai);
    const pesan = `Jadwal ${sesi.nama_sesi} dirilis: ${tanggalUjian}, pukul ${jamUjian} WIB, ${ruang}. Cek kartu ujian untuk detail.`.slice(0, 255);
    await tx.notifikasi.createMany({
      data: pesertaTerdaftar.map(({ id_pengguna }) => ({
        id_pengguna,
        jenis: 'jadwal_toefl',
        judul: 'Jadwal ujian TOEFL telah dirilis',
        pesan,
      })),
    });
  }

  return {
    ...sesi,
    status: 'dijadwalkan',
    tanggal_rilis: tanggalRilis,
  };
};

export const rilisSesi = async (req, res) => {
  try {
    if (!RELEASE_ALLOWED_ROLES.includes(req.user?.role)) {
      return res.status(403).json({ message: 'Akses ditolak, hanya untuk admin' });
    }
    const id = parseId(req.params?.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });

    const updated = await prisma.$transaction((tx) => prosesRilisSesi(tx, req, {
      id,
      pesanJadwalBelumLengkap: 'Tanggal, waktu, dan ruang ujian wajib dilengkapi sebelum rilis',
      formatPesanKuota: (jumlahLunas, kuotaMin) => `Belum memenuhi kuota minimum. Terverifikasi ${jumlahLunas}/${kuotaMin} peserta`,
      buatAuditDetail: ({ sesi, jumlahTerverifikasi, overrideDisetujui }) => ({
        nama_sesi: sesi.nama_sesi,
        jumlah_peserta: jumlahTerverifikasi,
        via_override: Boolean(overrideDisetujui),
        ...(overrideDisetujui ? { id_override: overrideDisetujui.id_override } : {}),
      }),
    }));

    const tanggalUjian = new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }).format(updated.tanggal);
    res.json({
      message: `Jadwal ${updated.nama_sesi} berhasil dirilis untuk ${tanggalUjian}. Status sesi kini Terjadwal dan peserta terverifikasi telah diberi notifikasi.`,
      data: await getSesiResponse(updated.id_sesi),
    });
  } catch (error) {
    const statusCode = error.statusCode || error.status || 500;
    if (statusCode === 500) {
      console.error('[rilisSesi] Internal Error:', error);
    }
    res.status(statusCode).json({
      message: statusCode !== 500 ? error.message : 'Gagal merilis sesi TOEFL',
    });
  }
};

export const deleteSesi = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });
    const sesi = await prisma.sesi_toefl.findUnique({
      where: { id_sesi: id },
      include: {
        _count: {
          select: {
            pendaftaran_toefl: true,
            override_kuota: true,
            pengajuan_pindah_jadwal_asal: true,
            pengajuan_pindah_jadwal_tujuan: true,
          },
        },
      },
    });
    if (!sesi) return res.status(404).json({ message: 'Sesi TOEFL tidak ditemukan' });
    const jumlahPermohonanPindah =
      sesi._count.pengajuan_pindah_jadwal_asal + sesi._count.pengajuan_pindah_jadwal_tujuan;
    const penghalang = [
      sesi._count.pendaftaran_toefl > 0
        ? `${sesi._count.pendaftaran_toefl} riwayat pendaftaran (termasuk yang menunggu atau dibatalkan)`
        : null,
      sesi._count.override_kuota > 0
        ? `${sesi._count.override_kuota} catatan override kuota`
        : null,
      jumlahPermohonanPindah > 0
        ? `${jumlahPermohonanPindah} permohonan pindah jadwal`
        : null,
    ].filter(Boolean);

    if (penghalang.length) {
      return res.status(409).json({
        message: `Sesi tidak dapat dihapus karena masih memiliki ${penghalang.join(', ')}. Batalkan sesi untuk mempertahankan riwayat.`,
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.sesi_toefl.delete({ where: { id_sesi: id } });
      await catatAudit(tx, req, { aksi: 'hapus', entitas: 'sesi_toefl', idEntitas: id, detail: { nama_sesi: sesi.nama_sesi } });
    });
    res.json({ message: 'Sesi TOEFL berhasil dihapus' });
  } catch (error) {
    if (error?.code === 'P2003') {
      return res.status(409).json({
        message: 'Sesi tidak dapat dihapus karena masih dirujuk oleh data terkait. Muat ulang halaman dan periksa riwayat sesi.',
      });
    }
    res.status(500).json({ message: 'Gagal menghapus sesi TOEFL', error: error.message });
  }
};

export const getKuotaToefl = async (req, res) => {
  try {
    await tandaiSesiToeflSelesai();
    const { status, q } = req.query;
    const where = {};
    if (status && ['terbuka', 'menunggu_override', 'ujian_dibuka', 'dijadwalkan', 'selesai', 'dibatalkan'].includes(status)) where.status = status;
    if (q?.trim()) {
      where.OR = [
        { nama_sesi: { contains: q.trim(), mode: 'insensitive' } },
        { ruang: { contains: q.trim(), mode: 'insensitive' } },
      ];
    }
    const sesi = await prisma.sesi_toefl.findMany({
      where,
      include: {
        _count: { select: { pendaftaran_toefl: true } },
        override_kuota: {
          orderBy: [{ tanggal_ajuan: 'desc' }, { id_override: 'desc' }],
          take: 1,
        },
      },
      orderBy: [{ tanggal: 'desc' }, { id_sesi: 'desc' }],
    });
    const data = await Promise.all(sesi.map(async (item) => {
      const [jumlahTerverifikasi, jumlahMenunggu] = await Promise.all([
        prisma.pendaftaran_toefl.count({ where: { id_sesi: item.id_sesi, status: 'terverifikasi' } }),
        prisma.pendaftaran_toefl.count({ where: { id_sesi: item.id_sesi, status: 'menunggu_pembayaran' } }),
      ]);
      const { override_kuota, ...restItem } = item;
      const kandidatOverride = override_kuota?.[0] ?? null;
      const overrideTerakhir = kandidatOverride && kandidatOverride.id_sesi === item.id_sesi
        ? {
            id_override: kandidatOverride.id_override,
            id_sesi: kandidatOverride.id_sesi,
            status: kandidatOverride.status,
            alasan: kandidatOverride.alasan,
            catatan_putusan: kandidatOverride.catatan_putusan ?? null,
            tanggal_ajuan: kandidatOverride.tanggal_ajuan,
            tanggal_putusan: kandidatOverride.tanggal_putusan ?? null,
          }
        : null;
      return {
        ...restItem,
        jumlah_pendaftar: item._count.pendaftaran_toefl,
        jumlah_terverifikasi: jumlahTerverifikasi,
        jumlah_menunggu: jumlahMenunggu,
        jumlah_tersisa: Math.max(0, item.kuota_maks - jumlahTerverifikasi),
        override_terakhir: overrideTerakhir,
      };
    }));
    const counts = await Promise.all([
      prisma.sesi_toefl.count(),
      prisma.pendaftaran_toefl.count({ where: { status: 'terverifikasi' } }),
      prisma.sesi_toefl.aggregate({ _sum: { kuota_maks: true } }),
      prisma.sesi_toefl.count({ where: { status: { in: ['terbuka', 'ujian_dibuka', 'dijadwalkan'] } } }),
    ]);
    res.json({
      data,
      ringkasan: {
        total_sesi: counts[0],
        total_terverifikasi: counts[1],
        kapasitas: counts[2]._sum.kuota_maks || 0,
        sesi_aktif: counts[3],
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data kuota TOEFL', error: error.message });
  }
};

export const updateKuotaSesi = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });
    if (req.body.status !== undefined) {
      return res.status(400).json({ message: 'Status sesi hanya dapat diubah melalui Kelola Sesi TOEFL' });
    }
    const existing = await prisma.sesi_toefl.findUnique({ where: { id_sesi: id } });
    if (!existing) return res.status(404).json({ message: 'Sesi TOEFL tidak ditemukan' });
    const kuotaMin = Number(req.body.kuota_min);
    const kuotaMaks = Number(req.body.kuota_maks);
    if (!Number.isInteger(kuotaMin) || kuotaMin < 1 || kuotaMin > 24) return res.status(400).json({ message: 'Kuota minimum harus 1-24' });
    if (!Number.isInteger(kuotaMaks) || kuotaMaks < kuotaMin || kuotaMaks > 24) return res.status(400).json({ message: 'Kuota maksimum harus 1-24 dan tidak boleh kurang dari minimum' });
    const terverifikasi = await prisma.pendaftaran_toefl.count({ where: { id_sesi: id, status: 'terverifikasi' } });
    if (kuotaMaks < terverifikasi) return res.status(400).json({ message: `Kuota maksimum tidak boleh kurang dari ${terverifikasi} peserta terverifikasi` });
    const data = { kuota_min: kuotaMin, kuota_maks: kuotaMaks };
    if (req.body.batas_pendaftaran) data.batas_pendaftaran = new Date(req.body.batas_pendaftaran);
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.sesi_toefl.update({ where: { id_sesi: id }, data });
      await catatAudit(tx, req, { aksi: 'ubah_kuota', entitas: 'sesi_toefl', idEntitas: id, detail: { kuota_min: kuotaMin, kuota_maks: kuotaMaks } });
      return result;
    });
    res.json({ message: 'Kuota sesi berhasil diperbarui', data: updated });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui kuota', error: error.message });
  }
};

export const getPendaftarSesi = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });
    const pendaftar = await prisma.pendaftaran_toefl.findMany({
      where: { id_sesi: id },
      select: {
        id_pendaftaran: true,
        tanggal_daftar: true,
        status: true,
        skor_toefl: true,
        status_kelulusan: true,
        status_kehadiran: true,
        waktu_presensi: true,
        pengguna: {
          select: { nama_lengkap: true, nim: true, email: true, program_studi: true, tipe_pengguna: true, foto_profil: true },
        },
        tagihan: {
          select: {
            kode_tagihan: true,
            status: true,
            total_tagihan: true,
            pembayaran: {
              select: { status: true, tanggal_unggah: true, tanggal_verifikasi: true },
              orderBy: { tanggal_unggah: 'desc' },
              take: 1,
            },
          },
        },
      },
      orderBy: { tanggal_daftar: 'asc' },
    });
    res.json({ data: pendaftar });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil daftar pendaftar sesi', error: error.message });
  }
};

export const getRiwayatPembayaranToefl = async (req, res) => {
  try {
    const idPendaftaran = parseId(req.params.id);
    if (!idPendaftaran) return res.status(400).json({ message: 'Pendaftaran TOEFL tidak valid' });

    const pendaftaran = await getPembayaranPendaftaranToefl(idPendaftaran);
    if (!pendaftaran) return res.status(404).json({ message: 'Pendaftaran TOEFL tidak ditemukan' });
    const pembayaran = pendaftaran.tagihan?.pembayaran?.[0];
    if (!pembayaran) return res.json({ data: [] });

    const riwayat = await prisma.audit_log.findMany({
      where: {
        entitas: 'pembayaran',
        id_entitas: String(pembayaran.id_pembayaran),
        aksi: { in: ['unggah_bukti_toefl', 'tolak_pembayaran', 'verifikasi_pembayaran'] },
      },
      select: {
        id_log: true,
        aksi: true,
        detail: true,
        waktu: true,
        pengguna: { select: { nama_lengkap: true } },
      },
      orderBy: [{ waktu: 'desc' }, { id_log: 'desc' }],
    });
    const latestUploadId = riwayat.find((item) => item.aksi === 'unggah_bukti_toefl')?.id_log;

    res.json({
      data: riwayat.map((item) => {
        const detail = parseAuditDetail(item.detail);
        const status = item.aksi === 'unggah_bukti_toefl'
          ? 'menunggu'
          : item.aksi === 'tolak_pembayaran' ? 'ditolak' : 'terverifikasi';
        return {
          id_riwayat: item.id_log,
          status,
          waktu: item.waktu,
          catatan: detail.catatan || null,
          nama_pelaku: item.pengguna?.nama_lengkap || null,
          bukti_tersedia: item.aksi === 'unggah_bukti_toefl'
            && (Boolean(detail.bukti_path) || (item.id_log === latestUploadId && Boolean(pembayaran.bukti_path))),
        };
      }),
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil riwayat pembayaran TOEFL', error: error.message });
  }
};

export const getBuktiRiwayatPembayaranToefl = async (req, res) => {
  try {
    const idPendaftaran = parseId(req.params.id);
    const idRiwayat = parseId(req.params.idLog);
    if (!idPendaftaran || !idRiwayat) {
      return res.status(400).json({ message: 'Pendaftaran atau riwayat pembayaran tidak valid' });
    }

    const pendaftaran = await getPembayaranPendaftaranToefl(idPendaftaran);
    if (!pendaftaran) return res.status(404).json({ message: 'Pendaftaran TOEFL tidak ditemukan' });
    const pembayaran = pendaftaran.tagihan?.pembayaran?.[0];
    if (!pembayaran) return res.status(404).json({ message: 'Pembayaran TOEFL tidak ditemukan' });

    const log = await prisma.audit_log.findFirst({
      where: {
        id_log: idRiwayat,
        entitas: 'pembayaran',
        id_entitas: String(pembayaran.id_pembayaran),
        aksi: 'unggah_bukti_toefl',
      },
      select: { detail: true },
    });
    let buktiPath = parseAuditDetail(log?.detail).bukti_path;
    if (log && !buktiPath) {
      const latestUpload = await prisma.audit_log.findFirst({
        where: {
          entitas: 'pembayaran',
          id_entitas: String(pembayaran.id_pembayaran),
          aksi: 'unggah_bukti_toefl',
        },
        select: { id_log: true },
        orderBy: [{ waktu: 'desc' }, { id_log: 'desc' }],
      });
      if (latestUpload?.id_log === idRiwayat) buktiPath = pembayaran.bukti_path;
    }
    const filePath = resolveUploadFile(buktiPath);
    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Bukti pembayaran tidak ditemukan' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(filePath);
  } catch (error) {
    res.status(500).json({ message: 'Gagal membuka bukti pembayaran', error: error.message });
  }
};

export const rilisSesiDariKuota = async (req, res) => {
  try {
    if (!RELEASE_ALLOWED_ROLES.includes(req.user?.role)) {
      return res.status(403).json({ message: 'Akses ditolak, hanya untuk admin' });
    }
    const id = parseId(req.params?.id);
    if (!id) return res.status(400).json({ message: 'ID sesi tidak valid' });

    const updated = await prisma.$transaction((tx) => prosesRilisSesi(tx, req, {
      id,
      pesanJadwalBelumLengkap: 'Tanggal, jam, dan ruang ujian harus sudah dilengkapi pada Kelola Sesi TOEFL',
      formatPesanKuota: (terverifikasi, kuotaMin) => `Belum memenuhi kuota minimum. Pendaftar terverifikasi ${terverifikasi}/${kuotaMin}`,
      buatAuditDetail: ({ sesi, jumlahTerverifikasi, overrideDisetujui }) => ({
        nama_sesi: sesi.nama_sesi,
        jumlah_terverifikasi: jumlahTerverifikasi,
        kuota_efektif: overrideDisetujui ? jumlahTerverifikasi : sesi.kuota_min,
        via_override: Boolean(overrideDisetujui),
        ...(overrideDisetujui ? { id_override: overrideDisetujui.id_override } : {}),
      }),
    }));

    res.json({ message: 'Jadwal sesi TOEFL berhasil dirilis', data: updated });
  } catch (error) {
    const statusCode = error.statusCode || error.status || 500;
    if (statusCode === 500) {
      console.error('[rilisSesiDariKuota] Internal Error:', error);
    }
    res.status(statusCode).json({
      message: statusCode !== 500 ? error.message : 'Gagal merilis jadwal sesi TOEFL',
    });
  }
};

export const ajukanOverrideToefl = async (req, res) => {
  try {
    if (req.user?.role !== 'staf_upt') {
      return res.status(403).json({ message: 'Hanya Staf UPT yang berhak mengajukan override kuota TOEFL' });
    }

    const idSesi = parseId(req.body?.id_sesi ?? req.body?.idSesi ?? req.params?.id);
    if (!idSesi) return res.status(400).json({ message: 'ID sesi TOEFL wajib diisi dan harus valid' });

    const alasan = typeof req.body.alasan === 'string' ? req.body.alasan.trim() : '';
    if (!alasan || alasan.length < 5) {
      return res.status(400).json({ message: 'Alasan override wajib diisi (minimal 5 karakter)' });
    }
    if (alasan.length > 500) {
      return res.status(400).json({ message: 'Alasan override maksimal 500 karakter' });
    }

    const hasil = await prisma.$transaction(async (tx) => {
      // 1. Klaim dan ubah status sesi secara atomik.
      // Sesi yang masih menerima pendaftaran bisa diklaim menjadi "menunggu_override".
      // Jika dua request bersamaan masuk, baris ini mengunci row di database (row-level lock)
      // sehingga request kedua akan mendapati count === 0 dan digagalkan.
      const klaimSesi = await tx.sesi_toefl.updateMany({
        where: { id_sesi: idSesi, status: { in: OVERRIDE_REQUESTABLE_SESI_STATUS } },
        data: { status: 'menunggu_override' },
      });

      if (klaimSesi.count === 0) {
        const sesiSaatIni = await tx.sesi_toefl.findUnique({
          where: { id_sesi: idSesi },
          select: { id_sesi: true, status: true },
        });

        if (!sesiSaatIni) {
          const err = new Error('Sesi TOEFL tidak ditemukan');
          err.statusCode = 404;
          throw err;
        }

        if (sesiSaatIni.status === 'menunggu_override') {
          const err = new Error('Sesi ini sudah memiliki permohonan override yang masih menunggu persetujuan');
          err.statusCode = 409;
          throw err;
        }

        const statusDiizinkan = OVERRIDE_REQUESTABLE_SESI_STATUS.map((status) => `"${status}"`).join(' atau ');
        const err = new Error(`Override hanya dapat diajukan untuk sesi dengan status ${statusDiizinkan} (status saat ini: "${sesiSaatIni.status}")`);
        err.statusCode = 400;
        throw err;
      }

      // Ambil detail sesi setelah diklaim
      const sesi = await tx.sesi_toefl.findUnique({
        where: { id_sesi: idSesi },
      });

      // 2. Cegah request override duplikat yang masih berstatus "diajukan"
      const existingPending = await tx.override_kuota.findFirst({
        where: { id_sesi: idSesi, status: 'diajukan' },
      });
      if (existingPending) {
        const err = new Error('Sesi ini sudah memiliki permohonan override yang masih menunggu persetujuan');
        err.statusCode = 409;
        throw err;
      }

      // 3. Verifikasi kuota peserta terverifikasi di dalam transaksi
      const terverifikasi = await tx.pendaftaran_toefl.count({
        where: { id_sesi: idSesi, status: 'terverifikasi' },
      });
      if (terverifikasi >= sesi.kuota_min) {
        const err = new Error(`Kuota minimum sudah terpenuhi (${terverifikasi}/${sesi.kuota_min} peserta terverifikasi). Override tidak diperlukan.`);
        err.statusCode = 400;
        throw err;
      }

      // 4. Buat permohonan override
      const override = await tx.override_kuota.create({
        data: {
          id_sesi: idSesi,
          id_pengaju: req.user.id,
          alasan,
          status: 'diajukan',
        },
        include: {
          sesi_toefl: {
            select: {
              id_sesi: true,
              nama_sesi: true,
              kuota_min: true,
              kuota_maks: true,
              status: true,
            },
          },
          pengaju: {
            select: {
              id_pengguna: true,
              nama_lengkap: true,
              email: true,
            },
          },
        },
      });

      // 5. Catat audit log
      await catatAudit(tx, req, {
        aksi: 'ajukan_override',
        entitas: 'override_kuota',
        idEntitas: override.id_override,
        detail: {
          id_sesi: idSesi,
          nama_sesi: sesi.nama_sesi,
          alasan,
          pendaftar_terverifikasi: terverifikasi,
          kuota_min: sesi.kuota_min,
        },
      });

      // 6. Buat notifikasi ke Kepala UPT Bahasa (super_admin)
      const kepalaUpt = await tx.pengguna.findMany({
        where: {
          status_aktif: true,
          role: { nama_role: 'super_admin' },
          id_pengguna: { not: req.user.id },
        },
        select: { id_pengguna: true },
      });

      if (kepalaUpt.length > 0) {
        await tx.notifikasi.createMany({
          data: kepalaUpt.map(({ id_pengguna }) => ({
            id_pengguna,
            jenis: 'override_toefl',
            judul: 'Pengajuan override kuota TOEFL',
            pesan: `Permohonan override kuota diajukan untuk sesi "${sesi.nama_sesi}". Menunggu persetujuan Kepala UPT Bahasa.`,
          })),
        });
      }

      return override;
    });

    res.status(201).json({
      message: 'Pengajuan override kuota TOEFL berhasil diajukan dan menunggu persetujuan',
      data: hasil,
    });
  } catch (error) {
    const statusCode = error.statusCode || error.status || 500;
    if (statusCode === 500) {
      console.error('[ajukanOverrideToefl] Internal Error:', error);
    }
    res.status(statusCode).json({
      message: statusCode !== 500 ? error.message : 'Gagal mengajukan override kuota TOEFL',
    });
  }
};

/**
 * UC-28: Mengambil daftar permohonan override kuota TOEFL
 * Digunakan oleh Kepala UPT (Super Admin) untuk memeriksa pengajuan override.
 * Mendukung filter status (default: 'semua' atau 'diajukan').
 */
export const getDaftarOverrideToefl = async (req, res) => {
  try {
    const { status } = req.query;
    const where = {};
    if (status && ['diajukan', 'disetujui', 'ditolak'].includes(status)) {
      where.status = status;
    }

    const daftar = await prisma.override_kuota.findMany({
      where,
      include: {
        sesi_toefl: {
          select: {
            id_sesi: true,
            nama_sesi: true,
            kuota_min: true,
            kuota_maks: true,
            status: true,
            tanggal: true,
            jam_mulai: true,
            jam_selesai: true,
            ruang: true,
          },
        },
        pengaju: {
          select: {
            id_pengguna: true,
            nama_lengkap: true,
            email: true,
            role: {
              select: {
                nama_role: true,
              },
            },
          },
        },
        penyetuju: {
          select: {
            id_pengguna: true,
            nama_lengkap: true,
            email: true,
          },
        },
      },
      orderBy: [
        // Utamakan yang berstatus 'diajukan' terlebih dahulu
        { tanggal_ajuan: 'desc' },
      ],
    });

    // Urutkan status 'diajukan' di paling atas
    daftar.sort((a, b) => {
      if (a.status === 'diajukan' && b.status !== 'diajukan') return -1;
      if (a.status !== 'diajukan' && b.status === 'diajukan') return 1;
      return new Date(b.tanggal_ajuan) - new Date(a.tanggal_ajuan);
    });

    // Hitung jumlah pendaftar terverifikasi untuk setiap sesi dalam satu query groupBy
    const sesiIds = [...new Set(daftar.map((item) => item.id_sesi))];
    const countsBySesi = sesiIds.length > 0
      ? await prisma.pendaftaran_toefl.groupBy({
          by: ['id_sesi'],
          where: {
            id_sesi: { in: sesiIds },
            status: 'terverifikasi',
          },
          _count: { _all: true },
        })
      : [];
    const terverifikasiMap = new Map(
      countsBySesi.map((row) => [row.id_sesi, row._count._all]),
    );

    const result = daftar.map((item) => {
      const jumlahTerverifikasi = terverifikasiMap.get(item.id_sesi) ?? 0;

      return {
        id_override: item.id_override,
        status: item.status,
        tanggal_ajuan: item.tanggal_ajuan,
        tanggal_putusan: item.tanggal_putusan,
        alasan: item.alasan,
        catatan_putusan: item.catatan_putusan,
        kuota_min: item.sesi_toefl.kuota_min,
        jumlah_terverifikasi: jumlahTerverifikasi,
        sesi: {
          ...item.sesi_toefl,
          jumlah_terverifikasi: jumlahTerverifikasi,
        },
        pengaju: {
          id_pengguna: item.pengaju.id_pengguna,
          nama_lengkap: item.pengaju.nama_lengkap,
          email: item.pengaju.email,
          role: item.pengaju.role?.nama_role,
        },
        penyetuju: item.penyetuju
          ? {
              id_pengguna: item.penyetuju.id_pengguna,
              nama_lengkap: item.penyetuju.nama_lengkap,
              email: item.penyetuju.email,
            }
          : null,
      };
    });

    res.json({
      message: 'Daftar permohonan override kuota TOEFL berhasil diambil',
      data: result,
    });
  } catch (error) {
    console.error('[getDaftarOverrideToefl] Error:', error);
    res.status(500).json({
      message: 'Gagal mengambil daftar permohonan override kuota TOEFL',
    });
  }
};

/**
 * UC-28: Memproses keputusan approval atau rejection Override Kuota TOEFL
 * Ketentuan:
 * - Hanya role super_admin (Kepala UPT Bahasa) yang berhak memproses.
 * - Prinsip Four-Eyes: id_penyetuju tidak boleh sama dengan id_pengaju.
 * - Override harus masih berstatus 'diajukan'.
 * - Approval: status override -> 'disetujui', status sesi tetap 'menunggu_override' (TIDAK langsung dirilis/dijadwalkan).
 * - Rejection: status override -> 'ditolak', status sesi kembali 'terbuka'. Wajib menyertakan alasan penolakan.
 * - Audit log dan notifikasi dikirimkan ke pengaju.
 */
export const putusanOverrideToefl = async (req, res) => {
  try {
    const idOverride = parseId(req.params?.id ?? req.body?.id_override);
    if (!idOverride) {
      return res.status(400).json({ message: 'ID override tidak valid' });
    }

    // Role check: hanya super_admin
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({
        message: 'Hanya Kepala UPT Bahasa (Super Admin) yang berhak memberikan keputusan override',
      });
    }

    const keputusan = req.body?.keputusan?.toLowerCase()?.trim();
    if (!keputusan || !['setuju', 'tolak'].includes(keputusan)) {
      return res.status(400).json({
        message: 'Keputusan tidak valid. Pilih "setuju" atau "tolak"',
      });
    }

    const rawCatatan = req.body?.catatan_putusan ?? req.body?.alasan_penolakan ?? '';
    const catatanPutusan = typeof rawCatatan === 'string' ? rawCatatan.trim() : '';

    if (catatanPutusan.length > 500) {
      return res.status(400).json({
        message: keputusan === 'tolak'
          ? 'Alasan penolakan maksimal 500 karakter'
          : 'Catatan keputusan maksimal 500 karakter',
      });
    }

    // Rejection wajib memiliki alasan/catatan
    if (keputusan === 'tolak' && catatanPutusan.length < 5) {
      return res.status(400).json({
        message: 'Alasan penolakan wajib diisi minimal 5 karakter',
      });
    }

    const hasil = await prisma.$transaction(async (tx) => {
      // 1. Ambil data override dengan lock/cek status
      const override = await tx.override_kuota.findUnique({
        where: { id_override: idOverride },
        include: {
          sesi_toefl: true,
          pengaju: {
            select: {
              id_pengguna: true,
              nama_lengkap: true,
              email: true,
            },
          },
        },
      });

      if (!override) {
        const err = new Error('Permohonan override kuota tidak ditemukan');
        err.statusCode = 404;
        throw err;
      }

      // Pastikan status masih 'diajukan'
      if (override.status !== 'diajukan') {
        const err = new Error(`Permohonan override sudah diputuskan sebelumnya dengan status "${override.status}"`);
        err.statusCode = 409;
        throw err;
      }

      // 2. Four-Eyes Principle: Penyetuju !== Pengaju
      const idPenyetuju = req.user.id;
      if (override.id_pengaju === idPenyetuju) {
        const err = new Error('Prinsip four-eyes: Penyetuju tidak boleh merupakan pengguna yang sama dengan pengaju');
        err.statusCode = 403;
        throw err;
      }

      const waktuPutusan = new Date();
      const statusOverrideBaru = keputusan === 'setuju' ? 'disetujui' : 'ditolak';

      // 3. Update status override_kuota
      // Gunakan conditional update untuk mencegah race condition
      const updateResult = await tx.override_kuota.updateMany({
        where: {
          id_override: idOverride,
          status: 'diajukan',
        },
        data: {
          status: statusOverrideBaru,
          id_penyetuju: idPenyetuju,
          catatan_putusan: catatanPutusan || null,
          tanggal_putusan: waktuPutusan,
        },
      });

      if (updateResult.count === 0) {
        const err = new Error('Permohonan override telah diproses oleh request lain');
        err.statusCode = 409;
        throw err;
      }

      // 4. Update status sesi
      // Sesuai A3 & UC-28:
      // - Jika disetujui: status sesi TETAP (atau berada pada state yang memungkinkan Staf UPT merilis di UC-21),
      //   TIDAK langsung dirilis/dijadwalkan.
      // - Jika ditolak: status sesi DIKEMBALIKAN menjadi 'terbuka'.
      if (keputusan === 'tolak') {
        await tx.sesi_toefl.update({
          where: { id_sesi: override.id_sesi },
          data: { status: 'terbuka' },
        });
      }

      // 5. Catat audit log
      await catatAudit(tx, req, {
        aksi: keputusan === 'setuju' ? 'setujui_override' : 'tolak_override',
        entitas: 'override_kuota',
        idEntitas: idOverride,
        detail: {
          id_sesi: override.id_sesi,
          nama_sesi: override.sesi_toefl.nama_sesi,
          keputusan,
          catatan_putusan: catatanPutusan || null,
          id_pengaju: override.id_pengaju,
          id_penyetuju: idPenyetuju,
        },
      });

      // 6. Buat notifikasi hasil keputusan kepada pengaju
      const pesanNotif = keputusan === 'setuju'
        ? `Permohonan override kuota untuk sesi "${override.sesi_toefl.nama_sesi}" telah DISETUJUI oleh Kepala UPT Bahasa. Silakan lengkapi jadwal dan rilis sesi.`
        : `Permohonan override kuota untuk sesi "${override.sesi_toefl.nama_sesi}" DITOLAK oleh Kepala UPT Bahasa. Alasan: ${catatanPutusan}`;

      await tx.notifikasi.create({
        data: {
          id_pengguna: override.id_pengaju,
          jenis: 'override_toefl',
          judul: `Permohonan Override TOEFL ${keputusan === 'setuju' ? 'Disetujui' : 'Ditolak'}`,
          pesan: pesanNotif,
        },
      });

      return {
        id_override: idOverride,
        id_sesi: override.id_sesi,
        nama_sesi: override.sesi_toefl.nama_sesi,
        status: statusOverrideBaru,
        id_penyetuju: idPenyetuju,
        catatan_putusan: catatanPutusan || null,
        tanggal_putusan: waktuPutusan,
      };
    });

    res.json({
      message: keputusan === 'setuju'
        ? 'Permohonan override kuota TOEFL berhasil disetujui'
        : 'Permohonan override kuota TOEFL berhasil ditolak',
      data: hasil,
    });
  } catch (error) {
    const statusCode = error.statusCode || error.status || 500;
    if (statusCode === 500) {
      console.error('[putusanOverrideToefl] Internal Error:', error);
    }
    res.status(statusCode).json({
      message: statusCode !== 500 ? error.message : 'Gagal memproses keputusan override kuota TOEFL',
    });
  }
};
