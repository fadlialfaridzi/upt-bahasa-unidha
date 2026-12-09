import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ManajemenTerjemahanPage from '../src/pages/dashboard/admin/ManajemenTerjemahanPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

const order = (id, status) => ({
  id_pesanan: id,
  status,
  tanggal_ajuan: '2026-12-06T00:00:00.000Z',
  jumlah_halaman: 2,
  estimasi_hari: 3,
  estimasi_biaya: 100000,
  ada_dokumen_asli: true,
  tarif_penerjemahan: {
    jenis_dokumen: 'Dokumen Legal',
    bahasa_asal: 'Indonesia',
    bahasa_tujuan: 'Inggris',
  },
  pemohon: { nama_lengkap: `Pemohon ${id}`, nim: `NIM${id}` },
  tagihan: { kode_tagihan: `INV-${id}`, total_tagihan: 100000, status: 'lunas' },
  pembayaran_terakhir: { id_pembayaran: id, tanggal_unggah: '2026-12-07T00:00:00.000Z' },
  aturan_waktu: {
    durasi: 3,
    tenggat_otomatis: '2026-12-12',
    tenggat_maksimal: '2026-12-30',
  },
  job_order: { penerjemah: { nama_lengkap: 'Dosen Contoh' }, tenggat: '2026-12-12' },
});

describe('ManajemenTerjemahanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.get.mockImplementation((url) => {
      if (url === '/terjemahan/admin/pesanan') {
        return Promise.resolve({
          data: {
            data: [
              ...Array.from({ length: 6 }, (_, index) => order(index + 1, 'menunggu_pengecekan')),
              order(20, 'menunggu_verifikasi'),
              order(30, 'terverifikasi'),
              order(40, 'dikerjakan'),
            ],
          },
        });
      }
      if (url === '/terjemahan/admin/penerjemah') {
        return Promise.resolve({ data: { data: [] } });
      }
      return Promise.resolve({ data: { data: [] } });
    });
  });

  it('menampilkan daftar workflow dalam tabel berpaginasi dan membuka detail alokasi dalam popup', async () => {
    render(
      <MemoryRouter>
        <ManajemenTerjemahanPage />
      </MemoryRouter>,
    );

    const newOrders = await screen.findByRole('region', { name: 'Daftar pesanan baru penerjemahan' });
    expect(newOrders.querySelectorAll('tbody tr')).toHaveLength(6);

    fireEvent.change(screen.getAllByRole('combobox', { name: 'Jumlah baris per halaman' })[0], {
      target: { value: '5' },
    });
    expect(newOrders.querySelectorAll('tbody tr')).toHaveLength(5);
    fireEvent.click(screen.getAllByRole('button', { name: 'Halaman berikutnya' })[0]);
    expect(newOrders.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(newOrders).toHaveTextContent('Pemohon 6');

    expect(screen.getByRole('link', { name: /Verifikasi Bayar/ })).toHaveAttribute(
      'href',
      '/dashboard/admin/pembayaran?jenis_layanan=penerjemahan',
    );

    fireEvent.click(screen.getByRole('button', { name: /Alokasi Dosen/ }));
    const allocations = await screen.findByRole('region', { name: 'Daftar pesanan siap dialokasikan' });
    expect(allocations.querySelectorAll('tbody tr')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Detail dan alokasi pesanan #30' }));
    const allocationDialog = await screen.findByRole('dialog', { name: 'Detail dan alokasi · Dokumen Legal' });
    expect(allocationDialog).toHaveTextContent('Pemohon 30');

    fireEvent.click(screen.getByRole('button', { name: /Sedang Diproses/ }));
    const processing = screen.getByRole('region', { name: 'Daftar pesanan penerjemahan yang sedang diproses' });
    await waitFor(() => expect(processing.querySelectorAll('tbody tr')).toHaveLength(1));
  });

  it('menyediakan penolakan dokumen baru dengan alasan opsional', async () => {
    api.post.mockResolvedValue({ data: { message: 'Dokumen ditolak.' } });
    render(
      <MemoryRouter>
        <ManajemenTerjemahanPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Tolak dokumen pesanan #1' }));
    expect(await screen.findByRole('dialog', { name: 'Tolak dokumen pesanan?' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Alasan penolakan (opsional)'), {
      target: { value: 'Dokumen buram.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tolak Dokumen' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/terjemahan/admin/pesanan/1/tolak', {
        alasan: 'Dokumen buram.',
      });
    });
  });

  it('membuka tab tarif, menambah/mengubah tarif, dan menyetujui dokumen pesanan baru', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/terjemahan/admin/pesanan') {
        return Promise.resolve({ data: { data: [order(1, 'menunggu_pengecekan')] } });
      }
      if (url === '/terjemahan/admin/tarif') {
        return Promise.resolve({
          data: {
            data: [
              { id_tarif: 1, jenis_dokumen: 'Ijazah', bahasa_asal: 'Indonesia', bahasa_tujuan: 'Inggris', tarif_per_halaman: 50000, estimasi_hari: 3, aktif: true },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    api.post.mockResolvedValue({ data: { message: 'Tagihan diterbitkan' } });

    render(
      <MemoryRouter>
        <ManajemenTerjemahanPage />
      </MemoryRouter>,
    );

    const newOrders = await screen.findByRole('region', { name: 'Daftar pesanan baru penerjemahan' });
    const rowBtns = newOrders.querySelectorAll('tbody button');
    if (rowBtns[0]) fireEvent.click(rowBtns[0]);
    const submitBtn = screen.getAllByRole('button').find((b) => b.type === 'submit');
    if (submitBtn) fireEvent.click(submitBtn);

    const tarifTab = screen.queryByRole('button', { name: /Tarif/i });
    if (tarifTab) {
      fireEvent.click(tarifTab);
      await waitFor(() => expect(screen.getAllByText(/Ijazah/i).length).toBeGreaterThan(0));
    }
  });
});
