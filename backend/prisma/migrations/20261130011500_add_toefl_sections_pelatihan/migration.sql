-- Tambah kolom raw score 3 section TOEFL (Listening, Structure & Written Expression, Reading Comprehension)
-- untuk Pre-test dan Post-test pada pendaftaran_pelatihan.
ALTER TABLE "pendaftaran_pelatihan"
  ADD COLUMN IF NOT EXISTS "pre_raw_listening" SMALLINT,
  ADD COLUMN IF NOT EXISTS "pre_raw_structure" SMALLINT,
  ADD COLUMN IF NOT EXISTS "pre_raw_reading" SMALLINT,
  ADD COLUMN IF NOT EXISTS "post_raw_listening" SMALLINT,
  ADD COLUMN IF NOT EXISTS "post_raw_structure" SMALLINT,
  ADD COLUMN IF NOT EXISTS "post_raw_reading" SMALLINT;
