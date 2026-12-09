import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { slugifyFile, unduhExcel } from '../src/utils/exportLaporan.js';

// ─── Mock dependencies ─────────────────────────────────────────────────────
vi.mock('xlsx', () => ({
  utils: {
    aoa_to_sheet: vi.fn(() => ({ '!ref': 'A1:C5' })),
    book_new: vi.fn(() => ({})),
    book_append_sheet: vi.fn(),
    encode_col: vi.fn((n) => String.fromCharCode(65 + n)),
  },
  writeFile: vi.fn(),
}));

vi.mock('jspdf', () => ({
  jsPDF: vi.fn().mockImplementation(() => ({
    internal: { pageSize: { getWidth: () => 210, getHeight: () => 297 } },
    addImage: vi.fn(),
    setFont: vi.fn(),
    setFontSize: vi.fn(),
    setTextColor: vi.fn(),
    setDrawColor: vi.fn(),
    setLineWidth: vi.fn(),
    text: vi.fn(),
    line: vi.fn(),
    getTextWidth: vi.fn(() => 10),
    save: vi.fn(),
    setPage: vi.fn(),
    getNumberOfPages: vi.fn(() => 1),
  })),
}));

vi.mock('jspdf-autotable', () => ({ default: vi.fn() }));

// Logo asset
vi.mock('../src/assets/logo-unidha.png', () => ({ default: 'logo.png' }));

describe('utils/exportLaporan', () => {
  // ─── slugifyFile ──────────────────────────────────────────────────────────
  describe('slugifyFile', () => {
    it('mengubah huruf kapital menjadi huruf kecil', () => {
      expect(slugifyFile('Laporan Keuangan')).toBe('laporan-keuangan');
    });

    it('mengganti spasi dengan tanda hubung', () => {
      expect(slugifyFile('data nilai peserta')).toBe('data-nilai-peserta');
    });

    it('menghapus karakter non-alphanumeric', () => {
      expect(slugifyFile('TOEFL & Pelatihan!')).toBe('toefl-pelatihan');
    });

    it('menghapus tanda hubung di awal dan akhir', () => {
      expect(slugifyFile('  --Laporan--  ')).toBe('laporan');
    });

    it('mengganti beberapa separator berturutan menjadi satu tanda hubung', () => {
      expect(slugifyFile('a   b---c')).toBe('a-b-c');
    });

    it('mengembalikan "laporan" untuk input kosong atau string kosong', () => {
      expect(slugifyFile('')).toBe('laporan');
    });

    it('mengonversi null ke string "null" (perilaku String() bawaan)', () => {
      // String(null) = "null" — valid sebagai slug
      expect(slugifyFile(null)).toBe('null');
    });

    it('mengonversi undefined ke "laporan" karena default parameter string kosong', () => {
      // slugifyFile(text = '') — undefined mengaktifkan default parameter ''
      expect(slugifyFile(undefined)).toBe('laporan');
    });

    it('mempertahankan angka dalam slug', () => {
      expect(slugifyFile('Laporan 2026')).toBe('laporan-2026');
    });
  });

  // ─── unduhExcel ───────────────────────────────────────────────────────────
  describe('unduhExcel', () => {
    let XLSX;

    beforeEach(async () => {
      XLSX = (await import('xlsx'));
      vi.clearAllMocks();
    });

    it('memanggil XLSX.writeFile dengan nama file yang benar', () => {
      unduhExcel({
        filename: 'laporan-nilai',
        headers: ['Nama', 'Nilai'],
        rows: [['Andi', 85], ['Budi', 90]],
      });
      expect(XLSX.writeFile).toHaveBeenCalledWith(
        expect.anything(),
        'laporan-nilai.xlsx',
      );
    });

    it('menambahkan ekstensi .xlsx jika belum ada', () => {
      unduhExcel({
        filename: 'rekap-toefl',
        headers: ['Nama'],
        rows: [],
      });
      expect(XLSX.writeFile).toHaveBeenCalledWith(
        expect.anything(),
        'rekap-toefl.xlsx',
      );
    });

    it('tidak menambahkan .xlsx ganda jika sudah ada', () => {
      unduhExcel({
        filename: 'rekap.xlsx',
        headers: ['Nama'],
        rows: [],
      });
      expect(XLSX.writeFile).toHaveBeenCalledWith(
        expect.anything(),
        'rekap.xlsx',
      );
    });

    it('memanggil book_new dan book_append_sheet satu kali', () => {
      unduhExcel({
        filename: 'tes',
        headers: ['A', 'B'],
        rows: [['x', 'y']],
      });
      expect(XLSX.utils.book_new).toHaveBeenCalledTimes(1);
      expect(XLSX.utils.book_append_sheet).toHaveBeenCalledTimes(1);
    });

    it('membangun aoa dengan baris header di baris pertama jika tidak ada title', () => {
      unduhExcel({
        filename: 'tes',
        sheetName: 'Data',
        headers: ['Nama', 'Nilai'],
        rows: [['Ani', 80]],
      });
      // aoa_to_sheet harus dipanggil dengan array yang mengandung header
      const call = XLSX.utils.aoa_to_sheet.mock.calls[0][0];
      expect(call[0]).toEqual(['Nama', 'Nilai']); // header di baris pertama
    });

    it('menyisipkan baris title dan subtitle jika title diberikan', () => {
      unduhExcel({
        filename: 'tes',
        title: 'Laporan Nilai',
        headers: ['Nama'],
        rows: [],
      });
      const aoa = XLSX.utils.aoa_to_sheet.mock.calls[0][0];
      expect(aoa[0][0]).toBe('Laporan Nilai'); // baris 0 = judul
      // baris 3 = header (setelah title, subtitle, baris kosong)
      expect(aoa[3]).toEqual(['Nama']);
    });
  });
});
