import { describe, expect, it } from 'vitest';
import { getFotoProfilUrl, cekProfilPeserta } from '../src/utils/profil.js';

describe('utils/profil', () => {
  // ─── getFotoProfilUrl ─────────────────────────────────────────────────────
  describe('getFotoProfilUrl', () => {
    it('mengembalikan string kosong jika fotoPath falsy', () => {
      expect(getFotoProfilUrl(null)).toBe('');
      expect(getFotoProfilUrl(undefined)).toBe('');
      expect(getFotoProfilUrl('')).toBe('');
    });

    it('melewati URL absolut yang sudah memiliki http(s) tanpa perubahan', () => {
      const url = 'https://cdn.example.com/foto.jpg';
      expect(getFotoProfilUrl(url)).toBe(url);
    });

    it('melewati URL absolut http tanpa perubahan', () => {
      const url = 'http://cdn.example.com/foto.jpg';
      expect(getFotoProfilUrl(url)).toBe(url);
    });

    it('membuat URL lengkap dari path relatif dengan menambahkan API origin', () => {
      const result = getFotoProfilUrl('uploads/foto.jpg');
      expect(result).toMatch(/^(https?:\/\/|\/)/);
      expect(result).toMatch(/uploads\/foto\.jpg$/);
    });

    it('menormalkan backslash Windows menjadi forward slash', () => {
      const result = getFotoProfilUrl('uploads\\profil\\foto.jpg');
      expect(result).not.toContain('\\');
      expect(result).toMatch(/uploads\/profil\/foto\.jpg$/);
    });

    it('menghapus leading slash dari path relatif sebelum menggabungkan', () => {
      const result = getFotoProfilUrl('/uploads/foto.jpg');
      // Tidak boleh ada double slash di tengah URL (selain setelah protokol)
      const withoutProtocol = result.replace(/^https?:\/\//, '');
      expect(withoutProtocol).not.toContain('//');
    });
  });

  // ─── cekProfilPeserta ─────────────────────────────────────────────────────
  describe('cekProfilPeserta', () => {
    it('mengembalikan error profil ketika user null', () => {
      const { lengkap, errors } = cekProfilPeserta(null);
      expect(lengkap).toBe(false);
      expect(errors.profil).toBeTruthy();
    });

    it('mengembalikan lengkap:false ketika foto_profil kosong', () => {
      const user = {
        tipe_pengguna: 'civitas',
        nama_lengkap: 'Mahasiswa Test',
        nik: '1234567890123456',
        tempat_lahir: 'Padang',
        tanggal_lahir: '2000-01-01',
        jenis_kelamin: 'L',
        no_hp: '08123456789',
        nim: '2020001',
        program_studi: 'Teknik Informatika',
        foto_profil: '', // kosong
      };
      const { lengkap, errors } = cekProfilPeserta(user);
      expect(lengkap).toBe(false);
      expect(errors.foto_profil).toBeTruthy();
    });

    it('mengembalikan lengkap:false ketika nim kosong untuk civitas', () => {
      const user = {
        tipe_pengguna: 'civitas',
        nama_lengkap: 'Mahasiswa Test',
        nik: '1234567890123456',
        tempat_lahir: 'Padang',
        tanggal_lahir: '2000-01-01',
        jenis_kelamin: 'L',
        no_hp: '08123456789',
        nim: '', // kosong
        program_studi: 'Teknik Informatika',
        foto_profil: 'uploads/foto.jpg',
      };
      const { lengkap, errors } = cekProfilPeserta(user);
      expect(lengkap).toBe(false);
      expect(errors.nim).toBeTruthy();
    });

    it('mengembalikan lengkap:false ketika nama_lengkap terlalu pendek', () => {
      const user = {
        tipe_pengguna: 'civitas',
        nama_lengkap: 'A', // terlalu pendek
        nik: '1234567890123456',
        tempat_lahir: 'Padang',
        tanggal_lahir: '2000-01-01',
        jenis_kelamin: 'L',
        no_hp: '08123456789',
        nim: '2020001',
        program_studi: 'Teknik Informatika',
        foto_profil: 'uploads/foto.jpg',
      };
      const { lengkap, errors } = cekProfilPeserta(user);
      expect(lengkap).toBe(false);
      expect(errors.nama_lengkap).toBeTruthy();
    });

    it('mengembalikan lengkap:true ketika semua data wajib terisi untuk civitas', () => {
      const user = {
        tipe_pengguna: 'civitas',
        nama_lengkap: 'Mahasiswa Lengkap',
        nik: '1234567890123456',
        tempat_lahir: 'Padang',
        tanggal_lahir: '2000-06-15',
        jenis_kelamin: 'L',
        no_hp: '08123456789',
        nim: '2020001',
        program_studi: 'Teknik Informatika',
        foto_profil: 'uploads/foto.jpg',
      };
      const { lengkap, errors } = cekProfilPeserta(user);
      expect(lengkap).toBe(true);
      expect(Object.keys(errors)).toHaveLength(0);
    });

    it('mengembalikan lengkap:true untuk tipe_pengguna umum tanpa nim', () => {
      const user = {
        tipe_pengguna: 'umum',
        nama_lengkap: 'Peserta Umum',
        nik: '1234567890123456',
        tempat_lahir: 'Jakarta',
        tanggal_lahir: '1990-03-20',
        jenis_kelamin: 'P',
        no_hp: '08199887766',
        nim: '', // boleh kosong untuk umum
        program_studi: '',
        foto_profil: 'uploads/umum.jpg',
      };
      const { lengkap, errors } = cekProfilPeserta(user);
      expect(lengkap).toBe(true);
      expect(Object.keys(errors)).toHaveLength(0);
    });
  });
});
