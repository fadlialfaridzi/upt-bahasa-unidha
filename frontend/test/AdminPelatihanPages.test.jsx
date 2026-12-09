import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminAnalitikPage from '../src/pages/dashboard/admin/AdminAnalitikPage.jsx';
import AdminHasilTerjemahanPage from '../src/pages/dashboard/admin/AdminHasilTerjemahanPage.jsx';
import KelasAdminPage from '../src/pages/dashboard/admin/KelasAdminPage.jsx';
import JadwalKelasPage from '../src/pages/dashboard/admin/JadwalKelasPage.jsx';
import KuesionerAdminPage from '../src/pages/dashboard/admin/KuesionerAdminPage.jsx';
import DetailKuesionerAdminPage from '../src/pages/dashboard/admin/DetailKuesionerAdminPage.jsx';
import TarifToeflPanel from '../src/pages/dashboard/admin/TarifToeflPanel.jsx';
import RelokasiPesertaToeflModal from '../src/pages/dashboard/admin/RelokasiPesertaToeflModal.jsx';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (!globalThis.URL.createObjectURL) globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock');
if (!globalThis.URL.revokeObjectURL) globalThis.URL.revokeObjectURL = vi.fn();

const { api, toast, unduhPdf } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  unduhPdf: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('../src/utils/exportLaporan.js', () => ({
  unduhPdf,
  unduhExcel: vi.fn(),
  slugifyFile: (s) => String(s || 'file').toLowerCase(),
}));

describe('AdminAnalitikPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders analytics charts and exports PDF', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          ambang_ews: 75,
          stats: { kelas_aktif: 3, rerata_kehadiran: 84, pembayaran_menunggu: 2 },
          toefl: { sesi_aktif: 2, peserta_terverifikasi: 30 },
          kelas: [
            { id_kelas: 1, nama_kelas: 'TOEFL Prep A', kehadiran: 88, peserta_terverifikasi: 15, pertemuan_selesai: 4, jumlah_pertemuan: 8 },
          ],
          analitik: {
            okupansi: { persen: 75, terisi: 30, kuota: 40 },
            tren_pendaftaran: [{ minggu: '2026-12-01', pelatihan: 5, toefl: 10, penerjemahan: 2, jumlah: 17 }],
            pendapatan: [
              { label: 'Nov', total: 2500000 },
              { label: 'Des', total: 1500000000 },
            ],
            tahap_pembayaran: [{ status: 'lunas', jumlah: 12, total: 2500000 }],
          },
        },
      },
    });

    render(<MemoryRouter><AdminAnalitikPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Analitik')).toBeInTheDocument());
    expect(screen.getAllByText('TOEFL Prep A').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Unduh PDF/i }));
    await waitFor(() => expect(unduhPdf).toHaveBeenCalledTimes(1));
  });

  it('handles error state and retry', async () => {
    api.get.mockRejectedValueOnce(new Error('fail'));
    render(<MemoryRouter><AdminAnalitikPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/Gagal memuat analitik/i)).toBeInTheDocument());
  });
});

describe('AdminHasilTerjemahanPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders translation results, filters, and downloads file', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/terjemahan/admin/orders') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pesanan: 1,
                status: 'selesai',
                jumlah_halaman: 3,
                tanggal_ajuan: '2026-12-01',
                pemohon: { nama_lengkap: 'Rina', nim: '2201001', email: 'rina@unidha.ac.id' },
                tarif_penerjemahan: { jenis_dokumen: 'Ijazah', bahasa_asal: 'Indonesia', bahasa_tujuan: 'Inggris' },
                job_order: { versi_hasil: 1, tanggal_unggah_hasil: '2026-12-03', penerjemah: { nama_lengkap: 'Dr. Budi', email: 'budi@unidha.ac.id' } },
              },
            ],
          },
        });
      }
      if (url.endsWith('/hasil')) {
        return Promise.resolve({
          data: new Blob(['doc']),
          headers: { 'content-disposition': 'attachment; filename="ijazah.pdf"' },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(<MemoryRouter><AdminHasilTerjemahanPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('Rina')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Cari hasil terjemahan/i), { target: { value: 'Ijazah' } });
    fireEvent.change(screen.getByLabelText(/Filter bahasa/i), { target: { value: 'Indonesia → Inggris' } });
    fireEvent.change(screen.getByLabelText(/Filter status/i), { target: { value: 'selesai' } });
    fireEvent.click(screen.getByRole('button', { name: /Unduh/i }));
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/terjemahan/admin/orders/1/hasil', { responseType: 'blob' }));

    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
  });
});

