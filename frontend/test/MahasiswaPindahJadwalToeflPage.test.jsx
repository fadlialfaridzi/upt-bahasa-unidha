import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import MahasiswaPindahJadwalToeflPage from '../src/pages/dashboard/mahasiswa/MahasiswaPindahJadwalToeflPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('react-toastify', () => ({ toast }));

describe('MahasiswaPindahJadwalToeflPage', () => {
  const sessionDate = (daysAhead) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + daysAhead);
    return date.toISOString();
  };

  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    api.get.mockImplementation((path) => {
      if (path === '/toefl/my-pendaftaran') {
        return Promise.resolve({
          data: {
            data: [{
              id_pendaftaran: 5,
              status: 'terverifikasi',
              sesi: {
                id_sesi: 10,
                nama_sesi: 'Sesi asal',
                status: 'dijadwalkan',
                tanggal: sessionDate(50),
                jam_mulai: '08:00',
                ruang: 'Aula',
              },
            }],
          },
        });
      }
      if (path === '/toefl/jadwal') {
        return Promise.resolve({
          data: {
            data: [{
              id: 20,
              nama_sesi: 'Sesi tujuan',
              tanggal: sessionDate(80),
              jam_mulai: '09:00',
              kuota: 20,
              kuotaTerisi: 12,
            }],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    api.post.mockResolvedValue({ data: {} });
  });

  it('submits a schedule change with the selected available session and trimmed reason', async () => {
    render(
      <MemoryRouter>
        <MahasiswaPindahJadwalToeflPage />
      </MemoryRouter>,
    );

    const target = await screen.findByRole('combobox', { name: 'Pilih sesi tujuan *' });
    fireEvent.change(target, { target: { value: '20' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Alasan pindah jadwal *' }), {
      target: { value: '  Ada keperluan keluarga  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ajukan pindah jadwal' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/toefl/pendaftaran/5/pindah-jadwal',
        { id_sesi_tujuan: 20, alasan: 'Ada keperluan keluarga' },
      );
    });
    expect(toast.success).toHaveBeenCalledWith(
      'Pengajuan pindah jadwal dikirim dan menunggu persetujuan admin.',
    );
  });
});
