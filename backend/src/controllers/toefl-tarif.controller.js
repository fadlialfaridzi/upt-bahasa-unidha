import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import {
  KETERANGAN_KUOTA_TOEFL,
  KETERANGAN_TARIF_TOEFL,
  KUNCI_KUOTA_TOEFL,
  KUNCI_TARIF_TOEFL,
  getKuotaDefaultToefl,
  getTarifToefl,
  kategoriTarifToefl,
} from '../services/tarif-toefl.service.js';

const TARIF_MIN = 1000;
const TARIF_MAKS = 100000000;
const KUOTA_MIN_BATAS = 1;
const KUOTA_MAKS_BATAS = 100;

// GET /api/toefl/tarif - tarif TOEFL & standar kuota min/maks dari parameter_sistem
export const getTarif = async (req, res) => {
  try {
    const [tarif, kuota, pengguna] = await Promise.all([
      getTarifToefl(prisma),
      getKuotaDefaultToefl(prisma),
      prisma.pengguna.findUnique({ where: { id_pengguna: req.user.id }, select: { tipe_pengguna: true } }),
    ]);
    const tipe = pengguna?.tipe_pengguna ?? null;
    res.json({
      data: {
        ...tarif,
        ...kuota,
        saya: { tipe_pengguna: tipe, nominal: tarif[kategoriTarifToefl(tipe)] },
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil parameter TOEFL', error: error.message });
  }
};

// PUT /api/toefl/tarif (super_admin) - ubah tarif & kuota default TOEFL di parameter_sistem
export const updateTarif = async (req, res) => {
  const body = req.body ?? {};
  const baruTarif = {};
  for (const [kategori, label] of [['civitas', 'Tarif civitas akademika'], ['umum', 'Tarif umum']]) {
    const nilai = Number(body[kategori]);
    if (!Number.isInteger(nilai) || nilai < TARIF_MIN || nilai > TARIF_MAKS) {
      return res.status(400).json({ message: `${label} harus bilangan bulat antara Rp1.000 dan Rp100.000.000` });
    }
    baruTarif[kategori] = nilai;
  }

  let baruKuota = null;
  if (body.kuota_min !== undefined || body.kuota_maks !== undefined) {
    const kuotaMin = Number(body.kuota_min);
    const kuotaMaks = Number(body.kuota_maks);
    if (!Number.isInteger(kuotaMin) || kuotaMin < KUOTA_MIN_BATAS || kuotaMin > KUOTA_MAKS_BATAS) {
      return res.status(400).json({ message: `Kuota minimum TOEFL harus bilangan bulat antara ${KUOTA_MIN_BATAS} dan ${KUOTA_MAKS_BATAS}` });
    }
    if (!Number.isInteger(kuotaMaks) || kuotaMaks < KUOTA_MIN_BATAS || kuotaMaks > KUOTA_MAKS_BATAS) {
      return res.status(400).json({ message: `Kuota maksimum TOEFL harus bilangan bulat antara ${KUOTA_MIN_BATAS} dan ${KUOTA_MAKS_BATAS}` });
    }
    if (kuotaMin > kuotaMaks) {
      return res.status(400).json({ message: 'Kuota minimum TOEFL tidak boleh melebihi kuota maksimum' });
    }
    baruKuota = { kuota_min: kuotaMin, kuota_maks: kuotaMaks };
  }

  try {
    const hasil = await prisma.$transaction(async (tx) => {
      const [lamaTarif, lamaKuota] = await Promise.all([getTarifToefl(tx), getKuotaDefaultToefl(tx)]);
      for (const [kategori, kunci] of Object.entries(KUNCI_TARIF_TOEFL)) {
        const nilai = String(baruTarif[kategori]);
        await tx.parameter_sistem.upsert({
          where: { kunci },
          update: { nilai },
          create: { kunci, nilai, keterangan: KETERANGAN_TARIF_TOEFL[kategori] },
        });
      }
      if (baruKuota) {
        for (const [field, kunci] of Object.entries(KUNCI_KUOTA_TOEFL)) {
          const nilai = String(baruKuota[field]);
          await tx.parameter_sistem.upsert({
            where: { kunci },
            update: { nilai },
            create: { kunci, nilai, keterangan: KETERANGAN_KUOTA_TOEFL[field] },
          });
        }
      }
      await catatAudit(tx, req, {
        aksi: 'ubah_parameter_toefl',
        entitas: 'parameter_sistem',
        idEntitas: 'parameter_toefl',
        detail: {
          lama: { ...lamaTarif, ...lamaKuota },
          baru: { ...baruTarif, ...(baruKuota ?? lamaKuota) },
        },
      });
      const [t, k] = await Promise.all([getTarifToefl(tx), getKuotaDefaultToefl(tx)]);
      return { ...t, ...k };
    });
    res.json({ message: 'Parameter tarif dan kuota TOEFL berhasil diperbarui', data: hasil });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui parameter TOEFL', error: error.message });
  }
};
