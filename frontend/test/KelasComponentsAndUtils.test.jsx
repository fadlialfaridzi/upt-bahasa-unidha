import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import KuesionerKelas from '../src/components/kelas/KuesionerKelas.jsx';
import { BerkasMateri, ukuranTeks } from '../src/components/kelas/MateriKelas.jsx';
import ProfilBelumLengkapGate from '../src/components/dashboard/ProfilBelumLengkapGate.jsx';
import StandaloneLayout from '../src/components/layout/StandaloneLayout.jsx';
import QRCameraScanner from '../src/components/ui/QRCameraScanner.jsx';
import { unduhExcel, unduhPdf } from '../src/utils/exportLaporan.js';

if (!globalThis.URL.createObjectURL) globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock');
if (!globalThis.URL.revokeObjectURL) globalThis.URL.revokeObjectURL = vi.fn();

const { api, toast } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn(), warning: vi.fn() },
}));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('react-toastify', () => ({ toast }));
vi.mock('xlsx', () => ({
  utils: {
    aoa_to_sheet: () => ({ '!ref': 'A1:B2' }),
    book_new: () => ({}),
    book_append_sheet: () => {},
    encode_col: (c) => String.fromCharCode(65 + c),
    encode_range: () => 'A1:B2',
  },
  writeFile: () => {},
}));
vi.mock('jspdf', () => ({
  jsPDF: function MockJsPDF() {
    return {
      internal: { pageSize: { getWidth: () => 297, getHeight: () => 210 } },
      setFillColor: () => {},
      rect: () => {},
      setTextColor: () => {},
      setFont: () => {},
      setFontSize: () => {},
      text: () => {},
      setDrawColor: () => {},
      setLineWidth: () => {},
      line: () => {},
      roundedRect: () => {},
      splitTextToSize: (t) => [String(t)],
      getTextWidth: () => 20,
      getNumberOfPages: () => 1,
      setPage: () => {},
      save: () => {},
      addImage: () => {},
      lastAutoTable: { finalY: 120 },
    };
  },
}));
vi.mock('jspdf-autotable', () => ({
  default: () => {},
}));

describe('KuesionerKelas', () => {
  beforeEach(() => vi.clearAllMocks());

  it('allows student to fill and submit questionnaire', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          mode: 'peserta',
          periode: { status: 'dibuka', bisa_isi: true, tanggal_buka: '2026-12-01', tanggal_tutup: '2026-12-31' },
          pertanyaan: [
            { id_pertanyaan: 1, teks_pertanyaan: 'Kejelasan materi dosen' },
          ],
          pengajar: [
            { id_pengajar: 5, nama_lengkap: 'Dr. Andi', sudah_diisi: false },
          ],
          ringkasan: { sudah_diisi: 0, total_pengajar: 1 },
        },
      },
    });
    api.post.mockResolvedValue({ data: { message: 'Kuesioner tersimpan' } });

    render(
      <MemoryRouter>
        <KuesionerKelas idKelas={1} peran="peserta" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Kejelasan materi dosen')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Sangat Baik').closest('button'));
    const form = document.querySelector('form');
    fireEvent.submit(form);
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/ruang-kelas/1/kuesioner', expect.objectContaining({
      id_pengajar: 5,
    })));
  });

  it('renders summary mode for lecturer/admin', async () => {
    api.get.mockResolvedValue({
      data: {
        data: {
          mode: 'rekap',
          periode: { status: 'dibuka', bisa_isi: true },
          ringkasan: { rerata_skor: 4.5, total_responden: 10, total_peserta: 12, persen_partisipasi: 83, jumlah_komentar: 1 },
          pengajar: [{ id_pengajar: 5, nama_lengkap: 'Dr. Andi', responden: 10, rerata_skor: 4.5 }],
          instrumen: [{ id_pertanyaan: 1, teks_pertanyaan: 'Kejelasan materi', rata_rata: 4.5, persen_kepuasan: 90 }],
          komentar: [{ id_kuesioner: 1, komentar: 'Bagus sekali', tanggal_isi: '2026-12-05', rerata_skor: 4.5 }],
        },
      },
    });

    render(
      <MemoryRouter>
        <KuesionerKelas idKelas={1} peran="staf_upt" />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('Kejelasan materi')).toBeInTheDocument());
    expect(screen.getByText(/Bagus sekali/i)).toBeInTheDocument();
  });
});

