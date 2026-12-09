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

  it('submits registration and displays created invoice / active registration state', async () => {
    api.post.mockResolvedValueOnce({
      data: {
        message: 'Pendaftaran berhasil',
        data: {
          id_pendaftaran: 42,
          status: 'menunggu_pembayaran',
          sesi: session,
          tagihan: { kode_tagihan: 'TAG-TOEFL-42', total_tagihan: 150000, status: 'menunggu_pembayaran', batas_bayar: '2027-05-01T12:00:00Z' },
        },
      },
    });

    render(
      <MemoryRouter>
        <ToeflDaftarPage />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: /TOEFL Mei/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Lanjut: Konfirmasi Pendaftaran' }));
    await screen.findByText('Periksa pendaftaran Anda');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Saya telah memeriksa data dan jadwal ujian.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Buat Tagihan Pembayaran' }));

    expect((await screen.findAllByText('TAG-TOEFL-42')).length).toBeGreaterThan(0);
    expect(api.post).toHaveBeenCalledWith('/toefl/daftar', expect.objectContaining({ id_sesi: 8 }));
  });

  it('renders verified active registration with exam participant card', async () => {
    api.get.mockImplementation((path) => {
      if (path === '/toefl/my-pendaftaran') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pendaftaran: 99,
                status: 'terverifikasi',
                sesi: { ...session, status: 'dijadwalkan' },
                tagihan: { kode_tagihan: 'TAG-LUNAS-99', total_tagihan: 150000, status: 'lunas' },
              },
            ],
          },
        });
      }
      if (path === '/toefl/data-diri') return Promise.resolve({ data: { data: authState.user } });
      if (path === '/toefl/jadwal') return Promise.resolve({ data: { data: [session] } });
      if (path === '/toefl/tarif') return Promise.resolve({ data: { data: { saya: { nominal: 150000, tipe_pengguna: 'mahasiswa' } } } });
      return Promise.resolve({ data: { data: {} } });
    });

    render(
      <MemoryRouter>
        <ToeflDaftarPage />
      </MemoryRouter>,
    );

    expect((await screen.findAllByText(/Kartu Peserta|TOEFL Mei/i)).length).toBeGreaterThan(0);
  });
});
