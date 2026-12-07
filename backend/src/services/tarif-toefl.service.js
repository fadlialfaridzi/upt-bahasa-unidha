// Tarif ujian TOEFL ditentukan oleh jenis peserta, bukan oleh sesi.
// Nilainya disimpan di parameter_sistem agar dapat diubah admin tanpa mengubah kode.
export const KUNCI_TARIF_TOEFL = {
  civitas: 'tarif_toefl_civitas',
  umum: 'tarif_toefl_umum',
};

export const TARIF_TOEFL_AWAL = { civitas: 50000, umum: 60000 };

export const KETERANGAN_TARIF_TOEFL = {
  civitas: 'Tarif ujian TOEFL untuk civitas akademika Unidha: mahasiswa, dosen, staf (rupiah)',
  umum: 'Tarif ujian TOEFL untuk peserta umum (rupiah)',
};

export const KUNCI_KUOTA_TOEFL = {
  kuota_min: 'kuota_min_toefl',
  kuota_maks: 'kuota_maks_toefl',
};

export const KUOTA_TOEFL_AWAL = { kuota_min: 8, kuota_maks: 24 };

export const KETERANGAN_KUOTA_TOEFL = {
  kuota_min: 'Kuota minimum peserta terverifikasi per sesi TOEFL',
  kuota_maks: 'Kuota maksimum kapasitas peserta per sesi TOEFL',
};

export const getTarifToefl = async (db) => {
  const parameter = await db.parameter_sistem.findMany({
    where: { kunci: { in: Object.values(KUNCI_TARIF_TOEFL) } },
  });
  const nilai = Object.fromEntries(parameter.map((item) => [item.kunci, Number(item.nilai)]));
  return Object.fromEntries(Object.entries(KUNCI_TARIF_TOEFL).map(([kategori, kunci]) => [
    kategori,
    Number.isFinite(nilai[kunci]) ? nilai[kunci] : TARIF_TOEFL_AWAL[kategori],
  ]));
};

export const getKuotaDefaultToefl = async (db) => {
  const parameter = await db.parameter_sistem.findMany({
    where: { kunci: { in: Object.values(KUNCI_KUOTA_TOEFL) } },
  });
  const nilai = Object.fromEntries(parameter.map((item) => [item.kunci, Number(item.nilai)]));
  const kuotaMin = Number.isInteger(nilai[KUNCI_KUOTA_TOEFL.kuota_min]) && nilai[KUNCI_KUOTA_TOEFL.kuota_min] >= 1
    ? nilai[KUNCI_KUOTA_TOEFL.kuota_min]
    : KUOTA_TOEFL_AWAL.kuota_min;
  const kuotaMaks = Number.isInteger(nilai[KUNCI_KUOTA_TOEFL.kuota_maks]) && nilai[KUNCI_KUOTA_TOEFL.kuota_maks] >= kuotaMin
    ? nilai[KUNCI_KUOTA_TOEFL.kuota_maks]
    : Math.max(kuotaMin, KUOTA_TOEFL_AWAL.kuota_maks);
  return { kuota_min: kuotaMin, kuota_maks: kuotaMaks };
};

// Civitas akademika Unidha mencakup mahasiswa dan akun internal (dosen/staf).
export const kategoriTarifToefl = (tipePengguna) => (tipePengguna === 'umum' ? 'umum' : 'civitas');
