-- Menghapus role "penerjemah" dan memindahkan seluruh tugas penerjemahan ke role "pengajar" (Dosen).
-- Akun yang masih memakai role "penerjemah" dipindahkan dulu ke "pengajar" agar aman terhadap foreign key.

UPDATE "pengguna"
SET "id_role" = (SELECT "id_role" FROM "role" WHERE "nama_role" = 'pengajar')
WHERE "id_role" = (SELECT "id_role" FROM "role" WHERE "nama_role" = 'penerjemah')
  AND EXISTS (SELECT 1 FROM "role" WHERE "nama_role" = 'pengajar');

UPDATE "pengguna"
SET "id_role_ekstra" = (SELECT "id_role" FROM "role" WHERE "nama_role" = 'pengajar')
WHERE "id_role_ekstra" = (SELECT "id_role" FROM "role" WHERE "nama_role" = 'penerjemah')
  AND EXISTS (SELECT 1 FROM "role" WHERE "nama_role" = 'pengajar');

UPDATE "pengguna"
SET "id_role_ekstra" = NULL
WHERE "id_role_ekstra" = "id_role";

DELETE FROM "role"
WHERE "nama_role" = 'penerjemah';

UPDATE "role"
SET "keterangan" = 'Dosen: mengajar kelas pelatihan dan mengelola job order penerjemahan'
WHERE "nama_role" = 'pengajar';
