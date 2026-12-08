import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MahasiswaTerjemahanPage from '../src/pages/dashboard/mahasiswa/MahasiswaTerjemahanPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

const pesanan = {
  id_pesanan: 3,
  status: 'selesai',
  tanggal_ajuan: '2026-12-06T00:00:00.000Z',
  jumlah_halaman: 2,
  estimasi_hari: 3,
  estimasi_biaya: 200000,
  tarif_penerjemahan: {
    jenis_dokumen: 'Dokumen Legal',
    bahasa_asal: 'Indonesia',
    bahasa_tujuan: 'Inggris',
  },
  tagihan: {
    kode_tagihan: 'INV-TEST-0003',
    status: 'lunas',
    total_tagihan: 200000,
  },
  job_order: { status: 'selesai', versi_hasil: 0 },
  riwayat_status_terjemahan: [],
};

describe('MahasiswaTerjemahanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.get.mockResolvedValue({ data: { data: [pesanan] } });
  });

  it('menampilkan pesanan dalam tabel dan membuka rincian dalam popup melalui tombol Detail', async () => {
    render(
      <MemoryRouter>
        <MahasiswaTerjemahanPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Dokumen Legal')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Batalkan Pesanan' })).not.toBeInTheDocument();

    const detailButton = screen.getByRole('button', { name: 'Lihat detail pesanan #3' });
    expect(screen.queryByText('Rincian pesanan #3')).not.toBeInTheDocument();

    fireEvent.click(detailButton);

    const dialog = await screen.findByRole('dialog', { name: 'Rincian pesanan #3' });
    expect(await screen.findByText('Rincian pesanan #3')).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('meminta konfirmasi dan mengirim pembatalan untuk pesanan yang belum dibayar', async () => {
    const pendingOrder = {
      ...pesanan,
      status: 'menunggu_pembayaran',
      job_order: null,
      tagihan: {
        ...pesanan.tagihan,
        status: 'menunggu_pembayaran',
        pembayaran: null,
      },
    };
    api.get.mockResolvedValue({ data: { data: [pendingOrder] } });
    api.post.mockResolvedValue({ data: { message: 'Pesanan dibatalkan.' } });

    render(
      <MemoryRouter>
        <MahasiswaTerjemahanPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Lihat detail pesanan #3' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Batalkan Pesanan' }));

    expect(await screen.findByRole('dialog', { name: 'Batalkan pesanan penerjemahan?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Batalkan Pesanan' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/terjemahan/my-orders/3/cancel');
    });
  });
});
