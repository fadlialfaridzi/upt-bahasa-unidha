import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '../src/context/AuthContext.jsx';

const apiMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  defaults: { headers: { common: {} } },
}));

vi.mock('../src/services/api.js', () => ({
  default: apiMock,
}));

function AuthHarness() {
  const auth = useAuth();

  return (
    <div>
      <output data-testid="loading">{String(auth.loading)}</output>
      <output data-testid="user">{auth.user?.email || 'signed-out'}</output>
      <button onClick={() => auth.login('user@example.com', 'password123')}>Login</button>
      <button onClick={auth.logout}>Logout</button>
      <button onClick={() => auth.requestRegistrationOtp('user@example.com')}>Request registration OTP</button>
      <button onClick={() => auth.verifyRegistrationOtp('user@example.com', '123456')}>Verify registration OTP</button>
      <button onClick={() => auth.forgotPassword('user@example.com')}>Forgot password</button>
      <button onClick={() => auth.verifyOtp('user@example.com', '654321')}>Verify reset OTP</button>
      <button onClick={() => auth.resetPassword('reset-token', 'NewPassword123!')}>Reset password</button>
      <button onClick={() => auth.switchRole('staf_upt')}>Switch role</button>
      <button onClick={auth.refreshUser}>Refresh profile</button>
      <button onClick={() => auth.register({ nama_lengkap: 'Pengguna Tes' })}>Register</button>
    </div>
  );
}

function renderAuth() {
  return render(
    <AuthProvider>
      <AuthHarness />
    </AuthProvider>,
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    delete apiMock.defaults.headers.common.Authorization;
  });

  it('finishes bootstrap without making a request when no token is stored', async () => {
    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(apiMock.get).not.toHaveBeenCalled();
    expect(screen.getByTestId('user')).toHaveTextContent('signed-out');
  });

  it('loads the saved session and attaches its bearer token', async () => {
    const user = { id_pengguna: 7, email: 'user@example.com' };
    localStorage.setItem('token', 'saved-token');
    apiMock.get.mockResolvedValue({ data: { data: user } });

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('user@example.com');
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(apiMock.get).toHaveBeenCalledWith('/auth/profile');
    expect(apiMock.defaults.headers.common.Authorization).toBe('Bearer saved-token');
  });

  it('clears an invalid saved session after profile lookup fails', async () => {
    localStorage.setItem('token', 'expired-token');
    apiMock.get.mockRejectedValue(new Error('Unauthorized'));

    renderAuth();

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(localStorage.getItem('token')).toBeNull();
    expect(apiMock.defaults.headers.common.Authorization).toBeUndefined();
  });

  it('stores the login token and clears it on logout', async () => {
    const user = { id_pengguna: 8, email: 'user@example.com' };
    apiMock.post.mockResolvedValue({ data: { token: 'new-token', data: user } });

    renderAuth();
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('user@example.com');
    });
    expect(apiMock.post).toHaveBeenCalledWith('/auth/login', {
      email: 'user@example.com',
      password: 'password123',
    });
    expect(localStorage.getItem('token')).toBe('new-token');
    expect(apiMock.defaults.headers.common.Authorization).toBe('Bearer new-token');

    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    expect(screen.getByTestId('user')).toHaveTextContent('signed-out');
    expect(localStorage.getItem('token')).toBeNull();
    expect(apiMock.defaults.headers.common.Authorization).toBeUndefined();
  });

  it('maps auth actions to the expected API endpoints and payloads', async () => {
    apiMock.post.mockResolvedValue({ data: { message: 'ok' } });
    apiMock.get.mockResolvedValue({ data: { data: { email: 'user@example.com' } } });

    renderAuth();
    fireEvent.click(screen.getByRole('button', { name: 'Request registration OTP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify registration OTP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password' }));
    fireEvent.click(screen.getByRole('button', { name: 'Verify reset OTP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    fireEvent.click(screen.getByRole('button', { name: 'Register' }));
    fireEvent.click(screen.getByRole('button', { name: 'Switch role' }));

    await waitFor(() => {
      expect(apiMock.post).toHaveBeenCalledTimes(7);
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(1, '/auth/register/request-otp', {
      email: 'user@example.com',
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(2, '/auth/register/verify-otp', {
      email: 'user@example.com',
      kode: '123456',
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(3, '/auth/forgot-password', {
      email: 'user@example.com',
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(4, '/auth/verify-otp', {
      email: 'user@example.com',
      kode: '654321',
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(5, '/auth/reset-password', {
      reset_token: 'reset-token',
      password_baru: 'NewPassword123!',
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(6, '/auth/register', {
      nama_lengkap: 'Pengguna Tes',
    });
    expect(apiMock.post).toHaveBeenNthCalledWith(7, '/auth/switch-role', {
      target_role: 'staf_upt',
    });
  });

  it('refreshes the current user from the profile endpoint', async () => {
    const user = { id_pengguna: 9, email: 'refreshed@example.com' };
    apiMock.get.mockResolvedValue({ data: { data: user } });

    renderAuth();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh profile' }));

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('refreshed@example.com');
    });
    expect(apiMock.get).toHaveBeenCalledWith('/auth/profile');
  });
});
