# Sistem Informasi Layanan UPT Bahasa
## Universitas Dharma Andalas

Website layanan UPT Bahasa yang mencakup:
- **Pendaftaran Tes TOEFL** — Lihat jadwal dan daftar tes online
- **Pelatihan TOEFL** — Daftar program pelatihan intensif
- **Jasa Penerjemahan Dokumen** — Ajukan penerjemahan dokumen resmi

### Kelompok 7
| No | Nama | NIM | Peran |
|----|------|-----|-------|
| 1 | Fadli Alfaridzi | 2311523003 | Project Manager |
| 2 | Siti Aliani Husnah.F | 2311522006 | Developer |
| 3 | Zakiya Aulia | 2311522029 | Developer |
| 4 | Muhammad Rafi Asytar | 2311522030 | Developer |
| 5 | Aisyah Insani Aulia | 2311523024 | Developer |

---

## Tech Stack

| Layer | Teknologi |
|-------|-----------|
| Frontend | React 18 + Vite |
| Backend | Node.js + Express |
| Database | PostgreSQL + Prisma ORM |
| Containerization | Docker + Docker Compose |
| CI/CD | GitHub Actions |

---

## Persiapan Deploy VPS

Workflow `.github/workflows/cd.yml` men-deploy setiap push ke branch `main`. Sebelum dipakai:

1. Siapkan VPS Ubuntu dengan Docker Engine, Docker Compose plugin, Git, dan akses SSH untuk user deploy.
2. Arahkan DNS domain ke VPS, lalu atur Nginx/Caddy host dan TLS. Buka port 22, 80, dan 443; database dan backend tidak perlu dibuka langsung ke internet.
3. Isi template `.env.production.example` dengan nilai produksi, lalu simpan seluruh isinya sebagai GitHub Actions secret `ENV_PRODUCTION`. Jangan commit file `.env` yang sudah diisi.
4. Buat repository secrets `SSH_HOST`, `SSH_USERNAME`, dan `SSH_PRIVATE_KEY` untuk koneksi deploy.

Integrasi rahasia:

- `MAILTRAP_API_KEY` adalah token **Email Sending** Mailtrap untuk email OTP. Verifikasi domain/sender dan isi `MAILTRAP_FROM_EMAIL`; endpoint sandbox hanya untuk pengujian, bukan pengiriman email produksi.
- `NINE_ROUTER_API_KEY` dan `NINE_ROUTER_BASE_URL` hanya diperlukan jika chatbot AI diaktifkan. Gunakan API endpoint HTTPS dari provider dan model yang tersedia pada akun tersebut.
- `JWT_SECRET` dan `POSTGRES_PASSWORD` bukan API keys; buat nilai acak terpisah, misalnya dengan `openssl rand -hex 32`.
- `FRONTEND_URL` harus berisi origin situs produksi, saat ini `https://uptbahasa-unidha.app`; `VITE_API_URL` untuk setup satu domain adalah `/api`.

Aktifkan branch protection agar perubahan yang belum lolos workflow CI tidak dapat masuk ke `main`. Deploy hanya menjalankan migrasi database, bukan seed data awal; siapkan akun admin dan data operasional produksi secara terpisah.

### Membuat Super Admin pertama di produksi

Jangan jalankan `npm run db:seed` di database produksi. Setelah deploy versi yang memuat skrip bootstrap ini, jalankan di VPS. Perintah akan meminta nama, email, dan password tanpa menampilkan password. Password minimal 14 karakter; skrip berhenti jika akun Super Admin sudah ada atau email telah digunakan.

```bash
cd ~/apps/upt-bahasa-unidha
read -r -p "Nama Super Admin: " BOOTSTRAP_ADMIN_NAME
read -r -p "Email Super Admin: " BOOTSTRAP_ADMIN_EMAIL
read -r -s -p "Password Super Admin (minimal 14 karakter): " BOOTSTRAP_ADMIN_PASSWORD
echo
export BOOTSTRAP_ADMIN_NAME BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_PASSWORD

docker compose -f docker-compose.prod.yml run --rm \
  -e BOOTSTRAP_ADMIN_NAME \
  -e BOOTSTRAP_ADMIN_EMAIL \
  -e BOOTSTRAP_ADMIN_PASSWORD \
  backend npm run db:bootstrap-admin

unset BOOTSTRAP_ADMIN_NAME BOOTSTRAP_ADMIN_EMAIL BOOTSTRAP_ADMIN_PASSWORD
```

