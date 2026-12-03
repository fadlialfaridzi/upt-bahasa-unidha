import { Router } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate } from '../middlewares/auth.middleware.js';

const router = Router();

router.use(authenticate);

const fmtRp = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
const fmtTgl = (d) => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });

async function sinkronNotifikasiAngsuran(idPengguna) {
  const sekarang = new Date();
  const batasPengingat = new Date(sekarang.getTime() + 7 * 86400000);

  const cicilanJatuhTempo = await prisma.cicilan.findMany({
    where: {
      status: 'menunggu_pembayaran',
      jatuh_tempo: { lte: batasPengingat },
      skema_angsuran: {
        status: 'disetujui',
        tagihan: {
          status: { notIn: ['lunas', 'dibatalkan', 'kedaluwarsa'] },
          pendaftaran_pelatihan: { id_pengguna: idPengguna },
        },
      },
    },
    include: {
      skema_angsuran: {
        select: {
          jumlah_cicilan: true,
          tagihan: {
            select: {
              kode_tagihan: true,
              pendaftaran_pelatihan: {
                select: { kelas_pelatihan: { select: { nama_kelas: true } } },
              },
            },
          },
        },
      },
    },
  });

  if (cicilanJatuhTempo.length === 0) return;

  const jenisList = cicilanJatuhTempo.map((c) => `angsuran:${c.id_cicilan}`);
  const sudahAda = await prisma.notifikasi.findMany({
    where: { id_pengguna: idPengguna, jenis: { in: jenisList } },
    select: { jenis: true },
  });
  const adaSet = new Set(sudahAda.map((n) => n.jenis));

  const hariIni = new Date(sekarang.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
  const baru = cicilanJatuhTempo
    .filter((c) => !adaSet.has(`angsuran:${c.id_cicilan}`))
    .map((c) => {
      const tglTempo = new Date(new Date(c.jatuh_tempo).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }));
      const terlambat = tglTempo < hariIni;
      const namaKelas = c.skema_angsuran.tagihan.pendaftaran_pelatihan?.kelas_pelatihan?.nama_kelas || 'Pelatihan';
      const kode = c.kode_tagihan_termin || c.skema_angsuran.tagihan.kode_tagihan;
      const judul = terlambat ? 'Angsuran melewati jatuh tempo' : 'Pengingat jatuh tempo angsuran';
      const pesan = terlambat
        ? `Cicilan ke-${c.cicilan_ke}/${c.skema_angsuran.jumlah_cicilan} ${namaKelas} (${kode}) sebesar ${fmtRp(c.nominal)} melewati jatuh tempo ${fmtTgl(c.jatuh_tempo)}.`
        : `Cicilan ke-${c.cicilan_ke}/${c.skema_angsuran.jumlah_cicilan} ${namaKelas} (${kode}) sebesar ${fmtRp(c.nominal)} jatuh tempo ${fmtTgl(c.jatuh_tempo)}.`;

      return {
        id_pengguna: idPengguna,
        jenis: `angsuran:${c.id_cicilan}`,
        judul,
        pesan: pesan.slice(0, 255),
      };
    });

  if (baru.length > 0) {
    await prisma.notifikasi.createMany({ data: baru });
  }
}

router.get('/', async (req, res) => {
  try {
    await sinkronNotifikasiAngsuran(req.user.id);
    const data = await prisma.notifikasi.findMany({
      where: { id_pengguna: req.user.id },
      orderBy: { waktu: 'desc' },
      take: 30,
    });
    res.json({ data });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil notifikasi', error: error.message });
  }
});

router.patch('/:id/baca', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'ID notifikasi tidak valid' });
    const data = await prisma.notifikasi.updateMany({
      where: { id_notifikasi: id, id_pengguna: req.user.id },
      data: { sudah_dibaca: true },
    });
    if (!data.count) return res.status(404).json({ message: 'Notifikasi tidak ditemukan' });
    res.json({ message: 'Notifikasi ditandai telah dibaca' });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui notifikasi', error: error.message });
  }
});

router.patch('/baca-semua', async (req, res) => {
  try {
    await prisma.notifikasi.updateMany({
      where: { id_pengguna: req.user.id, sudah_dibaca: false },
      data: { sudah_dibaca: true },
    });
    res.json({ message: 'Semua notifikasi ditandai telah dibaca' });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui notifikasi', error: error.message });
  }
});

export default router;
