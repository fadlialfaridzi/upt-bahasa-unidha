import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TagihanSayaPage from '../src/pages/dashboard/mahasiswa/TagihanSayaPage.jsx';

const api = vi.hoisted(() => ({ get: vi.fn() }));
const authState = vi.hoisted(() => ({ user: { role: 'peserta' } }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

const tagihan = {
  id_tagihan: 1,
  kode_tagihan: 'INV-TEST-0001',
  jenis_layanan: 'pelatihan',
  status: 'sebagian',
  total_tagihan: 100000,
  terbayar: 50000,
  sisa: 50000,
  harus_dibayar: 50000,
  layanan: { nama: 'Kelas TOEFL', detail: 'Kelas reguler', status_pendaftaran: 'terverifikasi' },
  skema: { jumlah_cicilan: 2 },
  cicilan: [{
    id_cicilan: 11,
    cicilan_ke: 1,
    kode_termin: 'INV-TEST-0001-T1',
    nominal: 50000,
    jatuh_tempo: '2026-12-20T00:00:00.000Z',
    status: 'menunggu_pembayaran',
    bisa_unggah: false,
  }],
  unggah: { bisa: false, alasan: '' },
  pembayaran: null,
};

describe('TagihanSayaPage', () => {
  beforeEach(() => {
    api.get.mockReset();
    api.get.mockResolvedValue({
      data: {
        data: [tagihan],
        ringkasan: { harus_dibayar: 50000, perlu_dibayar: 1, menunggu_verifikasi: 0, lunas: 0 },
        rekening: { bank: 'DAL Bank' },
      },
    });
  });

  it('menampilkan cicilan sebagai dropdown yang tertutup hingga dipilih', async () => {
    render(
      <MemoryRouter>
        <TagihanSayaPage />
      </MemoryRouter>,
    );

    const toggle = await screen.findByRole('button', { name: 'Tampilkan cicilan INV-TEST-0001' });
    expect(screen.queryByText('Cicilan ke-1')).not.toBeInTheDocument();

    fireEvent.click(toggle);

    expect(await screen.findByText('Cicilan ke-1')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle);

    expect(screen.queryByText('Cicilan ke-1')).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });
});
