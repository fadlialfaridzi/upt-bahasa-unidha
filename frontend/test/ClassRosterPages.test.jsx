import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MahasiswaKelasSayaPage from '../src/pages/dashboard/mahasiswa/MahasiswaKelasSayaPage.jsx';
import KelasSayaPage from '../src/pages/dashboard/dosen/KelasSayaPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title, text, action }) => <section><h2>{title}</h2><p>{text}</p>{action}</section>,
  PageHeader: ({ title, action }) => <header><h1>{title}</h1>{action}</header>,
}));
vi.mock('../src/components/dashboard/Pelatihan.jsx', () => ({
  Meter: ({ label }) => <div>{label}</div>,
}));
vi.mock('../src/pages/dashboard/mahasiswa/DaftarPelatihanModal.jsx', () => ({
  default: () => null,
}));

const classEnrollment = (id, name, status) => ({
  id_pendaftaran: id,
  tanggal_daftar: `2026-12-0${id}T00:00:00.000Z`,
  nilai_pretest: 300,
  nilai_akhir: 350,
  perlu_kuesioner: false,
  kelas: {
    id_kelas: id,
    nama_kelas: name,
    status,
    jenis_pelatihan: 'toefl',
    tipe_kelas: 'kelas',
    jumlah_pertemuan: 20,
    pengajar: ['Dosen A'],
    pertemuan: [],
    total_materi: 4,
  },
});

describe('MahasiswaKelasSayaPage', () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it('filters active and completed class cards and links to the selected classroom', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [
          classEnrollment(1, 'Kelas TOEFL Aktif', 'berjalan'),
          classEnrollment(2, 'Kelas TOEFL Arsip', 'selesai'),
        ],
      },
    });
    render(
      <MemoryRouter>
        <MahasiswaKelasSayaPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Kelas TOEFL Aktif')).toBeInTheDocument();
    expect(screen.getByText('Kelas TOEFL Arsip')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Kelas TOEFL Aktif/ })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/kelas/1',
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter status kelas' }), {
      target: { value: 'selesai' },
    });
    expect(screen.queryByText('Kelas TOEFL Aktif')).not.toBeInTheDocument();
    expect(screen.getByText('Kelas TOEFL Arsip')).toBeInTheDocument();
  });
});

describe('KelasSayaPage', () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it('shows lecturer class links and filters archived classes by status', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          kelas: [
            {
              id_kelas: 11,
              nama_kelas: 'Kelas Dosen Berjalan',
              jenis_pelatihan: 'toefl',
              tipe_kelas: 'kelas',
              status: 'berjalan',
              tanggal_mulai: '2026-12-01T00:00:00.000Z',
              peserta: 5,
              kuota_maks: 20,
              pertemuan_selesai: 2,
              jumlah_pertemuan: 20,
              kehadiran: 80,
              nilai_belum: 1,
              pertemuan: [],
            },
            {
              id_kelas: 12,
              nama_kelas: 'Kelas Dosen Selesai',
              jenis_pelatihan: 'ielts',
              tipe_kelas: 'intensif',
              status: 'selesai',
              tanggal_mulai: '2026-11-01T00:00:00.000Z',
              peserta: 3,
              kuota_maks: 10,
              pertemuan_selesai: 8,
              jumlah_pertemuan: 8,
              kehadiran: null,
              nilai_belum: 0,
              pertemuan: [],
            },
          ],
        },
      },
    });
    render(
      <MemoryRouter>
        <KelasSayaPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Kelas Dosen Berjalan')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Input nilai/ })).toHaveAttribute(
      'href',
      '/dashboard/dosen/kelas/11?tab=nilai',
    );
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter status kelas' }), {
      target: { value: 'selesai' },
    });
    expect(screen.queryByText('Kelas Dosen Berjalan')).not.toBeInTheDocument();
    expect(screen.getByText('Kelas Dosen Selesai')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Arsip kelas/ })).toHaveAttribute(
      'href',
      '/dashboard/dosen/kelas/12',
    );
  });
});
