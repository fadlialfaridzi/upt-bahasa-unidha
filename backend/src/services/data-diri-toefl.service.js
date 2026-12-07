// Data diri wajib peserta TOEFL. Aturan yang sama dipakai saat menyimpan data diri dan saat membuat pendaftaran.
export const FIELD_DATA_DIRI = [
  'nama_lengkap', 'nik', 'tempat_lahir', 'tanggal_lahir', 'jenis_kelamin', 'no_hp', 'nim', 'program_studi',
];

const USIA_MINIMUM = 10;
const TAHUN_LAHIR_MINIMUM = 1930;

const teks = (value) => String(value ?? '').trim();

const parseTanggalLahir = (value) => {
  const raw = value instanceof Date ? value.toISOString() : teks(value);
  const tanggal = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return null;
  const hasil = new Date(`${tanggal}T00:00:00.000Z`);
  // Tolak tanggal yang tidak ada di kalender, misalnya 2001-02-31
  if (Number.isNaN(hasil.getTime()) || hasil.toISOString().slice(0, 10) !== tanggal) return null;
  const batas = new Date();
  batas.setUTCFullYear(batas.getUTCFullYear() - USIA_MINIMUM);
  if (hasil.getUTCFullYear() < TAHUN_LAHIR_MINIMUM || hasil > batas) return null;
  return hasil;
};

/**
 * Civitas akademika (mahasiswa dan internal) wajib mengisi nomor induk serta program studi/unit kerja.
 * Peserta umum tidak memakai nomor induk; program_studi menampung asal instansi (opsional).
 */
export const validasiDataDiri = (input, tipePengguna) => {
  const civitas = tipePengguna !== 'umum';
  const errors = {};
  const data = {};

  const namaLengkap = teks(input.nama_lengkap);
  if (namaLengkap.length < 3 || namaLengkap.length > 100) errors.nama_lengkap = 'Nama lengkap harus 3-100 karakter';
  else data.nama_lengkap = namaLengkap;

  const nik = teks(input.nik);
  if (!/^\d{16}$/.test(nik)) errors.nik = 'NIK harus 16 digit angka';
  else data.nik = nik;

  const tempatLahir = teks(input.tempat_lahir);
  if (tempatLahir.length < 2 || tempatLahir.length > 50) errors.tempat_lahir = 'Tempat lahir harus 2-50 karakter';
  else data.tempat_lahir = tempatLahir;

  const tanggalLahir = parseTanggalLahir(input.tanggal_lahir);
  if (!tanggalLahir) errors.tanggal_lahir = 'Isi tanggal lahir yang valid';
  else data.tanggal_lahir = tanggalLahir;

  if (!['L', 'P'].includes(input.jenis_kelamin)) errors.jenis_kelamin = 'Pilih jenis kelamin';
  else data.jenis_kelamin = input.jenis_kelamin;

  const noHp = teks(input.no_hp);
  if (!/^[0-9+\s-]{8,20}$/.test(noHp)) errors.no_hp = 'Nomor WhatsApp harus 8-20 karakter berupa angka';
  else data.no_hp = noHp;

  const programStudi = teks(input.program_studi);
  if (civitas) {
    const nim = teks(input.nim);
    if (!/^[A-Za-z0-9./\s-]{5,20}$/.test(nim)) errors.nim = 'NIM / NIDN / NIP wajib diisi (5-20 karakter)';
    else data.nim = nim;
    if (programStudi.length < 2 || programStudi.length > 100) errors.program_studi = 'Program studi / unit kerja wajib diisi';
    else data.program_studi = programStudi;
  } else if (programStudi.length > 100) {
    errors.program_studi = 'Asal instansi maksimal 100 karakter';
  } else {
    data.program_studi = programStudi || null;
  }

  return { data, errors };
};

/**
 * Cek kelengkapan Info Akun peserta (data diri wajib + pas foto formal).
 * Dipakai sebelum mendaftar layanan apa pun (TOEFL, Pelatihan, Penerjemahan).
 */
export const cekKelengkapanProfil = (user) => {
  if (!user) return { lengkap: false, errors: { profil: 'Pengguna tidak ditemukan' } };
  const { errors } = validasiDataDiri(user, user.tipe_pengguna);
  if (!String(user.foto_profil ?? '').trim()) {
    errors.foto_profil = 'Pas foto formal wajib diunggah di Info Akun';
  }
  return { lengkap: Object.keys(errors).length === 0, errors };
};
