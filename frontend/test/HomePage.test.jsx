import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '../src/pages/HomePage.jsx';
import NotFoundPage from '../src/pages/NotFoundPage.jsx';

const { api, authState } = vi.hoisted(() => ({
  api: { get: vi.fn() },
  authState: { user: null },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

describe('HomePage', () => {
  beforeEach(() => {
    api.get.mockReset();
    authState.user = null;
  });

  it('loads live public schedules and filters open registrations by service', async () => {
    api.get.mockImplementation((url) => Promise.resolve({
      data: {
        data: url.startsWith('/toefl')
          ? [{
            id: 21,
            nama_sesi: 'TOEFL Desember',
            tanggal: '2026-12-20T00:00:00.000Z',
            waktu: '2026-12-20T02:00:00.000Z',
            lokasi: 'Aula',
            biaya: 75000,
            kuota: 20,
            kuotaTerisi: 12,
          }]
          : [{
            id_kelas: 8,
            nama_kelas: 'Kelas Conversation',
            jenis_pelatihan: 'conversation',
            tipe_kelas: 'kelas',
            jumlah_pertemuan: 20,
            tanggal_mulai: '2026-12-21T00:00:00.000Z',
            tarif: 500000,
            kuota_maks: 10,
            jumlah_peserta: 4,
          }],
      },
    }));
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('TOEFL Desember')).toBeInTheDocument();
    expect(screen.getByText('Kelas Conversation')).toBeInTheDocument();
    expect(screen.getByText('Pendaftaran sedang dibuka: 1 sesi Tes TOEFL dan 1 kelas pelatihan siap menerima pendaftar.'))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Tes TOEFL/ }));
    expect(screen.getByText('TOEFL Desember')).toBeInTheDocument();
    expect(screen.queryByText('Kelas Conversation')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Kelas Pelatihan/ }));
    expect(screen.queryByText('TOEFL Desember')).not.toBeInTheDocument();
    expect(screen.getByText('Kelas Conversation')).toBeInTheDocument();
  });

  it('routes service actions to login for guests and the participant dashboard for logged-in users', async () => {
    api.get.mockResolvedValue({ data: { data: [] } });
    const { rerender } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('link', { name: /Masuk untuk daftar TOEFL/i })).toHaveAttribute('href', '/login');

    authState.user = { role: 'peserta' };
    rerender(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /Daftar TOEFL/ })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/toefl',
    );
    expect(screen.getByRole('link', { name: 'Ajukan Terjemahan' })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/terjemahan',
    );
  });
});

describe('NotFoundPage', () => {
  it('provides a working return path to the homepage', () => {
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );

    expect(screen.getByRole('heading', { name: '404' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kembali ke Beranda' })).toHaveAttribute('href', '/');
  });
});
