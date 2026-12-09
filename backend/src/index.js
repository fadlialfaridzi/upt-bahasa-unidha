import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

import authRoutes from './routes/auth.routes.js';
import toeflRoutes from './routes/toefl.routes.js';
import pelatihanRoutes from './routes/pelatihan.routes.js';
import terjemahanRoutes from './routes/terjemahan.routes.js';
import adminUserRoutes from './routes/admin.user.routes.js';
import kelasRoutes from './routes/kelas.routes.js';
import pengajarRoutes from './routes/pengajar.routes.js';
import kegiatanRoutes from './routes/kegiatan.routes.js';
import { dosenRoutes, adminPelatihanRoutes } from './routes/dashboard.routes.js';
import pembayaranRoutes from './routes/pembayaran.routes.js';
import notifikasiRoutes from './routes/notifikasi.routes.js';
import presensiRoutes from './routes/presensi.routes.js';
import materiRoutes from './routes/materi.routes.js';
import ruangKelasRoutes from './routes/ruang-kelas.routes.js';
import tagihanRoutes from './routes/tagihan.routes.js';
import sertifikatRoutes from './routes/sertifikat.routes.js';
import chatbotRoutes from './routes/chatbot.routes.js';
import { tandaiSesiToeflSelesai } from './services/toefl-session-status.service.js';
import { kirimPengingatTerjemahan } from './services/pengingat-terjemahan.service.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middlewares
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
  next();
});
app.set('trust proxy', 'uniquelocal');
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files for uploads (support /uploads maupun /api/uploads).
// Materi baru (uploads/materi) hanya bisa diunduh lewat /api/materi/:id/unduh yang dicek aksesnya.
const tolakMateriPublik = (req, res) => res.status(404).json({ message: 'Route tidak ditemukan' });
app.use('/uploads/materi', tolakMateriPublik);
app.use('/api/uploads/materi', tolakMateriPublik);
app.use('/uploads', express.static('uploads'));
app.use('/api/uploads', express.static('uploads'));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/toefl', toeflRoutes);
app.use('/api/pelatihan', pelatihanRoutes);
app.use('/api/terjemahan', terjemahanRoutes);
app.use('/api/admin', adminUserRoutes);
app.use('/api/kelas', kelasRoutes);
app.use('/api/pengajar', pengajarRoutes);
app.use('/api/kegiatan-dosen', kegiatanRoutes);
app.use('/api/dosen', dosenRoutes);
app.use('/api/admin-pelatihan', adminPelatihanRoutes);
app.use('/api/pembayaran', pembayaranRoutes);
app.use('/api/notifikasi', notifikasiRoutes);
app.use('/api/presensi', presensiRoutes);
app.use('/api/materi', materiRoutes);
app.use('/api/ruang-kelas', ruangKelasRoutes);
app.use('/api/tagihan', tagihanRoutes);
app.use('/api/sertifikat', sertifikatRoutes);
app.use('/api/chatbot', chatbotRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'UPT Bahasa API is running' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route tidak ditemukan' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Terjadi kesalahan pada server' });
});

app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
  const perbaruiStatusSesiToefl = async () => {
    try {
      const { count } = await tandaiSesiToeflSelesai();
      if (count > 0) console.log(`[TOEFL] ${count} sesi ditandai selesai setelah hari ujian berlalu`);
    } catch (error) {
      console.error('[TOEFL] Gagal memperbarui status sesi yang telah lewat:', error);
    }
  };
  void perbaruiStatusSesiToefl();
  const intervalStatusSesiToefl = setInterval(perbaruiStatusSesiToefl, 15 * 60 * 1000);
  intervalStatusSesiToefl.unref();

  const periksaTenggatTerjemahan = async () => {
    try {
      const jumlah = await kirimPengingatTerjemahan();
      if (jumlah > 0) console.log(`[Terjemahan] ${jumlah} pengingat tenggat dikirim ke dosen`);
    } catch (error) {
      console.error('[Terjemahan] Gagal mengirim pengingat tenggat:', error);
    }
  };
  void periksaTenggatTerjemahan();
  const intervalTenggatTerjemahan = setInterval(periksaTenggatTerjemahan, 15 * 60 * 1000);
  intervalTenggatTerjemahan.unref();
});
