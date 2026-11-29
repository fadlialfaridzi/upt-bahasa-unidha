// Controller Admin Penerbitan Sertifikat TOEFL (Issue #123).
// Hak akses: hanya Admin UPT (staf_upt) dan Super Admin (super_admin).
// Role pengajar (Dosen), peserta, dan penerjemah tidak diperbolehkan menerbitkan sertifikat.
import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import { fmtTanggal, tanggalWIB } from '../utils/waktu.js';
import {
  buatHasilRingkasToefl,
  buatKodeVerifikasi,
  buatVirtualFilePathToefl,
  ekstrakUrutanNomorSertifikat,
  evaluasiKelayakanSertifikatToefl,
  formatNomorSertifikatToefl,
  hitungBerlakuSampaiDuaTahun,
} from '../services/sertifikat.service.js';
import {
  buatNamaFilePdfSertifikat,
  generatePdfSertifikatToefl,
} from '../services/sertifikat-pdf.service.js';

export const SERTIFIKAT_ADMIN_ROLES = ['staf_upt', 'super_admin'];
const MAX_RETRY_UNIQUE = 15;

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const toAngka = (val) => (val === null || val === undefined ? null : Number(val));

const ensureAdminAccess = (req, res) => {
  if (!SERTIFIKAT_ADMIN_ROLES.includes(req.user?.role)) {
    res.status(403).json({ message: 'Akses ditolak, hanya Admin UPT atau Super Admin yang dapat mengelola sertifikat' });
    return false;
  }
  return true;
};

const formatDateIso = (val) => {
  if (!val) return null;
  const d = val instanceof Date ? val : new Date(val);
  return Number.isNaN(d.getTime()) ? null : fmtTanggal(d);
};

const isUniqueCollisionOn = (err, field) => {
  if (err?.code !== 'P2002') return false;
  const target = err?.meta?.target;
  if (Array.isArray(target)) return target.includes(field);
  if (typeof target === 'string') return target.includes(field);
  return false;
};

/**
 * Muat detail sesi TOEFL beserta daftar seluruh peserta, status kelayakan sertifikat,
 * komponen nilai (Raw, Converted, Final Score), dan data sertifikat jika sudah diterbitkan.
 */
