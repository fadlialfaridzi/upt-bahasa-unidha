import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MahasiswaPelatihanPage from '../src/pages/dashboard/mahasiswa/MahasiswaPelatihanPage.jsx';

const { api, authState } = vi.hoisted(() => ({
  api: { get: vi.fn() },
  authState: { user: { id: 17, role: 'peserta' } },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/utils/profil.js', () => ({ cekProfilPeserta: () => ({ lengkap: true, errors: {} }) }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title, text, action }) => <section><h2>{title}</h2><p>{text}</p>{action}</section>,
  PageHeader: ({ title }) => <h1>{title}</h1>,
}));
vi.mock('../src/pages/dashboard/mahasiswa/DaftarPelatihanModal.jsx', () => ({
  default: ({ kelas, onClose }) => (
    <div role="dialog" aria-label="Daftar kelas">
      <p>Konfirmasi kelas: {kelas.nama_kelas}</p>
      <button type="button" onClick={onClose}>Tutup modal</button>
    </div>
  ),
}));

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="pathname">{location.pathname}</output>;
}

describe('MahasiswaPelatihanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    authState.user = { id: 17, role: 'peserta' };
  });

  it('filters the training catalogue and opens registration for a selected class', async () => {
    api.get.mockImplementation((url) => Promise.resolve({
      data: {
        data: url === '/pelatihan'
          ? [
            {
              id_kelas: 8,
              nama_kelas: 'TOEFL Preparation',
              jenis_pelatihan: 'toefl_preparation',
              tipe_kelas: 'kelas',
              status: 'dibuka',
              jumlah_pertemuan: 20,
              tarif: 500000,
              kuota_maks: 20,
              sisa_kuota: 8,
              sudah_terdaftar: false,
            },
            {
              id_kelas: 9,
              nama_kelas: 'IELTS Intensif',
              jenis_pelatihan: 'ielts',
              tipe_kelas: 'intensif',
              status: 'dibuka',
              jumlah_pertemuan: 8,
              tarif: 750000,
              kuota_maks: 10,
              sisa_kuota: 4,
              sudah_terdaftar: false,
            },
          ]
          : [],
      },
    }));
    render(
      <MemoryRouter initialEntries={['/dashboard/mahasiswa/pelatihan?tab=katalog']}>
        <MahasiswaPelatihanPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'TOEFL Preparation' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter jenis pelatihan' }), {
      target: { value: 'ielts' },
    });
    expect(screen.queryByRole('heading', { name: 'TOEFL Preparation' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'IELTS Intensif' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Daftar Kelas' }));
    expect(screen.getByRole('dialog', { name: 'Daftar kelas' })).toHaveTextContent('IELTS Intensif');
  });

  it('shows verified enrollment actions and opens the participant classroom', async () => {
    api.get.mockImplementation((url) => Promise.resolve({
      data: {
        data: url === '/pelatihan'
          ? []
          : [{
            id_pendaftaran: 50,
            status_pendaftaran: 'terverifikasi',
            tanggal_daftar: '2026-12-01T00:00:00.000Z',
            kelas: {
              id_kelas: 4,
              nama_kelas: 'TOEFL A',
              jenis_pelatihan: 'toefl',
              tipe_kelas: 'kelas',
              status: 'berjalan',
              jumlah_pertemuan: 20,
              tarif: 500000,
            },
            tagihan: {
              status: 'menunggu_pembayaran',
              total_tagihan: 500000,
              kode_tagihan: 'INV-TOEFL-50',
              is_cicilan: false,
            },
          }],
      },
    }));
    render(
      <MemoryRouter initialEntries={['/dashboard/mahasiswa/pelatihan?tab=saya']}>
        <MahasiswaPelatihanPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Riwayat Pendaftaran Pelatihan')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bayar/ })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/tagihan?layanan=pelatihan&kode=INV-TOEFL-50',
    );
    fireEvent.click(screen.getByRole('button', { name: /Ruang Kelas/ }));
    expect(screen.getByTestId('pathname')).toHaveTextContent('/dashboard/mahasiswa/kelas/4');
  });
});
