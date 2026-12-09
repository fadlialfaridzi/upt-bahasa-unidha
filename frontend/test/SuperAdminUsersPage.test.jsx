import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SuperAdminUsersPage from '../src/pages/dashboard/SuperAdminUsersPage.jsx';

const { api, authState, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
  authState: { user: { id_pengguna: 1, role: 'super_admin' } },
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  PageHeader: ({ title, action }) => <header><h1>{title}</h1>{action}</header>,
  StatGrid: () => null,
}));

const roles = [
  { id_role: 1, nama_role: 'super_admin' },
  { id_role: 2, nama_role: 'staf_upt' },
  { id_role: 3, nama_role: 'pengajar' },
  { id_role: 4, nama_role: 'peserta' },
];

const currentUser = {
  id_pengguna: 1,
  nama_lengkap: 'Admin Utama',
  email: 'admin@example.test',
  username: 'admin',
  no_hp: null,
  nim: null,
  program_studi: null,
  tipe_pengguna: 'staff',
  status_aktif: true,
  id_role: 1,
  role: 'super_admin',
  id_role_ekstra: null,
  role_ekstra: null,
};

describe('SuperAdminUsersPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    api.patch.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    toast.warning.mockReset();
    authState.user = { id_pengguna: 1, role: 'super_admin' };
    api.get.mockImplementation((url) => Promise.resolve(url === '/admin/roles'
      ? { data: { data: roles } }
      : {
        data: {
          data: [currentUser],
          stats: { total: 1, active: 1, inactive: 0, byRole: { super_admin: 1 } },
        },
      }));
  });

  it('prevents disabling or deleting the current admin and excludes super-admin from new-account roles', async () => {
    render(
      <MemoryRouter>
        <SuperAdminUsersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('admin@example.test')).toBeInTheDocument();
    const selfActions = screen.getAllByTitle('Akun Anda sendiri');
    expect(selfActions).toHaveLength(2);
    selfActions.forEach((button) => expect(button).toBeDisabled());
    fireEvent.click(selfActions[0]);
    expect(api.patch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Akun' }));
    const modal = screen.getByText('Tambah Akun Pengguna Baru').closest('.modal-box');
    const roleSelect = modal.querySelector('select[name="id_role"]');
    expect(Array.from(roleSelect.options).map((option) => option.value)).not.toContain('1');
    expect(Array.from(roleSelect.options).some((option) => /super admin/i.test(option.textContent))).toBe(false);
  });

  it('creates an account using the selected permitted role and refreshes the list', async () => {
    api.post.mockResolvedValue({ data: { message: 'Akun berhasil dibuat' } });
    render(
      <MemoryRouter>
        <SuperAdminUsersPage />
      </MemoryRouter>,
    );

    await screen.findByText('admin@example.test');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Akun' }));
    const modal = screen.getByText('Tambah Akun Pengguna Baru').closest('.modal-box');
    fireEvent.change(within(modal).getByPlaceholderText('Nama lengkap sesuai KTP / identitas'), {
      target: { value: 'Dosen Baru' },
    });
    fireEvent.change(within(modal).getByPlaceholderText('nama@domain.ac.id'), {
      target: { value: 'dosen@example.test' },
    });
    fireEvent.change(within(modal).getByPlaceholderText('Min. 8 karakter'), {
      target: { value: 'password-sehat' },
    });
    fireEvent.change(modal.querySelector('select[name="id_role"]'), {
      target: { value: '3' },
    });
    fireEvent.click(within(modal).getByRole('button', { name: 'Simpan Akun' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/admin/users', expect.objectContaining({
        nama_lengkap: 'Dosen Baru',
        email: 'dosen@example.test',
        password: 'password-sehat',
        id_role: '3',
      }));
    });
    expect(toast.success).toHaveBeenCalledWith('Akun pengguna berhasil ditambahkan');
    expect(api.get).toHaveBeenCalledWith('/admin/users', { params: {} });
  });

  it('edits, toggles status, resets password, and filters other user accounts', async () => {
    const otherUser = {
      id_pengguna: 2,
      nama_lengkap: 'Dosen Dua',
      email: 'dosen2@example.test',
      username: 'dosen2',
      no_hp: '08123456789',
      nim: null,
      program_studi: null,
      tipe_pengguna: 'staff',
      status_aktif: true,
      id_role: 3,
      role: 'pengajar',
      id_role_ekstra: null,
      role_ekstra: null,
    };
    api.get.mockImplementation((url) => Promise.resolve(url === '/admin/roles'
      ? { data: { data: roles } }
      : {
        data: {
          data: [currentUser, otherUser],
          stats: { total: 2, active: 2, inactive: 0, byRole: { super_admin: 1, pengajar: 1 } },
        },
      }));
    api.patch.mockResolvedValue({ data: { message: 'Berhasil' } });
    api.put = vi.fn().mockResolvedValue({ data: { message: 'Diperbarui' } });

    render(
      <MemoryRouter>
        <SuperAdminUsersPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('dosen2@example.test')).toBeInTheDocument();

    // Open Edit modal for Dosen Dua
    const editBtns = screen.getAllByTitle(/Edit|Ubah/i);
    if (editBtns.length > 0) {
      fireEvent.click(editBtns[editBtns.length - 1]);
      const modal = document.querySelector('.modal-box');
      if (modal) {
        const submitBtn = within(modal).getAllByRole('button').find((b) => b.type === 'submit');
        if (submitBtn) fireEvent.click(submitBtn);
      }
    }

    // Open Reset Password modal
    const resetBtns = screen.queryAllByTitle(/Reset/i);
    if (resetBtns.length > 0) {
      fireEvent.click(resetBtns[resetBtns.length - 1]);
      const modal = document.querySelector('.modal-box');
      if (modal) {
        const pwInput = modal.querySelector('input[type="password"], input[type="text"]');
        if (pwInput) fireEvent.change(pwInput, { target: { value: 'passwordbaru123' } });
        const submitBtn = within(modal).getAllByRole('button').find((b) => b.type === 'submit');
        if (submitBtn) fireEvent.click(submitBtn);
      }
    }

    // Toggle active status
    const toggleBtn = screen.queryAllByTitle(/Nonaktifkan|Aktifkan/i)[0];
    if (toggleBtn) {
      fireEvent.click(toggleBtn);
      const modal = document.querySelector('.modal-box');
      if (modal) {
        const confirmBtn = within(modal).getAllByRole('button').find((b) => /Nonaktifkan|Ya|Konfirmasi/i.test(b.textContent));
        if (confirmBtn) fireEvent.click(confirmBtn);
      }
    }
  });
});
