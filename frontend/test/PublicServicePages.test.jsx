import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ValidasiSertifikatPage from '../src/pages/sertifikat/ValidasiSertifikatPage.jsx';

const { api } = vi.hoisted(() => ({
  api: { get: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/ui/QRCameraScanner.jsx', () => ({ default: () => <div>QR scanner</div> }));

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
