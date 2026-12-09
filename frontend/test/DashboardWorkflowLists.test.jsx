import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DosenAbsensiToeflListPage from '../src/pages/dashboard/dosen/DosenAbsensiToeflListPage.jsx';
import ToeflNilaiListPage from '../src/pages/dashboard/toefl/ToeflNilaiListPage.jsx';
import AdminSertifikatListPage from '../src/pages/dashboard/admin/AdminSertifikatListPage.jsx';

const { api, authState } = vi.hoisted(() => ({
  api: { get: vi.fn() },
  authState: { user: { role: 'pengajar' } },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));
vi.mock('../src/components/dashboard/Widgets.jsx', () => ({
  EmptyState: ({ title, text }) => <div><h3>{title}</h3><p>{text}</p></div>,
  PageHeader: ({ title }) => <h1>{title}</h1>,
  Panel: ({ title, subtitle, children }) => (
    <section>
      <h2>{title}</h2>
      <p>{subtitle}</p>
      {children}
    </section>
  ),
  StatGrid: () => null,
}));

function renderInRouter(page) {
  return render(<MemoryRouter>{page}</MemoryRouter>);
}

describe('DosenAbsensiToeflListPage', () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it('filters assigned sessions and exposes QR management only for scheduled exams', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [
          {
            id_sesi: 1,
            nama_sesi: 'TOEFL Desember',
            status: 'dijadwalkan',
            status_presensi: 'dibuka',
            tanggal: '2026-12-20T00:00:00.000Z',
            jam_mulai: '2026-12-20T02:00:00.000Z',
            jam_selesai: '2026-12-20T05:00:00.000Z',
            ruang: 'Aula',
            jumlah_hadir: 3,
            jumlah_peserta: 5,
          },
          {
            id_sesi: 2,
            nama_sesi: 'TOEFL November',
            status: 'selesai',
            status_presensi: 'ditutup',
            tanggal: '2026-11-20T00:00:00.000Z',
            jam_mulai: '2026-11-20T02:00:00.000Z',
            jam_selesai: '2026-11-20T05:00:00.000Z',
            ruang: 'Ruang 2',
            jumlah_hadir: 4,
            jumlah_peserta: 4,
          },
        ],
      },
    });
    renderInRouter(<DosenAbsensiToeflListPage />);

    expect(await screen.findByText('TOEFL Desember')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Absensi QR/ })).toHaveAttribute(
      'href',
      '/dashboard/dosen/toefl/sesi/1/absensi',
    );
    expect(screen.getByRole('link', { name: /Lihat Rekap/ })).toHaveAttribute(
      'href',
      '/dashboard/dosen/toefl/sesi/2/absensi',
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'Filter status sesi' }), {
      target: { value: 'selesai' },
    });
    expect(screen.queryByText('TOEFL Desember')).not.toBeInTheDocument();
    expect(screen.getByText('TOEFL November')).toBeInTheDocument();
  });
});

describe('ToeflNilaiListPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    authState.user = { role: 'pengajar' };
  });

  it('filters by scoring progress and builds the correct role-specific detail link', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [
          {
            id_sesi: 31,
            nama_sesi: 'TOEFL Belum Lengkap',
            status: 'dijadwalkan',
            tanggal: '2026-12-20T00:00:00.000Z',
            jam_mulai: '2026-12-20T02:00:00.000Z',
            jam_selesai: '2026-12-20T05:00:00.000Z',
            ruang: 'Aula',
            total_hadir: 2,
            total_peserta: 3,
            sudah_dinilai: 1,
            belum_dinilai: 1,
            rerata_total: 450,
          },
          {
            id_sesi: 32,
            nama_sesi: 'TOEFL Sudah Lengkap',
            status: 'selesai',
            tanggal: '2026-11-20T00:00:00.000Z',
            jam_mulai: '2026-11-20T02:00:00.000Z',
            jam_selesai: '2026-11-20T05:00:00.000Z',
            ruang: 'Ruang 2',
            total_hadir: 2,
            total_peserta: 2,
            sudah_dinilai: 2,
            belum_dinilai: 0,
            rerata_total: 500,
          },
        ],
        ringkasan: { total_sesi: 2, total_hadir: 4, sudah_dinilai: 3, belum_dinilai: 1 },
      },
    });
    renderInRouter(<ToeflNilaiListPage />);

    expect(await screen.findByText('TOEFL Belum Lengkap')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Kelola Nilai/ }).map((link) => link.getAttribute('href')))
      .toContain('/dashboard/dosen/toefl/sesi/31/nilai');
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter progres penilaian' }), {
      target: { value: 'selesai' },
    });

    expect(screen.queryByText('TOEFL Belum Lengkap')).not.toBeInTheDocument();
    expect(screen.getByText('TOEFL Sudah Lengkap')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Kelola Nilai/ })).toHaveAttribute(
      'href',
      '/dashboard/dosen/toefl/sesi/32/nilai',
    );
  });
});

describe('AdminSertifikatListPage', () => {
  beforeEach(() => {
    api.get.mockReset();
  });

  it('only lists completed sessions and filters sessions ready for certificate issuance', async () => {
    api.get.mockResolvedValue({
      data: {
        data: [
          {
            id_sesi: 41,
            nama_sesi: 'Sesi Siap Terbit',
            status: 'selesai',
            tanggal: '2026-12-20T00:00:00.000Z',
            ruang: 'Aula',
            jam_mulai: '2026-12-20T02:00:00.000Z',
            jam_selesai: '2026-12-20T05:00:00.000Z',
            peserta_eligible: 2,
            sudah_terbit: 1,
            peserta_hadir: 4,
            total_peserta: 5,
          },
          {
            id_sesi: 42,
            nama_sesi: 'Sesi Belum Eligible',
            status: 'selesai',
            tanggal: '2026-11-20T00:00:00.000Z',
            ruang: 'Ruang 2',
            jam_mulai: '2026-11-20T02:00:00.000Z',
            jam_selesai: '2026-11-20T05:00:00.000Z',
            peserta_eligible: 0,
            sudah_terbit: 0,
            peserta_hadir: 1,
            total_peserta: 3,
          },
          {
            id_sesi: 43,
            nama_sesi: 'Sesi Belum Selesai',
            status: 'dijadwalkan',
            tanggal: '2026-12-30T00:00:00.000Z',
            peserta_eligible: 9,
            sudah_terbit: 0,
            peserta_hadir: 0,
            total_peserta: 9,
          },
        ],
        ringkasan: {
          total_sesi: 3,
          sesi_selesai: 2,
          total_peserta: 17,
          peserta_eligible: 2,
          sudah_terbit: 1,
          belum_eligible: 3,
        },
      },
    });
    renderInRouter(<AdminSertifikatListPage />);

    expect(await screen.findByText('Sesi Siap Terbit')).toBeInTheDocument();
    expect(screen.queryByText('Sesi Belum Selesai')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Filter progres sertifikat' }), {
      target: { value: 'siap_terbit' },
    });

    expect(screen.getByText('Sesi Siap Terbit')).toBeInTheDocument();
    expect(screen.queryByText('Sesi Belum Eligible')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Terbitkan/ })).toHaveAttribute(
      'href',
      '/dashboard/admin/sertifikat/toefl/41',
    );
  });
});
