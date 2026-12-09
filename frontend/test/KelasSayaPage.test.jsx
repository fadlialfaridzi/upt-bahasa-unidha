import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import KelasSayaPage from '../src/pages/dashboard/dosen/KelasSayaPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

describe('KelasSayaPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: {
          kelas: [
            {
              id_kelas: 10,
              nama_kelas: 'TOEFL Aktif',
              status: 'berjalan',
              jenis_pelatihan: 'toefl_preparation',
              tipe_kelas: 'reguler',
              peserta: 8,
              kuota_maks: 12,
              pertemuan_selesai: 2,
              jumlah_pertemuan: 8,
              kehadiran: 90,
              nilai_belum: 1,
              pertemuan: [],
            },
            {
              id_kelas: 11,
              nama_kelas: 'IELTS Arsip',
              status: 'selesai',
              jenis_pelatihan: 'ielts',
              tipe_kelas: 'reguler',
              peserta: 5,
              kuota_maks: 10,
              pertemuan_selesai: 8,
              jumlah_pertemuan: 8,
              kehadiran: 100,
              nilai_belum: 0,
              pertemuan: [],
            },
          ],
        },
      },
    });
  });

  it('filters assigned classes and links directly to the selected class workspace', async () => {
    render(
      <MemoryRouter>
        <KelasSayaPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'TOEFL Aktif' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'IELTS Arsip' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Input nilai' })).toHaveAttribute(
      'href',
      '/dashboard/dosen/kelas/10?tab=nilai',
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter status kelas' }), {
      target: { value: 'selesai' },
    });
    expect(screen.queryByRole('heading', { name: 'TOEFL Aktif' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'IELTS Arsip' })).toBeInTheDocument();
  });
});
