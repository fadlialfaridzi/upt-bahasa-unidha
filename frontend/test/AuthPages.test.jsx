import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LoginPage from '../src/pages/auth/LoginPage.jsx';
import ForgotPasswordPage from '../src/pages/auth/ForgotPasswordPage.jsx';
import VerifyOtpPage from '../src/pages/auth/VerifyOtpPage.jsx';
import ResetPasswordPage from '../src/pages/auth/ResetPasswordPage.jsx';

const authActions = vi.hoisted(() => ({
  login: vi.fn(),
  forgotPassword: vi.fn(),
  verifyOtp: vi.fn(),
  resetPassword: vi.fn(),
}));

const toastActions = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({
    ...authActions,
    user: null,
    loading: false,
  }),
}));

vi.mock('react-toastify', () => ({
  toast: toastActions,
}));

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function renderAuthRoutes(initialEntry) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/verify-otp" element={<VerifyOtpPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/dashboard/mahasiswa/*" element={<div>Dashboard mahasiswa</div>} />
      </Routes>
      <CurrentPath />
    </MemoryRouter>,
  );
}

describe('authentication pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('logs in and returns to a requested page within the user dashboard', async () => {
    authActions.login.mockResolvedValue({
      nama_lengkap: 'Pengguna Tes',
      role: 'mahasiswa',
    });

    renderAuthRoutes({
      pathname: '/login',
      state: { from: '/dashboard/mahasiswa/terjemahan' },
    });

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));

    await waitFor(() => {
      expect(authActions.login).toHaveBeenCalledWith('user@example.com', 'password123');
      expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard/mahasiswa/terjemahan');
    });
    expect(toastActions.success).toHaveBeenCalledWith('Selamat datang, Pengguna Tes!');
  });

  it('shows the server error when login fails', async () => {
    authActions.login.mockRejectedValue({
      response: { data: { message: 'Email atau password salah' } },
    });

    renderAuthRoutes({ pathname: '/login' });
    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Kata sandi'), {
      target: { value: 'wrong-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Masuk' }));

    await waitFor(() => {
      expect(toastActions.error).toHaveBeenCalledWith('Email atau password salah');
    });
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled();
  });

  it('saves the reset email and navigates to OTP verification', async () => {
    authActions.forgotPassword.mockResolvedValue({});

    renderAuthRoutes({ pathname: '/forgot-password' });
    fireEvent.change(screen.getByLabelText('Email Terdaftar'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim Kode OTP' }));

    await waitFor(() => {
      expect(authActions.forgotPassword).toHaveBeenCalledWith('user@example.com');
      expect(screen.getByTestId('current-path')).toHaveTextContent('/verify-otp');
    });
    expect(sessionStorage.getItem('reset_email')).toBe('user@example.com');
  });

  it('pastes an OTP, verifies it, and continues to password reset', async () => {
    sessionStorage.setItem('reset_email', 'user@example.com');
    authActions.verifyOtp.mockResolvedValue({ reset_token: 'reset-token' });

    renderAuthRoutes({ pathname: '/verify-otp' });
    fireEvent.paste(screen.getByLabelText('Digit 1'), {
      clipboardData: { getData: () => '12-34 56' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verifikasi OTP' }));

    await waitFor(() => {
      expect(authActions.verifyOtp).toHaveBeenCalledWith('user@example.com', '123456');
      expect(screen.getByTestId('current-path')).toHaveTextContent('/reset-password');
    });
    expect(sessionStorage.getItem('reset_token')).toBe('reset-token');
    expect(sessionStorage.getItem('reset_email')).toBeNull();
  });

  it('rejects mismatched or too-short passwords before calling the API', async () => {
    sessionStorage.setItem('reset_token', 'reset-token');

    renderAuthRoutes({ pathname: '/reset-password' });
    fireEvent.change(screen.getByLabelText('Kata Sandi Baru'), {
      target: { value: 'short' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi Kata Sandi'), {
      target: { value: 'different' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Password Baru' }));

    expect(authActions.resetPassword).not.toHaveBeenCalled();
    expect(toastActions.error).toHaveBeenCalledWith('Konfirmasi password tidak cocok');
  });

  it('resets the password, clears the reset token, and redirects to login', async () => {
    sessionStorage.setItem('reset_token', 'reset-token');
    authActions.resetPassword.mockResolvedValue({});

    renderAuthRoutes({ pathname: '/reset-password' });
    fireEvent.change(screen.getByLabelText('Kata Sandi Baru'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.change(screen.getByLabelText('Konfirmasi Kata Sandi'), {
      target: { value: 'NewPassword123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Password Baru' }));

    await waitFor(() => {
      expect(authActions.resetPassword).toHaveBeenCalledWith('reset-token', 'NewPassword123!');
      expect(screen.getByTestId('current-path')).toHaveTextContent('/login');
    });
    expect(sessionStorage.getItem('reset_token')).toBeNull();
    expect(toastActions.success).toHaveBeenCalledWith('Password berhasil diubah! Silakan login.');
  });
});
