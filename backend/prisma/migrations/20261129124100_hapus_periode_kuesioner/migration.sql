-- AlterTable: hapus kolom periode kuesioner karena kuesioner wajib diisi sebelum melihat hasil post-test
ALTER TABLE "kelas_pelatihan"
DROP COLUMN IF EXISTS "kuesioner_mulai",
DROP COLUMN IF EXISTS "kuesioner_selesai";
