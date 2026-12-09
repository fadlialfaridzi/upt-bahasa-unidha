import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TerjemahanPage from '../src/pages/terjemahan/TerjemahanPage.jsx';

const { api, authState, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn() },
  authState: { user: { id: 17, role: 'peserta' } },
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  PageHeader: ({ title }) => <h1>{title}</h1>,
  Panel: ({ title, children }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock('../src/components/dashboard/ChatbotWidget.jsx', () => ({
  CHATBOT_OPEN_EVENT: 'open-chatbot',
}));
vi.mock('../src/components/dashboard/ProfilBelumLengkapGate.jsx', () => ({
  default: () => <p>Lengkapi profil peserta terlebih dahulu.</p>,
}));
vi.mock('../src/utils/profil.js', () => ({
  cekProfilPeserta: () => ({ lengkap: true, errors: {} }),
}));

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="pathname">{location.pathname}</output>;
}

describe('TerjemahanPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.post.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    api.get.mockImplementation((url) => Promise.resolve({
      data: { data: url === '/terjemahan/tarif' ? [{
        id_tarif: 5,
        jenis_dokumen: 'Dokumen Legal',
        bahasa_asal: 'Indonesia',
        bahasa_tujuan: 'Inggris',
        tarif_per_halaman: 50000,
      }] : [] },
    }));
    authState.user = { id: 17, role: 'peserta' };
  });

  it('submits the selected tariff, page count, metadata, and source file', async () => {
    api.post.mockResolvedValue({ data: { message: 'Pengajuan diterima.' } });
    const { container } = render(
      <MemoryRouter initialEntries={['/dashboard/mahasiswa/terjemahan/ajukan']}>
        <TerjemahanPage />
        <LocationProbe />
      </MemoryRouter>,
    );

    await screen.findByRole('option', { name: /Dokumen Legal/ });
    fireEvent.change(screen.getByLabelText(/judul \/ nama dokumen/i), {
      target: { value: 'Ijazah S1' },
    });
    fireEvent.change(screen.getByLabelText(/jenis dokumen & pasangan bahasa/i), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText(/jumlah halaman \/ lembar/i), {
      target: { value: '2' },
    });
    fireEvent.change(container.querySelector('#tjFileInput'), {
      target: { files: [new File(['dokumen'], 'ijazah.pdf', { type: 'application/pdf' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kirim pengajuan terjemahan' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledTimes(1);
    });
    const [, formData, options] = api.post.mock.calls[0];
    expect(api.post.mock.calls[0][0]).toBe('/terjemahan/ajukan');
    expect(formData.get('id_tarif')).toBe('5');
    expect(formData.get('jumlah_halaman')).toBe('2');
    expect(formData.get('judul_dokumen')).toBe('Ijazah S1');
    expect(formData.get('dokumen').name).toBe('ijazah.pdf');
    expect(options.headers['Content-Type']).toBe('multipart/form-data');
    expect(toast.success).toHaveBeenCalledWith('Pengajuan diterima.');
    expect(screen.getByTestId('pathname')).toHaveTextContent('/dashboard/mahasiswa/terjemahan');
  });

  it('requires an uploaded source document before making the request', async () => {
    const { container } = render(
      <MemoryRouter>
        <TerjemahanPage />
      </MemoryRouter>,
    );

    await screen.findByRole('option', { name: /Dokumen Legal/ });
    fireEvent.change(screen.getByLabelText(/judul \/ nama dokumen/i), {
      target: { value: 'Ijazah S1' },
    });
    fireEvent.change(screen.getByLabelText(/jenis dokumen & pasangan bahasa/i), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText(/jumlah halaman \/ lembar/i), {
      target: { value: '2' },
    });
    fireEvent.submit(container.querySelector('form'));

    expect(toast.error).toHaveBeenCalledWith('Unggah dokumen yang akan diterjemahkan terlebih dahulu.');
    expect(api.post).not.toHaveBeenCalled();
  });
});
