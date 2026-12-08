import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import JobOrderTerjemahanPage from '../src/pages/dashboard/dosen/JobOrderTerjemahanPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));
const authState = vi.hoisted(() => ({ user: { role: 'pengajar' } }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title }) => <p>{title}</p>,
  PageHeader: ({ title }) => <h1>{title}</h1>,
  StatGrid: () => null,
}));

const job = {
  id_job: 10,
  id_pesanan: 20,
  kategori: 'dikerjakan',
  status_job: 'dikerjakan',
  status_pesanan: 'dikerjakan',
  kode_job: 'TR-2026-0003',
  nama_file: 'dokumen-sumber.pdf',
  jenis_dokumen: 'Dokumen Legal',
  bahasa_asal: 'Indonesia',
  bahasa_tujuan: 'Inggris',
  jumlah_halaman: 2,
  estimasi_biaya: 200000,
  durasi_aturan: 3,
  versi_hasil: 0,
  catatan_revisi: null,
  tanggal_alokasi: '2026-12-06T10:00:00.000Z',
  waktu: {
    tenggat: '2026-12-09T00:00:00.000Z',
    tingkat: 'aman',
    label: 'Sisa 3 hari pengerjaan',
    revisi: false,
  },
  pemohon: { nama_lengkap: 'Nadia Amelia', nim: '2311523001' },
  aktivitas: [],
};

describe('JobOrderTerjemahanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: [job],
        ringkasan: { baru: 0, dikerjakan: 1, revisi: 0, selesai: 0 },
      },
    });
  });

  it('menampilkan detail dan workspace dalam popup hanya setelah tombol Detail ditekan', async () => {
    render(<JobOrderTerjemahanPage />);

    const detailButton = await screen.findByRole('button', { name: 'Detail' });
    expect(screen.queryByText('Workspace job order')).not.toBeInTheDocument();

    fireEvent.click(detailButton);

    expect(await screen.findByRole('dialog', { name: 'Detail job order' })).toBeInTheDocument();
    expect(screen.getByText('Workspace job order')).toBeInTheDocument();
    expect(screen.getByText('Status pekerjaan')).toBeInTheDocument();
    expect(screen.getByText('Unggah hasil terjemahan')).toBeInTheDocument();
  });

  it('menutup popup tanpa menghapus baris job order dari tabel', async () => {
    render(<JobOrderTerjemahanPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Detail' }));
    await screen.findByRole('dialog', { name: 'Detail job order' });

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Detail job order' })).not.toBeInTheDocument();
    });
    expect(screen.getByText('TR-2026-0003 · Dokumen Legal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Detail' })).toBeInTheDocument();
  });

  it('membatasi jumlah job order per halaman dan menyediakan navigasi halaman', async () => {
    const jobs = Array.from({ length: 11 }, (_, index) => ({
      ...job,
      id_job: job.id_job + index,
      kode_job: `TR-2026-${String(index + 1).padStart(4, '0')}`,
    }));
    api.get.mockResolvedValue({
      data: {
        data: jobs,
        ringkasan: { baru: 0, dikerjakan: 11, revisi: 0, selesai: 0 },
      },
    });

    render(<JobOrderTerjemahanPage />);

    expect(await screen.findByText('TR-2026-0001 · Dokumen Legal')).toBeInTheDocument();
    expect(screen.queryByText('TR-2026-0011 · Dokumen Legal')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Halaman berikutnya' }));

    expect(await screen.findByText('TR-2026-0011 · Dokumen Legal')).toBeInTheDocument();
    expect(screen.queryByText('TR-2026-0001 · Dokumen Legal')).not.toBeInTheDocument();
  });
});
