import prisma from '../lib/prisma.js';
import { sekarangWIB } from '../utils/waktu.js';

export const tandaiSesiToeflSelesai = async () => {
  const { tanggal } = sekarangWIB();
  return prisma.sesi_toefl.updateMany({
    where: {
      status: { in: ['terbuka', 'dijadwalkan', 'ujian_dibuka'] },
      tanggal: { lt: tanggal },
    },
    data: { status: 'selesai' },
  });
};
