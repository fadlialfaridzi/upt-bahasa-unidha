import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import AdminDashboard from '../src/pages/dashboard/AdminDashboard.jsx';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const mocks = vi.hoisted(() => ({
  user: { id_pengguna: 1, nama_lengkap: 'Admin UPT', role: 'staf_upt' },
  get: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('../src/services/api.js', () => ({
  default: { get: mocks.get },
}));

const todayIso = new Date().toISOString().slice(0, 10);

function makeAdminPayload() {
  return {
    stats: {
      kelas_aktif: 3,
      peserta_aktif: 42,
      pembayaran_menunggu: 2,
      jadwal_bentrok: 1,
      sertifikat_aktif: 15,
    },
    jadwal_bentrok_href: '/dashboard/admin/kelas/4/jadwal',
    kelas: [
      {
        id_kelas: 4,
        nama_kelas: 'TOEFL Intensif A',
        status: 'dibuka',
        peserta_terverifikasi: 12,
        peserta_menunggu: 2,
        kuota_maks: 20,
        pertemuan_terjadwal: 6,
        pertemuan_selesai: 2,
        jumlah_pertemuan: 8,
        kehadiran: 85,
        pengajar: ['Dr. Andi Wijaya'],
      },
    ],
    toefl: {
      sesi_aktif: 2,
      total_sesi: 4,
      peserta_terverifikasi: 35,
      menunggu_override: 1,
      peserta_belum_dinilai: 5,
      daftar: [
        {
          id_sesi: 1,
          nama_sesi: 'TOEFL Desember',
          status: 'terbuka',
          tanggal: '2026-12-20',
          jam_mulai: '08:00',
          jam_selesai: '11:00',
          peserta_terverifikasi: 20,
          kuota_maks: 30,
        },
      ],
    },
    penerjemahan: {
      aktif: 4,
      perlu_cek: 1,
      siap_alokasi: 1,
      dikerjakan: 2,
      revisi: 0,
      selesai: 10,
      daftar: [
        {
          id_pesanan: 7,
          pemohon: 'Mahasiswa A',
          jenis_dokumen: 'Transkrip Nilai',
          bahasa: 'Indonesia → Inggris',
          status: 'menunggu_pengecekan',
        },
      ],
    },
    perhatian: [
      {
        jenis: 'pembayaran',
        judul: '2 pembayaran menunggu verifikasi',
        detail: 'Segera verifikasi bukti bayar',
        href: '/dashboard/admin/pembayaran',
      },
    ],
    pembayaran_menunggu: [
      {
        id_pembayaran: 11,
        nama_pengguna: 'Peserta X',
        nominal: 150000,
        kode_tagihan: 'TAG-001',
        layanan: 'Pelatihan',
      },
    ],
    analitik: {
      pendapatan: [
        { label: 'Nov', total: 2000000 },
        { label: 'Des', total: 3500000 },
      ],
      okupansi: { persen: 70, terisi: 42, kapasitas: 60 },
      tren_pendaftaran: [
        { minggu: todayIso, pelatihan: 5, toefl: 10, penerjemahan: 2, jumlah: 17 },
      ],
      kalender: [
        {
          tanggal: todayIso,
          hari: 'Rabu',
          jumlah: 2,
          jam: 4,
          pertemuan: [{ nama_kelas: 'TOEFL Intensif A', jam_mulai: '08:00', jam_selesai: '10:00', ruang: 'R1' }],
        },
      ],
      tahap_pembayaran: [
        { status: 'menunggu_pembayaran', jumlah: 3, total: 450000 },
        { status: 'menunggu_verifikasi', jumlah: 2, total: 300000 },
        { status: 'sebagian', jumlah: 1, total: 100000 },
        { status: 'lunas', jumlah: 15, total: 3500000 },
      ],
    },
  };
}

describe('AdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows error state and retries when API fails', async () => {
    mocks.get.mockRejectedValueOnce(new Error('Network error'));

    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Gagal memuat dashboard/i)).toBeInTheDocument();
    });

    mocks.get.mockResolvedValueOnce({ data: { data: makeAdminPayload() } });
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));

    await waitFor(() => {
      expect(screen.getByText(/Selamat/)).toBeInTheDocument();
    });
  });

  it('renders multi-service summary, alerts, classes, TOEFL, translation, and charts', async () => {
    mocks.get.mockResolvedValue({ data: { data: makeAdminPayload() } });

    render(
      <MemoryRouter>
        <AdminDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Pusat kendali · UPT Bahasa')).toBeInTheDocument();
    });

    expect(screen.getAllByText('TOEFL Intensif A').length).toBeGreaterThan(0);
    expect(screen.getAllByText('TOEFL Desember').length).toBeGreaterThan(0);
    expect(screen.getByText('Mahasiswa A')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/bukti pembayaran menunggu verifikasi/i);
  });
});
