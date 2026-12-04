// Pengingat sisa waktu pengerjaan untuk dosen penerjemah.
import prisma from '../lib/prisma.js';
import { infoWaktuJob } from './aturan-terjemahan.service.js';

const SISA_DIINGATKAN = 2;
const JENIS = 'terjemahan_pengingat';

const isiPengingat = (job) => {
  const waktu = infoWaktuJob(job);
  const jenisKerja = waktu.revisi ? 'revisi' : 'pengerjaan';
  const pesanan = `pesanan #${job.id_pesanan}`;
  if (waktu.tingkat === 'terlambat') {
    return {
      judul: `Tenggat ${jenisKerja} terlewat`,
      pesan: `Tenggat ${jenisKerja} ${pesanan} (${waktu.tenggat}) sudah terlewat. Segera unggah hasilnya.`,
    };
  }
  if (waktu.sisa_hari > SISA_DIINGATKAN) return null;
  return {
    judul: waktu.label,
    pesan: `${waktu.label} untuk ${pesanan}. Tenggat ${waktu.tenggat}.`,
  };
};

/** Kirim pengingat yang belum pernah dikirim (isi pesan jadi penanda). Mengembalikan jumlahnya. */
export const kirimPengingatTerjemahan = async () => {
  const jobs = await prisma.job_order.findMany({
    where: { pesanan_terjemahan: { status: { in: ['dialokasikan', 'dikerjakan', 'revisi'] } } },
    include: {
      pesanan_terjemahan: {
        select: { status: true, riwayat_status_terjemahan: { select: { status: true, waktu: true } } },
      },
    },
  });

  let terkirim = 0;
  for (const job of jobs) {
    const isi = isiPengingat(job);
    if (!isi) continue;
    const data = { id_pengguna: job.id_penerjemah, jenis: JENIS, pesan: isi.pesan };
    if (await prisma.notifikasi.findFirst({ where: data, select: { id_notifikasi: true } })) continue;
    await prisma.notifikasi.create({ data: { ...data, judul: isi.judul } });
    terkirim += 1;
  }
  return terkirim;
};