async function muatDetailSesiSertifikat(db, idSesi) {
  const [sesi, pendaftaran] = await Promise.all([
    db.sesi_toefl.findUnique({
      where: { id_sesi: idSesi },
      select: {
        id_sesi: true,
        nama_sesi: true,
        tanggal: true,
        jam_mulai: true,
        jam_selesai: true,
        ruang: true,
        status: true,
      },
    }),
    db.pendaftaran_toefl.findMany({
      where: { id_sesi: idSesi },
      select: {
        id_pendaftaran: true,
        id_pengguna: true,
        status: true,
        status_kehadiran: true,
        waktu_presensi: true,
        raw_listening: true,
        raw_structure: true,
        raw_reading: true,
        nilai_listening: true,
        nilai_structure: true,
        nilai_reading: true,
        skor_toefl: true,
        id_sertifikat: true,
        pengguna: {
          select: {
            id_pengguna: true,
            nama_lengkap: true,
            nim: true,
            email: true,
            program_studi: true,
          },
        },
        sertifikat: {
          select: {
            id_sertifikat: true,
            no_sertifikat: true,
            kode_verifikasi: true,
            hasil_ringkas: true,
            tanggal_terbit: true,
            berlaku_sampai: true,
            status: true,
          },
        },
      },
      orderBy: { pengguna: { nama_lengkap: 'asc' } },
    }),
  ]);

  if (!sesi) return null;

  const peserta = pendaftaran.map((item) => {
    const evalHasil = evaluasiKelayakanSertifikatToefl(sesi, item);
    const sert = item.sertifikat;

    return {
      id_pendaftaran: item.id_pendaftaran,
      id_pengguna: item.id_pengguna,
      nama_lengkap: item.pengguna?.nama_lengkap ?? '',
      nim: item.pengguna?.nim ?? null,
      email: item.pengguna?.email ?? null,
      program_studi: item.pengguna?.program_studi ?? null,
      status_pendaftaran: item.status,
      status_kehadiran: item.status_kehadiran ?? null,
      waktu_presensi: item.waktu_presensi ?? null,
      raw_listening: toAngka(item.raw_listening),
      raw_structure: toAngka(item.raw_structure),
      raw_reading: toAngka(item.raw_reading),
      nilai_listening: toAngka(item.nilai_listening),
      nilai_structure: toAngka(item.nilai_structure),
      nilai_reading: toAngka(item.nilai_reading),
      skor_toefl: toAngka(item.skor_toefl),
      eligible: evalHasil.eligible,
      alasan_tidak_eligible: evalHasil.alasan_tidak_eligible,
      daftar_alasan: evalHasil.daftar_alasan,
      id_sertifikat: item.id_sertifikat ?? null,
      sertifikat_terbit: evalHasil.sudah_terbit,
      no_sertifikat: sert?.no_sertifikat ?? null,
      status_sertifikat: sert?.status ?? null,
      sertifikat: sert
        ? {
          id_sertifikat: sert.id_sertifikat,
          no_sertifikat: sert.no_sertifikat,
          kode_verifikasi: sert.kode_verifikasi,
          hasil_ringkas: sert.hasil_ringkas,
          tanggal_terbit: sert.tanggal_terbit,
          berlaku_sampai: formatDateIso(sert.berlaku_sampai),
          status: sert.status,
        }
        : null,
    };
  });

  const sudahTerbit = peserta.filter((p) => p.sertifikat_terbit).length;
  const eligibleCount = peserta.filter((p) => p.eligible).length;
  const belumEligible = peserta.filter((p) => !p.sertifikat_terbit && !p.eligible).length;
  const terverifikasiCount = peserta.filter((p) => p.status_pendaftaran === 'terverifikasi').length;
  const hadirCount = peserta.filter((p) => p.status_pendaftaran === 'terverifikasi' && p.status_kehadiran === 'hadir').length;

  return {
    sesi: {
      ...sesi,
      siap_terbit: sesi.status === 'selesai',
    },
    peserta,
    ringkasan: {
      total_peserta: peserta.length,
      peserta_terverifikasi: terverifikasiCount,
      peserta_hadir: hadirCount,
      peserta_eligible: eligibleCount,
      sudah_terbit: sudahTerbit,
      belum_eligible: belumEligible,
    },
  };
}

/**
 * GET /api/sertifikat/admin/toefl/sesi
 * Daftar sesi TOEFL beserta statistik peserta dan progres penerbitan sertifikat.
 */
