import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import PrivateRoute from '../src/components/common/PrivateRoute.jsx';

const authState = vi.hoisted(() => ({ user: null, loading: false }));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => authState,
}));

function LokasiLogin() {
  const location = useLocation();
  return <p>tujuan:{location.state?.from}</p>;
}

describe('PrivateRoute', () => {
  it('menampilkan status memuat saat autentikasi sedang diperiksa', () => {
    authState.user = null;
    authState.loading = true;
    render(
      <MemoryRouter
        initialEntries={['/private']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route element={<PrivateRoute />}>
            <Route path="/private" element={<p>Konten rahasia</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Memuat...')).toBeInTheDocument();
  });

  it('mengalihkan pengguna tanpa sesi ke login dengan rute asal', () => {
    authState.user = null;
    authState.loading = false;
    render(
      <MemoryRouter
        initialEntries={['/private?tab=nilai']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route element={<PrivateRoute />}>
            <Route path="/private" element={<p>Konten rahasia</p>} />
          </Route>
          <Route path="/login" element={<LokasiLogin />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('tujuan:/private?tab=nilai')).toBeInTheDocument();
    expect(screen.queryByText('Konten rahasia')).not.toBeInTheDocument();
  });
});
