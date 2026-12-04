-- Migrasi data-only: Sinkronisasi tarif_penerjemahan resmi UPT Bahasa UNIDHA
-- Aman terhadap pesanan_terjemahan lama (non-destruktif: tidak menghapus baris lama agar FK tetap utuh).

-- 1. Nonaktifkan tarif lama di luar 3 kategori & 2 pasangan bahasa resmi
UPDATE "tarif_penerjemahan"
SET "aktif" = false
WHERE NOT (
  ("jenis_dokumen" IN ('Dokumen Legal', 'Abstract & Questionnaire', 'Artikel, halaman buku, dll'))
  AND (
    ("bahasa_asal" = 'Indonesia' AND "bahasa_tujuan" = 'Inggris')
    OR ("bahasa_asal" = 'Inggris' AND "bahasa_tujuan" = 'Indonesia')
  )
);

-- 2. Upsert 6 baris tarif resmi aktif (3 kategori x 2 arah bahasa Indonesia <-> Inggris)
INSERT INTO "tarif_penerjemahan" ("jenis_dokumen", "bahasa_asal", "bahasa_tujuan", "tarif_per_halaman", "estimasi_hari_per_halaman", "aktif")
VALUES
  ('Dokumen Legal',              'Indonesia', 'Inggris',   100000.00, 0.30, true),
  ('Dokumen Legal',              'Inggris',   'Indonesia', 100000.00, 0.30, true),
  ('Abstract & Questionnaire',   'Indonesia', 'Inggris',    80000.00, 0.25, true),
  ('Abstract & Questionnaire',   'Inggris',   'Indonesia',  80000.00, 0.25, true),
  ('Artikel, halaman buku, dll', 'Indonesia', 'Inggris',    75000.00, 0.20, true),
  ('Artikel, halaman buku, dll', 'Inggris',   'Indonesia',  75000.00, 0.20, true)
ON CONFLICT ("jenis_dokumen", "bahasa_asal", "bahasa_tujuan")
DO UPDATE SET
  "tarif_per_halaman" = EXCLUDED."tarif_per_halaman",
  "estimasi_hari_per_halaman" = EXCLUDED."estimasi_hari_per_halaman",
  "aktif" = true;
