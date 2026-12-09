import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import MahasiswaSertifikatPage from '../src/pages/dashboard/mahasiswa/MahasiswaSertifikatPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/components/ui/Modal.jsx', () => ({
  default: ({ title, children }) => (
    <section role="dialog" aria-label={title}>{children}</section>
  ),
}));

describe('MahasiswaSertifikatPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: [
          {
            id_sertifikat: 1,
            id_pendaftaran: 15,
            jenis_layanan: 'TOEFL',
            program: 'TOEFL Mei',
            no_sertifikat: 'TOEFL-2027-001',
            hasil_ringkas: '500',
            status_efektif: 'aktif',
            bisa_dicetak: true,
            tersedia_pdf: true,
          },
          {
            id_sertifikat: 2,
            id_pendaftaran: 16,
            jenis_layanan: 'TOEFL',
            program: 'TOEFL Juni',
            no_sertifikat: 'TOEFL-2027-002',
            hasil_ringkas: '450',
            status_efektif: 'dicabut',
            bisa_dicetak: false,
            tersedia_pdf: true,
          },
        ],
      },
    });
  });

  it('filters revoked certificates and prevents PDF actions for them', async () => {
    render(
      <MemoryRouter>
        <MahasiswaSertifikatPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('TOEFL-2027-001')).toBeInTheDocument();
    expect(screen.getByText('TOEFL-2027-002')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter status sertifikat' }), {
      target: { value: 'dicabut' },
    });
    expect(screen.queryByText('TOEFL-2027-001')).not.toBeInTheDocument();
    expect(screen.getByText('TOEFL-2027-002')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lihat PDF' })).not.toBeInTheDocument();
  });
});
