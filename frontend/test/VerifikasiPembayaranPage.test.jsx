import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VerifikasiPembayaranPage from '../src/pages/dashboard/admin/VerifikasiPembayaranPage.jsx';

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() },
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/ui/Modal.jsx', () => ({
  default: ({ title, subtitle, footer, children }) => (
    <div role="dialog" aria-label={title}>
      <p>{subtitle}</p>
      {children}
      <footer>{footer}</footer>
    </div>
  ),
}));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title, text }) => <section><h2>{title}</h2><p>{text}</p></section>,
  PageHeader: ({ title, action }) => <header><h1>{title}</h1>{action}</header>,
}));

const payment = {
  id_pembayaran: 5,
  status: 'menunggu',
  tanggal_unggah: '2027-01-15T10:00:00.000Z',
  tanggal_verifikasi: null,
  jenis_bukti: 'gambar',
  catatan: null,
  pendaftar: {
    nama_lengkap: 'Peserta Uji',
    nim: '2311523001',
    email: 'peserta@example.test',
    no_hp: '08123456789',
  },
  layanan: { nama: 'TOEFL' },
  tagihan: {
    jenis_layanan: 'toefl',
    kode_tagihan: 'TAG-TOEFL-1',
    total_tagihan: 250000,
    batas_bayar: null,
  },
  cicilan: null,
  daftar_cicilan: [],
};

describe('VerifikasiPembayaranPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    api.get.mockImplementation((url) => {
      if (url === '/pembayaran') return Promise.resolve({
        data: {
          data: [payment],
          jumlah: { menunggu: 1, terverifikasi: 0, ditolak: 0 },
          total_nominal_menunggu: 250000,
        },
      });
      return Promise.reject(new Error('Bukti tidak tersedia di unit test'));
    });
  });

  const openReview = async () => {
    render(
      <MemoryRouter>
        <VerifikasiPembayaranPage />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Tinjau' }));
    return screen.findByRole('dialog', { name: 'Tinjau bukti pembayaran TOEFL' });
  };

  it('requires a rejection reason before sending a reject decision', async () => {
    const dialogPromise = openReview();
    const dialog = await dialogPromise;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tolak' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tolak pembayaran' }));

    expect(await within(dialog).findByText(/minimal 5 karakter/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText('Alasan penolakan'), {
      target: { value: 'Bukti tidak terbaca' },
    });
    api.post.mockResolvedValue({
      data: { message: 'Pembayaran ditolak', data: { status: 'ditolak' } },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tolak pembayaran' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/pembayaran/5/verifikasi', {
        keputusan: 'tolak',
        catatan: 'Bukti tidak terbaca',
      });
    });
  });

  it('accepts a pending payment and reloads the queue', async () => {
    const dialog = await openReview();
    api.post.mockResolvedValue({
      data: { message: 'Pembayaran berhasil diverifikasi', data: { status: 'terverifikasi' } },
    });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Terima & verifikasi' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/pembayaran/5/verifikasi', {
        keputusan: 'terima',
        catatan: undefined,
      });
    });
    expect(toast.success).toHaveBeenCalledWith('Pembayaran berhasil diverifikasi');
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(3));
  });
});
