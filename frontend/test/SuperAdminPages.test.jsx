import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SuperAdminDashboard from '../src/pages/dashboard/SuperAdminDashboard.jsx';
import SuperAdminParameterPage from '../src/pages/dashboard/SuperAdminParameterPage.jsx';
import SuperAdminLaporanKeuanganPage from '../src/pages/dashboard/SuperAdminLaporanKeuanganPage.jsx';
import SuperAdminOverrideToeflPage from '../src/pages/dashboard/SuperAdminOverrideToeflPage.jsx';
import SuperAdminAuditLogPage from '../src/pages/dashboard/SuperAdminAuditLogPage.jsx';

const { api, authState, toast, unduhExcel, unduhPdf } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  authState: { user: { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' } },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  unduhExcel: vi.fn(),
  unduhPdf: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/utils/exportLaporan.js', () => ({ unduhExcel, unduhPdf }));

describe('SuperAdminDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' };
  });

  it('renders users, pending overrides, parameters, and audit logs', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/admin/users') {
        return Promise.resolve({
          data: {
            stats: { total: 20, active: 18, inactive: 2, byRole: {} },
            data: [
              { id_pengguna: 1, nama_lengkap: 'Budi Santoso', email: 'budi@unidha.ac.id', role: 'staf_upt', role_ekstra: 'pengajar' },
              { id_pengguna: 2, nama_lengkap: 'Siti', email: 'siti@unidha.ac.id', role: 'peserta' },
            ],
          },
        });
      }
      if (url === '/toefl/override') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_override: 10,
                sesi: { nama_sesi: 'TOEFL Batch 1', kuota_min: 8 },
                pengaju: { nama_lengkap: 'Staf A' },
                jumlah_terverifikasi: 5,
                kuota_min: 8,
              },
            ],
          },
        });
      }
      if (url === '/admin/audit-logs') {
        return Promise.resolve({
          data: {
            ringkasan: { aktivitas_hari_ini: 12, total_log: 150 },
            data: [
              {
                id_log: 99,
                aksi: 'verifikasi_pembayaran',
                entitas: 'pembayaran',
                waktu: '2026-12-09T03:00:00.000Z',
                pelaku: { nama_lengkap: 'Admin UPT', role: 'staf_upt' },
              },
              {
                id_log: 100,
                aksi: '',
                entitas: '',
                waktu: 'invalid-date',
                pelaku: null,
              },
            ],
          },
        });
      }
      if (url === '/toefl/tarif') {
        return Promise.resolve({
          data: { data: { civitas: 50000, umum: 60000, kuota_min: 8, kuota_maks: 24 } },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<MemoryRouter><SuperAdminDashboard /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText(/1 permohonan override kuota TOEFL/i)).toBeInTheDocument();
    });
    expect(screen.getByText('TOEFL Batch 1')).toBeInTheDocument();
    expect(screen.getByText('Budi Santoso')).toBeInTheDocument();
    expect(screen.getByText(/Admin UPT · Verifikasi Pembayaran/i)).toBeInTheDocument();
    expect(screen.getByText('8 peserta')).toBeInTheDocument();
    expect(screen.getByText('24 peserta')).toBeInTheDocument();
  });

  it('renders empty states when all dashboard endpoints fail or return empty', async () => {
    api.get.mockRejectedValue(new Error('fail'));
    render(<MemoryRouter><SuperAdminDashboard /></MemoryRouter>);

    await waitFor(() => {
      expect(screen.getByText(/Tidak ada permohonan override TOEFL/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Parameter sistem belum tersedia/i)).toBeInTheDocument();
    expect(screen.getByText(/Belum ada aktivitas/i)).toBeInTheDocument();
  });
});