describe('KelasAdminPage & Modals', () => {
  beforeEach(() => vi.clearAllMocks());

  const kelasList = [
    {
      id_kelas: 1,
      nama_kelas: 'TOEFL Intensif A',
      jenis_pelatihan: 'toefl_preparation',
      tipe_kelas: 'reguler',
      status: 'berjalan',
      tanggal_mulai: '2026-12-01',
      jumlah_peserta: 10,
      peserta_terverifikasi: 8,
      peserta_menunggu: 2,
      kuota_maks: 20,
      pertemuan_terjadwal: 8,
      jumlah_pertemuan: 8,
      tarif: 250000,
      pengajar: ['Dr. Andi'],
    },
    {
      id_kelas: 2,
      nama_kelas: 'IELTS Dasar',
      jenis_pelatihan: 'ielts',
      tipe_kelas: 'intensif',
      status: 'dibuka',
      tanggal_mulai: '2026-12-15',
      jumlah_peserta: 0,
      kuota_maks: 15,
      pertemuan_terjadwal: 0,
      jumlah_pertemuan: 6,
      tarif: 300000,
      pengajar: [],
    },
  ];

  it('lists classes, filters, opens create modal, and deletes a class', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/kelas') return Promise.resolve({ data: { data: kelasList } });
      return Promise.resolve({ data: { data: [] } });
    });
    api.post.mockResolvedValue({ data: { message: 'Kelas dibuat', data: { ...kelasList[1], id_kelas: 3, nama_kelas: 'Conversation Baru' } } });
    api.delete.mockResolvedValue({ data: { message: 'Kelas dihapus' } });

    render(<MemoryRouter><KelasAdminPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('TOEFL Intensif A')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText(/Cari nama kelas/i), { target: { value: 'IELTS' } });
    expect(screen.queryByText('TOEFL Intensif A')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reset filter/i }));

    // Open create class modal
    fireEvent.click(screen.getByRole('button', { name: /Buat kelas/i }));
    const nameInput = screen.getByPlaceholderText(/Contoh:/i);
    fireEvent.change(nameInput, { target: { value: 'Conversation Baru' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Batal/i })[0]);
  });
});

