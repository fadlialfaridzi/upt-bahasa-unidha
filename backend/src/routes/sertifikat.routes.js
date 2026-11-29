import { Router } from 'express';
import {
  getDetailSertifikatSaya,
  getPdfSertifikatSaya,
  getSertifikatSaya,
  validasiSertifikat,
} from '../controllers/sertifikat.controller.js';
import {
  listSesiSertifikatToefl,
  getDetailSesiSertifikatToefl,
  terbitkanSertifikatToefl,
  getPdfSertifikatAdmin,
} from '../controllers/sertifikat-admin.controller.js';
import { authenticate, authorizeAdmin } from '../middlewares/auth.middleware.js';
import { authorizeRole } from '../middlewares/role.middleware.js';

const router = Router();

// Route publik untuk validasi sertifikat UPT Bahasa UNIDHA (Issue #41, tanpa autentikasi).
router.get('/validasi', validasiSertifikat);
router.post('/validasi', validasiSertifikat);
router.get('/validasi/:kode', validasiSertifikat);

// Route khusus peserta terautentikasi untuk daftar, detail, & PDF resmi sertifikat miliknya (Issue #37).
router.get('/saya', authenticate, authorizeRole('peserta'), getSertifikatSaya);
router.get('/saya/:id', authenticate, authorizeRole('peserta'), getDetailSertifikatSaya);
router.get('/saya/:id/pdf', authenticate, authorizeRole('peserta'), getPdfSertifikatSaya);

// Route Admin UPT & Super Admin untuk penerbitan & PDF sertifikat TOEFL (Issue #123).
router.get('/admin/toefl/sesi', authenticate, authorizeAdmin, listSesiSertifikatToefl);
router.get('/admin/toefl/sesi/:id', authenticate, authorizeAdmin, getDetailSesiSertifikatToefl);
router.post('/admin/toefl/sesi/:id/terbitkan', authenticate, authorizeAdmin, terbitkanSertifikatToefl);
router.get('/admin/:id/pdf', authenticate, authorizeAdmin, getPdfSertifikatAdmin);

export default router;
