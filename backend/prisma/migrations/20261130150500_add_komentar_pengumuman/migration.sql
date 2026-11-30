-- CreateTable
CREATE TABLE "komentar_pengumuman" (
    "id_komentar" SERIAL NOT NULL,
    "id_pengumuman" INTEGER NOT NULL,
    "id_pengguna" INTEGER NOT NULL,
    "isi" TEXT NOT NULL,
    "dibuat_pada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "komentar_pengumuman_pkey" PRIMARY KEY ("id_komentar")
);

-- CreateIndex
CREATE INDEX "komentar_pengumuman_id_pengumuman_dibuat_pada_idx" ON "komentar_pengumuman"("id_pengumuman", "dibuat_pada");

-- AddForeignKey
ALTER TABLE "komentar_pengumuman" ADD CONSTRAINT "komentar_pengumuman_id_pengumuman_fkey" FOREIGN KEY ("id_pengumuman") REFERENCES "pengumuman_kelas"("id_pengumuman") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "komentar_pengumuman" ADD CONSTRAINT "komentar_pengumuman_id_pengguna_fkey" FOREIGN KEY ("id_pengguna") REFERENCES "pengguna"("id_pengguna") ON DELETE RESTRICT ON UPDATE CASCADE;
