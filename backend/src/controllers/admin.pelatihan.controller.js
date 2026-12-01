// Dashboard Multi-Layanan Admin UPT (Pelatihan, TOEFL, Penerjemahan, Pembayaran)
import prisma from '../lib/prisma.js';
import { ambangEws, persen, pertemuanRingkas, sinkronStatusKelas } from '../services/pelatihan.service.js';
import { awalMinggu, fmtJam, fmtTanggal, menit, namaHari, sekarangWIB, statusWaktu, tambahHari, tanggalWIB } from '../utils/waktu.js';

const KELAS_AKTIF = ['dibuka', 'ditutup', 'berjalan'];
const SESI_TOEFL_AKTIF = ['terbuka', 'menunggu_override', 'dijadwalkan', 'ujian_dibuka'];
const PESANAN_AKTIF = [
  'menunggu_pengecekan',
  'menunggu_pembayaran',
  'menunggu_verifikasi',
  'terverifikasi',
  'dialokasikan',
  'dikerjakan',
  'revisi',
];
const HARI_AGENDA = 7;
const JUMLAH_MINGGU_TREN = 8;
const JUMLAH_BULAN_PENDAPATAN = 6;
const HARI_KALENDER = 14;
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const TAHAP_TAGIHAN = ['menunggu_pembayaran', 'menunggu_verifikasi', 'sebagian', 'lunas'];

const kunciBulan = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

/**
 * GET /api/admin-pelatihan/ringkasan
 * Ringkasan multi-layanan Admin UPT: Pelatihan, TOEFL, Penerjemahan, Pembayaran, Sertifikat, dan Analitik.
 */
