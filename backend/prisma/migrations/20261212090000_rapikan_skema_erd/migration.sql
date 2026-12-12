-- Merapikan skema untuk ERD final:
--  1. Hapus tabel dokumen_sop (tidak pernah dipakai sistem).
--  2. Hapus otp_reset.kode (OTP teks biasa lama; sekarang hanya kode_hash).
--  3. Hapus tabel skema_angsuran: cicilan melekat langsung ke tagihan.
--     Isi skema_angsuran sudah tidak berguna: status/putusan selalu "disetujui otomatis",
--     jumlah_cicilan = banyaknya baris cicilan, alasan tidak pernah dibaca,
--     tanggal_ajuan = tagihan.tanggal_terbit.
--  4. Nilai enum status_tagihan 'menunggu_persetujuan_angsuran' dihapus (tidak pernah diisi).
--  5. pendaftaran_toefl.id_tagihan & pendaftaran_pelatihan.id_tagihan menjadi wajib
--     (tagihan selalu dibuat bersamaan dengan pendaftaran) -> FK RESTRICT.
--  6. notifikasi ikut terhapus bila penggunanya dihapus (ON DELETE CASCADE).
--  7. FK opsional pada data transaksi tidak lagi SET NULL, melainkan RESTRICT
--     (sertifikat, tagihan terjemahan, dan cicilan pembayaran tidak boleh hilang diam-diam).
--  8. Selaraskan sisa migrasi manual 13 Nov dengan schema: aturan FK id_role_ekstra
--     (SET NULL) dan tipe waktu otp_reset (TIMESTAMP(3) UTC seperti kolom lain).
--  9. Pelatihan tidak menerbitkan sertifikat (hanya TOEFL): kolom
--     pendaftaran_pelatihan.id_sertifikat dihapus. Peran pengajar/penerjemah
--     disatukan menjadi dosen: kolom id_pengajar/id_penerjemah -> id_dosen,
--     tabel kuesioner_pengajar -> kuesioner_dosen.

-- Pengaman: hentikan migrasi sebelum ada perubahan jika data tidak sesuai asumsi.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "skema_angsuran" GROUP BY "id_tagihan" HAVING COUNT(*) > 1) THEN
    RAISE EXCEPTION 'Ada tagihan dengan lebih dari satu skema_angsuran; rapikan data dulu sebelum migrasi.';
  END IF;
  IF EXISTS (SELECT 1 FROM "skema_angsuran" WHERE "status" <> 'disetujui') THEN
    RAISE EXCEPTION 'Ada skema_angsuran yang belum disetujui; rapikan data dulu sebelum migrasi.';
  END IF;
  IF EXISTS (SELECT 1 FROM "pendaftaran_toefl" WHERE "id_tagihan" IS NULL) THEN
    RAISE EXCEPTION 'Ada pendaftaran_toefl tanpa tagihan; rapikan data dulu sebelum migrasi.';
  END IF;
  IF EXISTS (SELECT 1 FROM "pendaftaran_pelatihan" WHERE "id_tagihan" IS NULL) THEN
    RAISE EXCEPTION 'Ada pendaftaran_pelatihan tanpa tagihan; rapikan data dulu sebelum migrasi.';
  END IF;
  IF EXISTS (SELECT 1 FROM "pendaftaran_pelatihan" WHERE "id_sertifikat" IS NOT NULL) THEN
    RAISE EXCEPTION 'Ada pendaftaran_pelatihan yang tertaut ke sertifikat; rapikan data dulu sebelum migrasi.';
  END IF;
END $$;

-- 1. dokumen_sop
DROP TABLE IF EXISTS "dokumen_sop";

-- 2. otp_reset.kode
ALTER TABLE "otp_reset" DROP COLUMN "kode";

-- 3. cicilan -> tagihan langsung, lalu hapus skema_angsuran
ALTER TABLE "cicilan" ADD COLUMN "id_tagihan" INTEGER;

UPDATE "cicilan" AS c
SET "id_tagihan" = s."id_tagihan"
FROM "skema_angsuran" AS s
WHERE c."id_angsuran" = s."id_angsuran";