export const listSesiSertifikatToefl = async (req, res) => {
  try {
    if (!ensureAdminAccess(req, res)) return;

    const statusParam = typeof req.query?.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';

    const where = {};
    if (statusParam) {
      where.status = statusParam;
    } else {
      where.status = { not: 'dibatalkan' };
    }
    if (q) {
      where.nama_sesi = { contains: q, mode: 'insensitive' };
    }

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
        pendaftaran_toefl: {
          select: {
            id_pendaftaran: true,
            status: true,
            status_kehadiran: true,
            raw_listening: true,
            raw_structure: true,
            raw_reading: true,
            nilai_listening: true,
            nilai_structure: true,
            nilai_reading: true,
            skor_toefl: true,
            id_sertifikat: true,
          },
        },
      },
      orderBy: [{ tanggal: 'desc' }, { id_sesi: 'desc' }],
    });

    const data = sesiList.map((s) => {
      const peserta = s.pendaftaran_toefl || [];
      let pesertaEligible = 0;
      let sudahTerbit = 0;
      let belumEligible = 0;
      let pesertaHadir = 0;

      for (const p of peserta) {
        if (p.status === 'terverifikasi' && p.status_kehadiran === 'hadir') {
          pesertaHadir += 1;
        }
        const ev = evaluasiKelayakanSertifikatToefl(s, p);
        if (ev.sudah_terbit) {
          sudahTerbit += 1;
        } else if (ev.eligible) {
          pesertaEligible += 1;
        } else {
          belumEligible += 1;
        }
      }

      return {
        id_sesi: s.id_sesi,
        nama_sesi: s.nama_sesi,
        tanggal: s.tanggal,
        jam_mulai: s.jam_mulai,
        jam_selesai: s.jam_selesai,
        ruang: s.ruang,
        status: s.status,
        siap_terbit: s.status === 'selesai',
        total_peserta: peserta.length,
        peserta_hadir: pesertaHadir,
        peserta_eligible: pesertaEligible,
        sudah_terbit: sudahTerbit,
        belum_eligible: belumEligible,
      };
    });

    const ringkasan = {
      total_sesi: data.length,
      sesi_selesai: data.filter((s) => s.status === 'selesai').length,
      total_peserta: data.reduce((acc, s) => acc + s.total_peserta, 0),
      peserta_eligible: data.reduce((acc, s) => acc + s.peserta_eligible, 0),
      sudah_terbit: data.reduce((acc, s) => acc + s.sudah_terbit, 0),
      belum_eligible: data.reduce((acc, s) => acc + s.belum_eligible, 0),
    };

    return res.json({
      message: 'Daftar sesi penerbitan sertifikat TOEFL berhasil diambil',
      data,
      ringkasan,
    });
  } catch (error) {
    console.error('[listSesiSertifikatToefl] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil daftar sesi penerbitan sertifikat TOEFL' });
  }
};

/**
 * GET /api/sertifikat/admin/toefl/sesi/:id
 * Detail sesi TOEFL beserta daftar peserta, nilai raw/converted/final, kelayakan, dan status sertifikat.
 */
export const getDetailSesiSertifikatToefl = async (req, res) => {
  try {
    if (!ensureAdminAccess(req, res)) return;

    const idSesi = parseId(req.params?.id);
    if (!idSesi) return res.status(400).json({ message: 'ID sesi TOEFL tidak valid' });

    const detail = await muatDetailSesiSertifikat(prisma, idSesi);
    if (!detail) return res.status(404).json({ message: 'Sesi TOEFL tidak ditemukan' });

    return res.json({
      message: 'Detail penerbitan sertifikat sesi TOEFL berhasil diambil',
      data: detail,
    });
  } catch (error) {
    console.error('[getDetailSesiSertifikatToefl] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil detail penerbitan sertifikat sesi TOEFL' });
  }
};

/**
 * Buat satu record sertifikat di dalam transaksi dengan retry otomatis jika terjadi
 * collision unik (P2002) pada no_sertifikat atau kode_verifikasi.
 */
async function buatSertifikatDenganRetry(tx, {
  urutanAwal,
  tanggalTerbit,
  berlakuSampai,
  hasilRingkas,
  filePath,
}) {
  let urutan = urutanAwal;

  for (let attempt = 0; attempt < MAX_RETRY_UNIQUE; attempt += 1) {
    const noSertifikat = formatNomorSertifikatToefl(urutan, tanggalTerbit);
    const kodeVerifikasi = buatKodeVerifikasi();

    try {
      const sertifikat = await tx.sertifikat.create({
        data: {
          no_sertifikat: noSertifikat,
          kode_verifikasi: kodeVerifikasi,
          hasil_ringkas: hasilRingkas,
          file_path: filePath,
          tanggal_terbit: tanggalTerbit,
          berlaku_sampai: berlakuSampai,
          status: 'aktif',
        },
        select: {
          id_sertifikat: true,
          no_sertifikat: true,
          kode_verifikasi: true,
          hasil_ringkas: true,
          tanggal_terbit: true,
          berlaku_sampai: true,
          status: true,
        },
      });
      return { sertifikat, urutanBerikutnya: urutan + 1 };
    } catch (err) {
      if (err?.code === 'P2002') {
        if (isUniqueCollisionOn(err, 'no_sertifikat') || !isUniqueCollisionOn(err, 'kode_verifikasi')) {
          urutan += 1;
        }
        continue;
      }
      throw err;
    }
  }

  const err = new Error('Gagal menghasilkan nomor sertifikat unik setelah beberapa percobaan');
  err.statusCode = 500;
  throw err;
}