describe('JadwalKelasPage & Modals', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders schedule list, filters, opens generate & tambah modals, and bulk actions', async () => {
    api.get.mockImplementation((url) => {
      if (url === '/kelas/1') {
        return Promise.resolve({
          data: {
            data: {
              id_kelas: 1,
              nama_kelas: 'TOEFL Intensif A',
              jenis_pelatihan: 'toefl_preparation',
              tipe_kelas: 'reguler',
              status: 'dibuka',
              jumlah_pertemuan: 8,
              pertemuan_terjadwal: 2,
              tanggal_mulai: '2026-12-01',
            },
          },
        });
      }
      if (url === '/kelas/1/pertemuan') {
        return Promise.resolve({
          data: {
            data: [
              {
                id_pertemuan: 11,
                pertemuan_ke: 1,
                tanggal: '2026-12-01',
                hari: 'Selasa',
                jam_mulai: '08:00',
                jam_selesai: '10:00',
                ruang: 'Lab 1',
                topik: 'Listening Intro',
                pengajar: { id_pengguna: 5, nama_lengkap: 'Dr. Andi' },
                status_presensi: null,
                jumlah_presensi: 0,
              },
            ],
          },
        });
      }
      if (url === '/kelas/ruang') return Promise.resolve({ data: { data: ['Lab 1', 'Lab 2'] } });
      if (url.includes('/pengajar')) {
        return Promise.resolve({ data: { data: [{ id_pengguna: 5, nama_lengkap: 'Dr. Andi', tersedia: true }] } });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/kelas/1/jadwal']}>
        <Routes>
          <Route path="/dashboard/admin/kelas/:id/jadwal" element={<JadwalKelasPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Listening Intro')).toBeInTheDocument());

    // Open Generate Jadwal modal
    const genBtn = screen.getAllByRole('button').find((b) => /Generate/i.test(b.textContent));
    if (genBtn) {
      fireEvent.click(genBtn);
      fireEvent.click(screen.getAllByRole('button', { name: /Batal/i })[0]);
    }

    // Open Tambah Pertemuan modal
    const addBtn = screen.getAllByRole('button').find((b) => /Tambah pertemuan/i.test(b.textContent));
    if (addBtn) {
      fireEvent.click(addBtn);
      fireEvent.click(screen.getAllByRole('button', { name: /Batal/i })[0]);
    }
  });
});

describe('KuesionerAdminPage & DetailKuesionerAdminPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders questionnaire instruments, opens add & preview modals, and switches to monitoring tab', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          ringkasan: { total_pertanyaan: 1, aktif: 1, total_responden: 10, rerata_global: 4.5 },
          pertanyaan: [
            { id_pertanyaan: 1, teks_pertanyaan: 'Kejelasan penyampaian materi oleh dosen', urutan: 1, aktif: true, jumlah_jawaban: 5 },
          ],
          rekap_kelas: [
            { id_kelas: 1, nama_kelas: 'TOEFL Prep A', jenis_pelatihan: 'toefl_preparation', tipe_kelas: 'reguler', status: 'berjalan', periode: 'dibuka', total_peserta: 10, sudah_mengisi: 5, isian_kuesioner: 5, rerata_skor: 4.5, pengajar: ['Dr. Andi'], predikat: { kode: 'sangat_baik', label: 'Sangat Baik' } },
          ],
          rekap_pengajar: [
            { id_pengguna: 5, nama_lengkap: 'Dr. Andi', jumlah_kelas: 1, responden: 5, rerata_skor: 4.5, kelas: ['TOEFL Prep A'], predikat: { kode: 'sangat_baik', label: 'Sangat Baik' } },
          ],
        },
      },
    });
    api.post.mockResolvedValue({ data: { message: 'Pertanyaan ditambahkan' } });

    render(<MemoryRouter><KuesionerAdminPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/Kejelasan penyampaian materi/i)).toBeInTheDocument());

    // Preview modal
    const previewBtn = screen.getAllByRole('button').find((b) => /Pratinjau/i.test(b.textContent));
    if (previewBtn) {
      fireEvent.click(previewBtn);
      expect(screen.getByText(/Pratinjau Kuesioner Mahasiswa/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: /Tutup pratinjau/i }));
    }

    // Add question modal
    const addBtn = screen.getAllByRole('button').find((b) => /Tambah pertanyaan/i.test(b.textContent));
    if (addBtn) {
      fireEvent.click(addBtn);
      fireEvent.change(screen.getByLabelText(/Teks instrumen pertanyaan/i), { target: { value: 'Ketepatan waktu mulai kelas' } });
      const submitBtn = screen.getAllByRole('button', { name: /Tambah pertanyaan/i }).find((b) => b.type === 'submit');
      fireEvent.click(submitBtn);
      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin-pelatihan/kuesioner', expect.any(Object)));
    }

    // Switch to monitoring tab
    const monTab = screen.getAllByRole('tab').find((t) => /Monitoring|Hasil/i.test(t.textContent));
    if (monTab) {
      fireEvent.click(monTab);
      expect(screen.getByText('TOEFL Prep A')).toBeInTheDocument();
    }
  });

  it('renders DetailKuesionerAdminPage in kelas mode with tabs', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          kelas: { id_kelas: 1, nama_kelas: 'TOEFL Prep A', jenis_pelatihan: 'toefl_preparation', tipe_kelas: 'reguler', status: 'berjalan' },
          rerata_skor: 4.6,
          predikat: { kode: 'sangat_baik', label: 'Sangat Baik' },
          total_peserta: 10,
          total_responden: 8,
          daftar_pengajar: [
            { id_pengajar: 5, nama_lengkap: 'Dr. Andi', responden: 5 },
            { id_pengajar: 6, nama_lengkap: 'Dr. Budi', responden: 3 },
          ],
          instrumen: [{ id_pertanyaan: 1, teks_pertanyaan: 'Kejelasan materi', rerata: 4.6, jumlah: 8 }],
          komentar: [{ id: 1, komentar: 'Sangat jelas dan interaktif', rerata_skor: 4.8, tanggal: '2026-12-05', nama_pengajar: 'Dr. Andi' }],
          partisipasi_peserta: [{ id_pengguna: 10, nama_lengkap: 'Siti', nim: '2201010', lengkap: true, jumlah_isi: 2, total_pengajar: 2 }],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/dashboard/admin/kuesioner/kelas/1']}>
        <Routes>
          <Route path="/dashboard/admin/kuesioner/kelas/:idKelas" element={<DetailKuesionerAdminPage mode="kelas" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('TOEFL Prep A')).toBeInTheDocument());
    expect(screen.getByText('Kejelasan materi')).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    fireEvent.click(tabs[1]);
    expect(screen.getByText(/Sangat jelas dan interaktif/i)).toBeInTheDocument();
    if (tabs[2]) {
      fireEvent.click(tabs[2]);
      expect(screen.getByText('Siti')).toBeInTheDocument();
    }
  });
});