ALTER TABLE "cicilan" ALTER COLUMN "id_tagihan" SET NOT NULL;

ALTER TABLE "cicilan" DROP CONSTRAINT "cicilan_id_angsuran_fkey";
DROP INDEX "cicilan_id_angsuran_cicilan_ke_key";
ALTER TABLE "cicilan" DROP COLUMN "id_angsuran";

CREATE UNIQUE INDEX "cicilan_id_tagihan_cicilan_ke_key" ON "cicilan"("id_tagihan", "cicilan_ke");
ALTER TABLE "cicilan" ADD CONSTRAINT "cicilan_id_tagihan_fkey"
  FOREIGN KEY ("id_tagihan") REFERENCES "tagihan"("id_tagihan") ON DELETE CASCADE ON UPDATE CASCADE;

DROP TABLE "skema_angsuran";

-- 4. status_tagihan tanpa 'menunggu_persetujuan_angsuran'
UPDATE "tagihan" SET "status" = 'menunggu_pembayaran' WHERE "status" = 'menunggu_persetujuan_angsuran';

CREATE TYPE "status_tagihan_new" AS ENUM (
  'menunggu_pembayaran',
  'menunggu_verifikasi',
  'sebagian',
  'lunas',
  'kedaluwarsa',
  'dibatalkan'
);
ALTER TABLE "tagihan" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "tagihan" ALTER COLUMN "status" TYPE "status_tagihan_new" USING ("status"::text::"status_tagihan_new");
ALTER TYPE "status_tagihan" RENAME TO "status_tagihan_old";
ALTER TYPE "status_tagihan_new" RENAME TO "status_tagihan";
DROP TYPE "status_tagihan_old";
ALTER TABLE "tagihan" ALTER COLUMN "status" SET DEFAULT 'menunggu_pembayaran';

-- 5. id_tagihan wajib di pendaftaran
ALTER TABLE "pendaftaran_toefl" DROP CONSTRAINT "pendaftaran_toefl_id_tagihan_fkey";
ALTER TABLE "pendaftaran_toefl" ALTER COLUMN "id_tagihan" SET NOT NULL;
ALTER TABLE "pendaftaran_toefl" ADD CONSTRAINT "pendaftaran_toefl_id_tagihan_fkey"
  FOREIGN KEY ("id_tagihan") REFERENCES "tagihan"("id_tagihan") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pendaftaran_pelatihan" DROP CONSTRAINT "pendaftaran_pelatihan_id_tagihan_fkey";
ALTER TABLE "pendaftaran_pelatihan" ALTER COLUMN "id_tagihan" SET NOT NULL;
ALTER TABLE "pendaftaran_pelatihan" ADD CONSTRAINT "pendaftaran_pelatihan_id_tagihan_fkey"
  FOREIGN KEY ("id_tagihan") REFERENCES "tagihan"("id_tagihan") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. notifikasi ikut terhapus bersama pengguna
ALTER TABLE "notifikasi" DROP CONSTRAINT "notifikasi_id_pengguna_fkey";
ALTER TABLE "notifikasi" ADD CONSTRAINT "notifikasi_id_pengguna_fkey"
  FOREIGN KEY ("id_pengguna") REFERENCES "pengguna"("id_pengguna") ON DELETE CASCADE ON UPDATE CASCADE;

-- 7. FK opsional pada data transaksi: RESTRICT (bukan SET NULL)
ALTER TABLE "pendaftaran_toefl" DROP CONSTRAINT "pendaftaran_toefl_id_sertifikat_fkey";
ALTER TABLE "pendaftaran_toefl" ADD CONSTRAINT "pendaftaran_toefl_id_sertifikat_fkey"
  FOREIGN KEY ("id_sertifikat") REFERENCES "sertifikat"("id_sertifikat") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pesanan_terjemahan" DROP CONSTRAINT "pesanan_terjemahan_id_tagihan_fkey";
ALTER TABLE "pesanan_terjemahan" ADD CONSTRAINT "pesanan_terjemahan_id_tagihan_fkey"
  FOREIGN KEY ("id_tagihan") REFERENCES "tagihan"("id_tagihan") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "pembayaran" DROP CONSTRAINT "pembayaran_id_cicilan_fkey";
