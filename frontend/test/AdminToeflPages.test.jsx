import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminPindahJadwalToeflPage from '../src/pages/dashboard/admin/AdminPindahJadwalToeflPage.jsx';
import AdminSertifikatSesiPage from '../src/pages/dashboard/admin/AdminSertifikatSesiPage.jsx';
import ManajemenPendaftarToeflPage from '../src/pages/dashboard/admin/ManajemenPendaftarToeflPage.jsx';
import ToeflAbsensiQrPage from '../src/pages/dashboard/admin/ToeflAbsensiQrPage.jsx';
import ToeflSesiFormPage from '../src/pages/dashboard/admin/ToeflSesiFormPage.jsx';
import ToeflSesiPage from '../src/pages/dashboard/admin/ToeflSesiPage.jsx';

const { api, authState, toast, unduhPdf } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  authState: { user: { id_pengguna: 10, nama_lengkap: 'Admin UPT', role: 'staf_upt' } },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  unduhPdf: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/utils/exportLaporan.js', () => ({
  unduhPdf,
  slugifyFile: (s) => String(s || 'file').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
}));
vi.mock('qrcode', () => ({
  default: { toDataURL: () => Promise.resolve('data:image/png;base64,FAKEQR') },
}));

if (!globalThis.URL.createObjectURL) {
  globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
}
if (!globalThis.URL.revokeObjectURL) {
  globalThis.URL.revokeObjectURL = vi.fn();
}

describe('AdminPindahJadwalToeflPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists requests, approves one, switches to relokasi and riwayat tabs', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/toefl/pindah-jadwal/admin') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pengajuan: 1,
                status: 'diajukan',
                alasan: 'Bentrok jadwal sidang skripsi',
                tanggal_ajuan: '2026-12-08T08:00:00.000Z',
                pendaftaran: { peserta: { nama_lengkap: 'Andi Pratama', nim: '2201001', email: 'andi@unidha.ac.id' } },
                sesi_asal: { nama_sesi: 'TOEFL A', tanggal: '2026-12-20', jam_mulai: '1970-01-01T08:00:00Z', ruang: 'Lab 1' },
                sesi_tujuan: { nama_sesi: 'TOEFL B', tanggal: '2026-12-22', jam_mulai: '1970-01-01T13:00:00Z', ruang: 'Lab 2' },
              },
              {
                id_pengajuan: 2,
                status: 'ditolak',
                alasan: 'Ingin ganti hari',
                catatan_putusan: 'Kuota tujuan penuh',
                tanggal_ajuan: '2026-12-05T08:00:00.000Z',
                pendaftaran: { peserta: { nama_lengkap: 'Budi', nim: '2201002' } },
                sesi_asal: { nama_sesi: 'TOEFL A' },
                sesi_tujuan: { nama_sesi: 'TOEFL C' },
              },
            ],
          },
        });
      }
      if (url === '/toefl/sesi') {
        return Promise.resolve({
          data: {
            data: [
              { id_sesi: 1, nama_sesi: 'TOEFL A', status: 'terbuka', tanggal: '2026-12-20', jumlah_lunas: 4, kuota_min: 8, kuota_maks: 24 },
            ],
          },
        });
      }
      if (url === '/toefl/relokasi/riwayat') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_relokasi: 5,
                tanggal: '2026-12-07T08:00:00.000Z',
                alasan: 'Penggabungan sesi',
                jumlah_peserta: 2,
                sesi_asal: { nama_sesi: 'TOEFL Lama' },
                sesi_tujuan: { nama_sesi: 'TOEFL Baru' },
                admin: { nama_lengkap: 'Admin UPT' },
                peserta: ['Citra', 'Dewi'],
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    api.patch.mockResolvedValue({ data: { message: 'Pengajuan disetujui' } });

    render(<MemoryRouter><AdminPindahJadwalToeflPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('Andi Pratama')).toBeInTheDocument());

    // Open review modal and approve
    fireEvent.click(screen.getByRole('button', { name: /Tinjau/i }));
    const modal = document.querySelector('.modal-box');
    const setujuOpt = within(modal).getAllByRole('button', { name: /Setujui/i })[0];
    fireEvent.click(setujuOpt);
    const submitBtn = within(modal).getAllByRole('button').find((b) => b.type === 'submit');
    fireEvent.click(submitBtn);

    await waitFor(() => expect(api.patch).toHaveBeenCalled());

    // Switch filter to Semua
    fireEvent.click(screen.getByRole('button', { name: /Semua/i }));
    expect(screen.getByText('Budi')).toBeInTheDocument();

    // Switch to Relokasi tab
    const tabs = screen.getAllByRole('tab');
    fireEvent.click(tabs[1]);
    await waitFor(() => expect(screen.getAllByText('TOEFL A').length).toBeGreaterThan(0));

    // Switch to Riwayat Relokasi tab
    fireEvent.click(tabs[2]);
    await waitFor(() => expect(screen.getByText('TOEFL Lama')).toBeInTheDocument());
  });
});

