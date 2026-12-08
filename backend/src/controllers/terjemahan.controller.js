import fs from 'fs';
import path from 'path';
import { cekKelengkapanProfil } from '../services/data-diri-toefl.service.js';
import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import {
  hitungEstimasiTerjemahan,
  resolveKategoriTerjemahan,
  tambahHariKerjaDateUtc,
} from '../utils/terjemahan-aturan.js';
import { aturanTenggat, validasiTenggatManual } from '../services/aturan-terjemahan.service.js';

const UPLOADS_ROOT = path.resolve('uploads');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PENERJEMAH_ROLES = ['pengajar'];
const MAX_RENTANG_JADWAL_HARI = 62;
const ROLE_LABELS = {
  pengajar: 'Dosen',
  staf_upt: 'Admin UPT',
};
const STATUS_PESANAN_VALID = [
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

const parseId = (raw) => {
  if (!/^\d+$/.test(String(raw ?? ''))) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

const httpError = (status, message) => Object.assign(new Error(message), { status });

const hapusFileUnggahan = async (filePath) => {
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('Gagal membersihkan file unggahan terjemahan:', error.message);
    }
  }
};

const todayWibIso = () => {
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return nowWib.toISOString().slice(0, 10);
};

const parseDateOnlyUtc = (raw) => {
  if (typeof raw !== 'string' || !DATE_RE.test(raw.trim())) return null;
  const iso = raw.trim();
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  return { iso, date: parsed };
};

