import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Layout from '../src/components/layout/Layout.jsx';

const authState = vi.hoisted(() => ({ user: null }));

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => authState,
}));

function renderLayout(initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<h1>Beranda konten</h1>} />
          <Route path="validasi-sertifikat" element={<h1>Validasi konten</h1>} />
          <Route path="dashboard/mahasiswa" element={<h1>Dashboard konten</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('public Layout and Navbar', () => {
  beforeEach(() => {
    authState.user = null;
  });

  it('renders the public navigation, outlet content, and footer', () => {
    renderLayout();

    expect(screen.getByRole('navigation', { name: 'Navigasi utama' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Beranda konten' })).toBeInTheDocument();
    expect(screen.getByText('Sistem Informasi Layanan Terpusat')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Masuk' })).toHaveAttribute('href', '/login');
  });

  it('opens the mobile menu and closes it after selecting a route', () => {
    renderLayout();

    const toggle = screen.getByRole('button', { name: 'Buka menu' });
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Tutup menu' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('navigation', { name: 'Navigasi utama' })).toHaveClass('open');

    fireEvent.click(screen.getByRole('link', { name: 'Validasi Sertifikat' }));
    expect(screen.getByRole('heading', { name: 'Validasi konten' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Navigasi utama' })).not.toHaveClass('open');
  });

  it('shows the signed-in user dashboard link for that user role', () => {
    authState.user = { role: 'mahasiswa' };
    renderLayout('/');

    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'href',
      '/dashboard/mahasiswa',
    );
    expect(screen.queryByRole('link', { name: 'Masuk' })).not.toBeInTheDocument();
  });
});
