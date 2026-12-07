-- AlterTable
ALTER TABLE "sesi_toefl" ADD COLUMN "id_pengawas" INTEGER;

-- CreateIndex
CREATE INDEX "sesi_toefl_id_pengawas_idx" ON "sesi_toefl"("id_pengawas");

-- AddForeignKey
ALTER TABLE "sesi_toefl"
ADD CONSTRAINT "sesi_toefl_id_pengawas_fkey"
FOREIGN KEY ("id_pengawas") REFERENCES "pengguna"("id_pengguna")
ON DELETE SET NULL ON UPDATE CASCADE;
