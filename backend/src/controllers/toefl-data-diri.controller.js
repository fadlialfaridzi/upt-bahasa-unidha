import prisma from '../lib/prisma.js';
import { FIELD_DATA_DIRI, validasiDataDiri } from '../services/data-diri-toefl.service.js';
import { catatAudit } from '../utils/audit.js';

const selectDataDiri = {
  email: true,
  tipe_pengguna: true,
  foto_profil: true,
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

// GET /api/toefl/pendaftaran/:id/data-peserta (admin) - data diri peserta untuk verifikasi identitas.
// Dipisah dari daftar pendaftar agar NIK hanya dikirim saat detail seorang peserta dibuka.
export const getDataPeserta = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: 'Pendaftaran TOEFL tidak valid' });
    const pendaftaran = await prisma.pendaftaran_toefl.findUnique({
      where: { id_pendaftaran: id },
      select: { pengguna: { select: selectDataDiri } },
    });
    if (!pendaftaran) return res.status(404).json({ message: 'Pendaftaran TOEFL tidak ditemukan' });
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ data: bentukDataDiri(pendaftaran.pengguna) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data peserta', error: error.message });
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
    const pengguna = await prisma.$transaction(async (tx) => {
      const updated = await tx.pengguna.update({
        where: { id_pengguna: req.user.id },
        data,
        select: selectDataDiri,
      });
      await catatAudit(tx, req, {
        aksi: 'ubah_data_diri_toefl',
        entitas: 'pengguna',
        idEntitas: req.user.id,
        detail: { field_diubah: Object.keys(data) },
      });
      return updated;
    });
    res.json({ message: 'Data diri disimpan', data: bentukDataDiri(pengguna) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal menyimpan data diri', error: error.message });
  }
};
