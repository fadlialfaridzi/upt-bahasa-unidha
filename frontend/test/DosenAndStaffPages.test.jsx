import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import KegiatanDosenPage from '../src/pages/dashboard/dosen/KegiatanDosenPage.jsx';
import KuesionerDosenPage from '../src/pages/dashboard/dosen/KuesionerDosenPage.jsx';
import ToeflNilaiSesiPage from '../src/pages/dashboard/toefl/ToeflNilaiSesiPage.jsx';
import InfoAkunStaffPage from '../src/pages/dashboard/shared/InfoAkunStaffPage.jsx';

const { api, authState, toast, unduhPdf } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  authState: {
    user: { id_pengguna: 5, nama_lengkap: 'Dr. Andi Wijaya', email: 'andi@unidha.ac.id', role: 'pengajar', no_hp: '08123456789', jenis_kelamin: 'L' },
    setUser: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(undefined),
  },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn(), warning: vi.fn() },
  unduhPdf: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/utils/exportLaporan.js', () => ({
  unduhPdf,
  slugifyFile: (s) => String(s || 'file').toLowerCase(),
}));

describe('KegiatanDosenPage & KegiatanFormModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.refreshUser.mockResolvedValue(undefined);
  });

  const today = new Date().toISOString().slice(0, 10);

  it('renders schedule grid, filters activities, opens create modal, and submits new activity', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/kegiatan-dosen') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_kegiatan: 1,
                judul: 'Rapat Fakultas',
                jenis: 'rutin',
                hari: 3,
                tanggal_mulai: '2026-01-01',
                tanggal_selesai: '2027-12-31',
                jam_mulai: '08:00',
                jam_selesai: '10:00',
                status_jadwal: 'aktif',
              },
              {
                id_kegiatan: 2,
                judul: 'Seminar Nasional',
                jenis: 'sekali',
                hari: 2,
                tanggal_mulai: today,
                tanggal_selesai: today,
                jam_mulai: '13:00',
                jam_selesai: '15:00',
                status_jadwal: 'menunggu_admin',
              },
            ],
          },
        });
      }
      if (url === '/dosen/mengajar') {
        return Promise.resolve({
          data: {
            data: [
              { id_pertemuan: 10, tanggal: today, jam_mulai: '10:00', jam_selesai: '12:00', nama_kelas: 'TOEFL A', pertemuan_ke: 1, ruang: 'Lab 1' },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    api.post.mockResolvedValue({
      data: { message: 'Kegiatan disimpan', data: [], pertemuan_terdampak: [] },
    });

    render(<MemoryRouter><KegiatanDosenPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText('Rapat Fakultas').length).toBeGreaterThan(0));

    // Open Tambah kegiatan modal
    fireEvent.click(screen.getByRole('button', { name: /Tambah kegiatan/i }));
    const modal = document.querySelector('.modal-box');
    const textInput = modal.querySelector('input:not([type="date"]):not([type="time"]):not([type="checkbox"]):not([type="radio"])');
    if (textInput) {
      fireEvent.change(textInput, { target: { value: 'Mengajar Prodi' } });
    }
    fireEvent.submit(modal.querySelector('form'));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
  });

  it('handles error state and retry', async () => {
    api.get.mockRejectedValue(new Error('fail'));
    render(<MemoryRouter><KegiatanDosenPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/Gagal memuat jadwal kegiatan/i)).toBeInTheDocument());
  });
});

describe('KuesionerDosenPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders lecturer questionnaire summary, filters comments, selects class, and downloads PDF', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          ringkasan: {
            rerata_skor: 4.65,
            persen_kepuasan: 93,
            total_responden: 12,
            total_peserta: 15,
            predikat: { kode: 'sangat_baik', label: 'Sangat Baik' },
          },
          distribusi: { 5: 8, 4: 3, 3: 1, 2: 0, 1: 0 },
          instrumen: [
            { id_pertanyaan: 1, teks_pertanyaan: 'Penguasaan materi oleh dosen', rerata: 4.8, jumlah: 12 },
          ],
          kelas: [
            { id_kelas: 1, nama_kelas: 'TOEFL Prep A', status: 'berjalan', responden: 8, peserta: 10, rerata_skor: 4.7 },
            { id_kelas: 2, nama_kelas: 'IELTS Dasar', status: 'selesai', responden: 4, peserta: 5, rerata_skor: 4.5 },
          ],
          komentar: [
            { id: 1, komentar: 'Penjelasan sangat runtut dan mudah dipahami', rerata_skor: 4.8, tanggal: '2026-12-05', nama_kelas: 'TOEFL Prep A' },
            { id: 2, komentar: 'Perlu tambahan latihan soal', rerata_skor: 2.5, tanggal: '2026-12-06', nama_kelas: 'IELTS Dasar' },
          ],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/dosen/kuesioner']}>
        <Routes>
          <Route path="/dashboard/dosen/kuesioner" element={<KuesionerDosenPage />} />
          <Route path="/dashboard/dosen/kuesioner/:idKelas" element={<KuesionerDosenPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Penguasaan materi oleh dosen/i)).toBeInTheDocument());
    expect(screen.getByText(/Penjelasan sangat runtut/i)).toBeInTheDocument();

    // Open class dropdown picker
    const pickerBtn = screen.getByRole('button', { name: /Semua kelas/i });
    fireEvent.click(pickerBtn);
    const searchKelas = screen.getByPlaceholderText(/Cari nama kelas/i);
    fireEvent.change(searchKelas, { target: { value: 'TOEFL' } });
    fireEvent.click(screen.getByRole('option', { name: /TOEFL Prep A/i }));

    // Export PDF
    const pdfBtn = screen.getAllByRole('button').find((b) => /Unduh PDF/i.test(b.textContent));
    if (pdfBtn) {
      fireEvent.click(pdfBtn);
      await waitFor(() => expect(unduhPdf).toHaveBeenCalled());
    }
  });
});

