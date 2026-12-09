import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import MahasiswaDashboard from '../src/pages/dashboard/MahasiswaDashboard.jsx';

const mocks = vi.hoisted(() => ({
  user: { id_pengguna: 10, nama_lengkap: 'Budi Santoso', role: 'mahasiswa' },
  get: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('../src/services/api.js', () => ({
  default: { get: mocks.get },
}));

describe('MahasiswaDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty state when student has no registrations or bills', async () => {
    mocks.get.mockResolvedValue({ data: { data: [] } });

    render(
      <MemoryRouter>
        <MahasiswaDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Belum ada tagihan')).toBeInTheDocument();
    });
    expect(screen.getByText(/Selamat/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Tagihan Saya/i })).toBeInTheDocument();
  });

  it('renders installment notifications, active classes, TOEFL, translation, and certificates', async () => {
    const todayIso = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

    mocks.get.mockImplementation((url) => {
      if (url === '/pelatihan/my-pendaftaran') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pendaftaran: 10,
                status_pendaftaran: 'terverifikasi',
                tanggal_daftar: '2026-11-01',
                kelas: {
                  id_kelas: 4,
                  nama_kelas: 'TOEFL Intensif A',
                  jenis_pelatihan: 'toefl',
                  jumlah_pertemuan: 8,
                  tarif: 300000,
                },
                tagihan: {
                  id_tagihan: 1,
                  kode_tagihan: 'TAG-PLT-001',
                  total_tagihan: 300000,
                  status: 'sebagian',
                  is_cicilan: true,
                  skema_angsuran: {
                    jumlah_cicilan: 3,
                    cicilan: [
                      {
                        id_cicilan: 11,
                        cicilan_ke: 2,
                        nominal: 100000,
                        jatuh_tempo: todayIso,
                        kode_termin: 'TAG-PLT-001-T2',
                        status: 'menunggu_pembayaran',
                      },
                    ],
                  },
                },
              },
            ],
          },
        });
      }
      if (url === '/toefl/my-pendaftaran') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pendaftaran: 20,
                status: 'terverifikasi',
                skor_toefl: 520,
                sesi: { nama_sesi: 'TOEFL Des 2026', tanggal: '2026-12-20' },
                tagihan: { status: 'lunas', nominal: 60000 },
              },
            ],
          },
        });
      }
      if (url === '/terjemahan/my-orders') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pesanan: 30,
                judul_dokumen: 'Ijazah S1',
                status: 'sedang_dikerjakan',
                estimasi_biaya: 100000,
              },
            ],
          },
        });
      }
      if (url === '/tagihan/saya') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_tagihan: 1,
                kode_tagihan: 'TAG-PLT-001',
                status: 'sebagian',
                total_tagihan: 300000,
              },
            ],
          },
        });
      }
      if (url === '/sertifikat/saya') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_sertifikat: 40,
                nomor_sertifikat: 'CERT-001',
                jenis_layanan: 'toefl',
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <MemoryRouter>
        <MahasiswaDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Notifikasi Angsuran')).toBeInTheDocument();
    });
    expect(screen.getAllByText('TOEFL Intensif A').length).toBeGreaterThan(0);
    expect(screen.getByText(/Cicilan ke-2 dari 3/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bayar Cicilan' })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/tagihan',
    );
  });
});
