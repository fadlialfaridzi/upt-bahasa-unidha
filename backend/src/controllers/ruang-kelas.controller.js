// Ruang kelas ala Google Classroom: forum (pengumuman + materi berurutan waktu), daftar pertemuan
// beserta presensi, dan peserta. Dosen pengampu menulis pengumuman; peserta terverifikasi & admin membaca.
import prisma from '../lib/prisma.js';
import { ADMIN_ROLES } from '../middlewares/auth.middleware.js';
import { catatAudit } from '../utils/audit.js';
import { mengandungKataKasar } from '../utils/filter-bahasa.js';
import { sekarangWIB } from '../utils/waktu.js';
import { persen, pertemuanRingkas, sinkronStatusKelas } from '../services/pelatihan.service.js';
import { aksesKelas, notifikasiPesertaKelas } from '../services/ruang-kelas.service.js';
import { EKSTENSI_MATERI, MAKS_MB, toResponse as materiResponse } from './materi.controller.js';
import { bangunRincianToefl } from './nilai.controller.js';
import { pengajarWajibKuesioner } from './kuesioner.controller.js';

const MAKS_ISI = 2000;
const MAKS_KOMENTAR = 1000;

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const komentarResponse = (k, akses, userId) => ({
  id: k.id_komentar,
  isi: k.isi,
  waktu: k.dibuat_pada,
  penulis: {
    id: k.pengguna.id_pengguna,
    nama: k.pengguna.nama_lengkap,
    foto_profil: k.pengguna.foto_profil ?? null,
    role: k.pengguna.role?.nama_role || 'peserta',
  },
  bisa_hapus: akses === 'kelola' || k.id_pengguna === userId,
});

const pengumumanResponse = (p, akses, userId = null) => ({
  tipe: 'pengumuman',
  id: p.id_pengumuman,
  isi: p.isi,
  waktu: p.dibuat_pada,
  diubah: p.diperbarui_pada.getTime() - p.dibuat_pada.getTime() > 60000 ? p.diperbarui_pada : null,
  penulis: {
    id: p.pengajar.id_pengguna,
    nama: p.pengajar.nama_lengkap,
    foto_profil: p.pengajar.foto_profil ?? null,
  },
  bisa_kelola: akses === 'kelola',
  komentar: (p.komentar_pengumuman || []).map((k) => komentarResponse(k, akses, userId)),
});

/** Validasi isi pengumuman; kirim 400 dan kembalikan null bila tidak valid. */
function bacaIsi(req, res) {
  const isi = String(req.body?.isi ?? '').replace(/\r\n/g, '\n').trim();
  if (!isi) {
    res.status(400).json({ message: 'Isi pengumuman tidak boleh kosong' });
    return null;
  }
  if (isi.length > MAKS_ISI) {
    res.status(400).json({ message: `Pengumuman maksimal ${MAKS_ISI} karakter` });
    return null;
  }
  return isi;
}

