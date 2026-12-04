import prisma from '../lib/prisma.js';
import { FIELD_DATA_DIRI, validasiDataDiri } from '../services/data-diri-toefl.service.js';

const selectDataDiri = {
  email: true,
  tipe_pengguna: true,
  ...Object.fromEntries(FIELD_DATA_DIRI.map((field) => [field, true])),
};

const bentukDataDiri = (pengguna) => ({
  ...pengguna,
  tanggal_lahir: pengguna.tanggal_lahir?.toISOString().slice(0, 10) ?? null,
});

// GET /api/toefl/data-diri - data diri milik pengguna yang login
export const getDataDiri = async (req, res) => {
  try {
    const pengguna = await prisma.pengguna.findUnique({ where: { id_pengguna: req.user.id }, select: selectDataDiri });
    if (!pengguna) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });
    res.json({ data: bentukDataDiri(pengguna) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data diri', error: error.message });
  }
};

// PUT /api/toefl/data-diri
export const updateDataDiri = async (req, res) => {
  try {
    const akun = await prisma.pengguna.findUnique({ where: { id_pengguna: req.user.id }, select: { tipe_pengguna: true } });
    if (!akun) return res.status(404).json({ message: 'Pengguna tidak ditemukan' });
    const { data, errors } = validasiDataDiri(req.body ?? {}, akun.tipe_pengguna);
    if (Object.keys(errors).length) {
      return res.status(400).json({ message: Object.values(errors)[0], errors });
    }
    const pengguna = await prisma.pengguna.update({ where: { id_pengguna: req.user.id }, data, select: selectDataDiri });
    res.json({ message: 'Data diri disimpan', data: bentukDataDiri(pengguna) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal menyimpan data diri', error: error.message });
  }
};