const tambahHariDateUtc = (baseIso, jumlahHari) => {
  const d = new Date(`${baseIso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + jumlahHari);
  return d;
};

const kodeTagihanTerjemahan = async (tx) => {
  const tanggal = todayWibIso().replace(/-/g, '');
  const prefix = `INV-TRJ-${tanggal}`;
  const count = await tx.tagihan.count({ where: { kode_tagihan: { startsWith: prefix } } });
  for (let offset = 1; offset <= 20; offset += 1) {
    const kandidat = `${prefix}-${String(count + offset).padStart(4, '0')}`;
    const ada = await tx.tagihan.findUnique({
      where: { kode_tagihan: kandidat },
      select: { id_tagihan: true },
    });
    if (!ada) return kandidat;
  }
  return `${prefix}-${Date.now().toString().slice(-6)}`;
};

const namaFileDariPath = (filePath) => path.basename(String(filePath || '').replace(/\\/g, '/'));

const buatKeteranganAwal = (judulRaw, catatanRaw) => {
  const judul = typeof judulRaw === 'string' ? judulRaw.trim() : '';
  const catatan = typeof catatanRaw === 'string' ? catatanRaw.trim() : '';
  const bagian = [];
  if (judul) bagian.push(`Dokumen: ${judul}`);
  if (catatan) bagian.push(`Catatan: ${catatan}`);
  if (bagian.length === 0) return 'Pengajuan penerjemahan dokumen diterima.';
  return bagian.join(' | ').slice(0, 150);
};

const formatRoleLabel = (roleUtama, roleEkstra) => {
  const labels = [];
  if (roleUtama && ROLE_LABELS[roleUtama]) labels.push(ROLE_LABELS[roleUtama]);
  if (roleEkstra && ROLE_LABELS[roleEkstra] && roleEkstra !== roleUtama) {
    labels.push(ROLE_LABELS[roleEkstra]);
  }
  return labels.join(' + ') || roleUtama || '—';
};

// GET /api/terjemahan/tarif — Daftar tarif aktif untuk dropdown pengajuan
export const getDaftarTarifTerjemahan = async (req, res) => {
  try {
    const daftar = await prisma.tarif_penerjemahan.findMany({
      where: { aktif: true },
      orderBy: [{ jenis_dokumen: 'asc' }, { bahasa_asal: 'asc' }, { bahasa_tujuan: 'asc' }],
    });
    const data = daftar.map((t) => {
      const aturan = resolveKategoriTerjemahan(t.jenis_dokumen);
      return {
        id_tarif: t.id_tarif,
        jenis_dokumen: t.jenis_dokumen,
        bahasa_asal: t.bahasa_asal,
        bahasa_tujuan: t.bahasa_tujuan,
        tarif_per_halaman: Number(t.tarif_per_halaman),
        estimasi_hari_per_halaman: Number(t.estimasi_hari_per_halaman),
        batas_maks_otomatis: aturan.batas_maks_otomatis,
        tier_durasi: aturan.tier_durasi,
      };
    });
    return res.json({ data });
  } catch (error) {
    console.error('Gagal mengambil daftar tarif penerjemahan:', error);
    return res.status(500).json({ message: 'Gagal memuat daftar tarif penerjemahan' });
  }
};

// POST /api/terjemahan/ajukan — Pengajuan pesanan penerjemahan oleh peserta
export const ajukanTerjemahan = async (req, res) => {
  try {
    const akun = await prisma.pengguna.findUnique({ where: { id_pengguna: req.user.id } });
    const cekProfil = cekKelengkapanProfil(akun);
    if (!cekProfil.lengkap) {
      return res.status(400).json({
        message: `Lengkapi Info Akun terlebih dahulu sebelum mengajukan terjemahan: ${Object.values(cekProfil.errors)[0]}`,
      });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'Dokumen yang akan diterjemahkan wajib diunggah' });
    }

    const idTarifInput = req.body.id_tarif ? parseId(req.body.id_tarif) : null;
    const jenisDokumen = String(req.body.jenis_dokumen ?? req.body.jenis ?? '').trim();
    const bahasaAsal = String(req.body.bahasa_asal ?? req.body.bahasaAsal ?? '').trim();
    const bahasaTujuan = String(req.body.bahasa_tujuan ?? req.body.bahasaTujuan ?? '').trim();

    const jumlahHalamanRaw = Number(req.body.jumlah_halaman ?? req.body.halaman);
    if (!Number.isInteger(jumlahHalamanRaw) || jumlahHalamanRaw < 1 || jumlahHalamanRaw > 500) {
      await hapusFileUnggahan(req.file.path);
      return res.status(400).json({ message: 'Jumlah halaman harus berupa bilangan bulat antara 1 hingga 500' });
    }

    let tarif = null;
    if (idTarifInput) {
      tarif = await prisma.tarif_penerjemahan.findFirst({
        where: { id_tarif: idTarifInput, aktif: true },
      });
    } else if (jenisDokumen && bahasaAsal && bahasaTujuan) {
      tarif = await prisma.tarif_penerjemahan.findFirst({
        where: {
          aktif: true,
          jenis_dokumen: { equals: jenisDokumen, mode: 'insensitive' },
          bahasa_asal: { equals: bahasaAsal, mode: 'insensitive' },
          bahasa_tujuan: { equals: bahasaTujuan, mode: 'insensitive' },
        },
      });
    } else {
      await hapusFileUnggahan(req.file.path);
      return res.status(400).json({ message: 'Jenis dokumen, bahasa asal, dan bahasa tujuan wajib dipilih' });
    }

    if (!tarif) {
      await hapusFileUnggahan(req.file.path);
      return res.status(400).json({
        message: 'Kombinasi jenis dokumen dan pasangan bahasa tidak tersedia pada tarif aktif',
      });
    }

    const estimasi = hitungEstimasiTerjemahan({
      jenisDokumen: tarif.jenis_dokumen,
      jumlahHalaman: jumlahHalamanRaw,
      tarifPerHalaman: Number(tarif.tarif_per_halaman),
    });
    const estimasiBiaya = estimasi.estimasi_biaya;
    const estimasiHari = estimasi.estimasi_hari; // 3 | 5 | 7 | 10 hari kerja, atau null bila melebihi batas otomatis
    const filePath = req.file.path.replace(/\\/g, '/');
    const keteranganAwal = buatKeteranganAwal(
      req.body.judul_dokumen ?? req.body.judulDokumen,
      req.body.catatan,
    );

    const hasil = await prisma.$transaction(async (tx) => {
      const pesanan = await tx.pesanan_terjemahan.create({
        data: {
          id_pemohon: req.user.id,
          id_tarif: tarif.id_tarif,
          jumlah_halaman: jumlahHalamanRaw,
          estimasi_biaya: estimasiBiaya,
          estimasi_hari: estimasiHari,
          file_asli_path: filePath,
          status: 'menunggu_pengecekan',
        },
        include: {
          tarif_penerjemahan: {
            select: { jenis_dokumen: true, bahasa_asal: true, bahasa_tujuan: true },
          },
          pemohon: { select: { nama_lengkap: true } },
        },
      });

      await tx.riwayat_status_terjemahan.create({
        data: {
          id_pesanan: pesanan.id_pesanan,
          status: 'menunggu_pengecekan',
          keterangan: keteranganAwal,
        },
      });

      await catatAudit(tx, req, {
        aksi: 'ajukan_terjemahan',
        entitas: 'pesanan_terjemahan',
        idEntitas: pesanan.id_pesanan,
        detail: {
          id_tarif: tarif.id_tarif,
          jenis_dokumen: tarif.jenis_dokumen,
          jumlah_halaman: jumlahHalamanRaw,
          estimasi_biaya: estimasiBiaya,
          estimasi_hari: estimasiHari,
          perlu_tenggat_manual: estimasi.perlu_tenggat_manual,
        },
      });

      const stafUpt = await tx.pengguna.findMany({
        where: {
          status_aktif: true,
          OR: [
            { role: { nama_role: 'staf_upt' } },
            { role_ekstra: { nama_role: 'staf_upt' } },
          ],
        },
        select: { id_pengguna: true },
      });
      if (stafUpt.length > 0) {
        await tx.notifikasi.createMany({
          data: stafUpt.map(({ id_pengguna }) => ({
            id_pengguna,
            jenis: 'terjemahan_baru',
            judul: 'Pengajuan penerjemahan baru',
            pesan: `${pesanan.pemohon.nama_lengkap} mengajukan penerjemahan #${pesanan.id_pesanan} (${tarif.jenis_dokumen}, ${jumlahHalamanRaw} hal.).`.slice(0, 255),
          })),
        });
      }

      return pesanan;
    });

    return res.status(201).json({
      message: 'Pengajuan penerjemahan berhasil dikirim dan menunggu pengecekan staf UPT',
      data: {
        id_pesanan: hasil.id_pesanan,
        jumlah_halaman: hasil.jumlah_halaman,
        estimasi_biaya: Number(hasil.estimasi_biaya),
        estimasi_hari: hasil.estimasi_hari,
        perlu_tenggat_manual: estimasi.perlu_tenggat_manual,
        keterangan_durasi: estimasi.keterangan_durasi,
        status: hasil.status,
        tanggal_ajuan: hasil.tanggal_ajuan,
        tarif_penerjemahan: hasil.tarif_penerjemahan,
      },
    });
  } catch (error) {
    await hapusFileUnggahan(req.file?.path);
    console.error('Gagal mengajukan penerjemahan:', error);
    return res.status(500).json({ message: 'Gagal mengajukan penerjemahan. Silakan coba kembali.' });
  }
};