// GET /api/ruang-kelas/:idKelas
export const getRuangKelas = async (req, res, next) => {
  try {
    const idKelas = parseId(req.params.idKelas);
    if (!idKelas) return res.status(400).json({ message: 'ID kelas tidak valid' });
    await sinkronStatusKelas(prisma);
    const kelas = await prisma.kelas_pelatihan.findUnique({
      where: { id_kelas: idKelas },
      select: { id_kelas: true, nama_kelas: true, jenis_pelatihan: true, tipe_kelas: true, status: true, jumlah_pertemuan: true, tanggal_mulai: true },
    });
    if (!kelas) return res.status(404).json({ message: 'Kelas tidak ditemukan' });
    const akses = await aksesKelas(prisma, req.user, idKelas);
    if (!akses) return res.status(403).json({ message: 'Anda tidak terdaftar di kelas ini' });

    const pesertaSaya = req.user.role === 'peserta'
      ? await prisma.pendaftaran_pelatihan.findFirst({
          where: { id_kelas: idKelas, id_pengguna: req.user.id, status: 'terverifikasi' },
          select: {
            id_pendaftaran: true,
            nilai_pretest: true,
            nilai_akhir: true,
            pre_raw_listening: true,
            pre_raw_structure: true,
            pre_raw_reading: true,
            post_raw_listening: true,
            post_raw_structure: true,
            post_raw_reading: true,
            kuesioner_pengajar: { select: { id_pengajar: true } },
          },
        })
      : null;

    const isAdmin = ADMIN_ROLES.includes(req.user.role);

    const [pengumuman, materi, pertemuan, peserta] = await Promise.all([
      prisma.pengumuman_kelas.findMany({
        where: { id_kelas: idKelas },
        include: {
          pengajar: { select: { id_pengguna: true, nama_lengkap: true, foto_profil: true } },
          komentar_pengumuman: {
            include: {
              pengguna: {
                select: { id_pengguna: true, nama_lengkap: true, foto_profil: true, role: { select: { nama_role: true } } },
              },
            },
            orderBy: { dibuat_pada: 'asc' },
          },
        },
        orderBy: { dibuat_pada: 'desc' },
      }),
      prisma.materi.findMany({ where: { id_kelas: idKelas }, orderBy: { tanggal_unggah: 'desc' } }),
      prisma.pertemuan_kelas.findMany({
        where: { id_kelas: idKelas },
        orderBy: { pertemuan_ke: 'asc' },
        include: {
          pengajar: { select: { id_pengguna: true, nama_lengkap: true, foto_profil: true } },
          _count: { select: { presensi: { where: { status: 'hadir' } } } },
          presensi: pesertaSaya ? { where: { id_pendaftaran: pesertaSaya.id_pendaftaran }, select: { status: true, waktu_scan: true } } : false,
        },
      }),
      prisma.pendaftaran_pelatihan.findMany({
        where: {
          id_kelas: idKelas,
          status: isAdmin ? { not: 'dibatalkan' } : 'terverifikasi',
        },
        select: {
          id_pendaftaran: true,
          status: true,
          tanggal_daftar: true,
          nilai_pretest: true,
          nilai_akhir: true,
          pre_raw_listening: true,
          pre_raw_structure: true,
          pre_raw_reading: true,
          post_raw_listening: true,
          post_raw_structure: true,
          post_raw_reading: true,
          pengguna: {
            select: {
              nama_lengkap: true,
              nim: true,
              program_studi: true,
              foto_profil: true,
              ...(isAdmin ? { email: true, no_hp: true } : {}),
            },
          },
          presensi: { select: { id_pertemuan: true, status: true } },
          ...(isAdmin
            ? {
                tagihan: { select: { kode_tagihan: true, status: true, total_tagihan: true } },
              }
            : {}),
        },
        orderBy: [{ status: 'asc' }, { pengguna: { nama_lengkap: 'asc' } }],
      }),
    ]);

    const now = sekarangWIB();
    const daftarPertemuan = pertemuan.map((p) => ({
      ...pertemuanRingkas(p, now),
      hadir: p._count.presensi,
      milik_saya: p.id_pengajar === req.user.id,
      kehadiran_saya: pesertaSaya ? (p.presensi[0]?.status ?? null) : undefined,
    }));
    const pengajar = [...new Map(
      pertemuan.map((p) => [
        p.pengajar.id_pengguna,
        { id: p.pengajar.id_pengguna, nama: p.pengajar.nama_lengkap, foto_profil: p.pengajar.foto_profil ?? null },
      ]),
    ).values()];

    // Kehadiran peserta yang login: dihitung dari pertemuan yang sesi presensinya sudah dibuka/ditutup
    let kehadiranSaya = null;
    if (pesertaSaya) {
      const sesi = daftarPertemuan.filter((p) => p.status_presensi);
      kehadiranSaya = { hadir: sesi.filter((p) => p.kehadiran_saya === 'hadir').length, sesi: sesi.length };
      kehadiranSaya.persen = persen(kehadiranSaya.hadir, kehadiranSaya.sesi);
    }

    const stream = [
      ...pengumuman.map((p) => pengumumanResponse(p, akses, req.user.id)),
      ...materi.map((m) => ({ tipe: 'materi', id: m.id_materi, waktu: m.tanggal_unggah, materi: materiResponse(m) })),
    ].sort((a, b) => new Date(b.waktu) - new Date(a.waktu));

    // Status kuesioner peserta: wajib melengkapi kuesioner pengajar utama kelas sebelum bisa melihat hasil post-test
    let nilaiSaya = null;
    if (pesertaSaya) {
      const pengajarIds = pengajarWajibKuesioner(pertemuan).map((pg) => pg.id_pengajar);
      const terisiSet = new Set((pesertaSaya.kuesioner_pengajar || []).map((k) => k.id_pengajar));
      const kuesionerTerisi = pengajarIds.filter((pid) => terisiSet.has(pid)).length;
      const kuesionerLengkap = pengajarIds.length === 0 || kuesionerTerisi >= pengajarIds.length;
      const adaNilaiAkhir = pesertaSaya.nilai_akhir !== null;
      const perluKuesioner = adaNilaiAkhir && !kuesionerLengkap;

      nilaiSaya = {
        nilai_pretest: pesertaSaya.nilai_pretest !== null ? Number(pesertaSaya.nilai_pretest) : null,
        nilai_akhir: perluKuesioner ? null : (adaNilaiAkhir ? Number(pesertaSaya.nilai_akhir) : null),
        rincian_pretest: bangunRincianToefl(
          pesertaSaya.pre_raw_listening,
          pesertaSaya.pre_raw_structure,
          pesertaSaya.pre_raw_reading,
        ),
        rincian_akhir: perluKuesioner
          ? null
          : bangunRincianToefl(
            pesertaSaya.post_raw_listening,
            pesertaSaya.post_raw_structure,
            pesertaSaya.post_raw_reading,
          ),
        ada_nilai_akhir: adaNilaiAkhir,
        perlu_kuesioner: perluKuesioner,
        kuesioner_lengkap: kuesionerLengkap,
        kuesioner_terisi: kuesionerTerisi,
        kuesioner_total: pengajarIds.length,
      };
    }

    const idSesiPresensi = new Set(daftarPertemuan.filter((p) => p.status_presensi).map((p) => p.id_pertemuan));
    const jumlahTerverifikasi = peserta.filter((d) => d.status === 'terverifikasi').length;

    res.json({
      data: {
        kelas,
        akses,
        pengajar,
        berikutnya: daftarPertemuan.find((p) => p.status !== 'selesai') ?? null,
        pertemuan: daftarPertemuan,
        stream,
        ringkasan: {
          peserta: jumlahTerverifikasi,
          peserta_total: peserta.length,
          materi: materi.length,
          pengumuman: pengumuman.length,
          pertemuan_selesai: daftarPertemuan.filter((p) => p.status === 'selesai').length,
        },
        kehadiran_saya: kehadiranSaya,
        nilai_saya: nilaiSaya,
        batas_materi: { maks_mb: MAKS_MB, ekstensi: EKSTENSI_MATERI },
        // Daftar peserta hanya untuk dosen pengampu & admin
        peserta: req.user.role === 'peserta'
          ? null
          : peserta.map((d) => {
              const hadir = (d.presensi || []).filter((pr) => idSesiPresensi.has(pr.id_pertemuan) && pr.status === 'hadir').length;
              return {
                id_pendaftaran: d.id_pendaftaran,
                status_pendaftaran: d.status,
                tanggal_daftar: d.tanggal_daftar,
                nama_lengkap: d.pengguna.nama_lengkap,
                foto_profil: d.pengguna.foto_profil ?? null,
                nim: d.pengguna.nim,
                program_studi: d.pengguna.program_studi,
                email: d.pengguna.email ?? null,
                no_hp: d.pengguna.no_hp ?? null,
                hadir,
                sesi_presensi: idSesiPresensi.size,
                kehadiran_persen: idSesiPresensi.size > 0 ? persen(hadir, idSesiPresensi.size) : null,
                status_tagihan: d.tagihan?.status ?? null,
                kode_tagihan: d.tagihan?.kode_tagihan ?? null,
                nilai_pretest: d.nilai_pretest !== null ? Number(d.nilai_pretest) : null,
                nilai_akhir: d.nilai_akhir !== null ? Number(d.nilai_akhir) : null,
                pre_raw_listening: d.pre_raw_listening ?? null,
                pre_raw_structure: d.pre_raw_structure ?? null,
                pre_raw_reading: d.pre_raw_reading ?? null,
                post_raw_listening: d.post_raw_listening ?? null,
                post_raw_structure: d.post_raw_structure ?? null,
                post_raw_reading: d.post_raw_reading ?? null,
              };
            }),
      },
    });
  } catch (err) {
    next(err);
  }
};

