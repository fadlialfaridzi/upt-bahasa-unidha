import { Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import Layout from './components/layout/Layout.jsx';
import DashboardLayout from './components/layout/DashboardLayout.jsx';
import StandaloneLayout from './components/layout/StandaloneLayout.jsx';
import PrivateRoute from './components/common/PrivateRoute.jsx';
import RoleRoute, { DashboardRedirect } from './components/common/RoleRoute.jsx';

import HomePage from './pages/HomePage.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';
import VerifyOtpPage from './pages/auth/VerifyOtpPage.jsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx';
import ToeflJadwalPage from './pages/toefl/ToeflJadwalPage.jsx';
import PelatihanPage from './pages/pelatihan/PelatihanPage.jsx';
import TerjemahanPage from './pages/terjemahan/TerjemahanPage.jsx';
import ValidasiSertifikatPage from './pages/sertifikat/ValidasiSertifikatPage.jsx';
import SuperAdminDashboard from './pages/dashboard/SuperAdminDashboard.jsx';
import SuperAdminUsersPage from './pages/dashboard/SuperAdminUsersPage.jsx';
import SuperAdminOverrideToeflPage from './pages/dashboard/SuperAdminOverrideToeflPage.jsx';
import SuperAdminAuditLogPage from './pages/dashboard/SuperAdminAuditLogPage.jsx';
import SuperAdminParameterPage from './pages/dashboard/SuperAdminParameterPage.jsx';
import SuperAdminMonitoringToeflPage from './pages/dashboard/SuperAdminMonitoringToeflPage.jsx';
import SuperAdminMonitoringTerjemahanPage from './pages/dashboard/SuperAdminMonitoringTerjemahanPage.jsx';
import SuperAdminMonitoringPelatihanPage from './pages/dashboard/SuperAdminMonitoringPelatihanPage.jsx';
import SuperAdminLaporanKeuanganPage from './pages/dashboard/SuperAdminLaporanKeuanganPage.jsx';
import AdminDashboard from './pages/dashboard/AdminDashboard.jsx';
import AdminAnalitikPage from './pages/dashboard/admin/AdminAnalitikPage.jsx';
import DosenDashboard from './pages/dashboard/DosenDashboard.jsx';
import MahasiswaDashboard from './pages/dashboard/MahasiswaDashboard.jsx';
import MahasiswaPelatihanPage from './pages/dashboard/mahasiswa/MahasiswaPelatihanPage.jsx';
import MahasiswaPresensiTerpaduPage from './pages/dashboard/mahasiswa/MahasiswaPresensiTerpaduPage.jsx';
import MahasiswaTerjemahanPage from './pages/dashboard/mahasiswa/MahasiswaTerjemahanPage.jsx';
import TagihanToeflPage from './pages/dashboard/mahasiswa/TagihanToeflPage.jsx';
import MahasiswaRiwayatToeflPage from './pages/dashboard/mahasiswa/MahasiswaRiwayatToeflPage.jsx';
import MahasiswaPindahJadwalToeflPage from './pages/dashboard/mahasiswa/MahasiswaPindahJadwalToeflPage.jsx';
import MahasiswaSertifikatPage from './pages/dashboard/mahasiswa/MahasiswaSertifikatPage.jsx';
import InfoAkunPage from './pages/dashboard/mahasiswa/InfoAkunPage.jsx';
import InfoAkunStaffPage from './pages/dashboard/shared/InfoAkunStaffPage.jsx';
import TagihanSayaPage from './pages/dashboard/mahasiswa/TagihanSayaPage.jsx';
import MahasiswaKelasSayaPage from './pages/dashboard/mahasiswa/MahasiswaKelasSayaPage.jsx';
import ToeflDaftarPage from './pages/toefl/ToeflDaftarPage.jsx';
import KelasAdminPage from './pages/dashboard/admin/KelasAdminPage.jsx';
import KuesionerAdminPage from './pages/dashboard/admin/KuesionerAdminPage.jsx';
import DetailKuesionerAdminPage from './pages/dashboard/admin/DetailKuesionerAdminPage.jsx';
import JadwalKelasPage from './pages/dashboard/admin/JadwalKelasPage.jsx';
import ToeflSesiPage from './pages/dashboard/admin/ToeflSesiPage.jsx';
import ToeflSesiFormPage from './pages/dashboard/admin/ToeflSesiFormPage.jsx';
import ToeflAbsensiQrPage from './pages/dashboard/admin/ToeflAbsensiQrPage.jsx';
import DosenAbsensiToeflListPage from './pages/dashboard/dosen/DosenAbsensiToeflListPage.jsx';
import ToeflNilaiListPage from './pages/dashboard/toefl/ToeflNilaiListPage.jsx';
import ToeflNilaiSesiPage from './pages/dashboard/toefl/ToeflNilaiSesiPage.jsx';
import AdminSertifikatListPage from './pages/dashboard/admin/AdminSertifikatListPage.jsx';
import AdminSertifikatSesiPage from './pages/dashboard/admin/AdminSertifikatSesiPage.jsx';
import VerifikasiPembayaranPage from './pages/dashboard/admin/VerifikasiPembayaranPage.jsx';
import AdminHasilTerjemahanPage from './pages/dashboard/admin/AdminHasilTerjemahanPage.jsx';
import ManajemenTerjemahanPage from './pages/dashboard/admin/ManajemenTerjemahanPage.jsx';
import ManajemenPendaftarToeflPage from './pages/dashboard/admin/ManajemenPendaftarToeflPage.jsx';
import AdminPindahJadwalToeflPage from './pages/dashboard/admin/AdminPindahJadwalToeflPage.jsx';
import KegiatanDosenPage from './pages/dashboard/dosen/KegiatanDosenPage.jsx';
import KelasSayaPage from './pages/dashboard/dosen/KelasSayaPage.jsx';
import KuesionerDosenPage from './pages/dashboard/dosen/KuesionerDosenPage.jsx';
import JobOrderTerjemahanPage from './pages/dashboard/dosen/JobOrderTerjemahanPage.jsx';
import PresensiPertemuanPage from './pages/dashboard/dosen/PresensiPertemuanPage.jsx';
import RuangKelasPage from './pages/dashboard/kelas/RuangKelasPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';

function RedirectPresensiTerpadu({ defaultTab }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (!params.get('token') && defaultTab === 'toefl' && !params.get('tab')) {
    params.set('tab', 'toefl');
  }
  const qs = params.toString();
  return <Navigate to={`/dashboard/mahasiswa/presensi${qs ? `?${qs}` : ''}`} replace />;
}

function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* Halaman auth berdiri sendiri (tanpa navbar publik) */}
        <Route element={<StandaloneLayout />}>
          <Route path="/login"           element={<LoginPage />} />
          <Route path="/register"        element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/verify-otp"      element={<VerifyOtpPage />} />
          <Route path="/reset-password"  element={<ResetPasswordPage />} />
        </Route>

        {/* Dashboard per role - butuh login */}
        <Route element={<PrivateRoute />}>
          <Route path="/dashboard" element={<DashboardLayout />}>
            <Route index element={<DashboardRedirect />} />
            <Route path="super-admin" element={<RoleRoute dashboard="superadmin"><SuperAdminDashboard /></RoleRoute>} />
            <Route path="super-admin/users" element={<RoleRoute dashboard="superadmin"><SuperAdminUsersPage /></RoleRoute>} />
            <Route path="super-admin/override-toefl" element={<RoleRoute dashboard="superadmin"><SuperAdminOverrideToeflPage /></RoleRoute>} />
            <Route path="super-admin/monitoring-toefl" element={<RoleRoute dashboard="superadmin"><SuperAdminMonitoringToeflPage /></RoleRoute>} />
            <Route path="super-admin/monitoring-terjemahan" element={<RoleRoute dashboard="superadmin"><SuperAdminMonitoringTerjemahanPage /></RoleRoute>} />
            <Route path="super-admin/monitoring-pelatihan" element={<RoleRoute dashboard="superadmin"><SuperAdminMonitoringPelatihanPage /></RoleRoute>} />
            <Route path="super-admin/laporan-keuangan" element={<RoleRoute dashboard="superadmin"><SuperAdminLaporanKeuanganPage /></RoleRoute>} />
            <Route path="super-admin/audit-log" element={<RoleRoute dashboard="superadmin"><SuperAdminAuditLogPage /></RoleRoute>} />
            <Route path="super-admin/parameter" element={<RoleRoute dashboard="superadmin"><SuperAdminParameterPage /></RoleRoute>} />
            <Route path="super-admin/akun" element={<RoleRoute dashboard="superadmin"><InfoAkunStaffPage /></RoleRoute>} />
            <Route path="admin"       element={<RoleRoute dashboard="admin"><AdminDashboard /></RoleRoute>} />
            <Route path="admin/analitik" element={<RoleRoute dashboard="admin"><AdminAnalitikPage /></RoleRoute>} />
            <Route path="admin/kelas" element={<RoleRoute dashboard="admin"><KelasAdminPage /></RoleRoute>} />
            <Route path="admin/kuesioner" element={<RoleRoute dashboard="admin"><KuesionerAdminPage /></RoleRoute>} />
            <Route path="admin/kuesioner/pengajar/:idPengajar" element={<RoleRoute dashboard="admin"><DetailKuesionerAdminPage mode="pengajar" /></RoleRoute>} />
            <Route path="admin/kuesioner/kelas/:idKelas" element={<RoleRoute dashboard="admin"><DetailKuesionerAdminPage mode="kelas" /></RoleRoute>} />
            <Route path="admin/kelas/:id/jadwal" element={<RoleRoute dashboard="admin"><JadwalKelasPage /></RoleRoute>} />
            <Route path="admin/kelas/:idKelas/ruang" element={<RoleRoute dashboard="admin"><RuangKelasPage /></RoleRoute>} />
            <Route path="admin/kelas/:idKelas/presensi/:idPertemuan" element={<RoleRoute dashboard="admin"><PresensiPertemuanPage /></RoleRoute>} />
            <Route path="admin/toefl/pendaftar" element={<RoleRoute dashboard="admin"><ManajemenPendaftarToeflPage /></RoleRoute>} />
            <Route path="admin/toefl/pendaftar/:sesiId" element={<RoleRoute dashboard="admin"><ManajemenPendaftarToeflPage /></RoleRoute>} />
            <Route path="admin/toefl/pindah-jadwal" element={<RoleRoute dashboard="admin"><AdminPindahJadwalToeflPage /></RoleRoute>} />
            <Route path="admin/toefl/kuota" element={<Navigate replace to="/dashboard/admin/toefl/pendaftar" />} />
            <Route path="admin/toefl/pembayaran" element={<Navigate replace to="/dashboard/admin/pembayaran?jenis_layanan=toefl" />} />
            <Route path="admin/toefl/sesi" element={<RoleRoute dashboard="admin"><ToeflSesiPage /></RoleRoute>} />
            <Route path="admin/toefl/sesi/tambah" element={<RoleRoute dashboard="admin"><ToeflSesiFormPage /></RoleRoute>} />
            <Route path="admin/toefl/sesi/:id/edit" element={<RoleRoute dashboard="admin"><ToeflSesiFormPage /></RoleRoute>} />
            <Route path="admin/toefl/sesi/:id/absensi" element={<RoleRoute dashboard="admin"><ToeflAbsensiQrPage /></RoleRoute>} />
            <Route path="admin/toefl/nilai" element={<RoleRoute dashboard="admin"><ToeflNilaiListPage /></RoleRoute>} />
            <Route path="admin/toefl/sesi/:id/nilai" element={<RoleRoute dashboard="admin"><ToeflNilaiSesiPage /></RoleRoute>} />
            <Route path="admin/sertifikat" element={<RoleRoute dashboard="admin"><AdminSertifikatListPage /></RoleRoute>} />
            <Route path="admin/sertifikat/toefl/:id" element={<RoleRoute dashboard="admin"><AdminSertifikatSesiPage /></RoleRoute>} />
            <Route path="admin/pembayaran" element={<RoleRoute dashboard="admin"><VerifikasiPembayaranPage /></RoleRoute>} />
            <Route path="admin/terjemahan/hasil" element={<RoleRoute dashboard="admin"><AdminHasilTerjemahanPage /></RoleRoute>} />
            <Route path="admin/terjemahan" element={<RoleRoute dashboard="admin"><ManajemenTerjemahanPage /></RoleRoute>} />
            <Route path="admin/akun" element={<RoleRoute dashboard="admin"><InfoAkunStaffPage /></RoleRoute>} />
            <Route path="dosen"       element={<RoleRoute dashboard="dosen"><DosenDashboard /></RoleRoute>} />
            <Route path="dosen/jadwal" element={<RoleRoute dashboard="dosen"><KegiatanDosenPage /></RoleRoute>} />
            <Route path="dosen/kelas" element={<RoleRoute dashboard="dosen"><KelasSayaPage /></RoleRoute>} />
            <Route path="dosen/kuesioner" element={<RoleRoute dashboard="dosen"><KuesionerDosenPage /></RoleRoute>} />
            <Route path="dosen/kuesioner/:idKelas" element={<RoleRoute dashboard="dosen"><KuesionerDosenPage /></RoleRoute>} />
            <Route path="dosen/toefl/absensi" element={<RoleRoute dashboard="dosen"><DosenAbsensiToeflListPage /></RoleRoute>} />
            <Route path="dosen/toefl/sesi/:id/absensi" element={<RoleRoute dashboard="dosen"><ToeflAbsensiQrPage /></RoleRoute>} />
            <Route path="dosen/toefl/nilai" element={<RoleRoute dashboard="dosen"><ToeflNilaiListPage /></RoleRoute>} />
            <Route path="dosen/toefl/sesi/:id/nilai" element={<RoleRoute dashboard="dosen"><ToeflNilaiSesiPage /></RoleRoute>} />
            <Route path="dosen/penerjemahan" element={<RoleRoute dashboard="dosen"><JobOrderTerjemahanPage /></RoleRoute>} />
            <Route path="dosen/kelas/:idKelas/presensi/:idPertemuan" element={<RoleRoute dashboard="dosen"><PresensiPertemuanPage /></RoleRoute>} />
            <Route path="dosen/kelas/:idKelas" element={<RoleRoute dashboard="dosen"><RuangKelasPage /></RoleRoute>} />
            <Route path="dosen/kelas/:idKelas/materi" element={<RoleRoute dashboard="dosen"><RuangKelasPage tabAwal="materi" /></RoleRoute>} />
            <Route path="dosen/kelas/:idKelas/nilai" element={<RoleRoute dashboard="dosen"><RuangKelasPage tabAwal="nilai" /></RoleRoute>} />
            <Route path="dosen/akun" element={<RoleRoute dashboard="dosen"><InfoAkunStaffPage /></RoleRoute>} />
            <Route path="mahasiswa"   element={<RoleRoute dashboard="mahasiswa"><MahasiswaDashboard /></RoleRoute>} />
            <Route path="mahasiswa/pelatihan" element={<RoleRoute dashboard="mahasiswa"><MahasiswaPelatihanPage /></RoleRoute>} />
            <Route path="mahasiswa/kelas" element={<RoleRoute dashboard="mahasiswa"><MahasiswaKelasSayaPage /></RoleRoute>} />
            <Route path="mahasiswa/kelas/:idKelas" element={<RoleRoute dashboard="mahasiswa"><RuangKelasPage /></RoleRoute>} />
            <Route path="mahasiswa/tagihan" element={<RoleRoute dashboard="mahasiswa"><TagihanSayaPage /></RoleRoute>} />
            <Route path="mahasiswa/presensi" element={<RoleRoute dashboard="mahasiswa"><MahasiswaPresensiTerpaduPage /></RoleRoute>} />
            <Route path="mahasiswa/presensi-ews" element={<RedirectPresensiTerpadu defaultTab="pelatihan" />} />
            <Route path="mahasiswa/terjemahan" element={<RoleRoute dashboard="mahasiswa"><MahasiswaTerjemahanPage /></RoleRoute>} />
            <Route path="mahasiswa/terjemahan/ajukan" element={<RoleRoute dashboard="mahasiswa"><TerjemahanPage /></RoleRoute>} />
            <Route path="mahasiswa/toefl/tagihan" element={<Navigate to="/dashboard/mahasiswa/tagihan?layanan=toefl" replace />} />
            <Route path="mahasiswa/toefl/riwayat" element={<RoleRoute dashboard="mahasiswa"><MahasiswaRiwayatToeflPage /></RoleRoute>} />
            <Route path="mahasiswa/toefl/pindah-jadwal" element={<RoleRoute dashboard="mahasiswa"><MahasiswaPindahJadwalToeflPage /></RoleRoute>} />
            <Route path="mahasiswa/toefl" element={<RoleRoute dashboard="mahasiswa"><ToeflDaftarPage /></RoleRoute>} />
            <Route path="mahasiswa/absensi-toefl" element={<RedirectPresensiTerpadu defaultTab="toefl" />} />
            <Route path="mahasiswa/sertifikat" element={<RoleRoute dashboard="mahasiswa"><MahasiswaSertifikatPage /></RoleRoute>} />
            <Route path="mahasiswa/akun" element={<RoleRoute dashboard="mahasiswa"><InfoAkunPage /></RoleRoute>} />
          </Route>
        </Route>

        {/* Situs publik */}
        <Route path="/" element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="toefl" element={<ToeflJadwalPage />} />
          <Route path="pelatihan" element={<PelatihanPage />} />
          <Route path="validasi-sertifikat" element={<ValidasiSertifikatPage />} />
          <Route path="validasi-sertifikat/:kode" element={<ValidasiSertifikatPage />} />
          <Route element={<PrivateRoute />}>
            <Route path="toefl/daftar/:jadwalId" element={<ToeflDaftarPage />} />
            <Route path="terjemahan" element={<TerjemahanPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}

export default App;
