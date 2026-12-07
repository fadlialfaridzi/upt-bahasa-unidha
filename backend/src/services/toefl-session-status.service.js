import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import { sekarangWIB } from '../utils/waktu.js';

const FIELD_NILAI_TOEFL = [
  'raw_listening',
  'raw_structure',
  'raw_reading',
  'nilai_listening',
  'nilai_structure',
  'nilai_reading',
  'skor_toefl',
];

export const tandaiSesiToeflSelesai = async () => {
  const { tanggal } = sekarangWIB();
  const sesiLewat = await prisma.sesi_toefl.findMany({
    where: {
      status: 'dijadwalkan',
      tanggal: { lt: tanggal },
    },
    select: { id_sesi: true },
  });
  if (sesiLewat.length === 0) return { count: 0 };

  const ids = sesiLewat.map((s) => s.id_sesi);
  const [updated] = await prisma.$transaction([
    prisma.sesi_toefl.updateMany({
      where: { id_sesi: { in: ids }, status: 'dijadwalkan' },
      data: { status: 'selesai' },
    }),
    prisma.pendaftaran_toefl.updateMany({
      where: {
        id_sesi: { in: ids },
        status: 'terverifikasi',
        status_kehadiran: null,
      },
      data: { status_kehadiran: 'alpha' },
    }),
  ]);
  return updated;
};

export const tandaiSesiToeflSelesaiJikaSemuaPesertaDiproses = async (tx, req, idSesi) => {
  const sesi = await tx.sesi_toefl.findUnique({
    where: { id_sesi: idSesi },
    select: { id_sesi: true, nama_sesi: true, status: true },
  });
  if (!sesi || sesi.status !== 'dijadwalkan') return false;

  const peserta = await tx.pendaftaran_toefl.findMany({
    where: { id_sesi: idSesi, status: 'terverifikasi' },
    select: {
      id_pendaftaran: true,
      status_kehadiran: true,
      raw_listening: true,
      raw_structure: true,
      raw_reading: true,
      nilai_listening: true,
      nilai_structure: true,
      nilai_reading: true,
      skor_toefl: true,
    },
  });

  if (
    peserta.length === 0
    || peserta.some((item) => item.status_kehadiran == null)
  ) {
    return false;
  }

  const pesertaHadir = peserta.filter((item) => item.status_kehadiran === 'hadir');
  const pesertaBelumDinilai = pesertaHadir.filter((item) => (
    FIELD_NILAI_TOEFL.some((field) => item[field] == null)
  ));
  if (pesertaBelumDinilai.length > 0) return false;

  const updated = await tx.sesi_toefl.updateMany({
    where: { id_sesi: idSesi, status: 'dijadwalkan' },
    data: { status: 'selesai' },
  });
  if (updated.count !== 1) return false;

  await catatAudit(tx, req, {
    aksi: 'selesai_otomatis_sesi_toefl',
    entitas: 'sesi_toefl',
    idEntitas: idSesi,
    detail: {
      nama_sesi: sesi.nama_sesi,
      peserta_terverifikasi: peserta.length,
      peserta_hadir_dinilai: pesertaHadir.length,
    },
  });

  return true;
};
