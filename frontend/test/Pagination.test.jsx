import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Pagination from '../src/components/ui/Pagination.jsx';

function renderPagination(props = {}) {
  const defaults = {
    total: 50,
    page: 1,
    pageSize: 10,
    onPageChange: vi.fn(),
    onPageSizeChange: vi.fn(),
  };
  return render(<Pagination {...defaults} {...props} />);
}

describe('Pagination', () => {
  it('tidak merender apapun ketika total = 0', () => {
    const { container } = renderPagination({ total: 0 });
    expect(container.firstChild).toBeNull();
  });

  it('menampilkan info halaman yang benar (start–end dari total)', () => {
    renderPagination({ total: 50, page: 1, pageSize: 10 });
    expect(screen.getByText(/Menampilkan 1–10 dari 50/)).toBeInTheDocument();
  });

  it('menghitung end dengan benar di halaman terakhir yang tidak penuh', () => {
    renderPagination({ total: 25, page: 3, pageSize: 10 });
    expect(screen.getByText(/Menampilkan 21–25 dari 25/)).toBeInTheDocument();
  });

  it('menampilkan counter halaman saat ini / total halaman', () => {
    renderPagination({ total: 30, page: 2, pageSize: 10 });
    expect(screen.getByText('2 / 3')).toBeInTheDocument();
  });

  it('mendisable tombol Sebelumnya di halaman pertama', () => {
    renderPagination({ page: 1 });
    expect(screen.getByRole('button', { name: /sebelumnya/i })).toBeDisabled();
  });

  it('mendisable tombol Berikutnya di halaman terakhir', () => {
    renderPagination({ total: 20, page: 2, pageSize: 10 });
    expect(screen.getByRole('button', { name: /berikutnya/i })).toBeDisabled();
  });

  it('mengaktifkan kedua tombol di halaman tengah', () => {
    renderPagination({ total: 50, page: 3, pageSize: 10 });
    expect(screen.getByRole('button', { name: /sebelumnya/i })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /berikutnya/i })).not.toBeDisabled();
  });

  it('memanggil onPageChange(2) saat klik Berikutnya dari halaman 1', () => {
    const onPageChange = vi.fn();
    renderPagination({ page: 1, onPageChange });
    fireEvent.click(screen.getByRole('button', { name: /berikutnya/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('memanggil onPageChange(1) saat klik Sebelumnya dari halaman 2', () => {
    const onPageChange = vi.fn();
    renderPagination({ page: 2, onPageChange });
    fireEvent.click(screen.getByRole('button', { name: /sebelumnya/i }));
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it('memanggil onPageSizeChange dan mereset halaman ke 1 saat ukuran berubah', () => {
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();
    renderPagination({ page: 3, onPageChange, onPageSizeChange });

    const select = screen.getByRole('combobox', { name: /jumlah baris/i });
    fireEvent.change(select, { target: { value: '20' } });

    expect(onPageSizeChange).toHaveBeenCalledWith(20);
    expect(onPageChange).toHaveBeenCalledWith(1);
  });

  it('memperlihatkan opsi default 5, 10, 20, 50', () => {
    renderPagination();
    const select = screen.getByRole('combobox', { name: /jumlah baris/i });
    const options = [...select.options].map((o) => Number(o.value));
    expect(options).toEqual([5, 10, 20, 50]);
  });

  it('menerima opsi kustom melalui prop options', () => {
    renderPagination({ options: [25, 50, 100] });
    const select = screen.getByRole('combobox', { name: /jumlah baris/i });
    const options = [...select.options].map((o) => Number(o.value));
    expect(options).toEqual([25, 50, 100]);
  });

  it('clamps safePage ke 1 jika prop page < 1', () => {
    renderPagination({ total: 20, page: -5, pageSize: 10 });
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByText(/Menampilkan 1–10 dari 20/)).toBeInTheDocument();
  });

  it('clamps safePage ke totalPages jika prop page melebihi total halaman', () => {
    renderPagination({ total: 20, page: 99, pageSize: 10 });
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
  });

  it('memiliki role navigation dengan aria-label', () => {
    renderPagination();
    expect(screen.getByRole('navigation', { name: /navigasi halaman tabel/i })).toBeInTheDocument();
  });
});
