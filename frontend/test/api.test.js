import { describe, expect, it, vi, beforeEach } from 'vitest';
import axios from 'axios';

// Kita perlu mengtes interceptor yang sudah dipasang di instance axios saat module di-load.
// Strategi: mock axios.create agar kita bisa capture interceptors yang terdaftar.

const interceptors = {
  response: { use: vi.fn() },
};

const mockInstance = {
  interceptors,
  defaults: { headers: { common: {} } },
};

vi.mock('axios', () => ({
  default: {
    create: vi.fn(() => mockInstance),
  },
}));

describe('services/api.js', () => {
  let onFulfilled;
  let onRejected;

  beforeEach(async () => {
    vi.resetModules();
    interceptors.response.use.mockReset();

    // Import ulang setelah reset untuk memaksa re-registration interceptor
    await import('../src/services/api.js');

    // Ambil callback yang didaftarkan oleh interceptors.response.use(onFulfilled, onRejected)
    expect(interceptors.response.use).toHaveBeenCalledOnce();
    [onFulfilled, onRejected] = interceptors.response.use.mock.calls[0];
  });

  describe('response interceptor — onFulfilled', () => {
    it('melewatkan response sukses tanpa modifikasi', () => {
      const response = { status: 200, data: { ok: true } };
      expect(onFulfilled(response)).toBe(response);
    });
  });

  describe('response interceptor — onRejected (401 handling)', () => {
    beforeEach(() => {
      localStorage.clear();
      delete window.location;
      window.location = { href: '' };
    });

    it('membuang token dan redirect ke /login saat menerima 401 bukan dari endpoint login', async () => {
      localStorage.setItem('token', 'token-lama');
      const error = {
        config: { url: '/api/auth/profile' },
        response: { status: 401 },
      };

      await expect(onRejected(error)).rejects.toBe(error);
      expect(localStorage.getItem('token')).toBeNull();
      expect(window.location.href).toBe('/login');
    });

    it('tidak redirect saat 401 datang dari endpoint /auth/login', async () => {
      localStorage.setItem('token', 'token-lama');
      const error = {
        config: { url: '/api/auth/login' },
        response: { status: 401 },
      };

      await expect(onRejected(error)).rejects.toBe(error);
      // Token tetap ada, tidak dihapus
      expect(localStorage.getItem('token')).toBe('token-lama');
      expect(window.location.href).toBe('');
    });

    it('tidak redirect saat error bukan 401 (mis. 403)', async () => {
      const prevHref = window.location.href;
      const error = {
        config: { url: '/api/kelas' },
        response: { status: 403 },
      };

      await expect(onRejected(error)).rejects.toBe(error);
      expect(window.location.href).toBe(prevHref);
    });

    it('tidak redirect saat error jaringan (response = undefined)', async () => {
      const error = {
        config: { url: '/api/data' },
        response: undefined,
      };

      await expect(onRejected(error)).rejects.toBe(error);
      expect(window.location.href).toBe('');
    });

    it('melempar error yang sama setelah penanganan 401', async () => {
      const error = {
        config: { url: '/api/data' },
        response: { status: 401 },
      };
      const result = onRejected(error);
      await expect(result).rejects.toBe(error);
    });
  });
});
