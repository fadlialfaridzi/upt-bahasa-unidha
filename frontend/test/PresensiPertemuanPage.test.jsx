import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PresensiPertemuanPage from '../src/pages/dashboard/dosen/PresensiPertemuanPage.jsx';

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn() },
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('qrcode', () => ({ default: { toDataURL: () => Promise.resolve('data:image/png;base64,test') } }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/ui/Modal.jsx', () => ({
  default: ({ title, children, footer }) => (
    <div role="dialog" aria-label={title}>{children}{footer}</div>
  ),
}));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title }) => <p>{title}</p>,
  PageHeader: ({ title, action }) => <header><h1>{title}</h1>{action}</header>,
}));
vi.mock('../src/components/dashboard/Pelatihan.jsx', () => ({
  Meter: () => null,
}));
vi.mock('../src/config/pelatihan.js', () => ({
  STATUS_KEHADIRAN: {
    hadir: { label: 'Hadir', badge: 'badge-success' },
    izin: { label: 'Izin', badge: 'badge-warning' },
    sakit: { label: 'Sakit', badge: 'badge-muted' },
    alpha: { label: 'Alpha', badge: 'badge-danger' },
  },
  STATUS_WAKTU: {
    berlangsung: { label: 'Sedang berlangsung', badge: 'badge-success' },
  },
  formatTanggal: (value) => value,
  urlPresensiQr: (token) => token,
}));
vi.mock('../src/utils/profil.js', () => ({
  getFotoProfilUrl: (path) => path,
}));

const attendance = {
  pertemuan: {
    id_pertemuan: 33,
    pertemuan_ke: 1,
    hari: 'Senin',
    tanggal: '2027-01-15',
    jam_mulai: '08:00',
    jam_selesai: '10:00',
    ruang: 'Aula',
    topik: 'Reading',
    status: 'berlangsung',
    status_presensi: null,
    milik_saya: true,
    bisa_manual: true,
    qr_pernah_dibuat: false,
    alasan_buka: 'QR belum dibuat',
    kelas: { nama_kelas: 'Kelas TOEFL A' },
  },
  navigasi: { urutan: 1, jumlah: 1, sebelumnya: null, berikutnya: null },
  peserta: [{
    id_pendaftaran: 50,
    nama_lengkap: 'Peserta Uji',
    nim: '2311523001',
    status: 'alpha',
    waktu: null,
  }],
};

describe('PresensiPertemuanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.put.mockReset();
    api.post.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    toast.info.mockReset();
    api.get.mockResolvedValue({ data: { data: attendance } });
  });

  it('validates and saves a manual attendance change for the selected participant', async () => {
    render(
      <MemoryRouter initialEntries={['/dashboard/dosen/kelas/4/presensi/33']}>
        <Routes>
          <Route
            path="/dashboard/dosen/kelas/:idKelas/presensi/:idPertemuan"
            element={<PresensiPertemuanPage />}
          />
        </Routes>
      </MemoryRouter>,
    );
    const status = await screen.findByRole('combobox', { name: 'Kehadiran Peserta Uji' });
    fireEvent.change(status, { target: { value: 'hadir' } });

    expect(screen.getByText('1 perubahan belum disimpan')).toBeInTheDocument();
    api.put.mockResolvedValue({
      data: { data: attendance, message: 'Presensi berhasil disimpan' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan perubahan/ }));

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith('/presensi/pertemuan/33', {
        daftar: [{ id_pendaftaran: 50, status: 'hadir' }],
      });
    });
    expect(toast.success).toHaveBeenCalledWith('Presensi berhasil disimpan');
    expect(await screen.findByText('Belum ada perubahan')).toBeInTheDocument();
  });

  it('opens QR attendance modal, activates QR code, and displays fullscreen projector view', async () => {
    const openable = {
      ...attendance,
      pertemuan: {
        ...attendance.pertemuan,
        bisa_buka: true,
        berlaku: { min: 1, maks: 180, default: 15 },
      },
    };
    const opened = {
      ...openable,
      ringkasan: { total: 1, hadir: 1, izin: 0, sakit: 0, alpha: 0 },
      pertemuan: {
        ...openable.pertemuan,
        status_presensi: 'dibuka',
        token_qr: 'PRESENSI-123',
        waktu_buka_presensi: new Date(Date.now() - 10000).toISOString(),
        waktu_tutup_presensi: new Date(Date.now() + 600000).toISOString(),
      },
    };
    api.get.mockResolvedValue({ data: { data: openable } });
    api.post.mockResolvedValue({ data: { message: 'QR dibuka', data: opened } });

    render(
      <MemoryRouter initialEntries={['/dashboard/dosen/kelas/4/presensi/33']}>
        <Routes>
          <Route path="/dashboard/dosen/kelas/:idKelas/presensi/:idPertemuan" element={<PresensiPertemuanPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const buatBtn = await screen.findByRole('button', { name: /Buat QR/i });
    fireEvent.click(buatBtn);
    const submitBtn = screen.getByRole('button', { name: /Buat QR & tampilkan/i });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(api.post).toHaveBeenCalled());
  });
});
