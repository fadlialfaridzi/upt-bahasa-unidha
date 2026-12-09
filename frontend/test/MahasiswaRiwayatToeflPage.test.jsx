import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import MahasiswaRiwayatToeflPage from '../src/pages/dashboard/mahasiswa/MahasiswaRiwayatToeflPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

const completedRegistration = (id) => ({
  id_pendaftaran: id,
  status: 'terverifikasi',
  status_kehadiran: 'hadir',
  skor_toefl: 500 + id,
  nilai_listening: 50,
  nilai_structure: 50,
  nilai_reading: 50,
  id_sertifikat: id === 1 ? 101 : null,
  sesi: {
    nama_sesi: `Sesi TOEFL ${id}`,
    tanggal: '2026-05-10T00:00:00.000Z',
    status: 'selesai',
  },
});

describe('MahasiswaRiwayatToeflPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: [
          ...Array.from({ length: 6 }, (_, index) => completedRegistration(index + 1)),
          {
            id_pendaftaran: 99,
            status: 'dibatalkan',
            sesi: { nama_sesi: 'Sesi dibatalkan', status: 'selesai' },
          },
        ],
      },
    });
  });

  it('filters cancelled registrations, shows TOEFL results, and paginates history', async () => {
    render(
      <MemoryRouter>
        <MahasiswaRiwayatToeflPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Sesi TOEFL 1')).toBeInTheDocument();
    expect(screen.getByText('Sesi TOEFL 5')).toBeInTheDocument();
    expect(screen.queryByText('Sesi TOEFL 6')).not.toBeInTheDocument();
    expect(screen.queryByText('Sesi dibatalkan')).not.toBeInTheDocument();
    expect(screen.getByText('501')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lihat sertifikat' })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/sertifikat?pendaftaran=1',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Halaman berikutnya' }));
    expect(await screen.findByText('Sesi TOEFL 6')).toBeInTheDocument();
    expect(screen.queryByText('Sesi TOEFL 1')).not.toBeInTheDocument();

    const navigation = screen.getByRole('navigation', { name: 'Navigasi halaman tabel' });
    expect(within(navigation).getByRole('button', { name: 'Halaman sebelumnya' })).toBeEnabled();
  });
});
