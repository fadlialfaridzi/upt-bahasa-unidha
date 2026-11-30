-- Menghapus total akun demo lama penerjemah@uptbahasa.ac.id secara aman terhadap seluruh relasi foreign key.
-- Pesanan aktif yang sempat ditugaskan ke akun ini dikembalikan ke status 'terverifikasi' agar dapat dialokasikan ulang ke Dosen.

DO $$
DECLARE
  v_id INT;
  v_dosen_id INT;
BEGIN
  SELECT "id_pengguna" INTO v_id
  FROM "pengguna"
  WHERE "email" = 'penerjemah@uptbahasa.ac.id';

  IF v_id IS NULL THEN
    RETURN;
  END IF;

  SELECT p."id_pengguna" INTO v_dosen_id
  FROM "pengguna" p
  JOIN "role" r ON r."id_role" = p."id_role"
  WHERE r."nama_role" = 'pengajar'
    AND p."id_pengguna" <> v_id
  ORDER BY p."id_pengguna" ASC
  LIMIT 1;

  -- 1. Kembalikan pesanan terjemahan yang belum selesai ke status 'terverifikasi' lalu hapus job_order aktifnya
  UPDATE "pesanan_terjemahan"
  SET "status" = 'terverifikasi'
  WHERE "id_pesanan" IN (
    SELECT "id_pesanan" FROM "job_order"
    WHERE "id_penerjemah" = v_id AND "status" <> 'selesai'
  );

  DELETE FROM "job_order"
  WHERE "id_penerjemah" = v_id AND "status" <> 'selesai';

  -- Jika masih ada job_order selesai, alihkan ke dosen aktif lain bila tersedia
  IF v_dosen_id IS NOT NULL THEN
    UPDATE "job_order" SET "id_penerjemah" = v_dosen_id WHERE "id_penerjemah" = v_id;
  ELSE
    DELETE FROM "job_order" WHERE "id_penerjemah" = v_id;
  END IF;

  -- 2. Bersihkan seluruh relasi foreign key milik akun demo tersebut
  DELETE FROM "notifikasi" WHERE "id_pengguna" = v_id;
  DELETE FROM "audit_log" WHERE "id_pengguna" = v_id;
  DELETE FROM "kegiatan_dosen" WHERE "id_pengajar" = v_id;
  DELETE FROM "komentar_pengumuman" WHERE "id_pengguna" = v_id;
  DELETE FROM "pengumuman_kelas" WHERE "id_pengajar" = v_id;
  DELETE FROM "kuesioner_pengajar" WHERE "id_pengajar" = v_id;
  DELETE FROM "override_kuota" WHERE "id_pengaju" = v_id OR "id_penyetuju" = v_id;
  DELETE FROM "pendaftaran_toefl" WHERE "id_pengguna" = v_id;
  DELETE FROM "pendaftaran_pelatihan" WHERE "id_pengguna" = v_id;
  DELETE FROM "riwayat_status_terjemahan"
  WHERE "id_pesanan" IN (SELECT "id_pesanan" FROM "pesanan_terjemahan" WHERE "id_pemohon" = v_id);
  DELETE FROM "pesanan_terjemahan" WHERE "id_pemohon" = v_id;

  IF v_dosen_id IS NOT NULL THEN
    UPDATE "pertemuan_kelas" SET "id_pengajar" = v_dosen_id WHERE "id_pengajar" = v_id;
  ELSE
    DELETE FROM "pertemuan_kelas" WHERE "id_pengajar" = v_id;
  END IF;

  -- 3. Hapus akun pengguna lama secara permanen
  DELETE FROM "pengguna" WHERE "id_pengguna" = v_id;
END $$;
