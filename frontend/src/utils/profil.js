import { validasiDataDiri } from './dataDiriToefl.js';

const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

export const getFotoProfilUrl = (fotoPath) => {
  if (!fotoPath) return '';
  if (/^https?:\/\//i.test(fotoPath)) return fotoPath;
  const normalized = String(fotoPath).replace(/\\/g, '/').replace(/^\/+/, '');
  return `${API_ORIGIN}/${normalized}`;
};

export const cekProfilPeserta = (user) => {
  if (!user) return { lengkap: false, errors: { profil: 'Akun tidak ditemukan' } };
  const tanggalLahir = user.tanggal_lahir ? String(user.tanggal_lahir).slice(0, 10) : '';
  const errors = validasiDataDiri(
    {
      nama_lengkap: user.nama_lengkap ?? '',
      nik: user.nik ?? '',
      tempat_lahir: user.tempat_lahir ?? '',
      tanggal_lahir: tanggalLahir,
      jenis_kelamin: user.jenis_kelamin ?? '',
      no_hp: user.no_hp ?? '',
      nim: user.nim ?? '',
      program_studi: user.program_studi ?? '',
    },
    user.tipe_pengguna,
  );
  if (!String(user.foto_profil ?? '').trim()) {
    errors.foto_profil = 'Pas foto formal wajib diunggah';
  }
  return { lengkap: Object.keys(errors).length === 0, errors };
};
