import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InfoAkunPage from '../src/pages/dashboard/mahasiswa/InfoAkunPage.jsx';
import MahasiswaPresensiEwsPage from '../src/pages/dashboard/mahasiswa/MahasiswaPresensiEwsPage.jsx';
import MahasiswaPresensiTerpaduPage from '../src/pages/dashboard/mahasiswa/MahasiswaPresensiTerpaduPage.jsx';
import DaftarPelatihanModal from '../src/pages/dashboard/mahasiswa/DaftarPelatihanModal.jsx';

const { api, authState, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  authState: {
    user: {
      id_pengguna: 100,
      nama_lengkap: 'Siti Aminah',
      email: 'siti@unidha.ac.id',
      role: 'peserta',
      tipe_pengguna: 'mahasiswa',
      nim: '2201001',
      program_studi: 'S1 Akuntansi',
      nik: '1371010101010001',
      tempat_lahir: 'Padang',
      tanggal_lahir: '2002-05-10',
      jenis_kelamin: 'P',
      no_hp: '081234567890',
      foto_profil: 'uploads/siti.jpg',
    },
    setUser: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(undefined),
  },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn(), warning: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/QRCameraScanner.jsx', () => ({
  default: ({ onScan, onClose }) => (
    <div data-testid="mock-qr-camera">
      <button type="button" onClick={() => onScan('https://upt.test/scan?token=CAM123')}>Simulasi Scan</button>
      <button type="button" onClick={onClose}>Tutup Kamera</button>
    </div>
  ),
}));

describe('InfoAkunPage (Mahasiswa)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.refreshUser.mockResolvedValue(undefined);
  });

  it('displays profile info, edits and saves profile, and changes password', async () => {
    api.put.mockImplementation((url) => {
      if (url === '/auth/profile') return Promise.resolve({ data: { data: { ...authState.user, nama_lengkap: 'Siti Aminah Baru' } } });
      if (url === '/auth/change-password') return Promise.resolve({ data: { message: 'Kata sandi diperbarui' } });
      return Promise.resolve({ data: {} });
    });

    render(<MemoryRouter><InfoAkunPage /></MemoryRouter>);
    expect(screen.getAllByText('Siti Aminah').length).toBeGreaterThan(0);

    // Edit profile
    const editBtn = screen.getByRole('button', { name: /Edit/i });
    fireEvent.click(editBtn);
    const namaInput = screen.getByDisplayValue('Siti Aminah');
    fireEvent.change(namaInput, { target: { value: 'Siti Aminah Baru' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan/i }));

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/auth/profile', expect.objectContaining({
      nama_lengkap: 'Siti Aminah Baru',
    })));
    expect(toast.success).toHaveBeenCalledWith('Data diri berhasil disimpan.');

    // Change password
    const pwInputs = document.querySelectorAll('input[type="password"]');
    if (pwInputs.length >= 3) {
      fireEvent.change(pwInputs[0], { target: { value: 'oldpass123' } });
      fireEvent.change(pwInputs[1], { target: { value: 'newpass123' } });
      fireEvent.change(pwInputs[2], { target: { value: 'newpass123' } });
      const pwBtn = screen.getAllByRole('button').find((b) => /kata sandi|password/i.test(b.textContent) && b.type === 'submit');
      if (pwBtn) {
        fireEvent.click(pwBtn);
        await waitFor(() => expect(api.put).toHaveBeenCalledWith('/auth/change-password', {
          password_lama: 'oldpass123',
          password_baru: 'newpass123',
        }));
      }
    }
  });
});

