import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ToeflJadwalPage from '../src/pages/toefl/ToeflJadwalPage.jsx';
import PelatihanPage from '../src/pages/pelatihan/PelatihanPage.jsx';
import ValidasiSertifikatPage from '../src/pages/sertifikat/ValidasiSertifikatPage.jsx';

const { api, authState } = vi.hoisted(() => ({
  api: { get: vi.fn() },
  authState: { user: null },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/ui/QRCameraScanner.jsx', () => ({ default: () => <div>QR scanner</div> }));

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="pathname">{location.pathname}</output>;
}

describe('ToeflJadwalPage', () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it('shows an empty state when no test sessions are available', async () => {
    api.get.mockResolvedValue({ data: { data: [] } });
    render(
      <MemoryRouter>
        <ToeflJadwalPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Belum ada jadwal tes yang tersedia saat ini.')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/toefl/jadwal');
  });

  it('shows available registration and disables a full session', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [
          { id: 21, tanggal: '2026-12-20T00:00:00.000Z', waktu: '09:00', lokasi: 'Aula', biaya: 75000, kuota: 20, kuotaTerisi: 12 },
          { id: 22, tanggal: '2026-12-21T00:00:00.000Z', waktu: '10:00', lokasi: 'Ruang 2', biaya: 75000, kuota: 10, kuotaTerisi: 10 },
        ],
      },
    });
    render(
      <MemoryRouter>
        <ToeflJadwalPage />
      </MemoryRouter>,
    );

    const available = await screen.findByRole('link', { name: 'Daftar' });
    expect(available).toHaveAttribute('href', '/toefl/daftar/21');
    expect(screen.getByText('Sisa kuota: 8/20')).toBeInTheDocument();
    const full = screen.getByRole('link', { name: 'Penuh' });
    expect(full).toHaveAttribute('href', '/toefl/daftar/22');
    expect(full).toHaveStyle({ pointerEvents: 'none' });
  });
});

describe('PelatihanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    authState.user = null;
  });

  it('renders available class prices and sends anonymous visitors to login', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [
          {
            id_kelas: 8,
            nama_kelas: 'TOEFL Intensif',
            jenis_pelatihan: 'toefl',
            tipe_kelas: 'intensif',
            status: 'dibuka',
            tanggal_mulai: '2026-12-20T00:00:00.000Z',
            jumlah_pertemuan: 8,
            tarif: 500000,
            sisa_kuota: 3,
            kuota_maks: 10,
            sudah_terdaftar: false,
          },
          {
            id_kelas: 9,
            nama_kelas: 'TOEFL Reguler',
            jenis_pelatihan: 'toefl',
            tipe_kelas: 'kelas',
            status: 'dibuka',
            jumlah_pertemuan: 20,
            tarif: 750000,
            sisa_kuota: 0,
            kuota_maks: 10,
            sudah_terdaftar: false,
          },
        ],
      },
    });
    render(
      <MemoryRouter>
        <PelatihanPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    expect(await screen.findByText('TOEFL Intensif')).toBeInTheDocument();
    expect(screen.getByText('Sisa: 3/10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Penuh' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Daftar' }));
    expect(screen.getByTestId('pathname')).toHaveTextContent('/login');
  });

  it('sends authenticated participants to their training dashboard', async () => {
    authState.user = { id: 17, role: 'peserta' };
    api.get.mockResolvedValue({
      data: {
        data: [{
          id_kelas: 8,
          nama_kelas: 'TOEFL Intensif',
          jenis_pelatihan: 'toefl',
          tipe_kelas: 'intensif',
          status: 'dibuka',
          jumlah_pertemuan: 8,
          tarif: 500000,
          sisa_kuota: 3,
          kuota_maks: 10,
          sudah_terdaftar: false,
        }],
      },
    });
    render(
      <MemoryRouter>
        <PelatihanPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Daftar' }));
    expect(screen.getByTestId('pathname')).toHaveTextContent('/dashboard/mahasiswa/pelatihan');
  });
});

describe('ValidasiSertifikatPage', () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it('validates manually entered certificates and displays the returned owner', async () => {
    api.get.mockResolvedValue({
      data: {
        valid: true,
        status: 'valid',
        message: 'Sertifikat valid.',
        data: {
          no_sertifikat: '001/UPT/TOEFL/2026',
          nama_pemilik: 'Nadia Amelia',
          jenis_layanan: 'TOEFL',
          program: 'TOEFL ITP',
          hasil_ringkas: 'Skor 550',
          tanggal_terbit: '2026-12-01T00:00:00.000Z',
          berlaku_sampai: null,
          status_sertifikat: 'aktif',
        },
      },
    });
    render(
      <MemoryRouter>
        <ValidasiSertifikatPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Nomor sertifikat atau kode verifikasi' }), {
      target: { value: '001/UPT/TOEFL/2026' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Validasi Sertifikat' }));

    expect(await screen.findByText('Sertifikat Valid')).toBeInTheDocument();
    expect(screen.getByText('Nadia Amelia')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/sertifikat/validasi', {
      params: { kode: '001/UPT/TOEFL/2026' },
    });
  });

  it('extracts certificate codes from a QR validation URL in the query string', async () => {
    api.get.mockResolvedValue({
      data: {
        valid: false,
        status: 'tidak_ditemukan',
        message: 'Sertifikat tidak ditemukan.',
        data: null,
      },
    });
    render(
      <MemoryRouter initialEntries={['/validasi-sertifikat?q=https%3A%2F%2Fexample.test%2Fvalidasi-sertifikat%2FABC123']}>
        <ValidasiSertifikatPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/sertifikat/validasi', {
        params: { kode: 'ABC123' },
      });
    });
    expect(await screen.findByText('Sertifikat Tidak Valid / Tidak Ditemukan')).toBeInTheDocument();
  });

  it('rejects short values locally without making an API request', async () => {
    render(
      <MemoryRouter>
        <ValidasiSertifikatPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByRole('textbox', { name: 'Nomor sertifikat atau kode verifikasi' }), {
      target: { value: 'ab' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Validasi Sertifikat' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/minimal 3 karakter/i);
    expect(api.get).not.toHaveBeenCalled();
  });
});
