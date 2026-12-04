import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import {
  KETERANGAN_TARIF_TOEFL, KUNCI_TARIF_TOEFL, getTarifToefl, kategoriTarifToefl,
} from '../services/tarif-toefl.service.js';

const TARIF_MIN = 1000;
const TARIF_MAKS = 100000000;

// GET /api/toefl/tarif - daftar tarif beserta tarif yang berlaku untuk pengguna yang login
export const getTarif = async (req, res) => {
  try {
    const [tarif, pengguna] = await Promise.all([
      getTarifToefl(prisma),
      prisma.pengguna.findUnique({ where: { id_pengguna: req.user.id }, select: { tipe_pengguna: true } }),
    ]);
    const tipe = pengguna?.tipe_pengguna ?? null;
    res.json({
      data: {
        ...tarif,
        saya: { tipe_pengguna: tipe, nominal: tarif[kategoriTarifToefl(tipe)] },
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil tarif TOEFL', error: error.message });
  }
};

// PUT /api/toefl/tarif (admin) - hanya berlaku untuk pendaftaran setelah perubahan
export const updateTarif = async (req, res) => {
  const body = req.body ?? {};
  const baru = {};
  for (const [kategori, label] of [['civitas', 'Tarif civitas akademika'], ['umum', 'Tarif umum']]) {
    const nilai = Number(body[kategori]);
    if (!Number.isInteger(nilai) || nilai < TARIF_MIN || nilai > TARIF_MAKS) {
      return res.status(400).json({ message: `${label} harus bilangan bulat antara Rp1.000 dan Rp100.000.000` });
    }
    baru[kategori] = nilai;
  }

  try {
    const tarif = await prisma.$transaction(async (tx) => {
      const lama = await getTarifToefl(tx);
      for (const [kategori, kunci] of Object.entries(KUNCI_TARIF_TOEFL)) {
        const nilai = String(baru[kategori]);
        await tx.parameter_sistem.upsert({
          where: { kunci },
          update: { nilai },
          create: { kunci, nilai, keterangan: KETERANGAN_TARIF_TOEFL[kategori] },
        });
      }
      await catatAudit(tx, req, {
        aksi: 'ubah_tarif_toefl',
        entitas: 'parameter_sistem',
        idEntitas: 'tarif_toefl',
        detail: { lama, baru },
      });
      return getTarifToefl(tx);
    });
    res.json({ message: 'Tarif TOEFL diperbarui dan berlaku untuk pendaftaran berikutnya', data: tarif });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui tarif TOEFL', error: error.message });
  }
};