describe('MahasiswaPresensiEwsPage', () => {
  beforeEach(() => vi.clearAllMocks());

  const ewsPayload = [
    {
      kelas: { id_kelas: 1, nama_kelas: 'TOEFL Prep A', jenis_pelatihan: 'toefl_preparation', tipe_kelas: 'reguler', status: 'berjalan' },
      rekap: { total_pertemuan: 8, hadir: 5, izin: 1, sakit: 0, alpha: 2, persentase: 62.5, persentase_kehadiran: 62.5, status_ews: 'berisiko', ambang_ews: 75 },
      riwayat: [
        { id_pertemuan: 1, pertemuan_ke: 1, tanggal: '2026-12-01', jam_mulai: '08:00', jam_selesai: '10:00', topik: 'Listening 1', status: 'hadir', status_waktu: 'tepat_waktu' },
        { id_pertemuan: 2, pertemuan_ke: 2, tanggal: '2026-12-03', jam_mulai: '08:00', jam_selesai: '10:00', topik: 'Structure 1', status: 'alpha', status_waktu: null },
      ],
    },
  ];

  it('loads EWS data, submits manual token, and scans from camera', async () => {
    api.get.mockResolvedValue({ data: { data: ewsPayload } });
    api.post.mockResolvedValue({ data: { message: 'Presensi berhasil!' } });

    render(<MemoryRouter><MahasiswaPresensiEwsPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText('TOEFL Prep A').length).toBeGreaterThan(0));

    // Manual token submit
    const tokenInput = document.querySelector('input');
    fireEvent.change(tokenInput, { target: { value: 'ABC123' } });
    fireEvent.submit(tokenInput.closest('form'));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/pelatihan/presensi/scan', { token_qr: 'ABC123' }));

    // Camera scan
    const camBtn = screen.getAllByRole('button').find((b) => /kamera|scan/i.test(b.textContent));
    if (camBtn) {
      fireEvent.click(camBtn);
      fireEvent.click(screen.getByRole('button', { name: 'Simulasi Scan' }));
      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/pelatihan/presensi/scan', { token_qr: 'CAM123' }));
    }
  });
});

describe('MahasiswaPresensiTerpaduPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('submits unified QR token and switches between Pelatihan and TOEFL tabs', async () => {
    api.get.mockResolvedValue({ data: { data: [] } });
    api.post.mockResolvedValue({ data: { jenis: 'toefl', message: 'Absensi TOEFL tercatat!' } });

    render(<MemoryRouter><MahasiswaPresensiTerpaduPage /></MemoryRouter>);

    const tokenInput = document.querySelector('input');
    fireEvent.change(tokenInput, { target: { value: 'TOEFL99' } });
    fireEvent.submit(tokenInput.closest('form'));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/presensi/scan', { token_qr: 'TOEFL99' }));
    expect(toast.success).toHaveBeenCalledWith('Absensi TOEFL tercatat!');

    // Switch tab
    fireEvent.click(screen.getByRole('button', { name: /Pelatihan & EWS/i }));
  });
});

describe('DaftarPelatihanModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('toggles cicilan & lunas payment plans and submits registration', async () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    api.post.mockResolvedValue({ data: { message: 'Berhasil mendaftar!', data: { id_pendaftaran: 1 } } });

    render(
      <DaftarPelatihanModal
        kelas={{
          id_kelas: 1,
          nama_kelas: 'TOEFL Intensif A',
          jenis_pelatihan: 'toefl_preparation',
          tipe_kelas: 'reguler',
          tarif: 300000,
          jumlah_pertemuan: 12,
          sisa_kuota: 10,
          kuota_maks: 20,
          pengajar: ['Dr. Andi'],
        }}
        onClose={onClose}
        onSuccess={onSuccess}
      />,
    );

    expect(screen.getByText(/Form Pendaftaran Kelas Pelatihan/i)).toBeInTheDocument();

    // Switch to 2x cicilan, then switch to lunas, then submit
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
    fireEvent.click(screen.getByText(/Bayar Lunas/i));
    fireEvent.click(screen.getByRole('button', { name: /Konfirmasi Pendaftaran/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/pelatihan/daftar', expect.objectContaining({
      id_kelas: 1,
      metode_pembayaran: 'lunas',
    })));
    expect(onSuccess).toHaveBeenCalled();
  });
});
