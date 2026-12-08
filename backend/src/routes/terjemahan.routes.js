import { Router } from 'express';
import {
  ajukanTerjemahan,
  alokasiPenerjemah,
  getAdminPesananTerjemahan,
  getDaftarPenerjemahAdmin,
  getDaftarTarifTerjemahan,
  terbitkanTagihanTerjemahan,
  tolakDokumenPesananTerjemahan,
  unduhDokumenAsliAdmin,
  uploadBuktiTerjemahan,
} from '../controllers/terjemahan.controller.js';
import { authenticate, authorizeAdmin, authorizeSuperAdmin } from '../middlewares/auth.middleware.js';
import { authorizeRole } from '../middlewares/role.middleware.js';
import { upload, uploadBukti, uploadHasilTerjemahan } from '../middlewares/upload.middleware.js';
import {
  getDokumenAsliJobOrder,
  getHasilJobOrder,
  getJobOrderSaya,
  uploadHasilJobOrder,
  ubahStatusJobOrder,
} from '../controllers/job-order.controller.js';
import {
  ajukanRevisiTerjemahan,
  batalkanPesananTerjemahan,
  getPesananTerjemahanSaya,
  konfirmasiSelesaiTerjemahan,
  unduhHasilPesananSaya,
} from '../controllers/pesanan-terjemahan.controller.js';
import {
  getHasilTerjemahanUntukAdmin,
  unduhHasilTerjemahanUntukAdmin,
} from '../controllers/admin-hasil-terjemahan.controller.js';
import { getMonitoringTerjemahan } from '../controllers/terjemahan.monitoring.controller.js';

const router = Router();

// Tarif aktif untuk dropdown & estimator
router.get('/tarif', authenticate, getDaftarTarifTerjemahan);

// Peserta: pengajuan, pelacakan, unggah bukti bayar, unduh hasil, & revisi
router.post('/ajukan', authenticate, authorizeRole('peserta'), upload.single('dokumen'), ajukanTerjemahan);
router.get('/my-orders', authenticate, authorizeRole('peserta'), getPesananTerjemahanSaya);
router.post('/my-orders/:id/cancel', authenticate, authorizeRole('peserta'), batalkanPesananTerjemahan);
router.post('/my-orders/:id/pembayaran', authenticate, authorizeRole('peserta'), uploadBukti.single('bukti'), uploadBuktiTerjemahan);
router.get('/my-orders/:id/hasil', authenticate, authorizeRole('peserta'), unduhHasilPesananSaya);
router.post('/my-orders/:id/revisi', authenticate, authorizeRole('peserta'), ajukanRevisiTerjemahan);
router.post('/my-orders/:id/konfirmasi-selesai', authenticate, authorizeRole('peserta'), konfirmasiSelesaiTerjemahan);

// Admin / Staf UPT: manajemen pesanan, tagihan, alokasi penerjemah, & unduh hasil
router.get('/admin/pesanan', authenticate, authorizeAdmin, getAdminPesananTerjemahan);
router.post('/admin/pesanan/:id/tolak', authenticate, authorizeAdmin, tolakDokumenPesananTerjemahan);
router.get('/admin/pesanan/:id/dokumen', authenticate, authorizeAdmin, unduhDokumenAsliAdmin);
router.post('/admin/pesanan/:id/tagihan', authenticate, authorizeAdmin, terbitkanTagihanTerjemahan);
router.post('/admin/pesanan/:id/alokasi', authenticate, authorizeAdmin, alokasiPenerjemah);
router.get('/admin/penerjemah', authenticate, authorizeAdmin, getDaftarPenerjemahAdmin);
router.get('/admin/orders', authenticate, authorizeAdmin, getHasilTerjemahanUntukAdmin);
router.get('/admin/orders/:id/hasil', authenticate, authorizeAdmin, unduhHasilTerjemahanUntukAdmin);

// Job order dikelola oleh Dosen (role pengajar) yang ditugaskan.
router.get('/job-orders', authenticate, authorizeRole('pengajar'), getJobOrderSaya);
router.get('/job-orders/:id/dokumen-asli', authenticate, authorizeRole('pengajar'), getDokumenAsliJobOrder);
router.get('/job-orders/:id/hasil', authenticate, authorizeRole('pengajar'), getHasilJobOrder);
router.post('/job-orders/:id/hasil', authenticate, authorizeRole('pengajar'), uploadHasilTerjemahan, uploadHasilJobOrder);
router.patch('/job-orders/:id/status', authenticate, authorizeRole('pengajar'), ubahStatusJobOrder);

// Super Admin only - monitoring penerjemahan read-only (Issue #76).
router.get('/monitoring', authenticate, authorizeSuperAdmin, getMonitoringTerjemahan);

export default router;