describe('SuperAdminParameterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads parameters, validates form inputs, and saves valid updates', async () => {
    api.get.mockResolvedValueOnce({
      data: { data: { civitas: 50000, umum: 60000, kuota_min: 8, kuota_maks: 24 } },
    });
    api.put.mockResolvedValueOnce({
      data: {
        message: 'Tersimpan!',
        data: { civitas: 55000, umum: 65000, kuota_min: 10, kuota_maks: 30 },
      },
    });

    render(<MemoryRouter><SuperAdminParameterPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByLabelText(/Civitas Akademika/i)).toHaveValue('50000'));

    const civitasInput = screen.getByLabelText(/Civitas Akademika/i);
    const umumInput = screen.getByLabelText(/Peserta Umum/i);
    const kminInput = screen.getByLabelText(/Kuota Minimum/i);
    const kmaksInput = screen.getByLabelText(/Kuota Maksimum/i);
    const submitBtn = screen.getByRole('button', { name: /Simpan Parameter Sistem/i });

    // Validation 1: civitas < 1000
    fireEvent.change(civitasInput, { target: { value: '500' } });
    fireEvent.click(submitBtn);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Civitas Akademika minimal/i));

    // Validation 2: umum < 1000
    fireEvent.change(civitasInput, { target: { value: '55000' } });
    fireEvent.change(umumInput, { target: { value: '100' } });
    fireEvent.click(submitBtn);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Peserta Umum minimal/i));

    // Validation 3: kuota_min invalid
    fireEvent.change(umumInput, { target: { value: '65000' } });
    fireEvent.change(kminInput, { target: { value: '0' } });
    fireEvent.click(submitBtn);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Kuota minimum TOEFL/i));

    // Validation 4: kuota_maks < kuota_min
    fireEvent.change(kminInput, { target: { value: '10' } });
    fireEvent.change(kmaksInput, { target: { value: '5' } });
    fireEvent.click(submitBtn);
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Kuota maksimum TOEFL/i));

    // Valid submit
    fireEvent.change(kmaksInput, { target: { value: '30' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith('/toefl/tarif', {
        civitas: 55000,
        umum: 65000,
        kuota_min: 10,
        kuota_maks: 30,
      });
    });
    expect(toast.success).toHaveBeenCalledWith('Tersimpan!');
  });

  it('handles load and save errors gracefully', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Load gagal' } } });
    render(<MemoryRouter><SuperAdminParameterPage /></MemoryRouter>);

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Load gagal'));

    fireEvent.change(screen.getByLabelText(/Civitas Akademika/i), { target: { value: '50000' } });
    fireEvent.change(screen.getByLabelText(/Peserta Umum/i), { target: { value: '60000' } });
    fireEvent.change(screen.getByLabelText(/Kuota Minimum/i), { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText(/Kuota Maksimum/i), { target: { value: '20' } });
    api.put.mockRejectedValueOnce({ response: { data: { message: 'Simpan gagal' } } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Parameter Sistem/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Simpan gagal'));
  });
});

describe('SuperAdminLaporanKeuanganPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const sampleKeuanganResponse = {
    data: {
      ringkasan: {
        total_semua_tagihan: 2,
        total_tagihan_aktif: 2,
        total_pendapatan_masuk: 150000,
        total_piutang: 50000,
        total_nominal_tagihan: 200000,
        jumlah_lunas: 1,
        jumlah_sebagian: 1,
        jumlah_menunggu: 0,
        jumlah_batal_kedaluwarsa: 0,
      },
      per_layanan: [
        { jenis_layanan: 'toefl', label: 'Tes TOEFL', jumlah_tagihan: 1, pendapatan_masuk: 50000, jumlah_lunas: 1, piutang: 0 },
        { jenis_layanan: 'pelatihan', label: 'Pelatihan', jumlah_tagihan: 1, pendapatan_masuk: 100000, jumlah_lunas: 0, piutang: 50000 },
      ],
      data: [
        {
          id_tagihan: 1,
          kode_tagihan: 'INV-001',
          label_layanan: 'Tes TOEFL',
          deskripsi: 'TOEFL Batch 1',
          nama_peserta: 'Andi Saputra',
          identitas_peserta: '2201001',
          total_tagihan: 50000,
          terbayar: 50000,
          sisa_tagihan: 0,
          status: 'lunas',
          tanggal_terbit: '2026-12-01',
          tanggal_verifikasi: '2026-12-02',
        },
        {
          id_tagihan: 2,
          kode_tagihan: 'INV-002',
          label_layanan: 'Pelatihan Bahasa',
          deskripsi: 'English Intensive',
          nama_peserta: 'Bunga Citra',
          identitas_peserta: '2201002',
          total_tagihan: 150000,
          terbayar: 100000,
          sisa_tagihan: 50000,
          status: 'sebagian',
          tanggal_terbit: '2026-12-03',
          tanggal_verifikasi: null,
        },
      ],
    },
  };

  it('renders financial report, filters, searches, validates date range, and exports Excel & PDF', async () => {
    api.get.mockResolvedValue(sampleKeuanganResponse);
    render(<MemoryRouter><SuperAdminLaporanKeuanganPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('Andi Saputra')).toBeInTheDocument());
    expect(screen.getByText('Bunga Citra')).toBeInTheDocument();

    // Search filter
    const searchInput = screen.getByLabelText(/Cari transaksi keuangan/i);
    fireEvent.change(searchInput, { target: { value: 'INV-001' } });
    expect(screen.getByText('Andi Saputra')).toBeInTheDocument();
    expect(screen.queryByText('Bunga Citra')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reset pencarian/i }));
    expect(screen.getByText('Bunga Citra')).toBeInTheDocument();

    // Export Excel & PDF
    fireEvent.click(screen.getByRole('button', { name: /Unduh Excel/i }));
    expect(unduhExcel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Unduh PDF/i }));
    await waitFor(() => expect(unduhPdf).toHaveBeenCalledTimes(1));

    // Date range validation & filters
    fireEvent.change(screen.getByLabelText(/Tanggal terbit mulai/i), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText(/Tanggal terbit akhir/i), { target: { value: '2026-12-01' } });
    expect(screen.getByText(/Tanggal mulai tidak boleh lebih besar/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Jenis layanan/i), { target: { value: 'toefl' } });
    fireEvent.change(screen.getByLabelText(/Status tagihan/i), { target: { value: 'lunas' } });
    fireEvent.click(screen.getByRole('button', { name: /Reset filter/i }));
    expect(screen.queryByText(/Tanggal mulai tidak boleh lebih besar/i)).not.toBeInTheDocument();
  });

  it('shows error state and retries', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Server error' } } });
    render(<MemoryRouter><SuperAdminLaporanKeuanganPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('Server error')).toBeInTheDocument());

    api.get.mockResolvedValueOnce({ data: { ringkasan: null, per_layanan: [], data: [] } });
    fireEvent.click(screen.getByRole('button', { name: /Coba lagi/i }));
    await waitFor(() => expect(screen.getByText(/Belum ada data tagihan/i)).toBeInTheDocument());
  });
});

describe('SuperAdminOverrideToeflPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' };
  });

  const overrideList = [
    {
      id_override: 1,
      status: 'diajukan',
      tanggal_ajuan: '2026-12-08T08:00:00.000Z',
      jumlah_terverifikasi: 5,
      kuota_min: 8,
      alasan: 'Peserta butuh sertifikat segera untuk wisuda',
      pengaju: { id_pengguna: 2, nama_lengkap: 'Staf Satu', email: 'staf1@unidha.ac.id' },
      sesi: { id_sesi: 11, nama_sesi: 'TOEFL Wisuda', tanggal: '2026-12-20', jam_mulai: '08:00:00', jam_selesai: '11:00:00', ruang: 'Lab A' },
    },
    {
      id_override: 2,
      status: 'ditolak',
      tanggal_ajuan: '2026-12-05T08:00:00.000Z',
      tanggal_putusan: '2026-12-06T09:00:00.000Z',
      jumlah_terverifikasi: 2,
      kuota_min: 8,
      alasan: 'Peserta sangat sedikit',
      catatan_putusan: 'Gabungkan ke sesi berikutnya saja',
      pengaju: { id_pengguna: 2, nama_lengkap: 'Staf Satu', email: 'staf1@unidha.ac.id' },
      penyetuju: { nama_lengkap: 'Kepala UPT' },
      sesi: { id_sesi: 12, nama_sesi: 'TOEFL Reguler', tanggal: null, jam_mulai: null, ruang: null },
    },
    {
      id_override: 3,
      status: 'diajukan',
      tanggal_ajuan: '2026-12-09T08:00:00.000Z',
      jumlah_terverifikasi: 6,
      kuota_min: 8,
      alasan: 'Diajukan sendiri',
      pengaju: { id_pengguna: 1, nama_lengkap: 'Kepala UPT', email: 'kepala@unidha.ac.id' },
      sesi: { id_sesi: 13, nama_sesi: 'TOEFL Self', tanggal: '2026-12-22', jam_mulai: '13:00', jam_selesai: null, ruang: 'Lab B' },
    },
  ];

  it('blocks non-super_admin users', () => {
    authState.user = { id_pengguna: 2, role: 'staf_upt' };
    render(<MemoryRouter><SuperAdminOverrideToeflPage /></MemoryRouter>);
    expect(screen.getByText(/Akses terbatas/i)).toBeInTheDocument();
  });

  it('lists overrides, filters, checks four-eyes rule, and approves/rejects requests', async () => {
    api.get.mockResolvedValue({ data: { data: overrideList } });
    api.patch.mockResolvedValue({ data: { message: 'Override diputuskan' } });

    render(<MemoryRouter><SuperAdminOverrideToeflPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('TOEFL Wisuda')).toBeInTheDocument());

    // Search & filter
    fireEvent.change(screen.getByPlaceholderText(/Cari nama sesi/i), { target: { value: 'Wisuda' } });
    expect(screen.queryByText('TOEFL Reguler')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Cari nama sesi/i), { target: { value: '' } });

    fireEvent.change(screen.getByLabelText(/Filter status pengajuan/i), { target: { value: 'ditolak' } });
    expect(screen.getByText('TOEFL Reguler')).toBeInTheDocument();

    // Open detail modal on rejected item
    fireEvent.click(screen.getByRole('button', { name: /Detail/i }));
    expect(screen.getByText(/Detail Pengajuan Override Kuota/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Gabungkan ke sesi berikutnya saja/i).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);

    // Show all and open self-request to test four-eyes warning
    fireEvent.change(screen.getByLabelText(/Filter status pengajuan/i), { target: { value: '' } });
    const rows = screen.getAllByRole('row');
    const selfRow = rows.find((r) => r.textContent.includes('TOEFL Self'));
    fireEvent.click(within(selfRow).getByRole('button', { name: /Tinjau/i }));
    expect(screen.getByText(/Prinsip empat mata/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Batal/i }));

    // Review valid pending request: test reject validation then approve
    const validRow = screen.getAllByRole('row').find((r) => r.textContent.includes('TOEFL Wisuda'));
    fireEvent.click(within(validRow).getByRole('button', { name: /Tinjau/i }));

    fireEvent.click(screen.getByRole('button', { name: /Tolak Override/i }));
    const noteInput = screen.getByLabelText(/Catatan keputusan/i);
    fireEvent.change(noteInput, { target: { value: 'abc' } });
    expect(screen.getByText(/Alasan penolakan wajib diisi minimal 5 karakter/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Setujui Override/i }));
    fireEvent.change(noteInput, { target: { value: 'Disetujui untuk kebutuhan wisuda' } });
    const submitBtn = screen.getAllByRole('button', { name: /Setujui Override/i }).find((b) => b.type === 'submit');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith('/toefl/override/1/putusan', {
        keputusan: 'setuju',
        catatan_putusan: 'Disetujui untuk kebutuhan wisuda',
      });
    });
    expect(toast.success).toHaveBeenCalledWith('Override diputuskan');
  });

  it('handles load error and retry', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Gagal load override' } } });
    render(<MemoryRouter><SuperAdminOverrideToeflPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Gagal load override')).toBeInTheDocument());

    api.get.mockResolvedValueOnce({ data: { data: [] } });
    fireEvent.click(screen.getByRole('button', { name: /Coba lagi/i }));
    await waitFor(() => expect(screen.getByText(/Belum ada pengajuan override/i)).toBeInTheDocument());
  });
});