/**
 * POST /api/sertifikat/admin/toefl/sesi/:id/terbitkan
 * Body:
 *   - Individual : { id_pendaftaran: number } atau { pendaftaran_ids: [number] }
 *   - Bulk       : { pendaftaran_ids: number[] }
 * Menerbitkan sertifikat secara atomik dalam satu transaksi database.
 * Seluruh kriteria kelayakan diperiksa ulang dari database; nilai TOEFL tidak pernah diubah.
 */
export const terbitkanSertifikatToefl = async (req, res) => {
  try {
    if (!ensureAdminAccess(req, res)) return;

    const idSesi = parseId(req.params?.id);
    if (!idSesi) return res.status(400).json({ message: 'ID sesi TOEFL tidak valid' });

    let rawIds = req.body?.pendaftaran_ids;
    if (rawIds === undefined && req.body?.id_pendaftaran !== undefined) {
      rawIds = [req.body.id_pendaftaran];
    }

    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ message: 'Pilih minimal satu peserta untuk diterbitkan sertifikat' });
    }

    const targetIds = [];
    const seen = new Set();
    for (const rawId of rawIds) {
      const idP = parseId(rawId);
      if (!idP) {
        return res.status(400).json({ message: 'Terdapat ID pendaftaran peserta yang tidak valid' });
      }
      if (seen.has(idP)) {
        return res.status(400).json({ message: `Duplikasi ID pendaftaran ${idP} pada permintaan penerbitan` });
      }
      seen.add(idP);
      targetIds.push(idP);
    }

    const hasilTx = await prisma.$transaction(async (tx) => {
      const sesi = await tx.sesi_toefl.findUnique({
        where: { id_sesi: idSesi },
        select: { id_sesi: true, nama_sesi: true, status: true },
      });

      if (!sesi) {
        const err = new Error('Sesi TOEFL tidak ditemukan');
        err.statusCode = 404;
        throw err;
      }

      if (sesi.status !== 'selesai') {
        const err = new Error(
          `Sertifikat hanya dapat diterbitkan untuk sesi TOEFL berstatus "selesai" (status saat ini: "${sesi.status}")`,
        );
        err.statusCode = 400;
        throw err;
      }

      const pesertaDb = await tx.pendaftaran_toefl.findMany({
        where: {
          id_sesi: idSesi,
          id_pendaftaran: { in: targetIds },
        },
        select: {
          id_pendaftaran: true,
          id_pengguna: true,
          status: true,
          status_kehadiran: true,
          raw_listening: true,
          raw_structure: true,
          raw_reading: true,
          nilai_listening: true,
          nilai_structure: true,
          nilai_reading: true,
          skor_toefl: true,
          id_sertifikat: true,
          pengguna: { select: { nama_lengkap: true } },
        },
      });

      const pesertaMap = new Map(pesertaDb.map((p) => [p.id_pendaftaran, p]));
      const daftarTarget = [];

      // Validasi penuh seluruh peserta terlebih dahulu sebelum membuat satu pun record
      for (const idP of targetIds) {
        const peserta = pesertaMap.get(idP);
        if (!peserta) {
          const err = new Error(`Peserta dengan ID pendaftaran ${idP} tidak terdaftar pada sesi TOEFL ini`);
          err.statusCode = 400;
          throw err;
        }

        const namaPeserta = peserta.pengguna?.nama_lengkap || `ID #${idP}`;
        const ev = evaluasiKelayakanSertifikatToefl(sesi, peserta);

        if (ev.sudah_terbit) {
          const err = new Error(`Sertifikat untuk ${namaPeserta} sudah diterbitkan sebelumnya`);
          err.statusCode = 409;
          throw err;
        }

        if (!ev.eligible) {
          const err = new Error(
            `Peserta ${namaPeserta} belum memenuhi syarat penerbitan sertifikat: ${ev.alasan_tidak_eligible}`,
          );
          err.statusCode = 400;
          throw err;
        }

        daftarTarget.push(peserta);
      }

      const tanggalTerbit = new Date();
      const berlakuSampai = hitungBerlakuSampaiDuaTahun(tanggalTerbit);
      const tahunWib = tanggalWIB(tanggalTerbit).getUTCFullYear();

      const nomorTahunIni = await tx.sertifikat.findMany({
        where: { no_sertifikat: { endsWith: `/${tahunWib}` } },
        select: { no_sertifikat: true },
      });

      let urutanBerikutnya = nomorTahunIni.reduce(
        (maxSeq, row) => Math.max(maxSeq, ekstrakUrutanNomorSertifikat(row.no_sertifikat)),
        0,
      ) + 1;

      const diterbitkan = [];

      for (const peserta of daftarTarget) {
        const namaPeserta = peserta.pengguna?.nama_lengkap || `ID #${peserta.id_pendaftaran}`;
        const hasilRingkas = buatHasilRingkasToefl(peserta.skor_toefl);
        const filePath = buatVirtualFilePathToefl(idSesi, peserta.id_pendaftaran);

        const created = await buatSertifikatDenganRetry(tx, {
          urutanAwal: urutanBerikutnya,
          tanggalTerbit,
          berlakuSampai,
          hasilRingkas,
          filePath,
        });
        urutanBerikutnya = created.urutanBerikutnya;

        // Conditional update: mencegah duplicate issuance akibat race condition paralel.
        // Hanya mengubah id_sertifikat; tidak pernah menyentuh nilai TOEFL peserta.
        const linked = await tx.pendaftaran_toefl.updateMany({
          where: {
            id_pendaftaran: peserta.id_pendaftaran,
            id_sesi: idSesi,
            id_sertifikat: null,
          },
          data: {
            id_sertifikat: created.sertifikat.id_sertifikat,
          },
        });

        if (linked.count !== 1) {
          const err = new Error(`Sertifikat untuk ${namaPeserta} sudah diterbitkan oleh proses lain`);
          err.statusCode = 409;
          throw err;
        }

        diterbitkan.push({
          id_pendaftaran: peserta.id_pendaftaran,
          id_pengguna: peserta.id_pengguna,
          nama_lengkap: namaPeserta,
          id_sertifikat: created.sertifikat.id_sertifikat,
          no_sertifikat: created.sertifikat.no_sertifikat,
          kode_verifikasi: created.sertifikat.kode_verifikasi,
          hasil_ringkas: created.sertifikat.hasil_ringkas,
          tanggal_terbit: created.sertifikat.tanggal_terbit,
          berlaku_sampai: formatDateIso(created.sertifikat.berlaku_sampai),
          status: created.sertifikat.status,
        });
      }

      await catatAudit(tx, req, {
        aksi: 'terbit_sertifikat_toefl',
        entitas: 'sesi_toefl',
        idEntitas: idSesi,
        detail: {
          nama_sesi: sesi.nama_sesi,
          mode: diterbitkan.length > 1 ? 'bulk' : 'individual',
          jumlah_diterbitkan: diterbitkan.length,
          sertifikat: diterbitkan.map((item) => ({
            id_pendaftaran: item.id_pendaftaran,
            id_sertifikat: item.id_sertifikat,
            no_sertifikat: item.no_sertifikat,
          })),
        },
      });

      return { diterbitkan };
    });

    const detail = await muatDetailSesiSertifikat(prisma, idSesi);
    return res.status(201).json({
      message: hasilTx.diterbitkan.length === 1
        ? `Sertifikat untuk ${hasilTx.diterbitkan[0].nama_lengkap} berhasil diterbitkan`
        : `${hasilTx.diterbitkan.length} sertifikat TOEFL berhasil diterbitkan`,
      diterbitkan: hasilTx.diterbitkan,
      data: detail,
    });
  } catch (error) {
    const statusCode = error.statusCode || error.status || 500;
    if (statusCode === 500) {
      console.error('[terbitkanSertifikatToefl] Internal Error:', error);
    }
    return res.status(statusCode).json({
      message: statusCode !== 500 ? error.message : 'Gagal menerbitkan sertifikat TOEFL',
    });
  }
};

