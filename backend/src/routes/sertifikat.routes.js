import { Router } from 'express';
import { validasiSertifikat } from '../controllers/sertifikat.controller.js';
import {
  listSesiSertifikatToefl,
  getDetailSesiSertifikatToefl,
  terbitkanSertifikatToefl,
  getPdfSertifikatAdmin,
} from '../controllers/sertifikat-admin.controller.js';
import { authenticate, authorizeAdmin } from '../middlewares/auth.middleware.js';

const router = Router();

// Route publik untuk validasi sertifikat UPT Bahasa UNIDHA (Issue #41, tanpa autentikasi).
router.get('/validasi', validasiSertifikat);
router.post('/validasi', validasiSertifikat);
router.get('/validasi/:kode', validasiSertifikat);

// Route Admin UPT & Super Admin untuk penerbitan & PDF sertifikat TOEFL (Issue #123).
router.get('/admin/toefl/sesi', authenticate, authorizeAdmin, listSesiSertifikatToefl);
router.get('/admin/toefl/sesi/:id', authenticate, authorizeAdmin, getDetailSesiSertifikatToefl);
router.post('/admin/toefl/sesi/:id/terbitkan', authenticate, authorizeAdmin, terbitkanSertifikatToefl);
router.get('/admin/:id/pdf', authenticate, authorizeAdmin, getPdfSertifikatAdmin);

export default router;
