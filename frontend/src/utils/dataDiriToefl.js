// Aturan data diri peserta TOEFL, selaras dengan backend/src/services/data-diri-toefl.service.js
export const DATA_DIRI_KOSONG = {
  nama_lengkap: '', nik: '', tempat_lahir: '', tanggal_lahir: '', jenis_kelamin: '',
  no_hp: '', nim: '', program_studi: '', email: '',
};

export const LABEL_JENIS_KELAMIN = { L: 'Laki-laki', P: 'Perempuan' };

export const validasiDataDiri = (data, tipePengguna) => {
  const civitas = tipePengguna !== 'umum';
  const errors = {};
  const teks = (field) => String(data[field] ?? '').trim();

  if (teks('nama_lengkap').length < 3) errors.nama_lengkap = 'Nama lengkap minimal 3 karakter';
  if (!/^\d{16}$/.test(teks('nik'))) errors.nik = 'NIK harus 16 digit angka';
  if (teks('tempat_lahir').length < 2) errors.tempat_lahir = 'Tempat lahir wajib diisi';
  const batas = new Date();
  batas.setFullYear(batas.getFullYear() - 10);
  const lahir = teks('tanggal_lahir');
  const tanggalLahir = new Date(`${lahir}T00:00:00.000Z`);
  const tanggalLahirValid = /^\d{4}-\d{2}-\d{2}$/.test(lahir)
    && !Number.isNaN(tanggalLahir.getTime())
    && tanggalLahir.toISOString().slice(0, 10) === lahir;
  if (!tanggalLahirValid || lahir < '1930-01-01' || tanggalLahir > batas) {
    errors.tanggal_lahir = 'Isi tanggal lahir yang valid';
  }
  if (!LABEL_JENIS_KELAMIN[data.jenis_kelamin]) errors.jenis_kelamin = 'Pilih jenis kelamin';
  if (!/^[0-9+\s-]{8,20}$/.test(teks('no_hp'))) errors.no_hp = 'Nomor WhatsApp harus 8-20 karakter berupa angka';
  if (civitas) {
    if (!/^[A-Za-z0-9./\s-]{5,20}$/.test(teks('nim'))) errors.nim = 'NIM / NIDN / NIP wajib diisi (5-20 karakter)';
    if (teks('program_studi').length < 2) errors.program_studi = 'Program studi / unit kerja wajib diisi';
  }
  return errors;
};