// POST /api/terjemahan/my-orders/:id/pembayaran — Peserta mengunggah bukti bayar tagihan terjemahan (#66)
export const uploadBuktiTerjemahan = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'Bukti pembayaran wajib diunggah' });
    }

    const idPesanan = parseId(req.params.id);
    if (!idPesanan) {
      await hapusFileUnggahan(req.file.path);
      return res.status(400).json({ message: 'ID pesanan penerjemahan tidak valid' });
    }

    const pesanan = await prisma.pesanan_terjemahan.findFirst({
      where: { id_pesanan: idPesanan, id_pemohon: req.user.id },
      include: {
        tagihan: true,
        pemohon: { select: { nama_lengkap: true } },
      },
    });

    if (!pesanan) {
      await hapusFileUnggahan(req.file.path);
      return res.status(404).json({ message: 'Pesanan penerjemahan tidak ditemukan' });
    }
    if (!pesanan.tagihan) {
      await hapusFileUnggahan(req.file.path);
      return res.status(400).json({ message: 'Tagihan untuk pesanan ini belum diterbitkan oleh Staf UPT' });
    }
    if (
      pesanan.status !== 'menunggu_pembayaran'
      || ['dibatalkan', 'kedaluwarsa', 'lunas'].includes(pesanan.tagihan.status)
    ) {
      await hapusFileUnggahan(req.file.path);
      return res.status(400).json({ message: 'Pesanan ini tidak dapat menerima bukti pembayaran saat ini' });
    }

    const buktiPath = req.file.path.replace(/\\/g, '/');
    const pembayaran = await prisma.$transaction(async (tx) => {
      const lama = await tx.pembayaran.findFirst({
        where: { id_tagihan: pesanan.tagihan.id_tagihan, id_cicilan: null },
      });
      if (lama && lama.status !== 'ditolak') {
        throw httpError(
          409,
          lama.status === 'menunggu'
            ? 'Bukti pembayaran masih menunggu verifikasi'
            : 'Pembayaran telah terverifikasi',
        );
      }

      const nominal = Number(pesanan.tagihan.total_tagihan);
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
              id_tagihan: pesanan.tagihan.id_tagihan,
              nominal,
              bukti_path: buktiPath,
              status: 'menunggu',
            },
          });

      await tx.tagihan.update({
        where: { id_tagihan: pesanan.tagihan.id_tagihan },
        data: { status: 'menunggu_verifikasi' },
      });

      const updatedPesanan = await tx.pesanan_terjemahan.updateMany({
        where: { id_pesanan: idPesanan, status: 'menunggu_pembayaran' },
        data: { status: 'menunggu_verifikasi' },
      });
      if (!updatedPesanan.count) {
        throw httpError(409, 'Status pesanan sudah berubah. Muat ulang halaman.');
      }

      await tx.riwayat_status_terjemahan.create({
        data: {
          id_pesanan: idPesanan,
          status: 'menunggu_verifikasi',
          keterangan: lama
            ? 'Pemohon mengunggah ulang bukti pembayaran.'
            : 'Pemohon mengunggah bukti pembayaran.',
        },
      });

      await catatAudit(tx, req, {
        aksi: 'unggah_bukti_terjemahan',
        entitas: 'pembayaran',
        idEntitas: result.id_pembayaran,
        detail: { id_pesanan: idPesanan, kode_tagihan: pesanan.tagihan.kode_tagihan, nominal },
      });

      await tx.notifikasi.create({
        data: {
          id_pengguna: req.user.id,
          jenis: 'pembayaran',
          judul: 'Bukti pembayaran sedang diverifikasi',
          pesan: `Bukti pembayaran ${pesanan.tagihan.kode_tagihan} untuk pesanan #${idPesanan} telah dikirim dan menunggu verifikasi Staf UPT.`.slice(0, 255),
        },
      });

      const stafUpt = await tx.pengguna.findMany({
        where: {
          status_aktif: true,
          OR: [
            { role: { nama_role: 'staf_upt' } },
            { role_ekstra: { nama_role: 'staf_upt' } },
          ],
        },
        select: { id_pengguna: true },
      });
      if (stafUpt.length > 0) {
        await tx.notifikasi.createMany({
          data: stafUpt.map(({ id_pengguna }) => ({
            id_pengguna,
            jenis: 'terjemahan_pembayaran',
            judul: 'Bukti pembayaran terjemahan perlu divalidasi',
            pesan: `${pesanan.pemohon.nama_lengkap} mengunggah bukti bayar tagihan ${pesanan.tagihan.kode_tagihan} (pesanan #${idPesanan}).`.slice(0, 255),
          })),
        });
      }

      return result;
    });

    return res.json({
      message: 'Bukti pembayaran berhasil diunggah dan menunggu verifikasi Staf UPT',
      data: {
        id_pembayaran: pembayaran.id_pembayaran,
        status: pembayaran.status,
        nominal: Number(pembayaran.nominal),
        tanggal_unggah: pembayaran.tanggal_unggah,
      },
    });
  } catch (error) {
    await hapusFileUnggahan(req.file?.path);
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Gagal mengunggah bukti pembayaran terjemahan:', error);
    return res.status(500).json({ message: 'Gagal mengunggah bukti pembayaran' });
  }
};

