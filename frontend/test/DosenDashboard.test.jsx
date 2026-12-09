import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import DosenDashboard from '../src/pages/dashboard/DosenDashboard.jsx';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const mocks = vi.hoisted(() => ({
  user: { id_pengguna: 5, nama_lengkap: 'Dr. Andi Wijaya', role: 'pengajar' },
  get: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('../src/services/api.js', () => ({
  default: { get: mocks.get },
}));

const todayIso = new Date().toISOString().slice(0, 10);

function makeDosenPayload() {
  return {
    stats: {
      kelas_diampu: 2,
      peserta_total: 24,
    },
    minggu: {
      mulai: todayIso,
      selesai: todayIso,
    },
    minggu_ini: [
      {
        id_pertemuan: 1,
        id_kelas: 4,
        nama_kelas: 'TOEFL Intensif A',
        pertemuan_ke: 3,
        tanggal: todayIso,
        jam_mulai: '08:00',
        jam_selesai: '10:00',
        ruang: 'Ruang 101',
        status: 'berlangsung',
      },
    ],
    berikutnya: [
      {
        id_pertemuan: 1,
        id_kelas: 4,
        nama_kelas: 'TOEFL Intensif A',
        pertemuan_ke: 3,
        tanggal: todayIso,
        hari: 'Rabu',
        jam_mulai: '08:00',
        jam_selesai: '10:00',
        ruang: 'Ruang 101',
        topik: 'Listening Part A',
      },
    ],
    kelas: [
      {
        id_kelas: 4,
        nama_kelas: 'TOEFL Intensif A',
        jenis_pelatihan: 'toefl',
        tipe_kelas: 'intensif',
        status: 'berjalan',
        peserta: 12,
        jumlah_pertemuan: 8,
        pertemuan: [
          { id_pertemuan: 10, pertemuan_ke: 1, tanggal: todayIso, status: 'selesai', status_presensi: 'ditutup', hadir: 10 },
          { id_pertemuan: 11, pertemuan_ke: 2, tanggal: todayIso, status: 'selesai', status_presensi: 'ditutup', hadir: 11 },
        ],
      },
    ],
    tugas: {
      presensi_belum: [
        { id_pertemuan: 12, id_kelas: 4, nama_kelas: 'TOEFL Intensif A', pertemuan_ke: 3, tanggal: todayIso },
      ],
      nilai_belum: [
        { id_kelas: 4, nama_kelas: 'TOEFL Intensif A', belum_dinilai: 5 },
      ],
    },
    beban: {
      jam_bulan_ini: 12.5,
    },
    kegiatan_minggu_ini: [
      {
        id_kegiatan: 1,
        judul: 'Rapat Prodi',
        tanggal: todayIso,
        jam_mulai: '13:00',
        jam_selesai: '14:00',
      },
    ],
    toefl: {
      total_sesi: 2,
      sesi_belum_dinilai: 1,
      peserta_belum_dinilai: 4,
      daftar: [
        { id_sesi: 1, nama_sesi: 'TOEFL Des', status: 'selesai', tanggal: todayIso, peserta: 20 },
      ],
      perlu_dinilai: [
        { id_sesi: 1, nama_sesi: 'TOEFL Des', belum_dinilai: 4 },
      ],
    },
    penerjemahan: {
      total: 3,
      aktif: 1,
      baru: 1,
      revisi: 0,
      selesai: 2,
      daftar_aktif: [
        {
          id_job: 1,
          pemohon: 'Mahasiswa B',
          jenis_dokumen: 'Abstrak Jurnal',
          bahasa: 'Indonesia → Inggris',
          status: 'ditugaskan',
          tenggat: todayIso,
          waktu: { label: '2 hari lagi', tenggat: todayIso },
        },
      ],
      daftar: [
        {
          id_job: 1,
          pemohon: 'Mahasiswa B',
          jenis_dokumen: 'Abstrak Jurnal',
          bahasa: 'Indonesia → Inggris',
          status: 'ditugaskan',
          tenggat: todayIso,
          waktu: { label: '2 hari lagi', tenggat: todayIso },
        },
      ],
    },
    kuesioner: {
      total_responden: 10,
      rata_rata: 4.6,
      komentar_terbaru: [
        { id_kuesioner: 1, nama_kelas: 'TOEFL Intensif A', komentar: 'Penjelasan sangat jelas', tanggal: todayIso },
      ],
    },
  };
}

describe('DosenDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows error state and retries when API fails', async () => {
    mocks.get.mockRejectedValueOnce(new Error('Network error'));

    render(
      <MemoryRouter>
        <DosenDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Gagal memuat dashboard/i)).toBeInTheDocument();
    });

    mocks.get.mockResolvedValueOnce({ data: { data: makeDosenPayload() } });
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));

    await waitFor(() => {
      expect(screen.getByText(/Selamat/)).toBeInTheDocument();
    });
  });

  it('renders upcoming class, tasks, schedule timeline, TOEFL, translation, and kuesioner', async () => {
    mocks.get.mockResolvedValue({ data: { data: makeDosenPayload() } });

    render(
      <MemoryRouter>
        <DosenDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Listening Part A', { exact: false })).toBeInTheDocument();
    });

    expect(screen.getAllByText('TOEFL Intensif A').length).toBeGreaterThan(0);
    expect(screen.getByText('Mahasiswa B')).toBeInTheDocument();
    expect(screen.getByText(/Penjelasan sangat jelas/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Buka presensi/i })).toHaveAttribute(
      'href',
      '/dashboard/dosen/kelas/4/presensi/1',
    );
  });
});