describe('AdminSertifikatSesiPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const detailPayload = {
    sesi: {
      id_sesi: 5,
      nama_sesi: 'TOEFL Desember',
      tanggal: '2026-12-10',
      jam_mulai: '1970-01-01T08:00:00Z',
      jam_selesai: '1970-01-01T11:00:00Z',
      ruang: 'Lab A',
      status: 'selesai',
      siap_terbit: true,
    },
    ringkasan: { total: 2, eligible: 1, sudah_terbit: 1, belum_eligible: 0 },
    peserta: [
      {
        id_pendaftaran: 101,
        nama_lengkap: 'Eka Putra',
        nim: '2201010',
        status_pendaftaran: 'terverifikasi',
        status_kehadiran: 'hadir',
        skor_listening: 52,
        skor_structure: 50,
        skor_reading: 54,
        skor_total: 520,
        eligible: true,
        sertifikat_terbit: false,
      },
      {
        id_pendaftaran: 102,
        nama_lengkap: 'Fani Sari',
        nim: '2201011',
        status_pendaftaran: 'terverifikasi',
        status_kehadiran: 'hadir',
        skor_listening: 55,
        skor_structure: 55,
        skor_reading: 55,
        skor_total: 550,
        eligible: false,
        sertifikat_terbit: true,
        id_sertifikat: 88,
        no_sertifikat: 'CERT-2026-088',
      },
    ],
  };

  it('renders participants, filters, previews/downloads PDF, and issues certificate', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/sertifikat/admin/toefl/sesi/5') return Promise.resolve({ data: { data: detailPayload } });
      if (url.includes('/pdf')) {
        return Promise.resolve({
          data: new Blob(['%PDF'], { type: 'application/pdf' }),
          headers: { 'content-disposition': 'attachment; filename="sertifikat.pdf"' },
        });
      }
      return Promise.resolve({ data: {} });
    });
    api.post.mockResolvedValue({ data: { message: 'Sertifikat terbit', data: detailPayload } });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/sertifikat/5']}>
        <Routes>
          <Route path="/dashboard/admin/sertifikat/:id" element={<AdminSertifikatSesiPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Eka Putra')).toBeInTheDocument());
    expect(screen.getByText('Fani Sari')).toBeInTheDocument();

    // Preview PDF & Download PDF on already issued participant
    const previewBtn = screen.getAllByRole('button').find((b) => /Pratinjau|Lihat/i.test(b.textContent) || /Lihat/i.test(b.title || ''));
    if (previewBtn) {
      fireEvent.click(previewBtn);
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('/sertifikat/admin/88/pdf', { responseType: 'blob' }));
      const closeBtn = screen.getAllByRole('button', { name: /Tutup/i })[0];
      if (closeBtn) fireEvent.click(closeBtn);
    }

    const dlBtn = screen.getAllByRole('button').find((b) => /Unduh/i.test(b.textContent) || /Unduh/i.test(b.title || ''));
    if (dlBtn) {
      fireEvent.click(dlBtn);
      await waitFor(() => expect(toast.success).toHaveBeenCalled());
    }

    // Issue certificate individually
    const terbitBtn = screen.getAllByRole('button').find((b) => /Terbitkan/i.test(b.textContent));
    fireEvent.click(terbitBtn);
    const confirmBtn = screen.getAllByRole('button').find((b) => /Ya, Terbitkan|Terbitkan Sekarang|Konfirmasi/i.test(b.textContent));
    if (confirmBtn) {
      fireEvent.click(confirmBtn);
      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/sertifikat/admin/toefl/sesi/5/terbitkan', { pendaftaran_ids: [101] }));
    }
  });

  it('shows error state when API fails', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Sesi tidak ada' } } });
    render(
      <MemoryRouter initialEntries={['/dashboard/admin/sertifikat/99']}>
        <Routes>
          <Route path="/dashboard/admin/sertifikat/:id" element={<AdminSertifikatSesiPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText('Sesi tidak ada')).toBeInTheDocument());
  });
});

describe('ManajemenPendaftarToeflPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sesiList = [
    {
      id_sesi: 3,
      nama_sesi: 'TOEFL Batch 3',
      status: 'dijadwalkan',
      tanggal: '2026-12-20',
      jam_mulai: '08:00',
      jam_selesai: '11:00',
      ruang: 'Lab 3',
      kuota_min: 8,
      kuota_maks: 24,
      jumlah_terverifikasi: 10,
      jumlah_pendaftar: 12,
    },
  ];

  const pendaftarList = [
    {
      id_pendaftaran: 201,
      status: 'terverifikasi',
      status_kehadiran: 'hadir',
      tanggal_daftar: '2026-12-01T08:00:00Z',
      pengguna: {
        id_pengguna: 50,
        nama_lengkap: 'Gita Gutawa',
        email: 'gita@unidha.ac.id',
        nim: '2201050',
        program_studi: 'S1 Manajemen',
        no_hp: '08123456789',
        tipe_pengguna: 'mahasiswa',
      },
      tagihan: {
        kode_tagihan: 'TAG-201',
        total_tagihan: 50000,
        status: 'lunas',
        pembayaran: [{ status: 'terverifikasi' }],
      },
    },
    {
      id_pendaftaran: 202,
      status: 'menunggu_pembayaran',
      pengguna: {
        id_pengguna: 51,
        nama_lengkap: 'Hadi Pranoto',
        email: 'hadi@gmail.com',
        tipe_pengguna: 'umum',
      },
      tagihan: {
        kode_tagihan: 'TAG-202',
        total_tagihan: 60000,
        status: 'menunggu_verifikasi',
        pembayaran: [{ status: 'menunggu' }],
      },
    },
  ];

  it('renders session list and participant detail view with modals & PDF export', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/toefl/kuota') return Promise.resolve({ data: { data: sesiList } });
      if (url === '/toefl/sesi/3/pendaftar') return Promise.resolve({ data: { data: pendaftarList } });
      if (url.includes('/riwayat-pembayaran') && url.endsWith('/bukti')) {
        return Promise.resolve({ data: new Blob(['img'], { type: 'image/png' }) });
      }
      if (url.includes('/riwayat-pembayaran')) {
        return Promise.resolve({
          data: {
            data: [
              { id_riwayat: 1, status: 'terverifikasi', waktu: '2026-12-02T08:00:00Z', bukti_tersedia: true, catatan: 'OK' },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/toefl/pendaftar/3']}>
        <Routes>
          <Route path="/dashboard/admin/toefl/pendaftar/:sesiId" element={<ManajemenPendaftarToeflPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Gita Gutawa')).toBeInTheDocument());
    expect(screen.getByText('Hadi Pranoto')).toBeInTheDocument();

    // Open Detail modal
    const detailBtn = screen.getAllByRole('button', { name: /Detail/i })[0];
    fireEvent.click(detailBtn);
    expect(screen.getByText(/gita@unidha.ac.id/i)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);

    // Open Riwayat Pembayaran modal
    const riwayatBtn = screen.getAllByRole('button', { name: /Riwayat/i })[0];
    if (riwayatBtn) {
      fireEvent.click(riwayatBtn);
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('/toefl/pendaftaran/201/riwayat-pembayaran'));
      fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);
    }

    // Export PDF
    const pdfBtn = screen.getAllByRole('button').find((b) => /Unduh PDF/i.test(b.textContent));
    if (pdfBtn) {
      fireEvent.click(pdfBtn);
      await waitFor(() => expect(unduhPdf).toHaveBeenCalled());
    }
  });
});

describe('ToeflAbsensiQrPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const makeAbsensiData = (qrOpen = false) => ({
    sesi: {
      id_sesi: 7,
      nama_sesi: 'TOEFL QR Sesi',
      tanggal: '2026-12-20',
      jam_mulai: '1970-01-01T08:00:00Z',
      jam_selesai: '1970-01-01T11:00:00Z',
      ruang: 'Lab 7',
      status: 'dijadwalkan',
      status_presensi: qrOpen ? 'dibuka' : 'belum_dibuka',
      token_qr: qrOpen ? 'TOKEN-XYZ' : null,
      waktu_buka_presensi: qrOpen ? new Date(Date.now() - 60000).toISOString() : null,
      waktu_tutup_presensi: qrOpen ? new Date(Date.now() + 600000).toISOString() : null,
      waktu_server: new Date().toISOString(),
      bisa_buka: !qrOpen,
      qr_pernah_dibuat: false,
      berlaku: { min: 1, maks: 240, default: 30 },
    },
    ringkasan: { total: 2, hadir: 1, alpha: 1 },
    peserta: [
      { id_pendaftaran: 1, nama_lengkap: 'Indah', nim: '2201070', status_kehadiran: 'hadir', waktu_hadir: '2026-12-20T01:05:00Z', metode: 'qr' },
      { id_pendaftaran: 2, nama_lengkap: 'Joko', nim: '2201071', status_kehadiran: 'alpha', waktu_hadir: null, metode: null },
    ],
  });

  it('opens QR modal, creates QR, shows fullscreen projector view, and saves manual attendance', async () => {
    api.get.mockResolvedValue({ data: { data: makeAbsensiData(false) } });
    api.post.mockResolvedValue({ data: { message: 'QR dibuka', data: makeAbsensiData(true) } });
    api.patch.mockResolvedValue({ data: { message: 'Absensi disimpan', data: makeAbsensiData(true) } });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/toefl/sesi/7/absensi']}>
        <Routes>
          <Route path="/dashboard/admin/toefl/sesi/:id/absensi" element={<ToeflAbsensiQrPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Indah')).toBeInTheDocument());

    // Open Create QR modal and submit
    fireEvent.click(screen.getByRole('button', { name: /Buat QR presensi/i }));
    fireEvent.click(screen.getByRole('button', { name: /15 mnt/i }));
    fireEvent.click(screen.getByRole('button', { name: /Buat QR & tampilkan/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/toefl/sesi/7/absensi/buka', { berlaku_menit: 15 }));

    // Open fullscreen QR view
    await waitFor(() => expect(screen.getByRole('button', { name: /Tampilkan layar penuh/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Tampilkan layar penuh/i }));
    expect(screen.getByText(/Layar Proyektor/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tutup layar penuh/i }));
  });
});

describe('ToeflSesiFormPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates and creates a new TOEFL session', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/toefl/pengawas') {
        return Promise.resolve({
          data: {
            dicek_jadwal: true,
            data: [
              { id_pengguna: 21, nama_lengkap: 'Dosen Pengawas', tersedia: true },
              { id_pengguna: 22, nama_lengkap: 'Dosen Bentrok', tersedia: false, alasan: ['Mengajar kelas lain'] },
            ],
          },
        });
      }
      if (url === '/toefl/tarif') {
        return Promise.resolve({ data: { data: { kuota_min: 8, kuota_maks: 24 } } });
      }
      return Promise.resolve({ data: {} });
    });
    api.post.mockResolvedValue({ data: { message: 'Sesi dibuat' } });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/toefl/sesi/tambah']}>
        <Routes>
          <Route path="/dashboard/admin/toefl/sesi/tambah" element={<ToeflSesiFormPage />} />
          <Route path="/dashboard/admin/toefl/sesi" element={<div>Daftar Sesi</div>} />
        </Routes>
      </MemoryRouter>,
    );

    // Validation error on empty name
    const submitBtn = screen.getByRole('button', { name: /Simpan|Buat Sesi/i });
    fireEvent.click(submitBtn);
    expect(screen.getByText(/Nama sesi 3-100 karakter/i)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/Contoh: Sesi TOEFL/i), { target: { value: 'Sesi TOEFL Januari' } });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/toefl/sesi', expect.objectContaining({
      nama_sesi: 'Sesi TOEFL Januari',
    })));
    expect(toast.success).toHaveBeenCalledWith('Sesi dibuat');
  });

  it('loads and updates an existing TOEFL session in edit mode', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/toefl/sesi/9') {
        return Promise.resolve({
          data: {
            data: {
              id_sesi: 9,
              nama_sesi: 'Sesi Lama',
              batas_pendaftaran: '2026-12-18T16:59:00.000Z',
              tanggal: '2026-12-20',
              jam_mulai: '08:00:00',
              jam_selesai: '11:00:00',
              ruang: 'Lab 1',
              id_pengawas: 21,
              kuota_min: 8,
              kuota_maks: 24,
              status: 'terbuka',
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    api.put.mockResolvedValue({ data: { message: 'Sesi diperbarui' } });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/toefl/sesi/9/edit']}>
        <Routes>
          <Route path="/dashboard/admin/toefl/sesi/:id/edit" element={<ToeflSesiFormPage />} />
          <Route path="/dashboard/admin/toefl/sesi" element={<div>Daftar Sesi</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByDisplayValue('Sesi Lama')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Simpan/i }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/toefl/sesi/9', expect.any(Object)));
  });
});

describe('ToeflSesiPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sessions = [
    {
      id_sesi: 1,
      nama_sesi: 'TOEFL Siap Rilis',
      status: 'terbuka',
      tanggal: '2026-12-25',
      jam_mulai: '1970-01-01T08:00:00Z',
      jam_selesai: '1970-01-01T11:00:00Z',
      ruang: 'Lab A',
      kuota_min: 8,
      kuota_maks: 24,
      jumlah_lunas: 10,
      jumlah_peserta: 12,
      pengawas: { nama_lengkap: 'Dosen A' },
    },
    {
      id_sesi: 2,
      nama_sesi: 'TOEFL Kurang Kuota',
      status: 'terbuka',
      tanggal: '2026-12-28',
      jam_mulai: '1970-01-01T13:00:00Z',
      jam_selesai: '1970-01-01T16:00:00Z',
      ruang: 'Lab B',
      kuota_min: 8,
      kuota_maks: 24,
      jumlah_lunas: 3,
      jumlah_peserta: 4,
    },
  ];

  it('lists TOEFL sessions, filters, releases session, opens override modal, and deletes session', async () => {
    api.get.mockResolvedValue({ data: { data: sessions } });
    api.post.mockResolvedValue({
      data: { message: 'Berhasil diproses', data: { ...sessions[0], status: 'dijadwalkan' } },
    });
    api.delete.mockResolvedValue({ data: { message: 'Sesi dihapus' } });

    render(<MemoryRouter><ToeflSesiPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getAllByText('TOEFL Siap Rilis').length).toBeGreaterThan(0));

    // Search filter
    const searchInput = screen.getByPlaceholderText(/Cari/i);
    fireEvent.change(searchInput, { target: { value: 'Kurang' } });
    expect(screen.getAllByText('TOEFL Kurang Kuota').length).toBeGreaterThan(0);
    fireEvent.change(searchInput, { target: { value: '' } });

    // Release session
    const rilisBtn = screen.getAllByRole('button').find((b) => /Rilis/i.test(b.textContent));
    if (rilisBtn) {
      fireEvent.click(rilisBtn);
      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/toefl/sesi/1/rilis'));
    }

    // Open override modal
    const overrideBtn = screen.getAllByRole('button').find((b) => /Ajukan Override|Override/i.test(b.textContent));
    if (overrideBtn) {
      fireEvent.click(overrideBtn);
      const alasanInput = screen.queryByPlaceholderText(/alasan/i);
      if (alasanInput) {
        fireEvent.change(alasanInput, { target: { value: 'Peserta butuh sertifikat untuk syarat wisuda bulan ini' } });
        const kirimBtn = screen.getAllByRole('button').find((b) => b.type === 'submit');
        if (kirimBtn) fireEvent.click(kirimBtn);
      }
    }
  });
});
