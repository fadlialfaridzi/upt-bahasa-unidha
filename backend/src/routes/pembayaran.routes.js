import { Router } from 'express';
import { getDaftarPembayaran, getLaporanKeuangan, unduhRekapPembayaranPdf, getBuktiPembayaran, verifikasiPembayaran } from '../controllers/pembayaran.controller.js';
import { authenticate, authorizeAdmin } from '../middlewares/auth.middleware.js';

// Validasi pembayaran (#67) - Admin UPT & Super Admin
const router = Router();
router.use(authenticate, authorizeAdmin);

router.get('/', getDaftarPembayaran);
router.get('/laporan-keuangan', getLaporanKeuangan);
router.get('/pdf', unduhRekapPembayaranPdf);
router.get('/:id/bukti', getBuktiPembayaran);
router.post('/:id/verifikasi', verifikasiPembayaran);

export default router;