describe('SuperAdminAuditLogPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' };
  });

  const auditResponse = {
    data: {
      data: [
        {
          id_log: 101,
          waktu: '2026-12-09T04:00:00.000Z',
          aksi: 'verifikasi_pembayaran_berhasil',
          entitas: 'pembayaran',
          id_entitas: 55,
          alamat_ip: '127.0.0.1',
          email_aktor: 'staf@unidha.ac.id',
          pelaku: { nama_lengkap: 'Staf UPT', email: 'staf@unidha.ac.id', role: 'staf_upt', role_ekstra: 'pengajar', foto_profil: 'uploads/staf.jpg' },
          detail: '{"status":"lunas"}',
          detail_ringkas: [
            { label: 'Status', value: 'Lunas' },
            { label: 'Metadata', value: { bank: 'BRI' } },
          ],
          detail_parsed: { status: 'lunas', ok: true },
        },
        {
          id_log: 102,
          waktu: '2026-12-09T05:00:00.000Z',
          aksi: 'login_gagal',
          entitas: 'auth',
          id_entitas: null,
          alamat_ip: '10.0.0.2',
          email_aktor: 'anon@unidha.ac.id',
          pelaku: null,
          detail: '{"alasan":"password salah","aktif":false,"extra":{"a":1},"k4":"v4"}',
          detail_parsed: { alasan: 'password salah', aktif: false, extra: { a: 1 }, k4: 'v4' },
        },
        {
          id_log: 103,
          waktu: '2026-12-09T06:00:00.000Z',
          aksi: 'ubah_parameter',
          entitas: 'parameter',
          detail: 'Teks detail biasa',
          detail_parsed: null,
          pelaku: { nama_lengkap: 'Kepala UPT', role: 'super_admin' },
        },
      ],
      pagination: { page: 1, limit: 20, total: 3, total_pages: 1 },
      ringkasan: { total_log: 3, aktivitas_hari_ini: 3, pelaku_aktif_hari_ini: 2, jenis_aksi_unik: 3 },
      filter_options: {
        aksi: ['verifikasi_pembayaran_berhasil', 'login_gagal', 'ubah_parameter'],
        entitas: ['pembayaran', 'auth', 'parameter'],
        role: ['staf_upt', 'super_admin'],
      },
    },
  };

  it('blocks non-super_admin', () => {
    authState.user = { id_pengguna: 3, role: 'peserta' };
    render(<MemoryRouter><SuperAdminAuditLogPage /></MemoryRouter>);
    expect(screen.getByText(/Akses terbatas/i)).toBeInTheDocument();
  });

  it('renders audit logs, opens detail modals for different detail shapes, filters, and exports Excel & PDF', async () => {
    api.get.mockResolvedValue(auditResponse);
    render(<MemoryRouter><SuperAdminAuditLogPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('Staf UPT')).toBeInTheDocument());
    expect(screen.getByText('Tidak terautentikasi')).toBeInTheDocument();

    // Open detail modal on item 1 (detail_ringkas)
    const detailBtns = screen.getAllByRole('button', { name: /Detail/i });
    fireEvent.click(detailBtns[0]);
    expect(screen.getByText(/Detail Catatan Audit Log/i)).toBeInTheDocument();
    expect(screen.getByText('Lunas')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);

    // Open detail modal on item 2 (detail_parsed object)
    fireEvent.click(detailBtns[1]);
    expect(screen.getByText('password salah')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);

    // Open detail modal on item 3 (raw text detail)
    fireEvent.click(detailBtns[2]);
    expect(screen.getAllByText('Teks detail biasa').length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /Tutup/i })[0]);

    // Export Excel & PDF
    fireEvent.click(screen.getByRole('button', { name: /Unduh Excel/i }));
    await waitFor(() => expect(unduhExcel).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', { name: /Unduh PDF/i }));
    await waitFor(() => expect(unduhPdf).toHaveBeenCalledTimes(1));

    // Filters & date validation
    fireEvent.change(screen.getByLabelText(/Filter aksi/i), { target: { value: 'login_gagal' } });
    fireEvent.change(screen.getByLabelText(/Filter entitas/i), { target: { value: 'auth' } });
    fireEvent.change(screen.getByLabelText(/Filter role pelaku/i), { target: { value: 'staf_upt' } });
    fireEvent.change(screen.getByLabelText(/Tanggal mulai/i), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText(/Tanggal selesai/i), { target: { value: '2026-12-01' } });
    expect(screen.getByText(/Rentang tanggal tidak valid/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Reset filter/i }));
    expect(screen.queryByText(/Rentang tanggal tidak valid/i)).not.toBeInTheDocument();
  });

  it('handles error state and retry', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Audit error' } } });
    render(<MemoryRouter><SuperAdminAuditLogPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Audit error')).toBeInTheDocument());

    api.get.mockResolvedValueOnce({ data: { data: [], pagination: { page: 1, limit: 20, total: 0, total_pages: 1 } } });
    fireEvent.click(screen.getByRole('button', { name: /Coba lagi/i }));
    await waitFor(() => expect(screen.getByText(/Log tidak ditemukan/i)).toBeInTheDocument());
  });
});
