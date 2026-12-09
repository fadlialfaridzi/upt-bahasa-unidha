import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TagihanToeflPage from '../src/pages/dashboard/mahasiswa/TagihanToeflPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/Modal.jsx', () => ({
  default: ({ title, children, footer }) => (
    <section role="dialog" aria-label={title}>
      {children}
      {footer}
    </section>
  ),
}));

describe('TagihanToeflPage', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: vi.fn(() => 'blob:payment-proof'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: vi.fn(),
    });
    api.get.mockReset();
    api.post.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: [{
          id_pendaftaran: 15,
          pengguna: { nama_lengkap: 'Peserta Uji' },
          sesi: { nama_sesi: 'TOEFL Mei', tanggal: '2027-05-10T00:00:00.000Z' },
          tagihan: {
            kode_tagihan: 'INV-TOEFL-15',
            status: 'menunggu_pembayaran',
            total_tagihan: 150000,
          },
          rekening: { bank: 'DAL Bank', nomor_rekening: '12345', atas_nama: 'UPT Bahasa' },
        }],
      },
    });
    api.post.mockResolvedValue({ data: {} });
  });

  it('uploads a supported payment proof with the TOEFL registration identifier', async () => {
    render(<TagihanToeflPage />);

    expect(await screen.findByText('INV-TOEFL-15')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unggah bukti bayar' }));

    const file = new File(['payment proof'], 'bukti.pdf', { type: 'application/pdf' });
    fireEvent.change(screen.getByLabelText(/Pilih bukti pembayaran DAL Bank/), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Bukti' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledTimes(1);
      expect(api.post.mock.calls[0][0]).toBe('/toefl/pembayaran/upload');
    });
    const formData = api.post.mock.calls[0][1];
    expect(formData.get('id_pendaftaran')).toBe('15');
    expect(formData.get('bukti')).toBe(file);
    expect(toast.success).toHaveBeenCalledWith('Bukti pembayaran berhasil dikirim');
  });

  it('rejects unsupported proof formats before sending a request', async () => {
    render(<TagihanToeflPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Unggah bukti bayar' }));

    const file = new File(['not a proof'], 'bukti.txt', { type: 'text/plain' });
    fireEvent.change(screen.getByLabelText(/Pilih bukti pembayaran DAL Bank/), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Bukti' }));

    expect(api.post).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Format bukti harus JPG, PNG, WebP, atau PDF');
  });
});
