import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import MahasiswaAbsensiToeflPage from '../src/pages/dashboard/mahasiswa/MahasiswaAbsensiToeflPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/QRCameraScanner.jsx', () => ({
  default: ({ onScan, onClose }) => (
    <div>
      <button type="button" onClick={() => onScan('https://example.test/absen?token=abc%20123')}>
        Simulasikan pemindaian
      </button>
      <button type="button" onClick={onClose}>Tutup pemindai</button>
    </div>
  ),
}));

describe('MahasiswaAbsensiToeflPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: [{
          id_pendaftaran: 7,
          status_pendaftaran: 'terverifikasi',
          status_kehadiran: null,
          sesi: {
            nama_sesi: 'TOEFL Mei',
            sedang_dibuka: true,
            waktu_tutup_presensi: new Date(Date.now() + 60_000).toISOString(),
          },
        }],
      },
    });
    api.post.mockResolvedValue({
      data: {
        message: 'Presensi TOEFL berhasil dicatat.',
        data: { nama_sesi: 'TOEFL Mei' },
      },
    });
  });

  it('scans a QR URL, extracts its token, and refreshes attendance data', async () => {
    render(
      <MemoryRouter>
        <MahasiswaAbsensiToeflPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Pindai QR Absensi TOEFL' }));
    fireEvent.click(screen.getByRole('button', { name: 'Simulasikan pemindaian' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/toefl/absensi/scan', { token_qr: 'abc 123' });
      expect(api.get).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Presensi TOEFL berhasil dicatat.');
    expect(screen.getAllByText('TOEFL Mei').length).toBeGreaterThan(0);
    expect(toast.success).toHaveBeenCalledWith('Presensi TOEFL berhasil dicatat.');
  });
});