// POST /api/ruang-kelas/:idKelas/pengumuman  body: { isi }
export const buatPengumuman = async (req, res, next) => {
  try {
    const idKelas = parseId(req.params.idKelas);
    if (!idKelas) return res.status(400).json({ message: 'ID kelas tidak valid' });
    if ((await aksesKelas(prisma, req.user, idKelas)) !== 'kelola') {
      return res.status(403).json({ message: 'Hanya dosen pengampu kelas ini yang dapat membuat pengumuman' });
    }
    const isi = bacaIsi(req, res);
    if (isi === null) return;

    const { pengumuman, terkirim } = await prisma.$transaction(async (tx) => {
      const p = await tx.pengumuman_kelas.create({
        data: { id_kelas: idKelas, id_pengajar: req.user.id, isi },
        include: { pengajar: { select: { id_pengguna: true, nama_lengkap: true, foto_profil: true } }, kelas_pelatihan: { select: { nama_kelas: true } } },
      });
      const n = await notifikasiPesertaKelas(tx, idKelas, { tipe: 'pengumuman', judul: `Pengumuman · ${p.kelas_pelatihan.nama_kelas}`, pesan: isi });
      await catatAudit(tx, req, { aksi: 'buat_pengumuman_kelas', entitas: 'pengumuman_kelas', idEntitas: p.id_pengumuman, detail: { id_kelas: idKelas, notifikasi: n } });
      return { pengumuman: p, terkirim: n };
    });
    res.status(201).json({
      message: terkirim ? `Pengumuman diposting dan dikirim ke ${terkirim} peserta` : 'Pengumuman diposting',
      data: pengumumanResponse(pengumuman, 'kelola'),
    });
  } catch (err) {
    next(err);
  }
};

