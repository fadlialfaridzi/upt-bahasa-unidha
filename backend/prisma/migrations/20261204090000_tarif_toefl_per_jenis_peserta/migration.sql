-- Tarif TOEFL tidak lagi melekat pada sesi, melainkan pada jenis peserta.
-- Nominal tagihan yang sudah terbit tidak berubah (tersimpan di tagihan.total_tagihan).
INSERT INTO "parameter_sistem" ("kunci", "nilai", "keterangan") VALUES
    ('tarif_toefl_civitas', '50000', 'Tarif ujian TOEFL untuk civitas akademika Unidha: mahasiswa, dosen, staf (rupiah)'),
    ('tarif_toefl_umum', '60000', 'Tarif ujian TOEFL untuk peserta umum (rupiah)')
ON CONFLICT ("kunci") DO NOTHING;

ALTER TABLE "sesi_toefl" DROP COLUMN "tarif";
