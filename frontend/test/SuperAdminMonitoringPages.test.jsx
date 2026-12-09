import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SuperAdminMonitoringPelatihanPage from '../src/pages/dashboard/SuperAdminMonitoringPelatihanPage.jsx';
import SuperAdminMonitoringTerjemahanPage from '../src/pages/dashboard/SuperAdminMonitoringTerjemahanPage.jsx';
import SuperAdminMonitoringToeflPage from '../src/pages/dashboard/SuperAdminMonitoringToeflPage.jsx';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const { api, authState, unduhPdf } = vi.hoisted(() => ({
  api: { get: vi.fn() },
  authState: { user: { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' } },
  unduhPdf: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => authState }));
vi.mock('../src/utils/exportLaporan.js', () => ({ unduhPdf }));

describe('SuperAdminMonitoringPelatihanPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' };
  });

  const payload = {
    ringkasan: {
      total_kelas: 3,
      kelas_dibuka: 1,
      kelas_berjalan: 1,
      kelas_selesai: 0,
      kelas_dibatalkan: 1,
      total_pendaftar: 25,
      total_terverifikasi: 20,
      total_menunggu_pembayaran: 5,
      total_kapasitas: 40,
      total_terisi: 25,
      okupansi_persen: 62.5,
      rerata_kehadiran: 82.4,
      ambang_ews: 75,
      peserta_berisiko_ews: 2,
      kelas_terdampak_ews: 1,
      peserta_sudah_dinilai: 15,
      persen_dinilai: 75,
      rerata_nilai_pretest: 60,
      rerata_nilai_akhir: 78,
      rerata_selisih_nilai: 18,
      rerata_kuesioner: 4.55,
      total_respons_kuesioner: 14,
      kelas_jadwal_belum_lengkap: 1,
      tagihan_menunggu_persetujuan_angsuran: 1,
    },
    peringatan: {
      ews: { aktif: true, peserta_berisiko: 2, kelas_terdampak: 1, ambang_ews: 75 },
      jadwal: { aktif: true, kelas_belum_lengkap: 1 },
      angsuran: { aktif: true, menunggu_persetujuan: 1 },
    },
    distribusi_status: [
      { status: 'dibuka', jumlah: 1 },
      { status: 'berjalan', jumlah: 1 },
      { status: 'dibatalkan', jumlah: 1 },
    ],
    distribusi_tagihan: [
      { status: 'lunas', jumlah: 18 },
      { status: 'sebagian', jumlah: 2 },
    ],
    distribusi_pembayaran_tahap: [
      { tahap: 'lunas', label: 'Lunas', jumlah: 18 },
      { tahap: 'sebagian', label: 'Cicilan Berjalan', jumlah: 2 },
    ],
    distribusi_jenis: [
      { jenis_pelatihan: 'toefl_preparation', jumlah_kelas: 2, total_pendaftar: 20, total_terverifikasi: 16, okupansi_persen: 80, rerata_kehadiran: 85 },
      { jenis_pelatihan: 'ielts', jumlah_kelas: 1, total_pendaftar: 5, total_terverifikasi: 4, okupansi_persen: 40, rerata_kehadiran: null },
    ],
    tren_pendaftaran: [
      { tanggal: '2026-12-01', total_pendaftar: 10, terverifikasi: 8, menunggu_pembayaran: 2, per_jenis: { toefl_preparation: 10 } },
      { tanggal: '2026-12-02', total_pendaftar: 15, terverifikasi: 12, menunggu_pembayaran: 3, per_jenis: { ielts: 5 } },
    ],
    opsi_filter: {
      pengajar: [{ id_pengguna: 7, nama_lengkap: 'Dr. Budi' }],
    },
    data: [
      {
        id_kelas: 1,
        nama_kelas: 'TOEFL Prep A',
        jenis_pelatihan: 'toefl_preparation',
        tipe_kelas: 'reguler',
        status: 'berjalan',
        tanggal_mulai: '2026-12-01',
        jumlah_materi: 5,
        pengajar: ['Dr. Budi'],
        belum_dijadwalkan: false,
        jadwal_lengkap: false,
        pertemuan_terjadwal: 4,
        jumlah_pertemuan_target: 8,
        progres_plotting_persen: 50,
        pertemuan_terlaksana: 2,
        total_pendaftar: 15,
        kuota_maks: 20,
        okupansi_persen: 75,
        pembayaran: { lunas: 12, sebagian: 2, menunggu: 1, menunggu_persetujuan_angsuran: 1 },
        rerata_kehadiran: 70,
        peserta_berisiko_ews: 2,
        sesi_presensi_valid: 2,
        peserta_terverifikasi: 14,
        evaluasi: { sudah_dinilai: 10, total_peserta: 14, persen_dinilai: 71.4, rerata_pretest: 60, rerata_akhir: 78 },
        kuesioner: { rerata_skor: 4.5, total_respons: 10 },
      },
      {
        id_kelas: 2,
        nama_kelas: 'IELTS Dasar',
        jenis_pelatihan: 'ielts',
        tipe_kelas: 'intensif',
        status: 'dibatalkan',
        tanggal_mulai: null,
        pengajar: [],
        belum_dijadwalkan: true,
        jadwal_lengkap: true,
        pertemuan_terjadwal: 0,
        jumlah_pertemuan_target: 8,
        progres_plotting_persen: 0,
        pertemuan_terlaksana: 0,
        total_pendaftar: 0,
        kuota_maks: 20,
        okupansi_persen: 0,
        pembayaran: {},
        rerata_kehadiran: null,
        peserta_berisiko_ews: 0,
        sesi_presensi_valid: 0,
        peserta_terverifikasi: 0,
        evaluasi: {},
        kuesioner: {},
      },
    ],
  };

  it('blocks non-super_admin users', () => {
    authState.user = { id_pengguna: 2, role: 'staf_upt' };
    render(<MemoryRouter><SuperAdminMonitoringPelatihanPage /></MemoryRouter>);
    expect(screen.getByText(/Akses terbatas/i)).toBeInTheDocument();
  });

  it('renders KPIs, alerts, charts, table, filters, search, and downloads PDF', async () => {
    api.get.mockResolvedValue({ data: payload });
    render(<MemoryRouter><SuperAdminMonitoringPelatihanPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('TOEFL Prep A')).toBeInTheDocument());
    expect(screen.getByText(/Early Warning System/i)).toBeInTheDocument();
    expect(screen.getByText(/Jadwal Belum Lengkap/i)).toBeInTheDocument();
    expect(screen.getByText(/Persetujuan Cicilan Pending/i)).toBeInTheDocument();

    // PDF download
    fireEvent.click(screen.getByRole('button', { name: /Unduh PDF/i }));
    await waitFor(() => expect(unduhPdf).toHaveBeenCalledTimes(1));

    // Table search
    const searchInput = screen.getByPlaceholderText(/Cari nama kelas/i);
    fireEvent.change(searchInput, { target: { value: 'IELTS' } });
    expect(screen.getByText('IELTS Dasar')).toBeInTheDocument();
    expect(screen.queryByText('TOEFL Prep A')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reset pencarian/i }));

    // Global filters & chips & date validation
    fireEvent.change(screen.getByLabelText(/Jenis pelatihan/i), { target: { value: 'ielts' } });
    fireEvent.change(screen.getByLabelText(/Status kelas/i), { target: { value: 'berjalan' } });
    fireEvent.change(screen.getByLabelText(/Tipe kelas/i), { target: { value: 'reguler' } });
    fireEvent.change(screen.getByLabelText(/Pengajar/i), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText(/Tanggal mulai kelas/i), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText(/Tanggal akhir/i), { target: { value: '2026-12-01' } });
    expect(screen.getAllByText(/Tanggal mulai tidak boleh lebih besar/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('button', { name: /Reset filter/i })[0]);
    await waitFor(() => expect(screen.getByText('TOEFL Prep A')).toBeInTheDocument());
  });

  it('handles error state and retry to empty state', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Monitoring gagal' } } });
    render(<MemoryRouter><SuperAdminMonitoringPelatihanPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('Monitoring gagal')).toBeInTheDocument());
    api.get.mockResolvedValueOnce({ data: { data: [] } });
    fireEvent.click(screen.getByRole('button', { name: /Coba lagi/i }));
    await waitFor(() => expect(screen.getByText(/Tidak ada peringatan saat ini/i)).toBeInTheDocument());
  });
});

describe('SuperAdminMonitoringTerjemahanPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' };
  });

  const payload = {
    ringkasan: {
      total_permintaan: 10,
      permintaan_aktif: 4,
      menunggu_proses_admin: 2,
      menunggu_pengecekan: 1,
      menunggu_pembayaran: 1,
      menunggu_verifikasi: 0,
      siap_dialokasikan: 0,
      dalam_proses_penerjemahan: 2,
      job_belum_dialokasikan: 0,
      job_dialokasikan: 1,
      job_dikerjakan: 1,
      permintaan_revisi: 1,
      permintaan_selesai: 5,
      permintaan_dibatalkan: 1,
      tingkat_penyelesaian: 55.6,
      job_terlambat_aktif: 1,
      selesai_melewati_tenggat: 1,
      total_pernah_revisi: 2,
    },
    distribusi_tahap: [
      { tahap: 'pengecekan_dan_bayar', label: 'Pengecekan & Pembayaran', jumlah: 2 },
      { tahap: 'selesai', label: 'Selesai', jumlah: 5 },
    ],
    distribusi_layanan: Array.from({ length: 7 }, (_, i) => ({
      jenis_dokumen: `dokumen_${i + 1}`,
      pasangan_bahasa: 'ID → EN',
      total_permintaan: 2,
      aktif: 1,
      selesai: 1,
      revisi: i === 0 ? 1 : 0,
      dibatalkan: 0,
      tingkat_penyelesaian: 50,
    })),
    tren_permintaan: [
      { tanggal: '2026-12-01', total_permintaan: 4, aktif: 2, selesai: 2, revisi: 0, dibatalkan: 0 },
    ],
    opsi_filter: { jenis_dokumen: ['ijazah', 'transkrip'] },
    data: [
      {
        id_pesanan: 1,
        kode_pesanan: 'TRJ-001',
        kode_tagihan: 'INV-TRJ-01',
        jenis_dokumen: 'ijazah',
        pasangan_bahasa: 'ID → EN',
        jumlah_halaman: 2,
        tanggal_ajuan: '2026-12-01',
        tenggat: '2026-12-05',
        estimasi_hari: 4,
        status_tenggat: 'terlambat',
        hari_terlambat: 2,
        status_pesanan: 'dikerjakan',
        status_tagihan: 'lunas',
        kategori_job: 'dikerjakan',
        versi_hasil: 2,
        pernah_revisi: true,
      },
      {
        id_pesanan: 2,
        kode_pesanan: 'TRJ-002',
        jenis_dokumen: 'transkrip',
        pasangan_bahasa: 'EN → ID',
        tanggal_ajuan: '2026-12-02',
        tenggat: '2026-12-06',
        status_tenggat: 'selesai_tepat_waktu',
        status_pesanan: 'selesai',
        status_tagihan: 'lunas',
        kategori_job: 'selesai',
        versi_hasil: 1,
      },
    ],
  };

  it('blocks non-super_admin users', () => {
    authState.user = { id_pengguna: 2, role: 'peserta' };
    render(<MemoryRouter><SuperAdminMonitoringTerjemahanPage /></MemoryRouter>);
    expect(screen.getByText(/Akses terbatas/i)).toBeInTheDocument();
  });

  it('renders monitoring terjemahan, toggles services, filters, searches, and exports PDF', async () => {
    api.get.mockResolvedValue({ data: payload });
    render(<MemoryRouter><SuperAdminMonitoringTerjemahanPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getByText('TRJ-001 · INV-TRJ-01')).toBeInTheDocument());
    expect(screen.getByText(/1 job order aktif telah melewati tenggat/i)).toBeInTheDocument();
    expect(screen.getByText(/1 permintaan selesai melewati tenggat/i)).toBeInTheDocument();

    // Expand services list
    fireEvent.click(screen.getByRole('button', { name: /Lihat semua \(7 kategori\)/i }));
    expect(screen.getByRole('button', { name: /Ringkas \(6 kategori\)/i })).toBeInTheDocument();

    // PDF export
    fireEvent.click(screen.getByRole('button', { name: /Unduh PDF/i }));
    await waitFor(() => expect(unduhPdf).toHaveBeenCalledTimes(1));

    // Table search
    const searchInput = screen.getByLabelText(/Cari pesanan di tabel monitoring penerjemahan/i);
    fireEvent.change(searchInput, { target: { value: 'TRJ-002' } });
    expect(screen.queryByText('TRJ-001 · INV-TRJ-01')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reset pencarian/i }));

    // Filter form + apply + reset
    fireEvent.change(screen.getByLabelText(/Status pesanan/i), { target: { value: 'selesai' } });
    fireEvent.change(screen.getByLabelText(/Status tagihan/i), { target: { value: 'lunas' } });
    fireEvent.change(screen.getByLabelText(/Status job order/i), { target: { value: 'selesai' } });
    fireEvent.change(screen.getByLabelText(/Jenis dokumen/i), { target: { value: 'ijazah' } });
    fireEvent.click(screen.getByRole('button', { name: /Terapkan filter/i }));
    await waitFor(() => expect(api.get).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /Reset filter/i }));
  });

  it('handles error state and retry', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'Terjemahan error' } } });
    render(<MemoryRouter><SuperAdminMonitoringTerjemahanPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Terjemahan error')).toBeInTheDocument());

    api.get.mockResolvedValueOnce({ data: { data: [] } });
    fireEvent.click(screen.getByRole('button', { name: /Coba lagi/i }));
    await waitFor(() => expect(screen.getByText(/Belum ada permintaan penerjemahan/i)).toBeInTheDocument());
  });
});

describe('SuperAdminMonitoringToeflPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id_pengguna: 1, nama_lengkap: 'Kepala UPT', role: 'super_admin' };
  });

  const payload = {
    ringkasan: {
      total_sesi: 9,
      total_pendaftar: 120,
      total_terverifikasi: 100,
      total_menunggu_pembayaran: 20,
      total_kapasitas: 200,
      sesi_aktif: 6,
      sesi_penuh: 1,
      sesi_belum_memenuhi_minimum: 2,
    },
    distribusi_status: [
      { status: 'terbuka', jumlah: 5 },
      { status: 'dijadwalkan', jumlah: 3 },
      { status: 'dibatalkan', jumlah: 1 },
    ],
    tren_pendaftaran: [
      { tanggal: '2026-12-01', total_pendaftar: 30, terverifikasi: 25, menunggu_pembayaran: 5 },
      { tanggal: '2026-12-02', total_pendaftar: 20, terverifikasi: 18, menunggu_pembayaran: 2 },
    ],
    data: Array.from({ length: 9 }, (_, i) => ({
      id_sesi: i + 1,
      nama_sesi: `TOEFL Sesi ${i + 1}`,
      ruang: `Lab ${i + 1}`,
      tanggal: '2026-12-20',
      jam_mulai: '08:00',
      jam_selesai: '11:00',
      status: i === 8 ? 'dibatalkan' : 'terbuka',
      jumlah_pendaftar: i === 0 ? 24 : 5,
      jumlah_terverifikasi: i === 0 ? 24 : 4,
      jumlah_menunggu_pembayaran: 1,
      kuota_min: 8,
      kuota_maks: 24,
      sisa_kuota: i === 0 ? 0 : 20,
      progress_kuota: i === 0 ? 100 : 16.7,
      kuota_penuh: i === 0,
      memenuhi_minimum: i === 0,
    })),
  };

  it('blocks non-super_admin users', () => {
    authState.user = { id_pengguna: 2, role: 'pengajar' };
    render(<MemoryRouter><SuperAdminMonitoringToeflPage /></MemoryRouter>);
    expect(screen.getByText(/Akses terbatas/i)).toBeInTheDocument();
  });

  it('renders TOEFL monitoring, toggles occupancy list, filters, searches, and exports PDF', async () => {
    api.get.mockResolvedValue({ data: payload });
    render(<MemoryRouter><SuperAdminMonitoringToeflPage /></MemoryRouter>);

    await waitFor(() => expect(screen.getAllByText('TOEFL Sesi 1').length).toBeGreaterThan(0));
    expect(screen.getByText(/2 sesi TOEFL belum memenuhi kuota minimum/i)).toBeInTheDocument();

    // Expand occupancy list
    fireEvent.click(screen.getByRole('button', { name: /Lihat semua \(9 sesi\)/i }));
    expect(screen.getByRole('button', { name: /Ringkas \(8 sesi\)/i })).toBeInTheDocument();

    // PDF download
    fireEvent.click(screen.getByRole('button', { name: /Unduh PDF/i }));
    await waitFor(() => expect(unduhPdf).toHaveBeenCalledTimes(1));

    // Table search
    const searchInput = screen.getByLabelText(/Cari sesi di tabel monitoring TOEFL/i);
    fireEvent.change(searchInput, { target: { value: 'Lab 2' } });
    expect(screen.getAllByText('TOEFL Sesi 2').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /Reset pencarian/i }));

    // Global date validation & filter reset
    fireEvent.change(screen.getByLabelText(/Tanggal mulai/i), { target: { value: '2026-12-25' } });
    fireEvent.change(screen.getByLabelText(/Tanggal selesai/i), { target: { value: '2026-12-01' } });
    expect(screen.getAllByText(/Tanggal pelaksanaan mulai tidak boleh lebih besar/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole('button', { name: /Reset filter/i })[0]);
    await waitFor(() => expect(screen.getAllByText('TOEFL Sesi 1').length).toBeGreaterThan(0));
  });

  it('handles error state and retry', async () => {
    api.get.mockRejectedValueOnce({ response: { data: { message: 'TOEFL mon gagal' } } });
    render(<MemoryRouter><SuperAdminMonitoringToeflPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('TOEFL mon gagal')).toBeInTheDocument());

    api.get.mockResolvedValueOnce({ data: { data: [] } });
    fireEvent.click(screen.getByRole('button', { name: /Coba lagi/i }));
    await waitFor(() => expect(screen.getAllByText(/Belum ada sesi TOEFL/i).length).toBeGreaterThan(0));
  });
});

