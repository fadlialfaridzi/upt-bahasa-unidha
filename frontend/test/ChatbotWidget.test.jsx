import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChatbotWidget from '../src/components/dashboard/ChatbotWidget.jsx';

const api = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('../src/services/api.js', () => ({ default: api }));
vi.mock('../src/components/ui/Icon.jsx', () => ({ default: () => null }));

describe('ChatbotWidget', () => {
  beforeEach(() => {
    localStorage.clear();
    api.post.mockReset();
  });

  it('mengirim pertanyaan dan menampilkan balasan AI', async () => {
    api.post.mockResolvedValue({ data: { reply: 'Silakan buka menu TOEFL.' } });
    render(<ChatbotWidget user={{ id_pengguna: 1, role: 'peserta' }} />);

    fireEvent.click(screen.getByRole('button', { name: /buka asisten ai/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Bagaimana cara bayar angsuran/cicilan?' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][0]).toBe('/chatbot/chat');
    expect(api.post.mock.calls[0][1].messages).toEqual([
      { role: 'user', content: 'Bagaimana cara bayar angsuran/cicilan?' },
    ]);
    expect(await screen.findByText('Silakan buka menu TOEFL.')).toBeInTheDocument();
  });

  it('menampilkan pesan error dari backend jika permintaan gagal', async () => {
    api.post.mockRejectedValue({
      response: { data: { message: 'Layanan AI sedang tidak tersedia.' } },
    });
    render(<ChatbotWidget user={{ id_pengguna: 2, role: 'peserta' }} />);

    fireEvent.click(screen.getByRole('button', { name: /buka asisten ai/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Bagaimana cara bayar angsuran/cicilan?' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Layanan AI sedang tidak tersedia.');
  });

  it('membuka popup dan menyiapkan pertanyaan harga dari halaman penerjemahan', () => {
    render(<ChatbotWidget user={{ id_pengguna: 3, role: 'peserta' }} />);

    fireEvent(window, new CustomEvent('upt-bahasa:open-chatbot', {
      detail: { prompt: 'Berapa tarif penerjemahan per lembar?' },
    }));

    expect(screen.getByPlaceholderText('Tulis pertanyaan Anda...')).toHaveValue('Berapa tarif penerjemahan per lembar?');
  });
});
