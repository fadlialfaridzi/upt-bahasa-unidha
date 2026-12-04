/**
 * Aturan resmi tarif, lama pengerjaan bertingkat (hari kerja), dan perhitungan tenggat
 * untuk Modul Penerjemahan UPT Bahasa UNIDHA (sinkron dengan backend/src/utils/terjemahan-aturan.js).
 */

export const BATAS_HARI_KERJA_PREVIEW_MANUAL = 10;

export const PASANGAN_BAHASA_RESMI = [
  { label: 'Indonesia → Inggris', bahasa_asal: 'Indonesia', bahasa_tujuan: 'Inggris' },
  { label: 'Inggris → Indonesia', bahasa_asal: 'Inggris', bahasa_tujuan: 'Indonesia' },
];

export const KATEGORI_TERJEMAHAN = [
  {
    key: 'dokumen_legal',
    nama: 'Dokumen Legal',
    deskripsi: 'Ijazah, transkrip nilai, akta, SK, dan dokumen resmi lainnya',
    tarif_per_halaman: 100000,
    batas_maks_otomatis: 50,
    tier_durasi: [
      { min: 1, max: 10, hari: 3 },
      { min: 11, max: 20, hari: 5 },
      { min: 21, max: 30, hari: 7 },
      { min: 31, max: 50, hari: 10 },
    ],
  },
  {
    key: 'abstract_questionnaire',
    nama: 'Abstract & Questionnaire',
    deskripsi: 'Abstrak skripsi/tesis/jurnal dan kuesioner penelitian',
    tarif_per_halaman: 80000,
    batas_maks_otomatis: 60,
    tier_durasi: [
      { min: 1, max: 12, hari: 3 },
      { min: 13, max: 25, hari: 5 },
      { min: 26, max: 40, hari: 7 },
      { min: 41, max: 60, hari: 10 },
    ],
  },
  {
    key: 'artikel_buku',
    nama: 'Artikel, halaman buku, dll',
    deskripsi: 'Artikel ilmiah, halaman buku, makalah, dan dokumen umum',
    tarif_per_halaman: 75000,
    batas_maks_otomatis: 70,
    tier_durasi: [
      { min: 1, max: 15, hari: 3 },
      { min: 16, max: 30, hari: 5 },
      { min: 31, max: 45, hari: 7 },
      { min: 46, max: 70, hari: 10 },
    ],
  },
];

export const ATURAN_PENERJEMAHAN_WAJIB = [
  'Hitungan hari kerja dimulai setelah pembayaran diverifikasi / setelah dosen ditugaskan, bukan saat pengajuan.',
  'Menggunakan hari kerja (Sabtu, Minggu, dan tanggal merah tidak dihitung).',
  'Ketentuan 1 lembar = 1 halaman A4 dokumen sumber atau maksimal ±250 kata.',
];

const KATEGORI_BY_KEY = Object.fromEntries(KATEGORI_TERJEMAHAN.map((k) => [k.key, k]));

/**
 * Memetakan jenis_dokumen (resmi maupun pesanan lama seperti ijazah/jurnal/Biasa)
 * secara aman ke salah satu dari 3 kategori resmi.
 */
export const resolveKategoriTerjemahan = (jenisDokumen) => {
  const norm = String(jenisDokumen ?? '').trim().toLowerCase();
  if (!norm) return KATEGORI_BY_KEY.artikel_buku;

  const exact = KATEGORI_TERJEMAHAN.find((k) => k.nama.toLowerCase() === norm || k.key === norm);
  if (exact) return exact;

  if (
    norm.includes('legal')
    || norm.includes('ijazah')
    || norm.includes('transkrip')
    || norm.includes('akta')
    || norm.includes('tersumpah')
    || norm.includes('sertifikat')
    || norm.includes('sk ')
    || norm === 'sk'
  ) {
    return KATEGORI_BY_KEY.dokumen_legal;
  }

  if (
    norm.includes('abstract')
    || norm.includes('abstrak')
    || norm.includes('questionnaire')
    || norm.includes('kuesioner')
    || norm.includes('kuisioner')
  ) {
    return KATEGORI_BY_KEY.abstract_questionnaire;
  }

  return KATEGORI_BY_KEY.artikel_buku;
};

/**
 * Menghitung estimasi biaya & lama pengerjaan bertingkat (hari kerja).
 * Mengembalikan null bila jumlahHalaman tidak valid.
 */
export const hitungEstimasiTerjemahan = ({ jenisDokumen, jumlahHalaman, tarifPerHalaman } = {}) => {
  const halaman = parseInt(String(jumlahHalaman ?? ''), 10);
  if (!Number.isInteger(halaman) || halaman < 1) return null;

  const kategori = resolveKategoriTerjemahan(jenisDokumen);
  const tarif = Number(tarifPerHalaman) > 0 ? Number(tarifPerHalaman) : kategori.tarif_per_halaman;
  const estimasiBiaya = halaman * tarif;

  const tier = kategori.tier_durasi.find((t) => halaman >= t.min && halaman <= t.max) || null;
  const perluTenggatManual = !tier;
  const estimasiHari = tier ? tier.hari : null;

  return {
    kategori_key: kategori.key,
    kategori: kategori.nama,
    tarif_per_halaman: tarif,
    jumlah_halaman: halaman,
    estimasi_biaya: estimasiBiaya,
    estimasi_hari: estimasiHari,
    perlu_tenggat_manual: perluTenggatManual,
    batas_maks_otomatis: kategori.batas_maks_otomatis,
    keterangan_durasi: perluTenggatManual
      ? `Ditentukan manual oleh Admin (melebihi batas otomatis ${kategori.batas_maks_otomatis} lembar)`
      : `${estimasiHari} hari kerja`,
    tier_durasi: kategori.tier_durasi,
  };
};

/**
 * Menambahkan N hari kerja (Senin–Jumat, melewati Sabtu & Minggu) dari tanggal dasar YYYY-MM-DD.
 */
export const tambahHariKerjaIso = (baseIso, jumlahHariKerja) => {
  const target = Math.max(0, Math.floor(Number(jumlahHariKerja) || 0));
  const d = new Date(`${String(baseIso).slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return String(baseIso).slice(0, 10);

  let terhitung = 0;
  while (terhitung < target) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay(); // 0 = Minggu, 6 = Sabtu
    if (day !== 0 && day !== 6) {
      terhitung += 1;
    }
  }
  return d.toISOString().slice(0, 10);
};

export const ringkasTierDurasi = (tierDurasi = []) => (
  tierDurasi.map((t) => `${t.min}–${t.max} lbr: ${t.hari} hr kerja`).join(' · ')
);

export const formatDurasiTerjemahan = (estimasiHari) => (
  estimasiHari != null && Number(estimasiHari) > 0
    ? `${estimasiHari} hari kerja`
    : 'Ditentukan manual oleh Admin'
);
