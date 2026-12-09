import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Modal from '../src/components/ui/Modal.jsx';

function renderModal(props = {}) {
  const defaults = {
    title: 'Judul Modal',
    onClose: vi.fn(),
    children: <p>Isi modal</p>,
  };
  return render(<Modal {...defaults} {...props} />);
}

describe('Modal', () => {
  // ─── Render dasar ─────────────────────────────────────────────────────────
  it('merender judul modal', () => {
    renderModal({ title: 'Konfirmasi Hapus' });
    expect(screen.getByText('Konfirmasi Hapus')).toBeInTheDocument();
  });

  it('merender subtitle jika diberikan', () => {
    renderModal({ subtitle: 'Tindakan ini tidak dapat dibatalkan' });
    expect(screen.getByText('Tindakan ini tidak dapat dibatalkan')).toBeInTheDocument();
  });

  it('tidak merender subtitle jika tidak diberikan', () => {
    renderModal();
    expect(screen.queryByText(/tidak dapat dibatalkan/)).toBeNull();
  });

  it('merender children di dalam modal body', () => {
    renderModal({ children: <p>Konten modal khusus</p> });
    expect(screen.getByText('Konten modal khusus')).toBeInTheDocument();
  });

  it('merender footer jika diberikan', () => {
    renderModal({ footer: <button>Simpan</button> });
    expect(screen.getByRole('button', { name: /simpan/i })).toBeInTheDocument();
  });

  it('tidak merender footer jika tidak diberikan', () => {
    renderModal({ footer: null });
    const modalFooter = document.querySelector('.modal-footer');
    expect(modalFooter).toBeNull();
  });

  it('memiliki role dialog dengan aria-modal="true"', () => {
    renderModal();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
  });

  it('menghubungkan aria-labelledby ke id judul', () => {
    renderModal({ title: 'Modal Penting' });
    const dialog = screen.getByRole('dialog');
    const labelledby = dialog.getAttribute('aria-labelledby');
    expect(document.getElementById(labelledby)).toHaveTextContent('Modal Penting');
  });

  // ─── Tombol tutup ─────────────────────────────────────────────────────────
  it('memanggil onClose saat tombol tutup diklik', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(screen.getByRole('button', { name: /tutup/i }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mendisable tombol tutup saat busy=true', () => {
    renderModal({ busy: true });
    expect(screen.getByRole('button', { name: /tutup/i })).toBeDisabled();
  });

  // ─── Keyboard Escape ──────────────────────────────────────────────────────
  it('memanggil onClose saat Escape ditekan', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('tidak memanggil onClose saat Escape ditekan dengan busy=true', () => {
    const onClose = vi.fn();
    renderModal({ onClose, busy: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('tidak memanggil onClose saat tombol selain Escape ditekan', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(onClose).not.toHaveBeenCalled();
  });

  // ─── Overlay click ────────────────────────────────────────────────────────
  it('memanggil onClose saat overlay (luar modal) diklik', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    const overlay = document.querySelector('.modal-overlay');
    // Simulasi klik langsung di overlay (target === currentTarget)
    fireEvent.mouseDown(overlay, { target: overlay, currentTarget: overlay });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('tidak memanggil onClose saat konten dalam modal diklik', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    const overlay = document.querySelector('.modal-overlay');
    const dialog = screen.getByRole('dialog');
    // Simulasi klik pada elemen anak (target !== currentTarget)
    fireEvent.mouseDown(overlay, { target: dialog, currentTarget: overlay });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('tidak memanggil onClose dari overlay saat busy=true', () => {
    const onClose = vi.fn();
    renderModal({ onClose, busy: true });
    const overlay = document.querySelector('.modal-overlay');
    fireEvent.mouseDown(overlay, { target: overlay, currentTarget: overlay });
    expect(onClose).not.toHaveBeenCalled();
  });

  // ─── body overflow ────────────────────────────────────────────────────────
  it('menetapkan document.body.style.overflow = "hidden" saat mount', () => {
    renderModal();
    expect(document.body.style.overflow).toBe('hidden');
  });

  // ─── Ukuran ───────────────────────────────────────────────────────────────
  it('menambahkan class ukuran modal-md secara default', () => {
    renderModal();
    expect(screen.getByRole('dialog')).toHaveClass('modal-md');
  });

  it('menambahkan class ukuran kustom jika prop size diberikan', () => {
    renderModal({ size: 'lg' });
    expect(screen.getByRole('dialog')).toHaveClass('modal-lg');
  });
});
