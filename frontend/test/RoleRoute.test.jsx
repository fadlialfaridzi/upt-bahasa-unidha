import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import RoleRoute from '../src/components/common/RoleRoute.jsx';

const authState = vi.hoisted(() => ({ user: { role: 'peserta' } }));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => authState,
}));

function Lokasi() {
  const location = useLocation();
  return <p>lokasi:{location.pathname}</p>;
}

describe('RoleRoute', () => {
  it('merender halaman bila dashboard sesuai dengan role', () => {
    authState.user = { role: 'peserta' };
    render(
      <MemoryRouter
        initialEntries={['/dashboard/mahasiswa']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route path="/dashboard/mahasiswa" element={(
            <RoleRoute dashboard="mahasiswa"><p>Konten peserta</p></RoleRoute>
          )} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Konten peserta')).toBeInTheDocument();
  });

  it('mengalihkan pengguna ke dashboard milik rolenya', () => {
    authState.user = { role: 'pengajar' };
    render(
      <MemoryRouter
        initialEntries={['/dashboard/mahasiswa']}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes>
          <Route path="/dashboard/mahasiswa" element={(
            <RoleRoute dashboard="mahasiswa"><p>Konten peserta</p></RoleRoute>
          )} />
          <Route path="/dashboard/dosen" element={<Lokasi />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('lokasi:/dashboard/dosen')).toBeInTheDocument();
    expect(screen.queryByText('Konten peserta')).not.toBeInTheDocument();
  });
});
