-- Keep the actor email after an account is deleted and allow unauthenticated
-- authentication events to be recorded.
ALTER TABLE "audit_log" ADD COLUMN "email_aktor" VARCHAR(100);

UPDATE "audit_log" AS log
SET "email_aktor" = pengguna."email"
FROM "pengguna"
WHERE log."id_pengguna" = pengguna."id_pengguna"
  AND log."email_aktor" IS NULL;

ALTER TABLE "audit_log" ALTER COLUMN "id_pengguna" DROP NOT NULL;

ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_id_pengguna_fkey";
ALTER TABLE "audit_log"
  ADD CONSTRAINT "audit_log_id_pengguna_fkey"
  FOREIGN KEY ("id_pengguna") REFERENCES "pengguna"("id_pengguna")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "audit_log_aksi_email_aktor_waktu_idx"
  ON "audit_log"("aksi", "email_aktor", "waktu");
CREATE INDEX "audit_log_aksi_alamat_ip_waktu_idx"
  ON "audit_log"("aksi", "alamat_ip", "waktu");

ALTER TABLE "otp_reset"
  ALTER COLUMN "kode" SET DEFAULT '',
  ADD COLUMN "kode_hash" VARCHAR(64),
  ADD COLUMN "tujuan" VARCHAR(30) NOT NULL DEFAULT 'reset_password',
  ADD COLUMN "percobaan" INTEGER NOT NULL DEFAULT 0;

DROP INDEX "otp_reset_email_used_idx";
CREATE INDEX "otp_reset_email_tujuan_used_created_at_idx"
  ON "otp_reset"("email", "tujuan", "used", "created_at");