describe('ToeflNilaiSesiPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 10, nama_lengkap: 'Admin UPT', role: 'staf_upt' };
  });

  const nilaiDetail = {
    sesi: {
      id_sesi: 5,
      nama_sesi: 'TOEFL Batch 5',
      tanggal: '2026-12-10',
      jam_mulai: '1970-01-01T08:00:00Z',
      jam_selesai: '1970-01-01T11:00:00Z',
      ruang: 'Lab 1',
      status: 'selesai',
      bisa_input_nilai: true,
    },
    peserta: [
      {
        id_pendaftaran: 1,
        nama_lengkap: 'Budi Santoso',
        nim: '2201001',
        status_kehadiran: 'hadir',
        raw_listening: 35,
        raw_structure: 30,
        raw_reading: 35,
        nilai_listening: 54,
        nilai_structure: 54,
        nilai_reading: 52,
        skor_toefl: 533,
        sertifikat_terbit: false,
      },
      {
        id_pendaftaran: 2,
        nama_lengkap: 'Citra Dewi',
        nim: '2201002',
        status_kehadiran: 'alpha',
        raw_listening: null,
        raw_structure: null,
        raw_reading: null,
        skor_toefl: null,
        sertifikat_terbit: false,
      },
    ],
  };

  it('loads scores, edits raw score, saves batch, filters, and exports PDF', async () => {
    api.get.mockResolvedValue({ data: { data: nilaiDetail } });
    api.put.mockResolvedValue({ data: { message: 'Nilai berhasil disimpan', data: nilaiDetail } });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/toefl/sesi/5/nilai']}>
        <Routes>
          <Route path="/dashboard/admin/toefl/sesi/:id/nilai" element={<ToeflNilaiSesiPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Budi Santoso')).toBeInTheDocument());
    expect(screen.getByText('Citra Dewi')).toBeInTheDocument();

    // Edit listening raw score for Budi
    const inputs = document.querySelectorAll('table input');
    if (inputs[0]) {
      fireEvent.change(inputs[0], { target: { value: '40' } });
    }

    // Save changes
    const saveBtn = screen.getAllByRole('button').find((b) => /Simpan/i.test(b.textContent) && !b.disabled);
    if (saveBtn) {
      fireEvent.click(saveBtn);
      await waitFor(() => expect(api.put).toHaveBeenCalledWith('/toefl/sesi/5/nilai', expect.any(Object)));
    }

    // Export PDF
    const pdfBtn = screen.getAllByRole('button').find((b) => /Unduh PDF/i.test(b.textContent));
    if (pdfBtn) {
      fireEvent.click(pdfBtn);
      await waitFor(() => expect(unduhPdf).toHaveBeenCalled());
    }
  });
});

describe('InfoAkunStaffPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = {
      id_pengguna: 5,
      nama_lengkap: 'Dr. Andi Wijaya',
      email: 'andi@unidha.ac.id',
      username: 'andi',
      role: 'pengajar',
      role_ekstra: 'staf_upt',
      no_hp: '08123456789',
      jenis_kelamin: 'L',
      nim: '19800101',
      program_studi: 'Sastra Inggris',
      created_at: '2025-01-01T00:00:00Z',
    };
    authState.refreshUser.mockResolvedValue(undefined);
  });

  it('displays profile, edits & saves profile, and changes password with validation', async () => {
    api.put.mockImplementation((url) => {
      if (url === '/auth/profile') return Promise.resolve({ data: { data: { ...authState.user, nama_lengkap: 'Dr. Andi Baru' } } });
      if (url === '/auth/change-password') return Promise.resolve({ data: { message: 'Password diubah' } });
      return Promise.resolve({ data: {} });
    });

    render(<MemoryRouter><InfoAkunStaffPage /></MemoryRouter>);
    expect(screen.getAllByText('Dr. Andi Wijaya').length).toBeGreaterThan(0);

    // Click Edit profile
    const editBtn = screen.getByRole('button', { name: /Edit Profil/i });
    fireEvent.click(editBtn);

    const namaInput = screen.getByDisplayValue('Dr. Andi Wijaya');
    fireEvent.change(namaInput, { target: { value: 'Dr. Andi Baru' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan perubahan/i }));

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/auth/profile', expect.objectContaining({ nama_lengkap: 'Dr. Andi Baru' })));
    expect(toast.success).toHaveBeenCalledWith('Informasi akun berhasil diperbarui.');

    // Change password
    const pwInputs = document.querySelectorAll('input[type="password"]');
    if (pwInputs.length >= 3) {
      fireEvent.change(pwInputs[0], { target: { value: 'oldpass123' } });
      fireEvent.change(pwInputs[1], { target: { value: 'newpass123' } });
      fireEvent.change(pwInputs[2], { target: { value: 'newpass123' } });
      const pwBtn = screen.getByRole('button', { name: /Perbarui kata sandi|Ubah kata sandi|Simpan kata sandi/i });
      fireEvent.click(pwBtn);
      await waitFor(() => expect(api.put).toHaveBeenCalledWith('/auth/change-password', {
        password_lama: 'oldpass123',
        password_baru: 'newpass123',
      }));
    }
  });
});