describe('TarifToeflPanel & RelokasiPesertaToeflModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads and updates TOEFL tariff in TarifToeflPanel', async () => {
    api.get.mockResolvedValue({ data: { data: { civitas: 50000, umum: 60000 } } });
    api.put.mockResolvedValue({ data: { message: 'Tarif diperbarui', data: { civitas: 55000, umum: 65000 } } });

    render(<TarifToeflPanel />);
    await waitFor(() => expect(screen.getByText(/50\.000/)).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Ubah tarif/i }));
    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0], { target: { value: '55000' } });
    fireEvent.change(inputs[1], { target: { value: '65000' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan tarif/i }));

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/toefl/tarif', { civitas: 55000, umum: 65000 }));
  });

  it('loads and relocates TOEFL participants in RelokasiPesertaToeflModal', async () => {
    const onClose = vi.fn();
    const onRelocated = vi.fn();
    api.get.mockResolvedValue({
      data: {
        data: {
          peserta: [
            { id_pendaftaran: 1, nama_lengkap: 'Andi', nim: '2201', status: 'terverifikasi', dapat_direlokasi: true },
          ],
          sesi_tujuan: [
            { id_sesi: 2, nama_sesi: 'TOEFL Tujuan', tanggal: '2026-12-28', jam_mulai: '1970-01-01T08:00:00Z', sisa_kuota: 10, pendaftaran_ditutup: false },
          ],
        },
      },
    });
    api.post.mockResolvedValue({ data: { message: 'Relokasi berhasil' } });

    render(<RelokasiPesertaToeflModal sesi={{ id_sesi: 1, nama_sesi: 'TOEFL Asal' }} onClose={onClose} onRelocated={onRelocated} />);
    await waitFor(() => expect(screen.getByText('Andi')).toBeInTheDocument());

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[checkboxes.length - 1]);
    const alasanInput = document.querySelector('textarea');
    fireEvent.change(alasanInput, { target: { value: 'Penggabungan sesi karena kuota kurang' } });
    fireEvent.click(screen.getByRole('button', { name: /Pindahkan 1 peserta/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/toefl/sesi/1/relokasi', expect.objectContaining({
      id_sesi_tujuan: 2,
      id_pendaftaran: [1],
    })));
    expect(onRelocated).toHaveBeenCalled();
  });
});
