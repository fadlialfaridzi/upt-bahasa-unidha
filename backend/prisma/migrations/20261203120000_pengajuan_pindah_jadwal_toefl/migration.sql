CREATE TABLE "pengajuan_pindah_jadwal_toefl" (
    "id_pengajuan" SERIAL NOT NULL,
    "id_pendaftaran" INTEGER NOT NULL,
    "id_sesi_asal" INTEGER NOT NULL,
    "id_sesi_tujuan" INTEGER NOT NULL,
    "id_penyetuju" INTEGER,
    "alasan" VARCHAR(500) NOT NULL,
    "status" "status_persetujuan" NOT NULL DEFAULT 'diajukan',
    "catatan_putusan" TEXT,
    "tanggal_ajuan" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tanggal_putusan" TIMESTAMP(3),

    CONSTRAINT "pengajuan_pindah_jadwal_toefl_pkey" PRIMARY KEY ("id_pengajuan")
);

CREATE INDEX "pengajuan_pindah_jadwal_toefl_id_pendaftaran_status_idx"
    ON "pengajuan_pindah_jadwal_toefl"("id_pendaftaran", "status");
CREATE INDEX "pengajuan_pindah_jadwal_toefl_status_tanggal_ajuan_idx"
    ON "pengajuan_pindah_jadwal_toefl"("status", "tanggal_ajuan");
CREATE INDEX "pengajuan_pindah_jadwal_toefl_id_sesi_tujuan_idx"
    ON "pengajuan_pindah_jadwal_toefl"("id_sesi_tujuan");
ALTER TABLE "pengajuan_pindah_jadwal_toefl"
    ADD CONSTRAINT "pengajuan_pindah_jadwal_toefl_id_pendaftaran_fkey"
    FOREIGN KEY ("id_pendaftaran") REFERENCES "pendaftaran_toefl"("id_pendaftaran")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pengajuan_pindah_jadwal_toefl"
    ADD CONSTRAINT "pengajuan_pindah_jadwal_toefl_id_sesi_asal_fkey"
    FOREIGN KEY ("id_sesi_asal") REFERENCES "sesi_toefl"("id_sesi")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pengajuan_pindah_jadwal_toefl"
    ADD CONSTRAINT "pengajuan_pindah_jadwal_toefl_id_sesi_tujuan_fkey"
    FOREIGN KEY ("id_sesi_tujuan") REFERENCES "sesi_toefl"("id_sesi")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pengajuan_pindah_jadwal_toefl"
    ADD CONSTRAINT "pengajuan_pindah_jadwal_toefl_id_penyetuju_fkey"
    FOREIGN KEY ("id_penyetuju") REFERENCES "pengguna"("id_pengguna")
    ON DELETE SET NULL ON UPDATE CASCADE;
