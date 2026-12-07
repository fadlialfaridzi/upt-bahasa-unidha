import { Router } from 'express';
import {
  getAllJadwal, getJadwalById, daftarTes, getMyPendaftaran,
  getMyPengajuanPindahJadwalToefl, ajukanPindahJadwalToefl,
  getPengajuanPindahJadwalToeflAdmin, putusanPengajuanPindahJadwalToefl,
  getPesertaRelokasiToeflAdmin, relokasiPesertaToeflAdmin, getRiwayatRelokasiToeflAdmin,
  getTagihanToeflPeserta,
  uploadBuktiToefl, updateStatusPendaftaran,
  getBuktiToefl,
  getAllSesi, getSesiById, createSesi, updateSesi, rilisSesi, deleteSesi, getDaftarPengawasToefl,
  getKuotaToefl, updateKuotaSesi, getPendaftarSesi, getRiwayatPembayaranToefl,
  getBuktiRiwayatPembayaranToefl, rilisSesiDariKuota,
  ajukanOverrideToefl, getDaftarOverrideToefl, putusanOverrideToefl,
} from '../controllers/toefl.controller.js';
import {
  listSesiAbsensiToefl, getAbsensiSesiToefl, bukaAbsensiToefl, tutupAbsensiToefl,
  updateKehadiranManualToefl, simpanKehadiranMassalToefl, getAbsensiToeflSaya, scanAbsensiToefl,
} from '../controllers/toefl-absensi.controller.js';
import {
  listSesiNilaiToefl, getNilaiSesiToefl, simpanNilaiSesiToefl,
} from '../controllers/toefl-nilai.controller.js';
import { getMonitoringToefl } from '../controllers/toefl.monitoring.controller.js';
import { getTarif, updateTarif } from '../controllers/toefl-tarif.controller.js';
import { getDataDiri, updateDataDiri, getDataPeserta } from '../controllers/toefl-data-diri.controller.js';
import { authenticate, authorizeAdmin, authorizeSuperAdmin } from '../middlewares/auth.middleware.js';
import { authorizeRole } from '../middlewares/role.middleware.js';
import { uploadBukti } from '../middlewares/upload.middleware.js';

const router = Router();

// Public
router.get('/jadwal', getAllJadwal);
router.get('/jadwal/:id', getJadwalById);

// User - butuh login
router.get('/tarif', authenticate, getTarif);
router.get('/data-diri', authenticate, getDataDiri);
router.put('/data-diri', authenticate, updateDataDiri);
router.post('/daftar', authenticate, daftarTes);
router.get('/my-pendaftaran', authenticate, getMyPendaftaran);
router.get('/pindah-jadwal/saya', authenticate, getMyPengajuanPindahJadwalToefl);
router.post('/pendaftaran/:id/pindah-jadwal', authenticate, ajukanPindahJadwalToefl);
router.get('/pindah-jadwal/admin', authenticate, authorizeAdmin, getPengajuanPindahJadwalToeflAdmin);
router.patch('/pindah-jadwal/admin/:id/putusan', authenticate, authorizeAdmin, putusanPengajuanPindahJadwalToefl);
router.get('/sesi/:id/relokasi', authenticate, authorizeAdmin, getPesertaRelokasiToeflAdmin);
router.post('/sesi/:id/relokasi', authenticate, authorizeAdmin, relokasiPesertaToeflAdmin);
router.get('/relokasi/riwayat', authenticate, authorizeAdmin, getRiwayatRelokasiToeflAdmin);
router.get('/tagihan', authenticate, getTagihanToeflPeserta);
router.post('/pembayaran/upload', authenticate, uploadBukti.single('bukti'), uploadBuktiToefl);
router.get('/pendaftaran/:id/bukti', authenticate, getBuktiToefl);
router.get('/absensi/saya', authenticate, getAbsensiToeflSaya);
router.post('/absensi/scan', authenticate, scanAbsensiToefl);

// Super Admin only - parameter tarif & kuota TOEFL
router.put('/tarif', authenticate, authorizeSuperAdmin, updateTarif);

// Admin only
router.patch('/pendaftaran/:id/status', authenticate, authorizeAdmin, updateStatusPendaftaran);
router.get('/kuota', authenticate, authorizeAdmin, getKuotaToefl);
router.put('/sesi/:id/kuota', authenticate, authorizeAdmin, updateKuotaSesi);
router.get('/sesi/:id/pendaftar', authenticate, authorizeAdmin, getPendaftarSesi);
router.get('/pendaftaran/:id/data-peserta', authenticate, authorizeAdmin, getDataPeserta);
router.get('/pendaftaran/:id/riwayat-pembayaran', authenticate, authorizeAdmin, getRiwayatPembayaranToefl);
router.get('/pendaftaran/:id/riwayat-pembayaran/:idLog/bukti', authenticate, authorizeAdmin, getBuktiRiwayatPembayaranToefl);
router.post('/sesi/:id/rilis-kuota', authenticate, authorizeAdmin, rilisSesiDariKuota);
router.post('/override', authenticate, authorizeRole('staf_upt'), ajukanOverrideToefl);

// Super Admin only
router.get('/monitoring', authenticate, authorizeSuperAdmin, getMonitoringToefl);
router.get('/override', authenticate, authorizeSuperAdmin, getDaftarOverrideToefl);
router.patch('/override/:id/putusan', authenticate, authorizeSuperAdmin, putusanOverrideToefl);

// Admin only - kelola sesi
router.get('/pengawas', authenticate, authorizeAdmin, getDaftarPengawasToefl);
router.get('/sesi', authenticate, authorizeAdmin, getAllSesi);
router.get('/sesi/:id', authenticate, authorizeAdmin, getSesiById);
router.post('/sesi', authenticate, authorizeAdmin, createSesi);
router.put('/sesi/:id', authenticate, authorizeAdmin, updateSesi);
router.post('/sesi/:id/rilis', authenticate, authorizeAdmin, rilisSesi);
router.get('/absensi/sesi', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), listSesiAbsensiToefl);
router.get('/sesi/:id/absensi', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), getAbsensiSesiToefl);
router.put('/sesi/:id/absensi', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), simpanKehadiranMassalToefl);
router.post('/sesi/:id/absensi/buka', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), bukaAbsensiToefl);
router.post('/sesi/:id/absensi/tutup', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), tutupAbsensiToefl);
router.patch('/sesi/:id/absensi/:idPendaftaran', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), updateKehadiranManualToefl);
router.delete('/sesi/:id', authenticate, authorizeAdmin, deleteSesi);

// Admin UPT, Dosen, & Super Admin - input dan pengelolaan nilai TOEFL (Issue #122)
router.get('/nilai/sesi', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), listSesiNilaiToefl);
router.get('/sesi/:id/nilai', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), getNilaiSesiToefl);
router.put('/sesi/:id/nilai', authenticate, authorizeRole('staf_upt', 'pengajar', 'super_admin'), simpanNilaiSesiToefl);

export default router;
