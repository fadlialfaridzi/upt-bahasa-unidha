import { Router } from 'express';
import {
  getPresensiPertemuan, unduhRekapPresensiPdf, unduhRekapKelasPdf, bukaPresensi, tutupPresensi, simpanPresensiManual, scanPresensiTerpadu,
} from '../controllers/presensi.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorizeRole } from '../middlewares/role.middleware.js';

// Pencatatan presensi oleh dosen pengampu (QR per pertemuan + manual).
// Admin UPT & Super Admin dapat memantau & mengunduh rekap (read-only).
const router = Router();
router.use(authenticate);

router.post('/scan', scanPresensiTerpadu);
router.get('/kelas/:idKelas/rekap-pdf', authorizeRole('pengajar', 'staf_upt', 'super_admin'), unduhRekapKelasPdf);
router.get('/pertemuan/:id', authorizeRole('pengajar', 'staf_upt', 'super_admin'), getPresensiPertemuan);
router.get('/pertemuan/:id/rekap-pdf', authorizeRole('pengajar', 'staf_upt', 'super_admin'), unduhRekapPresensiPdf);
router.put('/pertemuan/:id', authorizeRole('pengajar'), simpanPresensiManual);
router.post('/pertemuan/:id/buka', authorizeRole('pengajar'), bukaPresensi);
router.post('/pertemuan/:id/tutup', authorizeRole('pengajar'), tutupPresensi);

export default router;
