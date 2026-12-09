import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ToeflDaftarPage from '../src/pages/toefl/ToeflDaftarPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: {
    nama_lengkap: 'Peserta Uji',
    email: 'peserta@example.test',
    tipe_pengguna: 'mahasiswa',
    foto_profil: 'uploads/foto.jpg',
    nik: '1234567890123456',
    tempat_lahir: 'Padang',
    tanggal_lahir: '1995-01-01',
    jenis_kelamin: 'L',
    no_hp: '08123456789',
    nim: '2311523001',
    program_studi: 'Sastra Inggris',
  },
}));
const session = {
  id: 8,
  nama_sesi: 'TOEFL Mei',
  tanggal: '2027-05-10T00:00:00.000Z',
  waktu: '08:00',
  waktu_selesai: '11:00',
  lokasi: 'Aula',
  kuota: 20,
  kuotaTerisi: 4,
};

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/ui/Modal.jsx', () => ({
  default: ({ children }) => <div role="dialog">{children}</div>,
}));

describe('ToeflDaftarPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.get.mockImplementation((path) => {
      if (path === '/toefl/data-diri') {
        return Promise.resolve({
          data: {
            data: {
              nama_lengkap: 'Peserta Uji',
              email: 'peserta@example.test',
              nik: '1234567890123456',
              tempat_lahir: 'Padang',
              tanggal_lahir: '1995-01-01',
              jenis_kelamin: 'L',
              no_hp: '08123456789',
              nim: '2311523001',
              program_studi: 'Sastra Inggris',
            },
          },
        });
      }
      if (path === '/toefl/jadwal') {
        return Promise.resolve({
          data: { data: [session] },
        });
      }
      if (path === '/toefl/jadwal/8') return Promise.resolve({ data: { data: session } });
      if (path === '/toefl/my-pendaftaran') return Promise.resolve({ data: { data: [] } });
      if (path === '/toefl/tarif') {
        return Promise.resolve({
          data: { data: { saya: { nominal: 150000, tipe_pengguna: 'mahasiswa' } } },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });
  });

  it('requires an available session and explicit confirmation before showing the registration form', async () => {
    render(
      <MemoryRouter>
        <ToeflDaftarPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /TOEFL Mei/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Konfirmasi Pendaftaran' }));

    expect(await screen.findByText('Periksa pendaftaran Anda')).toBeInTheDocument();
    const createInvoiceButton = screen.getByRole('button', { name: 'Buat Tagihan Pembayaran' });
    expect(createInvoiceButton).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Saya telah memeriksa data dan jadwal ujian.' }));
    expect(createInvoiceButton).toBeEnabled();
    expect(screen.getAllByText('TOEFL Mei')).toHaveLength(2);
  });
});
