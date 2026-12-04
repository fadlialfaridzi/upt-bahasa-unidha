// Batas pengajuan pindah jadwal oleh peserta: hari kerja (Senin-Jumat) terakhir sebelum
// tanggal ujian, pukul 15.00 WIB, agar admin masih sempat memutuskan sebelum jam kerja
// berakhir pukul 16.00. Libur nasional belum diperhitungkan.
export const JAM_BATAS_PINDAH = 15;

export const batasPengajuanPindah = (tanggalUjian) => {
  const tanggal = new Date(tanggalUjian ?? '');
  if (Number.isNaN(tanggal.getTime())) return null;
  const hari = new Date(`${tanggal.toISOString().slice(0, 10)}T00:00:00.000Z`);
  do {
    hari.setUTCDate(hari.getUTCDate() - 1);
  } while (hari.getUTCDay() === 0 || hari.getUTCDay() === 6);
  return new Date(`${hari.toISOString().slice(0, 10)}T${JAM_BATAS_PINDAH}:00:00+07:00`);
};

export const masihDalamBatasPindah = (tanggalUjian, sekarang = new Date()) => {
  const batas = batasPengajuanPindah(tanggalUjian);
  return Boolean(batas && sekarang < batas);
};

export const formatBatasPindah = (tanggalUjian) => {
  const batas = batasPengajuanPindah(tanggalUjian);
  if (!batas) return 'tanggal ujian belum ditentukan';
  const hari = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  }).format(batas);
  return `${hari} pukul ${JAM_BATAS_PINDAH}.00 WIB`;
};