// GET /api/terjemahan/admin/pesanan — Daftar pesanan untuk workspace Staf UPT (#66 & #35)
export const getAdminPesananTerjemahan = async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' && STATUS_PESANAN_VALID.includes(req.query.status)
      ? req.query.status
      : null;

    const daftar = await prisma.pesanan_terjemahan.findMany({
      where: statusFilter ? { status: statusFilter } : undefined,
      orderBy: { tanggal_ajuan: 'desc' },
      include: {
        pemohon: {
          select: { id_pengguna: true, nama_lengkap: true, email: true, nim: true, no_hp: true },
        },
        tarif_penerjemahan: {
          select: {
            id_tarif: true,
            jenis_dokumen: true,
            bahasa_asal: true,
            bahasa_tujuan: true,
            tarif_per_halaman: true,
            estimasi_hari_per_halaman: true,
          },
        },
        tagihan: {
          include: {
            pembayaran: {
              where: { id_cicilan: null },
              orderBy: { tanggal_unggah: 'desc' },
              take: 1,
              select: {
                id_pembayaran: true,
                nominal: true,
                status: true,
                tanggal_unggah: true,
                tanggal_verifikasi: true,
                catatan: true,
              },
            },
          },
        },
        job_order: {
          select: {
            id_job: true,
            status: true,
            tanggal_alokasi: true,
            tenggat: true,
            versi_hasil: true,
            penerjemah: {
              select: { id_pengguna: true, nama_lengkap: true, email: true },
            },
          },
        },
        riwayat_status_terjemahan: {
          orderBy: { waktu: 'asc' },
          select: { id_riwayat: true, status: true, keterangan: true, waktu: true },
        },
      },
    });

    const pesananIds = daftar.map((p) => p.id_pesanan);
    const auditTolakLogs = pesananIds.length > 0
      ? await prisma.audit_log.findMany({
          where: { aksi: 'tolak_job_order', entitas: 'job_order' },
          orderBy: { waktu: 'desc' },
          select: { id_log: true, id_pengguna: true, detail: true, waktu: true },
        })
      : [];

    const penolakanByPesanan = new Map();
    for (const log of auditTolakLogs) {
      let parsed = null;
      try {
        parsed = log.detail ? JSON.parse(log.detail) : null;
      } catch {
        parsed = null;
      }
      const idPesananLog = Number(parsed?.id_pesanan);
      if (!idPesananLog || !pesananIds.includes(idPesananLog)) continue;
      if (!penolakanByPesanan.has(idPesananLog)) penolakanByPesanan.set(idPesananLog, []);
      penolakanByPesanan.get(idPesananLog).push({
        id_log: log.id_log,
        id_dosen: Number(parsed?.id_dosen ?? log.id_pengguna),
        nama_dosen: parsed?.nama_dosen || 'Dosen',
        alasan: parsed?.alasan || '',
        waktu: log.waktu,
      });
    }

    const data = daftar.map((p) => {
      const pembayaran = p.tagihan?.pembayaran?.[0] ?? null;
      const riwayatPenolakan = penolakanByPesanan.get(p.id_pesanan) ?? [];
      const aturanKategori = resolveKategoriTerjemahan(p.tarif_penerjemahan?.jenis_dokumen);
      const aturanWaktu = aturanTenggat(p.tarif_penerjemahan?.jenis_dokumen, p.jumlah_halaman);
      return {
        id_pesanan: p.id_pesanan,
        jumlah_halaman: p.jumlah_halaman,
        estimasi_biaya: p.estimasi_biaya != null ? Number(p.estimasi_biaya) : null,
        estimasi_hari: p.estimasi_hari,
        perlu_tenggat_manual: !aturanWaktu.durasi,
        batas_maks_otomatis: aturanKategori.batas_maks_otomatis,
        aturan_waktu: aturanWaktu,
        status: p.status,
        tanggal_ajuan: p.tanggal_ajuan,
        ada_dokumen_asli: Boolean(p.file_asli_path),
        nama_file_asli: namaFileDariPath(p.file_asli_path),
        catatan_awal: p.riwayat_status_terjemahan?.[0]?.keterangan ?? null,
        riwayat_penolakan: riwayatPenolakan,
        penolak_ids: [...new Set(riwayatPenolakan.map((r) => r.id_dosen).filter(Boolean))],
        pemohon: p.pemohon,
        tarif_penerjemahan: {
          ...p.tarif_penerjemahan,
          tarif_per_halaman: Number(p.tarif_penerjemahan.tarif_per_halaman),
          estimasi_hari_per_halaman: Number(p.tarif_penerjemahan.estimasi_hari_per_halaman),
        },
        tagihan: p.tagihan
          ? {
              id_tagihan: p.tagihan.id_tagihan,
              kode_tagihan: p.tagihan.kode_tagihan,
              total_tagihan: Number(p.tagihan.total_tagihan),
              status: p.tagihan.status,
              tanggal_terbit: p.tagihan.tanggal_terbit,
              batas_bayar: p.tagihan.batas_bayar,
            }
          : null,
        pembayaran_terakhir: pembayaran
          ? {
              ...pembayaran,
              nominal: Number(pembayaran.nominal),
            }
          : null,
        job_order: p.job_order,
      };
    });

    return res.json({ data });
  } catch (error) {
    console.error('Gagal mengambil daftar pesanan terjemahan admin:', error);
    return res.status(500).json({ message: 'Gagal memuat daftar pesanan penerjemahan' });
  }
};

export const tolakDokumenPesananTerjemahan = async (req, res) => {
  const idPesanan = parseId(req.params.id);
  if (!idPesanan) {
    return res.status(400).json({ message: 'ID pesanan tidak valid' });
  }

  const alasanRaw = req.body?.alasan;
  if (alasanRaw != null && typeof alasanRaw !== 'string') {
    return res.status(400).json({ message: 'Alasan penolakan tidak valid' });
  }
  const alasan = typeof alasanRaw === 'string' ? alasanRaw.trim() : '';
  if (alasan.length > 150) {
    return res.status(400).json({ message: 'Alasan penolakan maksimal 150 karakter' });
  }

  try {
    const data = await prisma.$transaction(async (tx) => {
      const pesanan = await tx.pesanan_terjemahan.findUnique({
        where: { id_pesanan: idPesanan },
        select: { id_pesanan: true, id_pemohon: true, id_tagihan: true, status: true },
      });
      if (!pesanan) throw httpError(404, 'Pesanan penerjemahan tidak ditemukan');
      if (pesanan.status !== 'menunggu_pengecekan' || pesanan.id_tagihan) {
        throw httpError(409, 'Dokumen hanya dapat ditolak saat pesanan menunggu pengecekan');
      }

      const updated = await tx.pesanan_terjemahan.updateMany({
        where: {
          id_pesanan: idPesanan,
          status: 'menunggu_pengecekan',
          id_tagihan: null,
        },
        data: { status: 'dibatalkan' },
      });
      if (!updated.count) {
        throw httpError(409, 'Status pesanan sudah berubah. Muat ulang halaman.');
      }

      const keterangan = alasan
        ? `Dokumen ditolak oleh Admin: ${alasan}`
        : 'Dokumen ditolak oleh Admin.';
      await tx.riwayat_status_terjemahan.create({
        data: {
          id_pesanan: idPesanan,
          status: 'dibatalkan',
          keterangan: keterangan.slice(0, 150),
        },
      });

      await tx.notifikasi.create({
        data: {
          id_pengguna: pesanan.id_pemohon,
          jenis: 'terjemahan_status',
          judul: 'Dokumen penerjemahan ditolak',
          pesan: `Pesanan penerjemahan #${idPesanan} ditolak oleh Admin. ${alasan || 'Dokumen tidak memenuhi persyaratan.'}`.slice(0, 255),
        },
      });

      await catatAudit(tx, req, {
        aksi: 'tolak_dokumen_terjemahan',
        entitas: 'pesanan_terjemahan',
        idEntitas: idPesanan,
        detail: { alasan: alasan || null },
      });

      return { id_pesanan: idPesanan, status: 'dibatalkan', alasan: alasan || null };
    });

    return res.json({ message: 'Dokumen pesanan penerjemahan berhasil ditolak', data });
  } catch (error) {
    if (error.status) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Gagal menolak dokumen pesanan penerjemahan:', error);
    return res.status(500).json({ message: 'Gagal menolak dokumen pesanan penerjemahan' });
  }
};

