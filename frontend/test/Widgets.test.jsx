import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import {
  greeting,
  firstName,
  PageHeader,
  StatGrid,
  Panel,
} from '../src/components/dashboard/Widgets.jsx';

// Icon di-mock karena Widgets mengimpornya
vi.mock('../src/components/ui/Icon.jsx', () => ({
  default: ({ name }) => <span data-testid={`icon-${name}`} />,
}));

describe('dashboard/Widgets', () => {
  // ─── greeting ─────────────────────────────────────────────────────────────
  describe('greeting', () => {
    let dateSpy;

    afterEach(() => {
      dateSpy?.mockRestore();
    });

    it('mengembalikan "pagi" untuk jam 00–10', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(9);
      expect(greeting()).toBe('pagi');
    });

    it('mengembalikan "siang" untuk jam 11–14', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(12);
      expect(greeting()).toBe('siang');
    });

    it('mengembalikan "sore" untuk jam 15–18', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(17);
      expect(greeting()).toBe('sore');
    });

    it('mengembalikan "malam" untuk jam 19–23', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(21);
      expect(greeting()).toBe('malam');
    });

    it('mengembalikan "pagi" tepat di batas jam 0', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(0);
      expect(greeting()).toBe('pagi');
    });

    it('mengembalikan "siang" tepat di batas jam 11', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(11);
      expect(greeting()).toBe('siang');
    });

    it('mengembalikan "sore" tepat di batas jam 15', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(15);
      expect(greeting()).toBe('sore');
    });

    it('mengembalikan "malam" tepat di batas jam 19', () => {
      dateSpy = vi.spyOn(global.Date.prototype, 'getHours').mockReturnValue(19);
      expect(greeting()).toBe('malam');
    });
  });

  // ─── firstName ────────────────────────────────────────────────────────────
  describe('firstName', () => {
    it('mengambil kata pertama dari nama lengkap', () => {
      expect(firstName('Budi Santoso')).toBe('Budi');
    });

    it('mengembalikan nama utuh jika hanya satu kata', () => {
      expect(firstName('Rudi')).toBe('Rudi');
    });

    it('mengembalikan kata pertama dari nama tiga kata', () => {
      expect(firstName('Ani Budi Cahya')).toBe('Ani');
    });

    it('mengembalikan string kosong untuk input kosong', () => {
      expect(firstName('')).toBe('');
    });

    it('menggunakan default parameter string kosong jika tidak diberikan', () => {
      expect(firstName()).toBe('');
    });
  });

  // ─── PageHeader ───────────────────────────────────────────────────────────
  describe('PageHeader', () => {
    it('merender eyebrow, title, dan subtitle', () => {
      render(<PageHeader eyebrow="TOEFL" title="Daftar Sesi" subtitle="Semua sesi aktif" />);
      expect(screen.getByText('TOEFL')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Daftar Sesi');
      expect(screen.getByText('Semua sesi aktif')).toBeInTheDocument();
    });

    it('tidak merender subtitle jika tidak diberikan', () => {
      render(<PageHeader eyebrow="A" title="B" />);
      expect(document.querySelector('.page-sub')).toBeNull();
    });

    it('merender action slot jika diberikan', () => {
      render(
        <PageHeader title="Halaman" action={<button>Tambah</button>} />,
      );
      expect(screen.getByRole('button', { name: /tambah/i })).toBeInTheDocument();
    });

    it('menambahkan className kustom ke wrapper', () => {
      const { container } = render(<PageHeader title="T" className="custom-cls" />);
      expect(container.firstChild).toHaveClass('custom-cls');
    });
  });

  // ─── StatGrid ─────────────────────────────────────────────────────────────
  describe('StatGrid', () => {
    const items = [
      { label: 'Kelas Aktif', value: 5, hint: 'pelatihan berjalan', icon: 'book' },
      { label: 'Peserta', value: 42, hint: 'terverifikasi', icon: 'users' },
    ];

    it('merender semua stat item', () => {
      render(<StatGrid items={items} />);
      expect(screen.getByText('Kelas Aktif')).toBeInTheDocument();
      expect(screen.getByText('Peserta')).toBeInTheDocument();
    });

    it('merender nilai stat', () => {
      render(<StatGrid items={items} />);
      expect(screen.getByText('5')).toBeInTheDocument();
      expect(screen.getByText('42')).toBeInTheDocument();
    });

    it('menampilkan "—" untuk nilai null/undefined', () => {
      render(<StatGrid items={[{ label: 'Data', value: null, hint: '', icon: 'grid' }]} />);
      expect(screen.getByText('—')).toBeInTheDocument();
    });

    it('merender hint untuk setiap item', () => {
      render(<StatGrid items={items} />);
      expect(screen.getByText('pelatihan berjalan')).toBeInTheDocument();
      expect(screen.getByText('terverifikasi')).toBeInTheDocument();
    });
  });

  // ─── Panel ────────────────────────────────────────────────────────────────
  describe('Panel', () => {
    it('merender judul panel', () => {
      render(<Panel title="Statistik"><p>isi</p></Panel>);
      expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Statistik');
    });

    it('merender children di dalam panel', () => {
      render(<Panel title="T"><p>Konten panel</p></Panel>);
      expect(screen.getByText('Konten panel')).toBeInTheDocument();
    });

    it('merender icon tile jika prop icon diberikan', () => {
      render(<Panel title="T" icon="chart"><p>x</p></Panel>);
      expect(screen.getByTestId('icon-chart')).toBeInTheDocument();
    });

    it('tidak merender icon tile jika prop icon tidak diberikan', () => {
      render(<Panel title="T"><p>x</p></Panel>);
      expect(screen.queryByTestId(/^icon-/)).toBeNull();
    });
  });
});