ALTER TABLE "pembayaran" ADD CONSTRAINT "pembayaran_id_cicilan_fkey"
  FOREIGN KEY ("id_cicilan") REFERENCES "cicilan"("id_cicilan") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. Selaraskan migrasi manual lama dengan schema
ALTER TABLE "pengguna" DROP CONSTRAINT "pengguna_id_role_ekstra_fkey";
ALTER TABLE "pengguna" ADD CONSTRAINT "pengguna_id_role_ekstra_fkey"
  FOREIGN KEY ("id_role_ekstra") REFERENCES "role"("id_role") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "otp_reset"
  ALTER COLUMN "expired_at" TYPE TIMESTAMP(3) USING ("expired_at" AT TIME ZONE 'UTC'),
  ALTER COLUMN "created_at" TYPE TIMESTAMP(3) USING ("created_at" AT TIME ZONE 'UTC');

-- 9a. Pelatihan tidak punya sertifikat
ALTER TABLE "pendaftaran_pelatihan" DROP CONSTRAINT "pendaftaran_pelatihan_id_sertifikat_fkey";
DROP INDEX "pendaftaran_pelatihan_id_sertifikat_key";
ALTER TABLE "pendaftaran_pelatihan" DROP COLUMN "id_sertifikat";

-- 9b. pengajar/penerjemah -> dosen
ALTER TABLE "pertemuan_kelas" RENAME COLUMN "id_pengajar" TO "id_dosen";
ALTER TABLE "pertemuan_kelas" RENAME CONSTRAINT "pertemuan_kelas_id_pengajar_fkey" TO "pertemuan_kelas_id_dosen_fkey";
ALTER INDEX "pertemuan_kelas_id_pengajar_tanggal_idx" RENAME TO "pertemuan_kelas_id_dosen_tanggal_idx";

ALTER TABLE "pengumuman_kelas" RENAME COLUMN "id_pengajar" TO "id_dosen";
ALTER TABLE "pengumuman_kelas" RENAME CONSTRAINT "pengumuman_kelas_id_pengajar_fkey" TO "pengumuman_kelas_id_dosen_fkey";

ALTER TABLE "kegiatan_dosen" RENAME COLUMN "id_pengajar" TO "id_dosen";
ALTER TABLE "kegiatan_dosen" RENAME CONSTRAINT "kegiatan_dosen_id_pengajar_fkey" TO "kegiatan_dosen_id_dosen_fkey";
ALTER INDEX "kegiatan_dosen_id_pengajar_hari_idx" RENAME TO "kegiatan_dosen_id_dosen_hari_idx";

ALTER TABLE "job_order" RENAME COLUMN "id_penerjemah" TO "id_dosen";
ALTER TABLE "job_order" RENAME CONSTRAINT "job_order_id_penerjemah_fkey" TO "job_order_id_dosen_fkey";
ALTER INDEX "job_order_id_penerjemah_status_idx" RENAME TO "job_order_id_dosen_status_idx";

ALTER TABLE "kuesioner_pengajar" RENAME TO "kuesioner_dosen";
ALTER TABLE "kuesioner_dosen" RENAME COLUMN "id_pengajar" TO "id_dosen";
ALTER TABLE "kuesioner_dosen" RENAME CONSTRAINT "kuesioner_pengajar_pkey" TO "kuesioner_dosen_pkey";
ALTER TABLE "kuesioner_dosen" RENAME CONSTRAINT "kuesioner_pengajar_id_pendaftaran_fkey" TO "kuesioner_dosen_id_pendaftaran_fkey";
ALTER TABLE "kuesioner_dosen" RENAME CONSTRAINT "kuesioner_pengajar_id_pengajar_fkey" TO "kuesioner_dosen_id_dosen_fkey";
ALTER INDEX "kuesioner_pengajar_id_pendaftaran_id_pengajar_key" RENAME TO "kuesioner_dosen_id_pendaftaran_id_dosen_key";
ALTER SEQUENCE "kuesioner_pengajar_id_kuesioner_seq" RENAME TO "kuesioner_dosen_id_kuesioner_seq";
