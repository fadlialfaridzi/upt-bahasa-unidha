import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Icon from '../src/components/ui/Icon.jsx';

describe('Icon', () => {
  it('merender SVG untuk nama ikon yang dikenal', () => {
    const { container } = render(<Icon name="user" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
  });

  it('mengembalikan null untuk nama ikon yang tidak dikenal', () => {
    const { container } = render(<Icon name="ikon_tidak_ada_xyzabc" />);
    expect(container.firstChild).toBeNull();
  });

  it('menggunakan ukuran default 20 jika prop size tidak diberikan', () => {
    const { container } = render(<Icon name="bell" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '20');
    expect(svg).toHaveAttribute('height', '20');
  });

  it('menggunakan ukuran kustom dari prop size', () => {
    const { container } = render(<Icon name="bell" size={32} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '32');
    expect(svg).toHaveAttribute('height', '32');
  });

  it('memiliki aria-hidden="true" agar tidak terbaca screen reader', () => {
    const { container } = render(<Icon name="user" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('meneruskan prop className ke SVG', () => {
    const { container } = render(<Icon name="user" className="icon-custom" />);
    expect(container.querySelector('svg')).toHaveClass('icon-custom');
  });

  it('merender ikon "grid" dengan benar', () => {
    const { container } = render(<Icon name="grid" />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelectorAll('rect')).toHaveLength(4);
  });

  it('merender ikon "check" (path tunggal) dengan benar', () => {
    const { container } = render(<Icon name="check" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(container.querySelector('path')).toBeInTheDocument();
  });

  it('mendukung beberapa ikon umum yang sering dipakai', () => {
    const ikonUmum = ['menu', 'x', 'bell', 'logout', 'trash', 'edit', 'search', 'plus'];
    for (const name of ikonUmum) {
      const { container, unmount } = render(<Icon name={name} />);
      expect(container.querySelector('svg'), `ikon ${name}`).toBeInTheDocument();
      unmount();
    }
  });
});