export const getRingkasanAdmin = async (req, res) => {
  try {
    await sinkronStatusKelas(prisma);
    const now = sekarangWIB();
    const senin = awalMinggu(now.tanggal);
    const minggu = tambahHari(senin, 6);
    const batasAgenda = tambahHari(now.tanggal, HARI_AGENDA);

    const awalTren = tambahHari(senin, -7 * (JUMLAH_MINGGU_TREN - 1));
    const awalTrenUtc = new Date(awalTren.getTime() - 7 * 3600000);
    const awalBulan = new Date(Date.UTC(now.tanggal.getUTCFullYear(), now.tanggal.getUTCMonth() - (JUMLAH_BULAN_PENDAPATAN - 1), 1));
    const awalBulanUtc = new Date(awalBulan.getTime() - 7 * 3600000);

    const [
      kelasList,
      pendaftaran,
      ambang,
      pembayaranMenunggu,
      daftarPelatihanBaru,
      daftarToeflBaru,
      pesananTerjemahanBaru,
      pembayaranMasuk,
      tagihanAktif,
      sesiToeflList,
      pesananList,
      sertifikatAktif,
    ] = await Promise.all([
      prisma.kelas_pelatihan.findMany({
        where: { status: { in: KELAS_AKTIF } },
        include: {
          pertemuan_kelas: {
            include: {
              pengajar: { select: { nama_lengkap: true } },
              _count: { select: { presensi: { where: { status: 'hadir' } } } },
            },
            orderBy: [{ tanggal: 'asc' }, { jam_mulai: 'asc' }],
          },
        },
        orderBy: [{ status: 'asc' }, { tanggal_mulai: 'asc' }, { id_kelas: 'asc' }],
      }),
      prisma.pendaftaran_pelatihan.findMany({
        where: { status: { not: 'dibatalkan' }, kelas_pelatihan: { status: { in: KELAS_AKTIF } } },
        select: {
          id_pendaftaran: true,
          id_kelas: true,
          status: true,
          pengguna: { select: { nama_lengkap: true, nim: true } },
          presensi: { select: { id_pertemuan: true, status: true } },
        },
      }),
      ambangEws(prisma),
      // Semua bukti pembayaran menunggu verifikasi (lintas layanan)
      prisma.pembayaran.findMany({
        where: { status: 'menunggu' },
        select: {
          id_pembayaran: true,
          nominal: true,
          tanggal_unggah: true,
          cicilan: { select: { cicilan_ke: true } },
          tagihan: { select: { kode_tagihan: true, jenis_layanan: true } },
        },
        orderBy: { tanggal_unggah: 'asc' },
      }),
      prisma.pendaftaran_pelatihan.findMany({
        where: { status: { not: 'dibatalkan' }, tanggal_daftar: { gte: awalTrenUtc } },
        select: { tanggal_daftar: true },
      }),
      prisma.pendaftaran_toefl.findMany({
        where: { status: { not: 'dibatalkan' }, tanggal_daftar: { gte: awalTrenUtc } },
        select: { tanggal_daftar: true },
      }),
      prisma.pesanan_terjemahan.findMany({
        where: { status: { not: 'dibatalkan' }, tanggal_ajuan: { gte: awalTrenUtc } },
        select: { tanggal_ajuan: true },
      }),
      // Semua pembayaran terverifikasi (lintas layanan) 6 bulan terakhir
      prisma.pembayaran.findMany({
        where: { status: 'terverifikasi', tanggal_verifikasi: { gte: awalBulanUtc } },
        select: { nominal: true, tanggal_verifikasi: true, tagihan: { select: { jenis_layanan: true } } },
      }),
      // Tahapan tagihan lintas layanan
      prisma.tagihan.findMany({
        where: { status: { in: TAHAP_TAGIHAN } },
        select: { status: true, total_tagihan: true },
      }),
      // Sesi TOEFL (tidak dibatalkan)
      prisma.sesi_toefl.findMany({
        where: { status: { not: 'dibatalkan' } },
        select: {
          id_sesi: true,
          nama_sesi: true,
          tanggal: true,
          jam_mulai: true,
          jam_selesai: true,
          ruang: true,
          kuota_min: true,
          kuota_maks: true,
          status: true,
          pendaftaran_toefl: {
            where: { status: { not: 'dibatalkan' } },
            select: { id_pendaftaran: true, status: true, skor_toefl: true },
          },
        },
        orderBy: [{ tanggal: 'desc' }, { id_sesi: 'desc' }],
        take: 20,
      }),
      // Pesanan penerjemahan (tidak dibatalkan)
      prisma.pesanan_terjemahan.findMany({
        where: { status: { not: 'dibatalkan' } },
        select: {
          id_pesanan: true,
          status: true,
          tanggal_ajuan: true,
          pemohon: { select: { nama_lengkap: true } },
          tarif_penerjemahan: { select: { jenis_dokumen: true, bahasa_asal: true, bahasa_tujuan: true } },
          job_order: {
            select: {
              status: true,
              tenggat: true,
              penerjemah: { select: { nama_lengkap: true } },
            },
          },
        },
        orderBy: { tanggal_ajuan: 'desc' },
        take: 30,
      }),
      prisma.sertifikat.count({ where: { status: 'aktif' } }),
    ]);

    // ---------- 1. Pelatihan ----------
    // Cek bentrok jadwal pertemuan mendatang dengan kegiatan_dosen (draf menunggu penyesuaian admin)
    const pertemuanMendatang = kelasList.flatMap((k) =>
      k.pertemuan_kelas
        .filter((p) => statusWaktu(p, now) !== 'selesai')
        .map((p) => ({ ...p, _nama_kelas: k.nama_kelas }))
    );
    const bentrokPerKelas = new Map();
    let totalJadwalBentrok = 0;
    if (pertemuanMendatang.length) {
      const pengajarIds = [...new Set(pertemuanMendatang.map((p) => p.id_pengajar))];
      const minTgl = new Date(Math.min(...pertemuanMendatang.map((p) => p.tanggal.getTime())));
      const maxTgl = new Date(Math.max(...pertemuanMendatang.map((p) => p.tanggal.getTime())));
      const kegiatanList = await prisma.kegiatan_dosen.findMany({
        where: {
          id_pengajar: { in: pengajarIds },
          tanggal_mulai: { lte: maxTgl },
          tanggal_selesai: { gte: minTgl },
        },
      });
      for (const p of pertemuanMendatang) {
        const hari = p.tanggal.getUTCDay();
        const kena = kegiatanList.some(
          (g) =>
            g.id_pengajar === p.id_pengajar &&
            g.hari === hari &&
            g.tanggal_mulai <= p.tanggal &&
            g.tanggal_selesai >= p.tanggal &&
            menit(g.jam_mulai) < menit(p.jam_selesai) &&
            menit(p.jam_mulai) < menit(g.jam_selesai)
        );
        if (kena) {
          totalJadwalBentrok++;
          const cur = bentrokPerKelas.get(p.id_kelas) ?? {
            id_kelas: p.id_kelas,
            nama_kelas: p._nama_kelas,
            jumlah: 0,
            pengajar: new Set(),
          };
          cur.jumlah++;
          if (p.pengajar?.nama_lengkap) cur.pengajar.add(p.pengajar.nama_lengkap);
          bentrokPerKelas.set(p.id_kelas, cur);
        }
      }
    }

    const pesertaPerKelas = new Map();
    for (const d of pendaftaran) {
      const g = pesertaPerKelas.get(d.id_kelas) ?? { terverifikasi: [], menunggu: 0 };
      if (d.status === 'terverifikasi') g.terverifikasi.push(d);
      else g.menunggu++;
      pesertaPerKelas.set(d.id_kelas, g);
    }

    const perhatian = [];
    let totalHadir = 0;
    let totalSlot = 0;

    const kelas = kelasList.map((k) => {
      const peserta = pesertaPerKelas.get(k.id_kelas) ?? { terverifikasi: [], menunggu: 0 };
      const pertemuan = k.pertemuan_kelas.map((p) => ({ ...p, _status: statusWaktu(p, now) }));
      const sesi = pertemuan.filter((p) => p._status === 'selesai' && p.status_presensi);
      const hadir = sesi.reduce((n, p) => n + p._count.presensi, 0);
      const slot = sesi.length * peserta.terverifikasi.length;
      totalHadir += hadir;
      totalSlot += slot;

      const terisi = peserta.terverifikasi.length + peserta.menunggu;
      const selesai = pertemuan.filter((p) => p._status === 'selesai').length;
      const ringkas = {
        id_kelas: k.id_kelas,
        nama_kelas: k.nama_kelas,
        jenis_pelatihan: k.jenis_pelatihan,
        tipe_kelas: k.tipe_kelas,
        status: k.status,
        tanggal_mulai: k.tanggal_mulai ? fmtTanggal(k.tanggal_mulai) : null,
        kuota_maks: k.kuota_maks,
        peserta_terverifikasi: peserta.terverifikasi.length,
        peserta_menunggu: peserta.menunggu,
        jumlah_pertemuan: k.jumlah_pertemuan,
        pertemuan_terjadwal: pertemuan.length,
        pertemuan_selesai: selesai,
        pengajar: [...new Set(pertemuan.map((p) => p.pengajar.nama_lengkap))],
        kehadiran: persen(hadir, slot),
      };

      if (pertemuan.length < k.jumlah_pertemuan) {
        perhatian.push({
          jenis: 'jadwal',
          layanan: 'pelatihan',
          id_kelas: k.id_kelas,
          href: `/dashboard/admin/kelas/${k.id_kelas}/jadwal`,
          pesan: `${k.nama_kelas}: jadwal baru ${pertemuan.length}/${k.jumlah_pertemuan} pertemuan`,
        });
      }
      if (k.kuota_maks > 0 && terisi / k.kuota_maks >= 0.9) {
        perhatian.push({
          jenis: 'kuota',
          layanan: 'pelatihan',
          id_kelas: k.id_kelas,
          href: `/dashboard/admin/kelas/${k.id_kelas}`,
          pesan: `${k.nama_kelas}: kuota hampir penuh (${terisi}/${k.kuota_maks})`,
        });
      }
      if (k.status === 'berjalan' && pertemuan.length >= k.jumlah_pertemuan && selesai === pertemuan.length) {
        perhatian.push({
          jenis: 'selesai',
          layanan: 'pelatihan',
          id_kelas: k.id_kelas,
          href: `/dashboard/admin/kelas/${k.id_kelas}`,
          pesan: `${k.nama_kelas}: semua pertemuan selesai — lengkapi nilai & tutup kelas`,
        });
      }
      if (k.status === 'dibuka' && k.tanggal_mulai && k.tanggal_mulai <= tambahHari(now.tanggal, 7) && terisi === 0) {
        perhatian.push({
          jenis: 'peserta',
          layanan: 'pelatihan',
          id_kelas: k.id_kelas,
          href: `/dashboard/admin/kelas/${k.id_kelas}`,
          pesan: `${k.nama_kelas}: mulai ${fmtTanggal(k.tanggal_mulai)} tetapi belum ada pendaftar`,
        });
      }

      return { ringkas, pertemuan };
    });

    const semuaPertemuan = kelas.flatMap(({ ringkas, pertemuan }) =>
      pertemuan.map((p) => pertemuanRingkas({ ...p, kelas_pelatihan: { nama_kelas: ringkas.nama_kelas } }, now))
    );
    const urut = (a, b) => (a.tanggal + a.jam_mulai).localeCompare(b.tanggal + b.jam_mulai);
    const agenda = semuaPertemuan
      .filter((p) => p.status !== 'selesai' && p.tanggal <= fmtTanggal(batasAgenda))
      .sort(urut);

    const perJenis = {};
    for (const { ringkas } of kelas) {
      perJenis[ringkas.jenis_pelatihan] = (perJenis[ringkas.jenis_pelatihan] ?? 0) + ringkas.peserta_terverifikasi + ringkas.peserta_menunggu;
    }
    const ringkasKelas = kelas.map(({ ringkas }) => ringkas);

    // ---------- 2. TOEFL ----------
    const sesiToeflRingkas = sesiToeflList.map((s) => {
      const terverifikasi = s.pendaftaran_toefl.filter((p) => p.status === 'terverifikasi');
      const menunggu = s.pendaftaran_toefl.filter((p) => p.status === 'menunggu_pembayaran').length;
      const belumDinilai = terverifikasi.filter((p) => p.skor_toefl === null).length;
      return {
        id_sesi: s.id_sesi,
        nama_sesi: s.nama_sesi,
        tanggal: s.tanggal ? fmtTanggal(s.tanggal) : null,
        jam_mulai: s.jam_mulai ? fmtJam(s.jam_mulai) : null,
        jam_selesai: s.jam_selesai ? fmtJam(s.jam_selesai) : null,
        ruang: s.ruang,
        kuota_min: s.kuota_min,
        kuota_maks: s.kuota_maks,
        status: s.status,
        peserta_terverifikasi: terverifikasi.length,
        peserta_menunggu: menunggu,
        belum_dinilai: belumDinilai,
      };
    });
    const toeflAktif = sesiToeflRingkas.filter((s) => SESI_TOEFL_AKTIF.includes(s.status));
    const toeflOverride = sesiToeflRingkas.filter((s) => s.status === 'menunggu_override');
    const toeflPerluNilai = sesiToeflRingkas.filter(
      (s) => s.belum_dinilai > 0 && ['dijadwalkan', 'ujian_dibuka', 'selesai'].includes(s.status)
    );

    if (toeflOverride.length) {
      perhatian.push({
        jenis: 'toefl',
        layanan: 'toefl',
        href: '/dashboard/admin/toefl/kuota',
        pesan: `${toeflOverride.length} sesi TOEFL menunggu keputusan override kuota`,
      });
    }
    if (toeflPerluNilai.length) {
      const totalBelum = toeflPerluNilai.reduce((n, s) => n + s.belum_dinilai, 0);
      perhatian.push({
        jenis: 'toefl',
        layanan: 'toefl',
        href: '/dashboard/admin/toefl/nilai',
        pesan: `${totalBelum} peserta TOEFL di ${toeflPerluNilai.length} sesi belum dinilai`,
      });
    }

    const ringkasanToefl = {
      sesi_aktif: toeflAktif.length,
      total_sesi: sesiToeflRingkas.length,
      peserta_terverifikasi: toeflAktif.reduce((n, s) => n + s.peserta_terverifikasi, 0),
      menunggu_override: toeflOverride.length,
      peserta_belum_dinilai: toeflPerluNilai.reduce((n, s) => n + s.belum_dinilai, 0),
      daftar: (toeflAktif.length ? toeflAktif : sesiToeflRingkas).slice(0, 4),
    };

    // ---------- 3. Penerjemahan ----------
    const pesananAktifList = pesananList.filter((p) => PESANAN_AKTIF.includes(p.status));
    const perluCek = pesananList.filter((p) => p.status === 'menunggu_pengecekan').length;
    const siapAlokasi = pesananList.filter((p) => p.status === 'terverifikasi').length;
    const dikerjakan = pesananList.filter((p) => ['dialokasikan', 'dikerjakan'].includes(p.status)).length;
    const revisi = pesananList.filter((p) => p.status === 'revisi').length;
    const selesaiTerjemahan = pesananList.filter((p) => p.status === 'selesai').length;

    if (perluCek > 0) {
      perhatian.push({
        jenis: 'terjemahan',
        layanan: 'penerjemahan',
        href: '/dashboard/admin/terjemahan',
        pesan: `${perluCek} pesanan terjemahan menunggu pengecekan & estimasi`,
      });
    }
    if (siapAlokasi > 0) {
      perhatian.push({
        jenis: 'terjemahan',
        layanan: 'penerjemahan',
        href: '/dashboard/admin/terjemahan',
        pesan: `${siapAlokasi} pesanan terjemahan siap dialokasikan ke penerjemah`,
      });
    }
    if (revisi > 0) {
      perhatian.push({
        jenis: 'terjemahan',
        layanan: 'penerjemahan',
        href: '/dashboard/admin/terjemahan/hasil',
        pesan: `${revisi} pesanan terjemahan dalam status revisi`,
      });
    }

    const ringkasanPenerjemahan = {
      aktif: pesananAktifList.length,
      perlu_cek: perluCek,
      siap_alokasi: siapAlokasi,
      dikerjakan,
      revisi,
      selesai: selesaiTerjemahan,
      daftar: (pesananAktifList.length ? pesananAktifList : pesananList).slice(0, 4).map((p) => ({
        id_pesanan: p.id_pesanan,
        status: p.status,
        pemohon: p.pemohon?.nama_lengkap ?? 'Pemohon',
        jenis_dokumen: p.tarif_penerjemahan?.jenis_dokumen ?? null,
        bahasa: [p.tarif_penerjemahan?.bahasa_asal, p.tarif_penerjemahan?.bahasa_tujuan].filter(Boolean).join(' → '),
        penerjemah: p.job_order?.penerjemah?.nama_lengkap ?? null,
        tenggat: p.job_order?.tenggat ? fmtTanggal(p.job_order.tenggat) : null,
      })),
    };

    // Tambahkan peringatan draf bentrok kegiatan dosen ke daftar Perlu tindak lanjut
    for (const b of bentrokPerKelas.values()) {
      const namaPengajar = [...b.pengajar].join(', ');
      perhatian.unshift({
        jenis: 'bentrok',
        layanan: 'pelatihan',
        id_kelas: b.id_kelas,
        href: `/dashboard/admin/kelas/${b.id_kelas}/jadwal`,
        pesan: `${b.nama_kelas}: ${b.jumlah} pertemuan bentrok kegiatan dosen${namaPengajar ? ` (${namaPengajar})` : ''} — perlu penyesuaian jadwal`,
      });
    }

    // ---------- 4. Pembayaran menunggu (lintas layanan) ----------
    const buktiMenunggu = pembayaranMenunggu.map((p) => ({
      id_pembayaran: p.id_pembayaran,
      kode_tagihan: p.tagihan.kode_tagihan,
      jenis_layanan: p.tagihan.jenis_layanan,
      nominal: p.nominal,
      cicilan_ke: p.cicilan?.cicilan_ke ?? null,
      tanggal_unggah: p.tanggal_unggah,
    }));
    if (buktiMenunggu.length) {
      perhatian.unshift({
        jenis: 'verifikasi',
        layanan: 'pembayaran',
        href: '/dashboard/admin/pembayaran',
        pesan: `${buktiMenunggu.length} bukti pembayaran menunggu verifikasi`,
      });
    }

    // ---------- 5. Analitik lintas layanan ----------
    // Pendaftaran / ajuan baru per minggu (8 minggu terakhir: Pelatihan + TOEFL + Penerjemahan)
    const daftarMinggu = Array.from({ length: JUMLAH_MINGGU_TREN }, (_, i) => fmtTanggal(tambahHari(awalTren, i * 7)));
    const hitDaftar = Object.fromEntries(daftarMinggu.map((m) => [m, { pelatihan: 0, toefl: 0, penerjemahan: 0 }]));
    for (const d of daftarPelatihanBaru) {
      const k = fmtTanggal(awalMinggu(tanggalWIB(d.tanggal_daftar)));
      if (k in hitDaftar) hitDaftar[k].pelatihan++;
    }
    for (const d of daftarToeflBaru) {
      const k = fmtTanggal(awalMinggu(tanggalWIB(d.tanggal_daftar)));
      if (k in hitDaftar) hitDaftar[k].toefl++;
    }
    for (const d of pesananTerjemahanBaru) {
      const k = fmtTanggal(awalMinggu(tanggalWIB(d.tanggal_ajuan)));
      if (k in hitDaftar) hitDaftar[k].penerjemahan++;
    }
    const trenPendaftaran = daftarMinggu.map((m) => ({
      minggu: m,
      jumlah: hitDaftar[m].pelatihan + hitDaftar[m].toefl + hitDaftar[m].penerjemahan,
      pelatihan: hitDaftar[m].pelatihan,
      toefl: hitDaftar[m].toefl,
      penerjemahan: hitDaftar[m].penerjemahan,
    }));

    // Pendapatan terverifikasi lintas layanan per bulan (6 bulan terakhir)
    const bulanList = Array.from({ length: JUMLAH_BULAN_PENDAPATAN }, (_, i) => new Date(Date.UTC(awalBulan.getUTCFullYear(), awalBulan.getUTCMonth() + i, 1)));
    const nilaiBulan = Object.fromEntries(bulanList.map((b) => [kunciBulan(b), 0]));
    for (const p of pembayaranMasuk) {
      const k = kunciBulan(tanggalWIB(p.tanggal_verifikasi));
      if (k in nilaiBulan) nilaiBulan[k] += Number(p.nominal);
    }
    const pendapatan = bulanList.map((b) => ({ bulan: kunciBulan(b), label: NAMA_BULAN[b.getUTCMonth()], total: nilaiBulan[kunciBulan(b)] }));

    // Tahapan pembayaran tagihan lintas layanan
    const tahap = Object.fromEntries(TAHAP_TAGIHAN.map((s) => [s, { jumlah: 0, total: 0 }]));
    for (const t of tagihanAktif) {
      if (tahap[t.status]) {
        tahap[t.status].jumlah++;
        tahap[t.status].total += Number(t.total_tagihan);
      }
    }

    // Okupansi kuota kelas pelatihan aktif
    const totalKuota = ringkasKelas.reduce((n, k) => n + k.kuota_maks, 0);
    const totalTerisi = ringkasKelas.reduce((n, k) => n + k.peserta_terverifikasi + k.peserta_menunggu, 0);

    // Kalender 14 hari: pertemuan pelatihan + sesi TOEFL
    const kalender = Array.from({ length: HARI_KALENDER }, (_, i) => {
      const t = tambahHari(now.tanggal, i);
      const iso = fmtTanggal(t);
      const itemsPelatihan = semuaPertemuan
        .filter((p) => p.tanggal === iso)
        .map((p) => ({
          jenis: 'pelatihan',
          nama_kelas: p.nama_kelas,
          jam_mulai: p.jam_mulai,
          jam_selesai: p.jam_selesai,
          ruang: p.ruang,
          pengajar: p.pengajar,
        }));
      const itemsToefl = sesiToeflRingkas
        .filter((s) => s.tanggal === iso && s.status !== 'dibatalkan')
        .map((s) => ({
          jenis: 'toefl',
          nama_kelas: `TOEFL · ${s.nama_sesi}`,
          jam_mulai: s.jam_mulai ?? '00:00',
          jam_selesai: s.jam_selesai ?? '00:00',
          ruang: s.ruang,
          pengajar: `${s.peserta_terverifikasi}/${s.kuota_maks} peserta`,
        }));
      const items = [...itemsPelatihan, ...itemsToefl].sort((a, b) => a.jam_mulai.localeCompare(b.jam_mulai));
      const jamPelatihan = itemsPelatihan.reduce(
        (n, p) => n + (menit(new Date(`1970-01-01T${p.jam_selesai}:00Z`)) - menit(new Date(`1970-01-01T${p.jam_mulai}:00Z`))) / 60,
        0
      );
      return {
        tanggal: iso,
        hari: namaHari(t),
        jumlah: items.length,
        jam: Math.round(jamPelatihan * 10) / 10,
        pertemuan: items,
      };
    });

    res.json({
      data: {
        stats: {
          kelas_aktif: ringkasKelas.length,
          kelas_berjalan: ringkasKelas.filter((k) => k.status === 'berjalan').length,
          peserta_aktif: ringkasKelas.reduce((n, k) => n + k.peserta_terverifikasi, 0),
          menunggu_pembayaran: ringkasKelas.reduce((n, k) => n + k.peserta_menunggu, 0),
          pertemuan_minggu_ini: semuaPertemuan.filter((p) => p.tanggal >= fmtTanggal(senin) && p.tanggal <= fmtTanggal(minggu)).length,
          rerata_kehadiran: persen(totalHadir, totalSlot),
          pembayaran_menunggu: buktiMenunggu.length,
          sertifikat_aktif: sertifikatAktif,
          jadwal_bentrok: totalJadwalBentrok,
        },
        jadwal_bentrok_href: bentrokPerKelas.size
          ? `/dashboard/admin/kelas/${[...bentrokPerKelas.values()][0].id_kelas}/jadwal`
          : null,
        pembayaran_menunggu: buktiMenunggu,
        ambang_ews: ambang,
        minggu: { mulai: fmtTanggal(senin), selesai: fmtTanggal(minggu) },
        kelas: ringkasKelas,
        toefl: ringkasanToefl,
        penerjemahan: ringkasanPenerjemahan,
        agenda,
        perhatian,
        per_jenis: perJenis,
        analitik: {
          tren_pendaftaran: trenPendaftaran,
          pendapatan,
          tahap_pembayaran: TAHAP_TAGIHAN.map((s) => ({ status: s, ...tahap[s] })),
          okupansi: { terisi: totalTerisi, kuota: totalKuota, persen: persen(totalTerisi, totalKuota) },
          kalender,
        },
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memuat ringkasan admin', error: error.message });
  }
};