Skrip ini membuat role aplikasi yang diperlukan dan satu akun Super Admin dalam transaksi database. Setelah berhasil, login dan segera pastikan password hanya diketahui pemilik akun. Jangan menyimpan password di `.env`, GitHub Actions secret, atau repository.

---

## Struktur Proyek

```
upt-bahasa-unidha/
├── frontend/          # React app (Vite)
│   ├── src/
│   │   ├── pages/     # Halaman: toefl, pelatihan, terjemahan, auth
│   │   ├── components/
│   │   ├── context/   # AuthContext
│   │   ├── services/  # Axios API client
│   │   └── hooks/
│   └── package.json
├── backend/           # Node.js + Express API
│   ├── src/
│   │   ├── routes/
│   │   ├── controllers/
│   │   ├── middlewares/
│   │   └── index.js
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.js
│   └── package.json
└── README.md
```

---

## Cara Menjalankan Secara Lokal

### Prasyarat
- Node.js >= 18
- PostgreSQL (atau gunakan Docker)

### 1. Clone repository
```bash
git clone <url-repo>
cd upt-bahasa-unidha
```

### 2. Setup Backend
```bash
cd backend

# Install dependencies
npm install

# Salin file environment
cp .env.example .env
# Edit .env: isi DATABASE_URL, JWT_SECRET, dll

# Generate Prisma client & jalankan migrasi
npm run db:generate
npm run db:migrate

# Isi data awal (admin + contoh jadwal)
npm run db:seed

# Jalankan development server
npm run dev
```

Backend berjalan di: http://localhost:5000

### 3. Setup Frontend
```bash
cd frontend

# Install dependencies
npm install

# Salin file environment
cp .env.example .env

# Jalankan development server
npm run dev
```

Frontend berjalan di: http://localhost:5173

---

## Menjalankan Unit Test

Unit test backend memakai test runner bawaan Node.js. Unit test frontend memakai Vitest dan React Testing Library.

```bash
# Terminal backend
cd backend
npm test

# Terminal frontend
cd frontend
npm install
npm test
```

Tes berjalan dengan data tiruan dan tidak memerlukan database produksi atau kredensial layanan AI.

---

## API Endpoints

### Auth
| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| POST | `/api/auth/register/request-otp` | Meminta OTP verifikasi sebelum registrasi |
| POST | `/api/auth/register/verify-otp` | Memverifikasi OTP dan memperoleh token registrasi sementara |
| POST | `/api/auth/register` | Membuat akun menggunakan token email terverifikasi |
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/forgot-password` | Meminta OTP reset kata sandi |
| POST | `/api/auth/verify-otp` | Memverifikasi OTP reset kata sandi |
| POST | `/api/auth/reset-password` | Mengubah kata sandi dengan token reset |
| GET | `/api/auth/profile` | Profil user (auth) |

Registrasi meminta email dan OTP terlebih dahulu; nama, data peserta, dan password baru diminta setelah email terverifikasi. OTP berlaku sesuai `OTP_EXPIRES_MINUTES` (default 10 menit), maksimal lima percobaan verifikasi, dan pengiriman ulang diberi jeda 60 detik.

Audit log mencatat aktivitas autentikasi, perubahan akun, dan aksi bisnis penting yang diinstrumentasikan; request baca/GET tidak dicatat otomatis. Login dibatasi lima kegagalan per email dalam 15 menit dan 30 kegagalan per IP. OTP dibatasi per email/IP dan percobaan OTP yang gagal terekam bersama waktu serta IP pengunjung.

### Tes TOEFL
| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| GET | `/api/toefl/jadwal` | Daftar jadwal |
| GET | `/api/toefl/jadwal/:id` | Detail jadwal |
| POST | `/api/toefl/daftar` | Daftar tes (auth) |
| GET | `/api/toefl/my-pendaftaran` | Pendaftaran saya (auth) |

### Pelatihan
| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| GET | `/api/pelatihan` | Daftar pelatihan |
| POST | `/api/pelatihan/daftar` | Daftar pelatihan (auth) |
| GET | `/api/pelatihan/my-pelatihan` | Pelatihan saya (auth) |

### Terjemahan
| Method | Endpoint | Deskripsi |
|--------|----------|-----------|
| POST | `/api/terjemahan/ajukan` | Ajukan terjemahan (auth) |
| GET | `/api/terjemahan/my-terjemahan` | Pengajuan saya (auth) |

---

## Akun Default (setelah seed)
- **Email:** admin@uptbahasa.ac.id
- **Password:** admin123
