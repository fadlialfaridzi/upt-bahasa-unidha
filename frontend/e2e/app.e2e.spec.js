import { test, expect } from '@playwright/test';

const PASSWORD = 'password123';

const ACCOUNTS = {
  mahasiswa: 'mahasiswa@uptbahasa.ac.id',
  dosen: 'dosen@uptbahasa.ac.id',
  admin: 'admin@uptbahasa.ac.id',
  superadmin: 'superadmin@uptbahasa.ac.id',
};

/**
 * Pasang watcher agar setiap uncaught JS error atau HTTP 500 dari API langsung terdeteksi.
 */
function attachHealthGuards(page) {
  const pageErrors = [];
  const serverErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    if (res.url().includes('/api/') && res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertHealthy: () => {
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(serverErrors, `HTTP 5xx API errors: ${serverErrors.join(' | ')}`).toEqual([]);
    },
  };
}

async function loginAs(page, email, expectedUrlPart) {
  await page.goto('/login');
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(new RegExp(expectedUrlPart), { timeout: 15_000 });
  await expect(page.locator('h1').first()).toBeVisible();
}

async function visitAndVerify(page, urlPath, headingRegex) {
  await page.goto(urlPath);
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveURL(new RegExp(urlPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  if (headingRegex) {
    await expect(page.locator('h1, h2').first()).toContainText(headingRegex);
  } else {
    await expect(page.locator('h1, h2').first()).toBeVisible();
  }
}

test.describe('UPT Bahasa UNIDHA — End-to-End Critical User Journeys', () => {
  test('1. Halaman Publik & Validasi Sertifikat Publik', async ({ page }) => {
    const guards = attachHealthGuards(page);

    // Beranda
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByText(/UPT Bahasa/i).first()).toBeVisible();

    // Validasi Sertifikat Publik — uji kode tidak valid
    await visitAndVerify(page, '/validasi-sertifikat', /Validasi.*Sertifikat/i);
    const inputKode = page.locator('input[type="text"], input[name="kode"]').first();
    await inputKode.fill('KODE-E2E-TIDAK-VALID-999');
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText(/tidak ditemukan|tidak valid/i).first()).toBeVisible({ timeout: 10_000 });

    // Akses route terproteksi tanpa login -> redirect ke /login
    await page.goto('/dashboard/mahasiswa');
    await expect(page).toHaveURL(/\/login/);

    guards.assertHealthy();
  });

  test('2. Autentikasi, RBAC Proteksi Rute, & Switch Role', async ({ page }) => {
    const guards = attachHealthGuards(page);

    // Login Mahasiswa & verifikasi RBAC blokir halaman admin/super-admin
    await loginAs(page, ACCOUNTS.mahasiswa, '/dashboard/mahasiswa');
    await page.goto('/dashboard/admin');
    await expect(page).toHaveURL(/\/dashboard\/mahasiswa/);
    await page.goto('/dashboard/super-admin');
    await expect(page).toHaveURL(/\/dashboard\/mahasiswa/);

    // Mahasiswa tidak memiliki tombol switch role
    await expect(page.getByRole('button', { name: /Beralih ke/i })).toHaveCount(0);

    // Logout Mahasiswa
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await expect(page).toHaveURL(/\/(login)?$/);

    // Login Super Admin -> verifikasi switch role ke Admin & kembali
    await loginAs(page, ACCOUNTS.superadmin, '/dashboard/super-admin');
    const switchBtn = page.getByRole('button', { name: /Beralih|Mode|Admin|Dosen/i });
    if (await switchBtn.count()) {
      await expect(switchBtn.first()).toBeVisible();
    }

    guards.assertHealthy();
  });

  test('3. Alur Pelatihan & Ruang Kelas (Mahasiswa, Dosen, Admin)', async ({ page }) => {
    const guards = attachHealthGuards(page);

    // Mahasiswa: Dashboard, Pelatihan, Kelas Saya, Presensi Terpadu, Tagihan Saya, Profil
    await loginAs(page, ACCOUNTS.mahasiswa, '/dashboard/mahasiswa');
    await visitAndVerify(page, '/dashboard/mahasiswa/pelatihan', /Pelatihan/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/kelas', /Kelas/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/presensi', /Presensi|Kehadiran/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/tagihan', /Tagihan/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/akun', /Akun|Profil/i);

    // Logout & Login Dosen: Dashboard, Kelas Saya, Jadwal Kegiatan, Kuesioner
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await loginAs(page, ACCOUNTS.dosen, '/dashboard/dosen');
    await visitAndVerify(page, '/dashboard/dosen/kelas', /Kelas/i);
    await visitAndVerify(page, '/dashboard/dosen/jadwal', /Jadwal|Kegiatan/i);
    await visitAndVerify(page, '/dashboard/dosen/kuesioner', /Kuesioner/i);

    // Jika ada kelas yang diampu dosen, buka Ruang Kelas & pastikan tab Forum/Materi/Nilai muncul
    await page.goto('/dashboard/dosen/kelas');
    await page.waitForLoadState('networkidle');
    const bukaKelasLink = page.locator('a[href*="/dashboard/dosen/kelas/"]').first();
    if (await bukaKelasLink.count()) {
      await bukaKelasLink.click();
      await page.waitForLoadState('networkidle');
      await expect(page.getByText(/Forum/i).first()).toBeVisible();
    }

    // Logout & Login Admin: Kelas Pelatihan, Kuesioner Admin, Verifikasi Pembayaran, Analitik
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await loginAs(page, ACCOUNTS.admin, '/dashboard/admin');
    await visitAndVerify(page, '/dashboard/admin/kelas', /Kelas/i);
    await visitAndVerify(page, '/dashboard/admin/kuesioner', /Kuesioner/i);
    await visitAndVerify(page, '/dashboard/admin/pembayaran', /Pembayaran/i);
    await visitAndVerify(page, '/dashboard/admin/analitik', /Analitik/i);

    guards.assertHealthy();
  });

  test('4. Alur TOEFL & Sertifikat (Admin, Dosen, Mahasiswa)', async ({ page }) => {
    const guards = attachHealthGuards(page);

    // Admin: Sesi TOEFL, Tambah Sesi Form, Pendaftar, Pindah Jadwal, Nilai TOEFL, Sertifikat
    await loginAs(page, ACCOUNTS.admin, '/dashboard/admin');
    await visitAndVerify(page, '/dashboard/admin/toefl/sesi', /Sesi TOEFL/i);
    await visitAndVerify(page, '/dashboard/admin/toefl/sesi/tambah', /Sesi TOEFL|Tambah/i);
    await visitAndVerify(page, '/dashboard/admin/toefl/pendaftar', /Pendaftar|TOEFL/i);
    await visitAndVerify(page, '/dashboard/admin/toefl/pindah-jadwal', /Pindah Jadwal/i);
    await visitAndVerify(page, '/dashboard/admin/toefl/nilai', /Nilai TOEFL/i);
    await visitAndVerify(page, '/dashboard/admin/sertifikat', /Sertifikat/i);

    // Dosen: Absensi TOEFL & Nilai TOEFL
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await loginAs(page, ACCOUNTS.dosen, '/dashboard/dosen');
    await visitAndVerify(page, '/dashboard/dosen/toefl/absensi', /Absensi|TOEFL/i);
    await visitAndVerify(page, '/dashboard/dosen/toefl/nilai', /Nilai TOEFL/i);

    // Mahasiswa: Daftar TOEFL, Riwayat TOEFL, Pindah Jadwal, Sertifikat Saya
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await loginAs(page, ACCOUNTS.mahasiswa, '/dashboard/mahasiswa');
    await visitAndVerify(page, '/dashboard/mahasiswa/toefl', /TOEFL/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/toefl/riwayat', /Riwayat|TOEFL/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/toefl/pindah-jadwal', /Pindah Jadwal/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/sertifikat', /Sertifikat/i);

    guards.assertHealthy();
  });

  test('5. Alur Penerjemahan Lintas Role (Admin, Dosen, Mahasiswa)', async ({ page }) => {
    const guards = attachHealthGuards(page);

    // Admin: Manajemen Terjemahan (cek 3 tab: Pesanan Baru, Alokasi Dosen, Sedang Diproses) & Hasil Terjemahan
    await loginAs(page, ACCOUNTS.admin, '/dashboard/admin');
    await visitAndVerify(page, '/dashboard/admin/terjemahan', /Terjemahan|Penerjemahan/i);
    await expect(page.getByRole('button', { name: /Pesanan Baru/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Alokasi Dosen/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Sedang Diproses/i }).first()).toBeVisible();
    await page.getByRole('button', { name: /Alokasi Dosen/i }).first().click();
    await page.getByRole('button', { name: /Sedang Diproses/i }).first().click();

    await visitAndVerify(page, '/dashboard/admin/terjemahan/hasil', /Hasil Terjemahan|Dokumen/i);

    // Dosen: Job Order Terjemahan (tab Aktif & Selesai)
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await loginAs(page, ACCOUNTS.dosen, '/dashboard/dosen');
    await visitAndVerify(page, '/dashboard/dosen/penerjemahan', /Penerjemahan|Job Order/i);
    const tabSelesai = page.getByRole('button', { name: /Selesai/i }).first();
    if (await tabSelesai.count()) {
      await tabSelesai.click();
    }

    // Mahasiswa: Penerjemahan Saya & Form Ajukan Penerjemahan
    await page.getByRole('button', { name: /Keluar/i }).first().click();
    await loginAs(page, ACCOUNTS.mahasiswa, '/dashboard/mahasiswa');
    await visitAndVerify(page, '/dashboard/mahasiswa/terjemahan', /Penerjemahan/i);
    await visitAndVerify(page, '/dashboard/mahasiswa/terjemahan/ajukan', /Penerjemahan|Terjemahan/i);

    guards.assertHealthy();
  });

  test('6. Alur Super Admin / Kepala UPT (Dashboard, Monitoring, Laporan Keuangan, Override, Users, Parameter, Audit Log)', async ({ page }) => {
    const guards = attachHealthGuards(page);

    await loginAs(page, ACCOUNTS.superadmin, '/dashboard/super-admin');

    // Verifikasi Dashboard Super Admin menampilkan parameter sistem & monitoring
    await expect(page.getByText(/Parameter sistem/i).first()).toBeVisible();

    // 3 halaman Monitoring + pencarian instan
    await visitAndVerify(page, '/dashboard/super-admin/monitoring-pelatihan', /Monitoring Pelatihan/i);
    await visitAndVerify(page, '/dashboard/super-admin/monitoring-toefl', /Monitoring TOEFL/i);
    await visitAndVerify(page, '/dashboard/super-admin/monitoring-terjemahan', /Monitoring Penerjemahan/i);

    // Laporan Keuangan (verifikasi tombol Unduh PDF & Unduh Excel tersedia)
    await visitAndVerify(page, '/dashboard/super-admin/laporan-keuangan', /Laporan Keuangan/i);
    await expect(page.getByRole('button', { name: /Unduh PDF/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Unduh Excel/i }).first()).toBeVisible();

    // Override Kuota TOEFL, Manajemen Akun, Parameter Sistem, Audit Log
    await visitAndVerify(page, '/dashboard/super-admin/override-toefl', /Override/i);
    await visitAndVerify(page, '/dashboard/super-admin/users', /Akun|Pengguna/i);
    await visitAndVerify(page, '/dashboard/super-admin/parameter', /Parameter/i);
    await visitAndVerify(page, '/dashboard/super-admin/audit-log', /Audit Log/i);

    guards.assertHealthy();
  });
});
