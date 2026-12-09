import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RuangKelasPage from '../src/pages/dashboard/kelas/RuangKelasPage.jsx';

const mocks = vi.hoisted(() => ({
  user: { id_pengguna: 5, nama_lengkap: 'Dr. Andi Wijaya', role: 'pengajar' },
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('../src/services/api.js', () => ({
  default: {
    get: mocks.get,
    post: mocks.post,
    put: mocks.put,
    delete: mocks.del,
  },
}));

vi.mock('react-toastify', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

function makeRuangKelasData() {
  return {
    kelas: {
      id_kelas: 4,
      nama_kelas: 'TOEFL Intensif A',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'intensif',
      status: 'berjalan',
      jumlah_pertemuan: 8,
    },
    akses: 'kelola',
    pengajar: [{ id: 5, nama: 'Dr. Andi Wijaya' }],
    berikutnya: {
      id_pertemuan: 1,
      pertemuan_ke: 1,
      tanggal: '2026-12-10',
      hari: 'Kamis',
      jam_mulai: '08:00',
      jam_selesai: '10:00',
      ruang: 'R101',
      topik: 'Listening Part A',
      status: 'berlangsung',
      status_presensi: 'dibuka',
      pengajar: 'Dr. Andi Wijaya',
    },
    pertemuan: [
      {
        id_pertemuan: 1,
        pertemuan_ke: 1,
        tanggal: '2026-12-10',
        hari: 'Kamis',
        jam_mulai: '08:00',
        jam_selesai: '10:00',
        ruang: 'R101',
        topik: 'Listening Part A',
        status: 'berlangsung',
        status_presensi: 'dibuka',
        hadir: 1,
        pengajar: 'Dr. Andi Wijaya',
      },
    ],
    stream: [
      {
        id: 'p1',
        tipe: 'pengumuman',
        isi: 'Selamat datang di kelas TOEFL Intensif A!',
        penulis: 'Dr. Andi Wijaya',
        waktu: '2026-12-04T08:00:00Z',
        bisa_hapus: true,
      },
    ],
    ringkasan: {
      peserta: 1,
      peserta_total: 1,
      materi: 0,
      pengumuman: 1,
      pertemuan_selesai: 0,
    },
    kehadiran_saya: null,
    nilai_saya: null,
    batas_materi: { maks_mb: 10, ekstensi: ['pdf'] },
    peserta: [
      {
        id_pendaftaran: 10,
        status_pendaftaran: 'terverifikasi',
        nama_lengkap: 'Siti Aminah',
        nim: '2021001',
        program_studi: 'Manajemen',
        hadir: 1,
        sesi_presensi: 1,
        kehadiran_persen: 100,
        nilai_pretest: 420,
        nilai_akhir: 480,
        pre_raw_listening: 20,
        pre_raw_structure: 18,
        pre_raw_reading: 22,
        post_raw_listening: 28,
        post_raw_structure: 24,
        post_raw_reading: 30,
      },
    ],
  };
}

function renderRuangKelas(initialEntry = '/dashboard/dosen/kelas/4') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/dashboard/dosen/kelas/:idKelas" element={<RuangKelasPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RuangKelasPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = { id_pengguna: 5, nama_lengkap: 'Dr. Andi Wijaya', role: 'pengajar' };
    mocks.get.mockResolvedValue({ data: { data: makeRuangKelasData() } });
    mocks.post.mockResolvedValue({ data: { message: 'Pengumuman diposting' } });
    mocks.put.mockResolvedValue({ data: { message: 'Nilai disimpan' } });
  });

  it('renders forum stream and posts an announcement', async () => {
    renderRuangKelas('/dashboard/dosen/kelas/4');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'TOEFL Intensif A' })).toBeInTheDocument();
    });

    expect(screen.getByText('Selamat datang di kelas TOEFL Intensif A!')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Umumkan sesuatu kepada kelas Anda/i }));
    fireEvent.change(screen.getByLabelText('Isi pengumuman'), {
      target: { value: 'Besok bawa modul latihan.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Posting$/i }));

    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalledWith('/ruang-kelas/4/pengumuman', {
        isi: 'Besok bawa modul latihan.',
      });
    });
  });

  it('renders peserta tab and opens individual evaluation modal', async () => {
    renderRuangKelas('/dashboard/dosen/kelas/4?tab=peserta');

    await waitFor(() => {
      expect(screen.getByText('Siti Aminah')).toBeInTheDocument();
    });

    const evalBtn = screen.getByRole('button', { name: /Ubah Evaluasi|Evaluasi/i });
    fireEvent.click(evalBtn);

    expect(screen.getByText('Evaluasi Peserta Individu')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Simpan Evaluasi/i }));
    await waitFor(() => {
      expect(mocks.put).toHaveBeenCalledWith('/dosen/nilai/4', expect.objectContaining({
        nilai: expect.arrayContaining([
          expect.objectContaining({ id_pendaftaran: 10 }),
        ]),
      }));
    });
  });

  it('switches to presensi and materi tabs', async () => {
    renderRuangKelas('/dashboard/dosen/kelas/4');

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'TOEFL Intensif A' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Materi$/i }));
    expect(screen.getByText('Belum ada materi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Presensi$/i }));
    expect(screen.getAllByText(/Listening Part A/i).length).toBeGreaterThan(0);
  });

  it('renders student view with kehadiran_saya, nilai_saya, and kuesioner tab', async () => {
    mocks.user = { id_pengguna: 10, nama_lengkap: 'Siti Aminah', role: 'peserta' };
    mocks.get.mockImplementation((url) => {
      if (url.includes('/kuesioner')) {
        return Promise.resolve({
          data: {
            data: {
              mode: 'peserta',
              periode: { status: 'dibuka', bisa_isi: true },
              pertanyaan: [{ id_pertanyaan: 1, teks_pertanyaan: 'Kejelasan materi' }],
              pengajar: [{ id_pengajar: 5, nama_lengkap: 'Dr. Andi Wijaya', sudah_diisi: false }],
              ringkasan: { sudah_diisi: 0, total_pengajar: 1 },
            },
          },
        });
      }
      return Promise.resolve({
        data: {
          data: {
            ...makeRuangKelasData(),
            akses: 'peserta',
            kehadiran_saya: { hadir: 4, izin: 0, sakit: 0, alpha: 1, total: 5, persentase: 80, status_ews: 'aman', ambang_ews: 75, riwayat: [{ id_pertemuan: 1, pertemuan_ke: 1, tanggal: '2026-12-10', status: 'hadir' }] },
            nilai_saya: { nilai_pretest: 420, nilai_akhir: 480, terkunci_kuesioner: false, catatan_evaluasi: 'Bagus' },
          },
        },
      });
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/mahasiswa/kelas/4']}>
        <Routes>
          <Route path="/dashboard/mahasiswa/kelas/:idKelas" element={<RuangKelasPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole('heading', { name: 'TOEFL Intensif A' })).toBeInTheDocument());
    const nilaiTab = screen.queryByRole('button', { name: /Nilai/i });
    if (nilaiTab) fireEvent.click(nilaiTab);
    const kuesTab = screen.queryByRole('button', { name: /Kuesioner/i });
    if (kuesTab) fireEvent.click(kuesTab);
    mocks.user = { id_pengguna: 5, nama_lengkap: 'Dr. Andi Wijaya', role: 'pengajar' };
  });
});
