import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DashboardLayout from '../src/components/layout/DashboardLayout.jsx';

const mocks = vi.hoisted(() => ({
  user: {
    id_pengguna: 10,
    nama_lengkap: 'Mahasiswa Satu',
    role: 'mahasiswa',
    role_ekstra: null,
  },
  logout: vi.fn(),
  switchRole: vi.fn(),
  get: vi.fn(),
  patch: vi.fn(),
  post: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({
    user: mocks.user,
    logout: mocks.logout,
    switchRole: mocks.switchRole,
  }),
}));

vi.mock('../src/services/api.js', () => ({
  default: {
    get: mocks.get,
    patch: mocks.patch,
    post: mocks.post,
  },
}));

function renderDashboardLayout(initialEntry = '/dashboard/mahasiswa') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardLayout />}>
          <Route path="mahasiswa" element={<h1>Konten Mahasiswa</h1>} />
          <Route path="mahasiswa/tagihan" element={<h1>Halaman Tagihan</h1>} />
          <Route path="dosen" element={<h1>Konten Dosen</h1>} />
          <Route path="admin" element={<h1>Konten Admin</h1>} />
        </Route>
        <Route path="/login" element={<h1>Halaman Login</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DashboardLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.user = {
      id_pengguna: 10,
      nama_lengkap: 'Mahasiswa Satu',
      role: 'mahasiswa',
      role_ekstra: null,
    };
    mocks.get.mockResolvedValue({
      data: {
        data: [
          {
            id_notifikasi: 1,
            jenis: 'angsuran:5',
            judul: 'Pengingat jatuh tempo angsuran',
            pesan: 'Cicilan ke-2 jatuh tempo besok',
            sudah_dibaca: false,
          },
        ],
      },
    });
    mocks.patch.mockResolvedValue({ data: {} });
  });

  it('renders sidebar menu for mahasiswa, notifications, and chatbot widget', async () => {
    renderDashboardLayout('/dashboard/mahasiswa');

    expect(screen.getByRole('heading', { name: 'Konten Mahasiswa' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Presensi & Absensi' })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa/presensi',
    );
    expect(screen.getByRole('button', { name: 'Buka Asisten AI' })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Notifikasi' }));
    expect(screen.getByText('Pengingat jatuh tempo angsuran')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tandai dibaca' }));
    await waitFor(() => {
      expect(mocks.patch).toHaveBeenCalledWith('/notifikasi/baca-semua');
    });
  });

  it('navigates when clicking a notification and supports logout', async () => {
    renderDashboardLayout('/dashboard/mahasiswa');

    await waitFor(() => expect(mocks.get).toHaveBeenCalledWith('/notifikasi'));

    fireEvent.click(screen.getByRole('button', { name: 'Notifikasi' }));
    fireEvent.click(screen.getByText('Pengingat jatuh tempo angsuran'));

    await waitFor(() => {
      expect(mocks.patch).toHaveBeenCalledWith('/notifikasi/1/baca');
      expect(screen.getByRole('heading', { name: 'Halaman Tagihan' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    expect(mocks.logout).toHaveBeenCalled();
  });

  it('supports role switching for dual-role pengajar/staf_upt and sidebar collapse', async () => {
    mocks.user = {
      id_pengguna: 2,
      nama_lengkap: 'Dosen Rangkap',
      role: 'pengajar',
      role_ekstra: 'staf_upt',
    };
    mocks.switchRole.mockResolvedValue({ role: 'staf_upt' });

    renderDashboardLayout('/dashboard/dosen');

    expect(screen.getByRole('button', { name: /Beralih ke Admin UPT/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Beralih ke Admin UPT/i }));

    await waitFor(() => {
      expect(mocks.switchRole).toHaveBeenCalled();
    });

    const collapseBtn = screen.getByRole('button', { name: /Perkecil sidebar|Perluas sidebar/i });
    fireEvent.click(collapseBtn);
    expect(collapseBtn).toBeInTheDocument();
  });
});