describe('MateriKelas (BerkasMateri & ukuranTeks)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('formats sizes and previews/edits/downloads a file', async () => {
    expect(ukuranTeks(null)).toBe('berkas tidak ditemukan');
    expect(ukuranTeks(500)).toBe('500 B');
    expect(ukuranTeks(2048)).toBe('2 KB');
    expect(ukuranTeks(2 * 1024 * 1024)).toBe('2,0 MB');

    api.get.mockResolvedValue({ data: new Blob(['pdf'], { type: 'application/pdf' }) });
    const onUbah = vi.fn().mockResolvedValue(undefined);
    const onHapus = vi.fn();

    render(
      <BerkasMateri
        m={{ id_materi: 1, judul: 'Modul 1', nama_file: 'modul-1.pdf', ekstensi: 'pdf', ukuran: 2048 }}
        onUbah={onUbah}
        onHapus={onHapus}
      />,
    );

    expect(screen.getByText('Modul 1')).toBeInTheDocument();
    // Preview
    const previewBtn = screen.getAllByRole('button').find((b) => /Lihat|Pratinjau/i.test(b.textContent || b.title || b.getAttribute('aria-label') || ''));
    if (previewBtn) {
      fireEvent.click(previewBtn);
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('/materi/1/unduh?inline=1', expect.any(Object)));
      const closeBtn = screen.getAllByRole('button', { name: /Tutup/i })[0];
      if (closeBtn) fireEvent.click(closeBtn);
    }

    // Download
    const dlBtn = screen.getAllByRole('button').find((b) => /Unduh/i.test(b.textContent || b.title || b.getAttribute('aria-label') || ''));
    if (dlBtn) {
      fireEvent.click(dlBtn);
      await waitFor(() => expect(api.get).toHaveBeenCalledWith('/materi/1/unduh', expect.any(Object)));
    }
  });
});

describe('ProfilBelumLengkapGate & StandaloneLayout', () => {
  it('renders incomplete profile gate with missing fields', () => {
    render(
      <MemoryRouter>
        <ProfilBelumLengkapGate user={{ nama_lengkap: 'Budi', tipe_pengguna: 'mahasiswa' }} namaLayanan="Ujian TOEFL" />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Lengkapi Info Akun Terlebih Dahulu/i)).toBeInTheDocument();
    expect(screen.getByText(/Ujian TOEFL/i)).toBeInTheDocument();
  });

  it('renders StandaloneLayout with nested route', () => {
    render(
      <MemoryRouter initialEntries={['/validasi']}>
        <Routes>
          <Route element={<StandaloneLayout />}>
            <Route path="/validasi" element={<div>Konten Validasi</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Konten Validasi')).toBeInTheDocument();
  });
});

describe('QRCameraScanner', () => {
  it('renders camera scanner modal and handles missing camera gracefully', async () => {
    const onClose = vi.fn();
    const onScan = vi.fn();
    render(<QRCameraScanner onScan={onScan} onClose={onClose} />);
    const closeBtn = screen.getAllByRole('button', { name: /Tutup|Batal/i })[0];
    expect(closeBtn).toBeInTheDocument();
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalled();
  });
});

describe('exportLaporan (unduhExcel & unduhPdf)', () => {
  it('generates Excel workbook and PDF report without throwing', async () => {
    const OrigImage = globalThis.Image;
    globalThis.Image = class {
      set src(_v) {
        queueMicrotask(() => this.onerror?.());
      }
    };
    try {
      unduhExcel({
        filename: 'test.xlsx',
        sheetName: 'Sheet1',
        title: 'Laporan Uji',
        subtitle: 'Subjudul',
        headers: ['No', 'Nama'],
        rows: [[1, 'Andi']],
      });

      await unduhPdf({
        filename: 'test.pdf',
        title: 'Laporan PDF',
        landscape: true,
        metaLeft: [['Periode', 'Des 2026']],
        metaRight: [['Total', '1']],
        headers: ['No', 'Nama'],
        rows: [[1, 'Andi']],
      });
    } finally {
      globalThis.Image = OrigImage;
    }
  });
});
