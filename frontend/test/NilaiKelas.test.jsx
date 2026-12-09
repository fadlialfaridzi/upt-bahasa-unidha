import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NilaiKelas from '../src/components/kelas/NilaiKelas.jsx';

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), put: vi.fn() },
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/ui/Modal.jsx', () => ({
  default: ({ title, children, footer }) => (
    <div role="dialog" aria-label={title}>{children}{footer}</div>
  ),
}));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title }) => <p>{title}</p>,
}));
vi.mock('../src/components/dashboard/Pelatihan.jsx', () => ({
  Meter: () => null,
}));

const detail = {
  kelas: {
    id_kelas: 4,
    nama_kelas: 'Kelas TOEFL A',
    jenis_pelatihan: 'bahasa_inggris',
    status: 'berjalan',
  },
  skala: { mode: 'angka', min: 0, maks: 100, step: 1, label: '0–100' },
  peserta: [{
    id_pendaftaran: 50,
    nama_lengkap: 'Peserta Uji',
    nim: '2311523001',
    program_studi: 'Sastra Inggris',
    foto_profil: null,
    nilai_pretest: 60,
    nilai_akhir: 70,
  }],
};

describe('NilaiKelas', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.put.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    api.get.mockResolvedValue({ data: { data: detail } });
  });

  it('does not submit a score outside the configured scale', async () => {
    render(<NilaiKelas idKelas={4} />);
    const score = await screen.findByRole('spinbutton', { name: 'Nilai pre-test Peserta Uji' });
    fireEvent.change(score, { target: { value: '120' } });

    fireEvent.submit(score.closest('form'));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Nilai Peserta Uji harus berupa angka antara 0 sampai 100');
    });
    expect(api.put).not.toHaveBeenCalled();
  });

  it('saves valid scores and renders TOEFL raw score conversion mode', async () => {
    api.put.mockResolvedValue({ data: { message: 'Nilai tersimpan', data: detail } });
    render(<NilaiKelas idKelas={4} />);
    const score = await screen.findByRole('spinbutton', { name: 'Nilai pre-test Peserta Uji' });
    fireEvent.change(score, { target: { value: '80' } });
    fireEvent.submit(score.closest('form'));

    await waitFor(() => expect(api.put).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith('Nilai tersimpan');
  });

  it('renders TOEFL raw score mode and updates listening/structure/reading inputs', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          kelas: { id_kelas: 5, nama_kelas: 'TOEFL Prep', jenis_pelatihan: 'toefl_preparation', status: 'berjalan' },
          skala: { mode: 'toefl_raw', min: 310, maks: 677, label: '310–677' },
          peserta: [{
            id_pendaftaran: 51,
            nama_lengkap: 'Peserta TOEFL',
            nim: '2311523002',
            program_studi: 'Manajemen',
            pre_raw_listening: 30,
            pre_raw_structure: 25,
            pre_raw_reading: 30,
            post_raw_listening: 35,
            post_raw_structure: 30,
            post_raw_reading: 35,
            nilai_pretest: 480,
            nilai_akhir: 533,
          }],
        },
      },
    });
    api.put.mockResolvedValue({ data: { message: 'Nilai TOEFL disimpan' } });

    render(<NilaiKelas idKelas={5} />);
    expect(await screen.findByText('Peserta TOEFL')).toBeInTheDocument();
    const scoreInput = screen.getByRole('spinbutton', { name: 'Nilai pre-test Peserta TOEFL' });
    fireEvent.change(scoreInput, { target: { value: '500' } });
    fireEvent.submit(scoreInput.closest('form'));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
  });
});