// GET /api/terjemahan/admin/pesanan/:id/dokumen — Unduh dokumen asli peserta oleh Staf UPT
export const unduhDokumenAsliAdmin = async (req, res) => {
  const idPesanan = parseId(req.params.id);
  if (!idPesanan) {
    return res.status(400).json({ message: 'ID pesanan tidak valid' });
  }

  try {
    const pesanan = await prisma.pesanan_terjemahan.findUnique({
      where: { id_pesanan: idPesanan },
      select: { id_pesanan: true, file_asli_path: true },
    });
    if (!pesanan) {
      return res.status(404).json({ message: 'Pesanan penerjemahan tidak ditemukan' });
    }

    const filePath = path.resolve(pesanan.file_asli_path);
    const relativePath = path.relative(UPLOADS_ROOT, filePath);
    if (
      !relativePath
      || relativePath === '..'
      || relativePath.startsWith(`..${path.sep}`)
      || path.isAbsolute(relativePath)
      || !fs.existsSync(filePath)
    ) {
      return res.status(404).json({ message: 'File dokumen sumber tidak ditemukan' });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(filePath, namaFileDariPath(filePath));
  } catch (error) {
    console.error('Gagal mengunduh dokumen asli pesanan:', error);
    return res.status(500).json({ message: 'Gagal mengunduh dokumen sumber' });
  }
};

// POST /api/terjemahan/admin/pesanan/:id/tagihan — Staf menerbitkan tagihan biaya final (#66)
export const terbitkanTagihanTerjemahan = async (req, res) => {
  const idPesanan = parseId(req.params.id);
  if (!idPesanan) {
    return res.status(400).json({ message: 'ID pesanan tidak valid' });
  }

  const totalTagihan = Number(req.body?.total_tagihan);
  if (!Number.isFinite(totalTagihan) || totalTagihan <= 0 || totalTagihan > 100000000) {
    return res.status(400).json({ message: 'Total biaya final harus berupa angka positif yang valid' });
  }

  let batasBayar = tambahHariDateUtc(todayWibIso(), 7);
  if (req.body?.batas_bayar) {
    const parsedBatas = parseDateOnlyUtc(String(req.body.batas_bayar));
    if (!parsedBatas) {
      return res.status(400).json({ message: 'Format batas bayar harus YYYY-MM-DD' });
    }
    if (parsedBatas.iso < todayWibIso()) {
      return res.status(400).json({ message: 'Batas bayar tidak boleh lebih awal dari hari ini' });
    }
    batasBayar = new Date(`${parsedBatas.iso}T23:59:59+07:00`);
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      const pesanan = await tx.pesanan_terjemahan.findUnique({
        where: { id_pesanan: idPesanan },
        select: { id_pesanan: true, id_pemohon: true, id_tagihan: true, status: true },
      });
      if (!pesanan) throw httpError(404, 'Pesanan penerjemahan tidak ditemukan');
      if (pesanan.status !== 'menunggu_pengecekan' || pesanan.id_tagihan) {
        throw httpError(409, 'Tagihan hanya dapat diterbitkan untuk pesanan berstatus menunggu pengecekan');
      }

      const kodeTagihan = await kodeTagihanTerjemahan(tx);
      const tagihan = await tx.tagihan.create({
        data: {
          kode_tagihan: kodeTagihan,
          jenis_layanan: 'penerjemahan',
          total_tagihan: totalTagihan,
          status: 'menunggu_pembayaran',
          batas_bayar: batasBayar,
        },
      });

      const updated = await tx.pesanan_terjemahan.updateMany({
        where: {
          id_pesanan: idPesanan,
          status: 'menunggu_pengecekan',
          id_tagihan: null,
        },
        data: {
          id_tagihan: tagihan.id_tagihan,
          status: 'menunggu_pembayaran',
        },
      });
      if (!updated.count) {
        throw httpError(409, 'Status pesanan sudah berubah. Muat ulang halaman.');
      }

      const formattedNominal = new Intl.NumberFormat('id-ID').format(Math.round(totalTagihan));
      await tx.riwayat_status_terjemahan.create({
        data: {
          id_pesanan: idPesanan,
          status: 'menunggu_pembayaran',
          keterangan: `Tagihan ${kodeTagihan} diterbitkan sebesar Rp${formattedNominal}.`.slice(0, 150),
        },
      });

      await catatAudit(tx, req, {
        aksi: 'terbit_tagihan_terjemahan',
        entitas: 'tagihan',
        idEntitas: tagihan.id_tagihan,
        detail: {
          id_pesanan: idPesanan,
          kode_tagihan: kodeTagihan,
          total_tagihan: totalTagihan,
          batas_bayar: batasBayar.toISOString(),
        },
      });

      await tx.notifikasi.create({
        data: {
          id_pengguna: pesanan.id_pemohon,
          jenis: 'pembayaran',
          judul: 'Tagihan penerjemahan diterbitkan',
          pesan: `Tagihan ${kodeTagihan} sebesar Rp${formattedNominal} untuk pesanan #${idPesanan} telah diterbitkan. Silakan lakukan pembayaran dan unggah bukti setor.`.slice(0, 255),
        },
      });

      return {
        id_pesanan: idPesanan,
        status: 'menunggu_pembayaran',
        tagihan: {
          id_tagihan: tagihan.id_tagihan,
          kode_tagihan: tagihan.kode_tagihan,
          total_tagihan: Number(tagihan.total_tagihan),
          status: tagihan.status,
          batas_bayar: tagihan.batas_bayar,
        },
      };
    });

    return res.status(201).json({
      message: 'Tagihan penerjemahan berhasil diterbitkan',
      data: hasil,
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Gagal menerbitkan tagihan terjemahan:', error);
    return res.status(500).json({ message: 'Gagal menerbitkan tagihan penerjemahan' });
  }
};

const fmtJamUtc = (d) => (d instanceof Date ? d.toISOString().slice(11, 16) : String(d || '').slice(0, 5));
const durasiJamUtc = (mulai, selesai) => {
  const m = fmtJamUtc(mulai);
  const s = fmtJamUtc(selesai);
  if (m.length < 5 || s.length < 5) return 0;
  const menitMulai = Number(m.slice(0, 2)) * 60 + Number(m.slice(3, 5));
  const menitSelesai = Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  return Math.max(0, (menitSelesai - menitMulai) / 60);
};

// GET /api/terjemahan/admin/penerjemah — Daftar Dosen (pengajar) aktif beserta jadwal gabungan & rekomendasi (#35)
export const getDaftarPenerjemahAdmin = async (req, res) => {
  try {
    const todayIso = todayWibIso();
    let startIso = todayIso;
    if (req.query.tanggal_mulai && String(req.query.tanggal_mulai).trim() !== '') {
      const parsedStart = parseDateOnlyUtc(String(req.query.tanggal_mulai));
      if (!parsedStart) {
        return res.status(400).json({ message: 'Format tanggal_mulai harus YYYY-MM-DD' });
      }
      startIso = parsedStart.iso;
    }

    const estimasiHariParam = req.query.estimasi_hari ? Number(req.query.estimasi_hari) : null;
    let endIso = null;
    if (req.query.tanggal_selesai && String(req.query.tanggal_selesai).trim() !== '') {
      const parsedEnd = parseDateOnlyUtc(String(req.query.tanggal_selesai));
      if (!parsedEnd) {
        return res.status(400).json({ message: 'Format tanggal_selesai harus YYYY-MM-DD' });
      }
      if (parsedEnd.iso < startIso) {
        return res.status(400).json({ message: 'tanggal_selesai tidak boleh lebih awal dari tanggal_mulai' });
      }
      endIso = parsedEnd.iso;
    } else {
      const defaultHariKerja = Number.isInteger(estimasiHariParam) && estimasiHariParam > 0
        ? Math.min(estimasiHariParam, 30)
        : 7;
      endIso = tambahHariKerjaDateUtc(startIso, defaultHariKerja).toISOString().slice(0, 10);
    }

    const startDate = new Date(`${startIso}T00:00:00.000Z`);
    let endDate = new Date(`${endIso}T00:00:00.000Z`);
    const selisihHari = Math.round((endDate - startDate) / 86400000);
    if (selisihHari > MAX_RENTANG_JADWAL_HARI) {
      endDate = tambahHariDateUtc(startIso, MAX_RENTANG_JADWAL_HARI);
      endIso = endDate.toISOString().slice(0, 10);
    }
    const jumlahHari = Math.round((endDate - startDate) / 86400000) + 1;

    const daftarDosen = await prisma.pengguna.findMany({
      where: {
        status_aktif: true,
        OR: [
          { role: { nama_role: { in: PENERJEMAH_ROLES } } },
          { role_ekstra: { nama_role: { in: PENERJEMAH_ROLES } } },
        ],
      },
      select: {
        id_pengguna: true,
        nama_lengkap: true,
        email: true,
        role: { select: { nama_role: true } },
        role_ekstra: { select: { nama_role: true } },
      },
      orderBy: { nama_lengkap: 'asc' },
    });

    const dosenIds = daftarDosen.map((u) => u.id_pengguna);

    const [kegiatanList, pertemuanList, jobList] = dosenIds.length > 0
      ? await Promise.all([
          prisma.kegiatan_dosen.findMany({
            where: {
              id_pengajar: { in: dosenIds },
              tanggal_mulai: { lte: endDate },
              tanggal_selesai: { gte: startDate },
            },
            orderBy: [{ hari: 'asc' }, { jam_mulai: 'asc' }],
          }),
          prisma.pertemuan_kelas.findMany({
            where: {
              id_pengajar: { in: dosenIds },
              tanggal: { gte: startDate, lte: endDate },
              kelas_pelatihan: { status: { not: 'dibatalkan' } },
            },
            include: {
              kelas_pelatihan: { select: { nama_kelas: true } },
            },
            orderBy: [{ tanggal: 'asc' }, { jam_mulai: 'asc' }],
          }),
          prisma.job_order.findMany({
            where: {
              id_penerjemah: { in: dosenIds },
              OR: [
                {
                  status: { in: ['ditugaskan', 'diterima', 'dikerjakan'] },
                  pesanan_terjemahan: { status: { not: 'dibatalkan' } },
                },
                {
                  pesanan_terjemahan: { status: 'revisi' },
                },
              ],
            },
            include: {
              pesanan_terjemahan: {
                select: {
                  id_pesanan: true,
                  status: true,
                  jumlah_halaman: true,
                  tarif_penerjemahan: {
                    select: { jenis_dokumen: true, bahasa_asal: true, bahasa_tujuan: true },
                  },
                },
              },
            },
            orderBy: { tenggat: 'asc' },
          }),
        ])
      : [[], [], []];

    const kegiatanByDosen = new Map();
    for (const g of kegiatanList) {
      if (!kegiatanByDosen.has(g.id_pengajar)) kegiatanByDosen.set(g.id_pengajar, []);
      kegiatanByDosen.get(g.id_pengajar).push(g);
    }

    const pertemuanByDosen = new Map();
    for (const p of pertemuanList) {
      if (!pertemuanByDosen.has(p.id_pengajar)) pertemuanByDosen.set(p.id_pengajar, []);
      pertemuanByDosen.get(p.id_pengajar).push(p);
    }

    const jobByDosen = new Map();
    for (const j of jobList) {
      if (!jobByDosen.has(j.id_penerjemah)) jobByDosen.set(j.id_penerjemah, []);
      jobByDosen.get(j.id_penerjemah).push(j);
    }

    const data = daftarDosen
      .map((u) => {
        const roleUtama = u.role?.nama_role ?? null;
        const roleEkstra = u.role_ekstra?.nama_role ?? null;

        const jadwal = [];
        let jumlahKegiatan = 0;
        let totalJam = 0;

        // 1. Kegiatan pribadi dosen dijabarkan per hari pada rentang
        const daftarKegiatan = kegiatanByDosen.get(u.id_pengguna) ?? [];
        for (let i = 0; i < jumlahHari; i += 1) {
          const tgl = tambahHariDateUtc(startIso, i);
          const tglIso = tgl.toISOString().slice(0, 10);
          for (const g of daftarKegiatan) {
            if (g.hari === tgl.getUTCDay() && g.tanggal_mulai <= tgl && g.tanggal_selesai >= tgl) {
              const durasi = durasiJamUtc(g.jam_mulai, g.jam_selesai);
              jumlahKegiatan += 1;
              totalJam += durasi;
              jadwal.push({
                id: `kegiatan-${g.id_kegiatan}-${tglIso}`,
                sumber: 'kegiatan_dosen',
                tanggal: tglIso,
                jam_mulai: fmtJamUtc(g.jam_mulai),
                jam_selesai: fmtJamUtc(g.jam_selesai),
                durasi_jam: Math.round(durasi * 10) / 10,
                judul: g.judul,
                keterangan: 'Kegiatan pribadi dosen',
              });
            }
          }
        }

        // 2. Jadwal mengajar pertemuan kelas pelatihan
        const daftarPertemuan = pertemuanByDosen.get(u.id_pengguna) ?? [];
        for (const p of daftarPertemuan) {
          const tglIso = p.tanggal.toISOString().slice(0, 10);
          const durasi = durasiJamUtc(p.jam_mulai, p.jam_selesai);
          totalJam += durasi;
          jadwal.push({
            id: `pertemuan-${p.id_pertemuan}`,
            sumber: 'pertemuan_kelas',
            tanggal: tglIso,
            jam_mulai: fmtJamUtc(p.jam_mulai),
            jam_selesai: fmtJamUtc(p.jam_selesai),
            durasi_jam: Math.round(durasi * 10) / 10,
            judul: p.kelas_pelatihan?.nama_kelas || 'Kelas Pelatihan',
            keterangan: `Pertemuan ${p.pertemuan_ke}${p.ruang ? ` · ${p.ruang}` : ''}`,
          });
        }

        // 3. Job order terjemahan aktif
        const daftarJob = jobByDosen.get(u.id_pengguna) ?? [];
        let halamanAktif = 0;
        for (const j of daftarJob) {
          const hal = Number(j.pesanan_terjemahan?.jumlah_halaman) || 0;
          halamanAktif += hal;
          const tenggatIso = j.tenggat.toISOString().slice(0, 10);
          const tarif = j.pesanan_terjemahan?.tarif_penerjemahan;
          const statusTampil = j.pesanan_terjemahan?.status === 'revisi' ? 'revisi' : j.status;
          jadwal.push({
            id: `job-${j.id_job}`,
            sumber: 'job_order',
            tanggal: tenggatIso,
            jam_mulai: null,
            jam_selesai: null,
            durasi_jam: null,
            judul: `Pesanan #${j.pesanan_terjemahan?.id_pesanan} · ${tarif?.jenis_dokumen || 'Terjemahan'}`,
            keterangan: `${hal} hal. · ${statusTampil} · tenggat ${tenggatIso}`,
          });
        }

        jadwal.sort((a, b) => (a.tanggal + (a.jam_mulai || '99:99')).localeCompare(b.tanggal + (b.jam_mulai || '99:99')));

        const totalJamRounded = Math.round(totalJam * 10) / 10;
        const totalAgenda = jumlahKegiatan + daftarPertemuan.length;
        const skorKepadatan = Math.round((totalJamRounded + (daftarJob.length * 4) + (halamanAktif * 0.5)) * 10) / 10;

        return {
          id_pengguna: u.id_pengguna,
          nama_lengkap: u.nama_lengkap,
          email: u.email,
          role: roleUtama,
          role_ekstra: roleEkstra,
          label_role: formatRoleLabel(roleUtama, roleEkstra),
          job_aktif: daftarJob.length,
          halaman_aktif: halamanAktif,
          ringkasan_jadwal: {
            kegiatan_dosen: jumlahKegiatan,
            pertemuan_kelas: daftarPertemuan.length,
            job_order_aktif: daftarJob.length,
            total_agenda: totalAgenda,
            total_jam: totalJamRounded,
          },
          skor_kepadatan: skorKepadatan,
          disarankan: false,
          jadwal,
        };
      })
      .sort((a, b) => {
        if (a.skor_kepadatan !== b.skor_kepadatan) return a.skor_kepadatan - b.skor_kepadatan;
        if (a.job_aktif !== b.job_aktif) return a.job_aktif - b.job_aktif;
        if (a.ringkasan_jadwal.total_agenda !== b.ringkasan_jadwal.total_agenda) {
          return a.ringkasan_jadwal.total_agenda - b.ringkasan_jadwal.total_agenda;
        }
        return a.nama_lengkap.localeCompare(b.nama_lengkap, 'id-ID');
      });

    if (data.length > 0) {
      const minSkor = data[0].skor_kepadatan;
      for (const d of data) {
        if (d.skor_kepadatan === minSkor) d.disarankan = true;
      }
    }

    return res.json({
      rentang: {
        tanggal_mulai: startIso,
        tanggal_selesai: endIso,
        jumlah_hari: jumlahHari,
      },
      data,
    });
  } catch (error) {
    console.error('Gagal mengambil daftar dosen penerjemah:', error);
    return res.status(500).json({ message: 'Gagal memuat daftar dosen penerjemah' });
  }
};

// POST /api/terjemahan/admin/pesanan/:id/alokasi — Distribusi job order 1:1 ke penerjemah (#35)
export const alokasiPenerjemah = async (req, res) => {
  const idPesanan = parseId(req.params.id);
  if (!idPesanan) {
    return res.status(400).json({ message: 'ID pesanan tidak valid' });
  }

  const idPenerjemah = parseId(req.body?.id_penerjemah);
  if (!idPenerjemah) {
    return res.status(400).json({ message: 'Penerjemah wajib dipilih' });
  }

  const todayIso = todayWibIso();
  let tenggatManual = null;
  if (req.body?.tenggat !== undefined && req.body?.tenggat !== null && String(req.body.tenggat).trim() !== '') {
    const parsedTenggat = parseDateOnlyUtc(String(req.body.tenggat));
    if (!parsedTenggat) {
      return res.status(400).json({ message: 'Format tanggal tenggat harus YYYY-MM-DD' });
    }
    if (parsedTenggat.iso < todayIso) {
      return res.status(400).json({ message: 'Tanggal tenggat tidak boleh lebih awal dari hari ini' });
    }
    tenggatManual = parsedTenggat;
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      const pesanan = await tx.pesanan_terjemahan.findUnique({
        where: { id_pesanan: idPesanan },
        include: {
          job_order: { select: { id_job: true } },
          tarif_penerjemahan: { select: { jenis_dokumen: true, bahasa_asal: true, bahasa_tujuan: true } },
        },
      });
      if (!pesanan) throw httpError(404, 'Pesanan penerjemahan tidak ditemukan');
      if (pesanan.status !== 'terverifikasi' || pesanan.job_order) {
        throw httpError(409, 'Pesanan belum terverifikasi atau sudah memiliki penerjemah');
      }

      const penerjemah = await tx.pengguna.findUnique({
        where: { id_pengguna: idPenerjemah },
        select: {
          id_pengguna: true,
          nama_lengkap: true,
          email: true,
          status_aktif: true,
          role: { select: { nama_role: true } },
          role_ekstra: { select: { nama_role: true } },
        },
      });
      const bolehMenerjemahkan = penerjemah
        && penerjemah.status_aktif
        && (
          PENERJEMAH_ROLES.includes(penerjemah.role?.nama_role)
          || PENERJEMAH_ROLES.includes(penerjemah.role_ekstra?.nama_role)
        );
      if (!bolehMenerjemahkan) {
        throw httpError(400, 'Pengguna yang dipilih bukan Dosen (pengajar) aktif');
      }

      const hariIni = parseDateOnlyUtc(todayIso).date;
      const aturan = aturanTenggat(pesanan.tarif_penerjemahan.jenis_dokumen, pesanan.jumlah_halaman, hariIni);
      if (tenggatManual) {
        const pesanTidakValid = validasiTenggatManual(tenggatManual.date, hariIni);
        if (pesanTidakValid) throw httpError(400, pesanTidakValid);
      } else if (!aturan.durasi) {
        throw httpError(
          400,
          'Jumlah lembar pesanan ini melebihi batas estimasi otomatis. Admin wajib menentukan tanggal tenggat pengerjaan secara manual.',
        );
      }
      const tenggatIso = tenggatManual ? tenggatManual.iso : aturan.tenggat_otomatis;
      const tenggatDate = parseDateOnlyUtc(tenggatIso).date;
      const durasiTeks = tenggatManual ? '' : `${aturan.durasi} hari kerja, `;

      const updatedPesanan = await tx.pesanan_terjemahan.updateMany({
        where: { id_pesanan: idPesanan, status: 'terverifikasi' },
        data: { status: 'dialokasikan', ...(tenggatManual ? {} : { estimasi_hari: aturan.durasi }) },
      });
      if (!updatedPesanan.count) {
        throw httpError(409, 'Status pesanan sudah berubah. Muat ulang halaman.');
      }

      const job = await tx.job_order.create({
        data: {
          id_pesanan: idPesanan,
          id_penerjemah: idPenerjemah,
          tenggat: tenggatDate,
          status: 'ditugaskan',
        },
      });

      await tx.riwayat_status_terjemahan.create({
        data: {
          id_pesanan: idPesanan,
          status: 'dialokasikan',
          keterangan: `Pesanan dialokasikan kepada ${penerjemah.nama_lengkap}.`.slice(0, 150),
        },
      });

      await catatAudit(tx, req, {
        aksi: 'alokasi_job_order',
        entitas: 'job_order',
        idEntitas: job.id_job,
        detail: {
          id_pesanan: idPesanan,
          id_penerjemah: idPenerjemah,
          id_staf: req.user.id,
          tenggat: tenggatIso,
        },
      });

      await tx.notifikasi.create({
        data: {
          id_pengguna: idPenerjemah,
          jenis: 'terjemahan_tugas',
          judul: 'Penugasan penerjemahan baru',
          pesan: `Anda ditugaskan menerjemahkan pesanan #${idPesanan} (${pesanan.tarif_penerjemahan.jenis_dokumen}, ${pesanan.jumlah_halaman ?? '-'} lbr). Waktu pengerjaan: ${durasiTeks}tenggat ${tenggatIso}.`.slice(0, 255),
        },
      });

      await tx.notifikasi.create({
        data: {
          id_pengguna: pesanan.id_pemohon,
          jenis: 'terjemahan_alokasi',
          judul: 'Penerjemah telah ditugaskan',
          pesan: `Pesanan penerjemahan #${idPesanan} telah dialokasikan kepada penerjemah dengan target selesai ${tenggatIso}.`.slice(0, 255),
        },
      });

      return {
        id_job: job.id_job,
        id_pesanan: idPesanan,
        id_penerjemah: idPenerjemah,
        status_job: job.status,
        status_pesanan: 'dialokasikan',
        tanggal_alokasi: job.tanggal_alokasi,
        tenggat: job.tenggat,
        penerjemah: {
          id_pengguna: penerjemah.id_pengguna,
          nama_lengkap: penerjemah.nama_lengkap,
          email: penerjemah.email,
        },
      };
    });

    return res.status(201).json({
      message: `Job order berhasil dialokasikan kepada ${hasil.penerjemah.nama_lengkap}`,
      data: hasil,
    });
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'Pesanan ini sudah memiliki job order' });
    }
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Gagal mengalokasikan penerjemah:', error);
    return res.status(500).json({ message: 'Gagal mengalokasikan penerjemah' });
  }
};