async function pengumumanUntukDikelola(req, res) {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ message: 'ID pengumuman tidak valid' });
    return null;
  }
  const p = await prisma.pengumuman_kelas.findUnique({ where: { id_pengumuman: id } });
  if (!p) {
    res.status(404).json({ message: 'Pengumuman tidak ditemukan' });
    return null;
  }
  if ((await aksesKelas(prisma, req.user, p.id_kelas)) !== 'kelola') {
    res.status(403).json({ message: 'Hanya dosen pengampu kelas ini yang dapat mengubah pengumuman' });
    return null;
  }
  return p;
}

// PUT /api/ruang-kelas/pengumuman/:id  body: { isi }
export const ubahPengumuman = async (req, res, next) => {
  try {
    const p = await pengumumanUntukDikelola(req, res);
    if (!p) return;
    const isi = bacaIsi(req, res);
    if (isi === null) return;
    const baru = await prisma.$transaction(async (tx) => {
      const u = await tx.pengumuman_kelas.update({
        where: { id_pengumuman: p.id_pengumuman },
        data: { isi },
        include: { pengajar: { select: { id_pengguna: true, nama_lengkap: true, foto_profil: true } } },
      });
      await catatAudit(tx, req, { aksi: 'ubah_pengumuman_kelas', entitas: 'pengumuman_kelas', idEntitas: p.id_pengumuman });
      return u;
    });
    res.json({ message: 'Pengumuman diperbarui', data: pengumumanResponse(baru, 'kelola') });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/ruang-kelas/pengumuman/:id
export const hapusPengumuman = async (req, res, next) => {
  try {
    const p = await pengumumanUntukDikelola(req, res);
    if (!p) return;
    await prisma.$transaction(async (tx) => {
      await tx.pengumuman_kelas.delete({ where: { id_pengumuman: p.id_pengumuman } });
      await catatAudit(tx, req, { aksi: 'hapus_pengumuman_kelas', entitas: 'pengumuman_kelas', idEntitas: p.id_pengumuman, detail: { id_kelas: p.id_kelas } });
    });
    res.json({ message: 'Pengumuman dihapus' });
  } catch (err) {
    next(err);
  }
};

// POST /api/ruang-kelas/pengumuman/:id/komentar  body: { isi }
export const buatKomentarPengumuman = async (req, res, next) => {
  try {
    const idPengumuman = parseId(req.params.id);
    if (!idPengumuman) return res.status(400).json({ message: 'ID pengumuman tidak valid' });

    const pengumuman = await prisma.pengumuman_kelas.findUnique({
      where: { id_pengumuman: idPengumuman },
      include: {
        kelas_pelatihan: { select: { id_kelas: true, nama_kelas: true, status: true } },
        komentar_pengumuman: { select: { id_pengguna: true } },
      },
    });
    if (!pengumuman) return res.status(404).json({ message: 'Pengumuman tidak ditemukan' });
    if (pengumuman.kelas_pelatihan.status === 'dibatalkan') {
      return res.status(409).json({ message: 'Komentar dinonaktifkan karena kelas dibatalkan' });
    }

    const akses = await aksesKelas(prisma, req.user, pengumuman.id_kelas);
    if (!akses) return res.status(403).json({ message: 'Anda tidak terdaftar di kelas ini' });

    const isi = String(req.body?.isi ?? '').replace(/\r\n/g, '\n').trim();
    if (!isi) return res.status(400).json({ message: 'Komentar tidak boleh kosong' });
    if (isi.length > MAKS_KOMENTAR) return res.status(400).json({ message: `Komentar maksimal ${MAKS_KOMENTAR} karakter` });
    if (mengandungKataKasar(isi)) {
      return res.status(400).json({ message: 'Mohon gunakan bahasa yang sopan pada komentar forum kelas' });
    }

    const created = await prisma.$transaction(async (tx) => {
      const k = await tx.komentar_pengumuman.create({
        data: { id_pengumuman: idPengumuman, id_pengguna: req.user.id, isi },
        include: {
          pengguna: { select: { id_pengguna: true, nama_lengkap: true, foto_profil: true, role: { select: { nama_role: true } } } },
        },
      });

      const namaPenulis = k.pengguna.nama_lengkap;
      const judulNotif = `Komentar forum · ${pengumuman.kelas_pelatihan.nama_kelas}`;
      const pesanNotif = `${namaPenulis}: ${isi}`.slice(0, 255);
      const jenisNotif = `kelas:${pengumuman.id_kelas}:pengumuman`;

      // Notifikasi dua arah: mahasiswa -> dosen penulis pengumuman; dosen -> komentator sebelumnya
      const targetIds = new Set();
      if (pengumuman.id_pengajar !== req.user.id) targetIds.add(pengumuman.id_pengajar);
      for (const prev of pengumuman.komentar_pengumuman) {
        if (prev.id_pengguna !== req.user.id) targetIds.add(prev.id_pengguna);
      }

      if (targetIds.size > 0) {
        await tx.notifikasi.createMany({
          data: [...targetIds].map((uid) => ({
            id_pengguna: uid,
            jenis: jenisNotif,
            judul: judulNotif.slice(0, 100),
            pesan: pesanNotif,
          })),
        });
      }

      return k;
    });

    res.status(201).json({
      message: 'Komentar ditambahkan',
      data: komentarResponse(created, akses, req.user.id),
    });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/ruang-kelas/komentar/:id
export const hapusKomentarPengumuman = async (req, res, next) => {
  try {
    const idKomentar = parseId(req.params.id);
    if (!idKomentar) return res.status(400).json({ message: 'ID komentar tidak valid' });

    const komentar = await prisma.komentar_pengumuman.findUnique({
      where: { id_komentar: idKomentar },
      include: { pengumuman_kelas: { select: { id_kelas: true } } },
    });
    if (!komentar) return res.status(404).json({ message: 'Komentar tidak ditemukan' });

    const akses = await aksesKelas(prisma, req.user, komentar.pengumuman_kelas.id_kelas);
    if (!akses) return res.status(403).json({ message: 'Anda tidak memiliki akses ke kelas ini' });
    if (akses !== 'kelola' && komentar.id_pengguna !== req.user.id) {
      return res.status(403).json({ message: 'Anda hanya dapat menghapus komentar sendiri' });
    }

    await prisma.komentar_pengumuman.delete({ where: { id_komentar: idKomentar } });
    res.json({ message: 'Komentar dihapus' });
  } catch (err) {
    next(err);
  }
};