/**
 * GET /api/sertifikat/admin/:id/pdf
 * Query: ?download=1 (atau ?disposition=attachment) untuk Content-Disposition: attachment;
 * default mengembalikan inline untuk preview PDF di browser.
 * Read-only: hanya membaca sertifikat yang sudah diterbitkan dan tidak pernah mengubah data DB.
 */
export const getPdfSertifikatAdmin = async (req, res) => {
  try {
    if (!ensureAdminAccess(req, res)) return;

    const idSertifikat = parseId(req.params?.id);
    if (!idSertifikat) {
      return res.status(400).json({ message: 'ID sertifikat tidak valid' });
    }

    const sertifikat = await prisma.sertifikat.findUnique({
      where: { id_sertifikat: idSertifikat },
      select: {
        id_sertifikat: true,
        no_sertifikat: true,
        kode_verifikasi: true,
        hasil_ringkas: true,
        tanggal_terbit: true,
        berlaku_sampai: true,
        status: true,
        pendaftaran_toefl: {
          select: {
            id_pendaftaran: true,
            raw_listening: true,
            raw_structure: true,
            raw_reading: true,
            nilai_listening: true,
            nilai_structure: true,
            nilai_reading: true,
            skor_toefl: true,
            pengguna: {
              select: {
                nama_lengkap: true,
                nim: true,
                program_studi: true,
              },
            },
            sesi_toefl: {
              select: {
                id_sesi: true,
                nama_sesi: true,
                tanggal: true,
              },
            },
          },
        },
      },
    });

    if (!sertifikat || !sertifikat.pendaftaran_toefl) {
      return res.status(404).json({ message: 'Sertifikat TOEFL belum diterbitkan atau tidak ditemukan' });
    }

    const pendaftaran = sertifikat.pendaftaran_toefl;
    const namaPeserta = pendaftaran.pengguna?.nama_lengkap ?? '';
    const pdfBuffer = await generatePdfSertifikatToefl(
      {
        no_sertifikat: sertifikat.no_sertifikat,
        kode_verifikasi: sertifikat.kode_verifikasi,
        nama_peserta: namaPeserta,
        nama_sesi: pendaftaran.sesi_toefl?.nama_sesi ?? null,
        tanggal_ujian: pendaftaran.sesi_toefl?.tanggal ?? null,
        tanggal_terbit: sertifikat.tanggal_terbit,
        berlaku_sampai: sertifikat.berlaku_sampai,
        raw_listening: toAngka(pendaftaran.raw_listening),
        raw_structure: toAngka(pendaftaran.raw_structure),
        raw_reading: toAngka(pendaftaran.raw_reading),
        nilai_listening: toAngka(pendaftaran.nilai_listening),
        nilai_structure: toAngka(pendaftaran.nilai_structure),
        nilai_reading: toAngka(pendaftaran.nilai_reading),
        skor_toefl: toAngka(pendaftaran.skor_toefl),
        status: sertifikat.status,
      },
      { frontendUrl: process.env.FRONTEND_URL },
    );

    const isDownload = req.query?.download === '1'
      || req.query?.download === 'true'
      || req.query?.disposition === 'attachment';
    const disposition = isDownload ? 'attachment' : 'inline';
    const namaFile = buatNamaFilePdfSertifikat(sertifikat.no_sertifikat, namaPeserta);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${namaFile}"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    console.error('[getPdfSertifikatAdmin] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal menghasilkan file PDF sertifikat TOEFL' });
  }
};
