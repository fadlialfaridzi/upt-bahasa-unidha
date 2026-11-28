import { Router } from 'express';
import {
  getDetailSertifikatSaya,
  getSertifikatSaya,
  validasiSertifikat,
} from '../controllers/sertifikat.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorizeRole } from '../middlewares/role.middleware.js';

const router = Router();

// Route publik untuk validasi sertifikat UPT Bahasa UNIDHA (Issue #41, tanpa autentikasi).
router.get('/validasi', validasiSertifikat);
router.post('/validasi', validasiSertifikat);
router.get('/validasi/:kode', validasiSertifikat);

// Route khusus peserta terautentikasi untuk daftar & cetak sertifikat miliknya (Issue #37).
router.get('/saya', authenticate, authorizeRole('peserta'), getSertifikatSaya);
router.get('/saya/:id', authenticate, authorizeRole('peserta'), getDetailSertifikatSaya);

export default router;
