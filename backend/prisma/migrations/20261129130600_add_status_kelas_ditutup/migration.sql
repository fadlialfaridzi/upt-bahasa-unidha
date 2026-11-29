-- AlterEnum: tambah status 'ditutup' untuk menutup pendaftaran baru tanpa membatalkan peserta yang sudah terdaftar
ALTER TYPE "status_kelas" ADD VALUE IF NOT EXISTS 'ditutup' AFTER 'dibuka';
