import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import RegisterPage from '../src/pages/auth/RegisterPage.jsx';

const authActions = vi.hoisted(() => ({
  register: vi.fn(),
  requestRegistrationOtp: vi.fn(),
  verifyRegistrationOtp: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => authActions,
}));

describe('RegisterPage email verification flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authActions.requestRegistrationOtp.mockResolvedValue({});
    authActions.verifyRegistrationOtp.mockResolvedValue({ registration_token: 'verified-email-token' });
    authActions.register.mockResolvedValue({});
  });

  it('requires OTP verification before collecting a password and creating an account', async () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    );

    expect(screen.queryByLabelText(/^Kata Sandi/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'user@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim Kode OTP/ }));

    await waitFor(() => {
      expect(authActions.requestRegistrationOtp).toHaveBeenCalledWith('user@example.com');
    });
    expect(screen.getByLabelText('Kode OTP')).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Kata Sandi/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Kode OTP'), { target: { value: '012345' } });
    fireEvent.click(screen.getByRole('button', { name: /Verifikasi Email/ }));
    await waitFor(() => {
      expect(authActions.verifyRegistrationOtp).toHaveBeenCalledWith('user@example.com', '012345');
    });

    fireEvent.change(screen.getByLabelText(/Nama Lengkap/), { target: { value: 'Pengguna Tes' } });
    fireEvent.change(screen.getByLabelText(/^Kata Sandi/), { target: { value: 'rahasia123' } });
    fireEvent.change(screen.getByLabelText(/Konfirmasi Kata Sandi/), { target: { value: 'rahasia123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Buat Akun' }));

    await waitFor(() => {
      expect(authActions.register).toHaveBeenCalledWith(expect.objectContaining({
        registration_token: 'verified-email-token',
        email: 'user@example.com',
        nama_lengkap: 'Pengguna Tes',
        password: 'rahasia123',
      }));
    });
  });
});
