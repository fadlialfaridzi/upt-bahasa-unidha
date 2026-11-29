// Controller Monitoring Pelatihan khusus Super Admin (Issue #78) — bersifat read-only.
// Menyediakan agregasi KPI, warning operasional (EWS, plotting jadwal, angsuran),
// tren pendaftaran WIB, distribusi status kelas/pembayaran/jenis pelatihan, dan tabel kelas
// tanpa mengekspos PII peserta, path file materi/bukti, maupun komentar kuesioner.
import prisma from '../lib/prisma.js';
import { aturanTipe } from '../config/pelatihan.js';
import { ambangEws, persen } from '../services/pelatihan.service.js';
import { fmtTanggal, parseTanggal, sekarangWIB, statusWaktu, tanggalWIB } from '../utils/waktu.js';

export const JENIS_PELATIHAN_VALID = [
  'toefl_preparation',
  'toefl',
  'ielts',
  'conversation',
];

export const TIPE_KELAS_VALID = [
  'kelas',
  'intensif',
];

export const STATUS_KELAS_VALID = [
  'dibuka',
  'berjalan',
  'selesai',
  'dibatalkan',
];

export const STATUS_KELAS_AKTIF = [
  'dibuka',
  'berjalan',
];

export const STATUS_TAGIHAN_VALID = [
  'lunas',
  'sebagian',
  'menunggu_verifikasi',
  'menunggu_persetujuan_angsuran',
  'menunggu_pembayaran',
  'kedaluwarsa',
  'dibatalkan',
];

export const TAHAP_PEMBAYARAN_DEF = [
  { tahap: 'lunas', label: 'Lunas', statuses: ['lunas'] },
  { tahap: 'sebagian', label: 'Cicilan Berjalan', statuses: ['sebagian'] },
  { tahap: 'menunggu_verifikasi', label: 'Menunggu Verifikasi', statuses: ['menunggu_verifikasi'] },
  {
    tahap: 'menunggu_persetujuan_angsuran',
    label: 'Menunggu Persetujuan Angsuran',
    statuses: ['menunggu_persetujuan_angsuran'],
  },
  { tahap: 'menunggu_pembayaran', label: 'Menunggu Pembayaran', statuses: ['menunggu_pembayaran'] },
  { tahap: 'kedaluwarsa_atau_batal', label: 'Kedaluwarsa / Dibatalkan', statuses: ['kedaluwarsa', 'dibatalkan'] },
];

const bulatkan1 = (angka) => Math.round(angka * 10) / 10;
const bulatkan2 = (angka) => Math.round(angka * 100) / 100;

const rataRata = (arr, desimal = 1) => {
  if (!arr.length) return null;
  const sum = arr.reduce((a, b) => a + b, 0);
  return desimal === 2 ? bulatkan2(sum / arr.length) : bulatkan1(sum / arr.length);
};

const toAngka = (val) => {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
};

const bacaParamString = (raw) => {
  if (raw === undefined || raw === null) return { ok: true, value: '' };
  if (typeof raw !== 'string') return { ok: false, value: '' };
  return { ok: true, value: raw.trim() };
};

const parseIdPositif = (raw) => {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 && n <= 2147483647 ? n : null;
};

/**
 * Target jumlah pertemuan per kelas sesuai aturan tipe aktual:
 * - kelas (Reguler): 20 pertemuan (aturanTipe('kelas').jumlahPertemuan)
 * - intensif: fleksibel mengikuti jumlah_pertemuan yang ditetapkan pada record kelas
 */
export const targetPertemuanKelas = (kelas) => {
  const aturan = aturanTipe(kelas?.tipe_kelas);
  if (aturan.jumlahPertemuan !== null) {
    return aturan.jumlahPertemuan;
  }
  const fleksibel = Number(kelas?.jumlah_pertemuan);
  return Number.isFinite(fleksibel) && fleksibel > 0 ? fleksibel : 0;
};

/**
 * Validasi dan normalisasi query parameter monitoring pelatihan.
 */
export function parseFilterMonitoringPelatihan(query = {}) {
  const rawMulai = bacaParamString(query.tanggal_mulai);
  if (!rawMulai.ok) return { ok: false, message: 'Parameter tanggal_mulai tidak valid' };

  const rawSelesai = bacaParamString(query.tanggal_selesai);
  if (!rawSelesai.ok) return { ok: false, message: 'Parameter tanggal_selesai tidak valid' };

  const rawJenis = bacaParamString(query.jenis_pelatihan);
  if (!rawJenis.ok) return { ok: false, message: 'Parameter jenis_pelatihan tidak valid' };

  const rawStatus = bacaParamString(query.status);
  if (!rawStatus.ok) return { ok: false, message: 'Parameter status tidak valid' };

  const rawTipe = bacaParamString(query.tipe_kelas);
  if (!rawTipe.ok) return { ok: false, message: 'Parameter tipe_kelas tidak valid' };

  const rawPengajar = bacaParamString(query.id_pengajar);
  if (!rawPengajar.ok) return { ok: false, message: 'Parameter id_pengajar tidak valid' };

  const rawQ = bacaParamString(query.q);
  if (!rawQ.ok) return { ok: false, message: 'Parameter pencarian q tidak valid' };

  let tanggalMulai = null;
  if (rawMulai.value) {
    tanggalMulai = parseTanggal(rawMulai.value);
    if (!tanggalMulai) {
      return { ok: false, message: 'Format tanggal_mulai harus YYYY-MM-DD yang valid' };
    }
  }

  let tanggalSelesai = null;
  if (rawSelesai.value) {
    tanggalSelesai = parseTanggal(rawSelesai.value);
    if (!tanggalSelesai) {
      return { ok: false, message: 'Format tanggal_selesai harus YYYY-MM-DD yang valid' };
    }
  }

  if (tanggalMulai && tanggalSelesai && tanggalMulai.getTime() > tanggalSelesai.getTime()) {
    return { ok: false, message: 'tanggal_mulai tidak boleh melebihi tanggal_selesai' };
  }

  let jenisPelatihan = null;
  if (rawJenis.value) {
    if (!JENIS_PELATIHAN_VALID.includes(rawJenis.value)) {
      return {
        ok: false,
        message: `Jenis pelatihan tidak valid. Gunakan salah satu dari: ${JENIS_PELATIHAN_VALID.join(', ')}`,
      };
    }
    jenisPelatihan = rawJenis.value;
  }

  let status = null;
  if (rawStatus.value) {
    if (!STATUS_KELAS_VALID.includes(rawStatus.value)) {
      return {
        ok: false,
        message: `Status kelas tidak valid. Gunakan salah satu dari: ${STATUS_KELAS_VALID.join(', ')}`,
      };
    }
    status = rawStatus.value;
  }

  let tipeKelas = null;
  if (rawTipe.value) {
    if (!TIPE_KELAS_VALID.includes(rawTipe.value)) {
      return {
        ok: false,
        message: `Tipe kelas tidak valid. Gunakan salah satu dari: ${TIPE_KELAS_VALID.join(', ')}`,
      };
    }
    tipeKelas = rawTipe.value;
  }

  let idPengajar = null;
  if (rawPengajar.value) {
    idPengajar = parseIdPositif(rawPengajar.value);
    if (!idPengajar) {
      return { ok: false, message: 'Parameter id_pengajar harus berupa bilangan bulat positif' };
    }
  }

  const q = rawQ.value || null;

  return {
    ok: true,
    filter: {
      tanggal_mulai: tanggalMulai ? fmtTanggal(tanggalMulai) : null,
      tanggal_selesai: tanggalSelesai ? fmtTanggal(tanggalSelesai) : null,
      jenis_pelatihan: jenisPelatihan,
      status,
      tipe_kelas: tipeKelas,
      id_pengajar: idPengajar,
      q,
    },
    parsed: {
      tanggalMulai,
      tanggalSelesai,
      jenisPelatihan,
      status,
      tipeKelas,
      idPengajar,
      q,
    },
  };
}

/**
 * Bangun klausa Prisma `where` untuk `kelas_pelatihan` (hanya kolom non-PII peserta).
 */
export function bangunWhereMonitoringPelatihan(parsed) {
  const {
    tanggalMulai,
    tanggalSelesai,
    jenisPelatihan,
    status,
    tipeKelas,
    idPengajar,
    q,
  } = parsed;

  const conditions = [];

  if (tanggalMulai || tanggalSelesai) {
    const rentang = {};
    if (tanggalMulai) rentang.gte = tanggalMulai;
    if (tanggalSelesai) rentang.lte = tanggalSelesai;
    conditions.push({ tanggal_mulai: rentang });
  }

  if (jenisPelatihan) conditions.push({ jenis_pelatihan: jenisPelatihan });
  if (status) conditions.push({ status });
  if (tipeKelas) conditions.push({ tipe_kelas: tipeKelas });

  if (idPengajar) {
    conditions.push({
      pertemuan_kelas: { some: { id_pengajar: idPengajar } },
    });
  }

  if (q) {
    // Pencarian HANYA pada nama kelas dan nama pengajar (bukan PII peserta)
    conditions.push({
      OR: [
        { nama_kelas: { contains: q, mode: 'insensitive' } },
        {
          pertemuan_kelas: {
            some: {
              pengajar: { nama_lengkap: { contains: q, mode: 'insensitive' } },
            },
          },
        },
      ],
    });
  }

  return conditions.length ? { AND: conditions } : {};
}

/**
 * Agregasi menyeluruh data monitoring pelatihan (KPI, warning operasional, 4 dataset grafik,
 * dan baris tabel monitoring kelas non-PII).
 */
export function bangunAgregasiMonitoringPelatihan({
  kelasList = [],
  pendaftaranList = [],
  kuesionerList = [],
  ambangEwsPersen = 75,
  now = sekarangWIB(),
} = {}) {
  // Kelompokkan pendaftaran aktif (non-batal) per kelas tanpa duplikasi id_pendaftaran
  const pendaftaranPerKelas = new Map();
  const seenPendaftaran = new Set();

  for (const d of pendaftaranList) {
    if (d.status === 'dibatalkan') continue;
    if (d.id_pendaftaran !== undefined && seenPendaftaran.has(d.id_pendaftaran)) continue;
    if (d.id_pendaftaran !== undefined) seenPendaftaran.add(d.id_pendaftaran);

    const list = pendaftaranPerKelas.get(d.id_kelas) || [];
    list.push(d);
    pendaftaranPerKelas.set(d.id_kelas, list);
  }

  // Kelompokkan respons & skor kuesioner per kelas tanpa duplikasi id_kuesioner
  const kuesionerPerKelas = new Map();
  const seenKuesioner = new Set();

  for (const kq of kuesionerList) {
    if (kq.id_kuesioner !== undefined && seenKuesioner.has(kq.id_kuesioner)) continue;
    if (kq.id_kuesioner !== undefined) seenKuesioner.add(kq.id_kuesioner);

    const idKelas = kq.pendaftaran_pelatihan?.id_kelas ?? kq.id_kelas;
    if (!idKelas) continue;
    const bucket = kuesionerPerKelas.get(idKelas) || { totalRespons: 0, skorList: [] };
    bucket.totalRespons += 1;
    for (const j of kq.jawaban_kuesioner || []) {
      const s = Number(j.skor);
      if (Number.isFinite(s) && s >= 1 && s <= 5) {
        bucket.skorList.push(s);
      }
    }
    kuesionerPerKelas.set(idKelas, bucket);
  }

  const distribusiStatusMap = new Map(STATUS_KELAS_VALID.map((st) => [st, 0]));
  const distribusiTagihanMap = new Map(STATUS_TAGIHAN_VALID.map((st) => [st, 0]));
  const trenMap = new Map();
  const jenisMap = new Map(
    JENIS_PELATIHAN_VALID.map((jenis) => [
      jenis,
      {
        jenis_pelatihan: jenis,
        jumlah_kelas: 0,
        kelas_aktif: 0,
        total_pendaftar: 0,
        peserta_terverifikasi: 0,
        menunggu_pembayaran: 0,
        total_kapasitas: 0,
        total_terisi: 0,
        _hadir: 0,
        _slot: 0,
        peserta_berisiko_ews: 0,
      },
    ]),
  );

  let kelasDibuka = 0;
  let kelasBerjalan = 0;
  let kelasSelesai = 0;
  let kelasDibatalkan = 0;
  let totalPendaftar = 0;
  let totalTerverifikasi = 0;
  let totalMenungguPembayaran = 0;
  let totalKapasitas = 0;
  let totalTerisi = 0;
  let totalHadirGlobal = 0;
  let totalSlotGlobal = 0;
  let pesertaBerisikoEwsGlobal = 0;
  let kelasTerdampakEws = 0;
  let kelasJadwalBelumLengkap = 0;
  let pesertaSudahDinilaiGlobal = 0;
  let totalResponsKuesionerGlobal = 0;
  const semuaNilaiPretest = [];
  const semuaNilaiAkhir = [];
  const semuaSelisihNilai = [];
  const semuaSkorKuesioner = [];

  const data = kelasList.map((k) => {
    const isDibatalkan = k.status === 'dibatalkan';
    const isAktif = STATUS_KELAS_AKTIF.includes(k.status);
    const kuotaMaks = Number(k.kuota_maks) || 0;
    const jumlahMateri = Number(k._count?.materi) || 0;

    if (distribusiStatusMap.has(k.status)) {
      distribusiStatusMap.set(k.status, distribusiStatusMap.get(k.status) + 1);
    }
    if (k.status === 'dibuka') kelasDibuka += 1;
    else if (k.status === 'berjalan') kelasBerjalan += 1;
    else if (k.status === 'selesai') kelasSelesai += 1;
    else if (k.status === 'dibatalkan') kelasDibatalkan += 1;

    // Jadwal & pengajar unik
    const pertemuanRaw = Array.isArray(k.pertemuan_kelas) ? k.pertemuan_kelas : [];
    const pengajarSet = new Set();
    let pertemuanTerlaksana = 0;
    const idSesiPresensiValid = new Set();

    for (const p of pertemuanRaw) {
      if (p.pengajar?.nama_lengkap) pengajarSet.add(p.pengajar.nama_lengkap);
      const stWaktu = p.tanggal && p.jam_mulai && p.jam_selesai ? statusWaktu(p, now) : 'akan_datang';
      if (stWaktu === 'selesai') {
        pertemuanTerlaksana += 1;
        // Selaras dengan admin.pelatihan.controller.js: sesi presensi valid adalah pertemuan
        // yang sudah terlaksana dan sesi presensinya pernah dibuka/ditutup (status_presensi != null).
        if (p.status_presensi !== null && p.status_presensi !== undefined) {
          idSesiPresensiValid.add(p.id_pertemuan);
        }
      }
    }

    const pengajar = Array.from(pengajarSet).sort((a, b) => a.localeCompare(b, 'id-ID'));
    const pertemuanTerjadwal = pertemuanRaw.length;
    const targetPertemuan = targetPertemuanKelas(k);
    const jadwalLengkap = targetPertemuan > 0 && pertemuanTerjadwal >= targetPertemuan;
    const progresPlottingPersen = targetPertemuan > 0
      ? Math.min(100, bulatkan2((pertemuanTerjadwal / targetPertemuan) * 100))
      : 0;

    if (isAktif && !jadwalLengkap) {
      kelasJadwalBelumLengkap += 1;
    }

    // Peserta & tagihan (1:1 per pendaftaran)
    const daftarKelas = pendaftaranPerKelas.get(k.id_kelas) || [];
    const terverifikasiList = [];
    let menungguBayarKelas = 0;

    const tagihanKelas = {
      lunas: 0,
      sebagian: 0,
      menunggu_verifikasi: 0,
      menunggu_persetujuan_angsuran: 0,
      menunggu_pembayaran: 0,
      kedaluwarsa_atau_batal: 0,
    };

    for (const d of daftarKelas) {
      if (d.status === 'terverifikasi') terverifikasiList.push(d);
      else if (d.status === 'menunggu_pembayaran') menungguBayarKelas += 1;

      const stTagihan = d.tagihan?.status;
      if (!isDibatalkan && stTagihan && distribusiTagihanMap.has(stTagihan)) {
        distribusiTagihanMap.set(stTagihan, distribusiTagihanMap.get(stTagihan) + 1);
      }

      if (stTagihan === 'lunas') tagihanKelas.lunas += 1;
      else if (stTagihan === 'sebagian') tagihanKelas.sebagian += 1;
      else if (stTagihan === 'menunggu_verifikasi') tagihanKelas.menunggu_verifikasi += 1;
      else if (stTagihan === 'menunggu_persetujuan_angsuran') tagihanKelas.menunggu_persetujuan_angsuran += 1;
      else if (stTagihan === 'menunggu_pembayaran') tagihanKelas.menunggu_pembayaran += 1;
      else if (stTagihan === 'kedaluwarsa' || stTagihan === 'dibatalkan') tagihanKelas.kedaluwarsa_atau_batal += 1;

      // Tren pendaftaran berbasis WIB (hanya kelas non-dibatalkan agar konsisten dengan KPI pendaftar)
      if (!isDibatalkan && d.tanggal_daftar) {
        const dt = d.tanggal_daftar instanceof Date ? d.tanggal_daftar : new Date(d.tanggal_daftar);
        if (!Number.isNaN(dt.getTime())) {
          const kunciTgl = fmtTanggal(tanggalWIB(dt));
          const bucket = trenMap.get(kunciTgl) || {
            tanggal: kunciTgl,
            total_pendaftar: 0,
            terverifikasi: 0,
            menunggu_pembayaran: 0,
            per_jenis: Object.fromEntries(JENIS_PELATIHAN_VALID.map((j) => [j, 0])),
          };
          bucket.total_pendaftar += 1;
          if (d.status === 'terverifikasi') bucket.terverifikasi += 1;
          else if (d.status === 'menunggu_pembayaran') bucket.menunggu_pembayaran += 1;
          if (k.jenis_pelatihan in bucket.per_jenis) {
            bucket.per_jenis[k.jenis_pelatihan] += 1;
          }
          trenMap.set(kunciTgl, bucket);
        }
      }
    }

    const totalPendaftarKelas = terverifikasiList.length + menungguBayarKelas;
    const okupansiKelasPersen = kuotaMaks > 0
      ? Math.min(100, bulatkan2((totalPendaftarKelas / kuotaMaks) * 100))
      : 0;

    // Kehadiran, EWS, & Evaluasi nilai (hanya peserta terverifikasi)
    const jumlahSesiValid = idSesiPresensiValid.size;
    let hadirKelas = 0;
    const slotKelas = jumlahSesiValid * terverifikasiList.length;
    let pesertaBerisikoKelas = 0;

    const pretestKelas = [];
    const akhirKelas = [];
    const selisihKelas = [];
    let sudahDinilaiKelas = 0;

    for (const d of terverifikasiList) {
      // Deduplikasi id_pertemuan per peserta agar anti double counting
      if (jumlahSesiValid > 0) {
        const hadirPertemuan = new Set();
        for (const pr of d.presensi || []) {
          if (pr.status === 'hadir' && idSesiPresensiValid.has(pr.id_pertemuan)) {
            hadirPertemuan.add(pr.id_pertemuan);
          }
        }
        const h = hadirPertemuan.size;
        hadirKelas += h;
        const pct = persen(h, jumlahSesiValid);
        if (!isDibatalkan && pct !== null && pct < ambangEwsPersen) {
          pesertaBerisikoKelas += 1;
        }
      }

      const pre = toAngka(d.nilai_pretest);
      const akhir = toAngka(d.nilai_akhir);
      if (pre !== null) {
        pretestKelas.push(pre);
        if (!isDibatalkan) semuaNilaiPretest.push(pre);
      }
      if (akhir !== null) {
        sudahDinilaiKelas += 1;
        akhirKelas.push(akhir);
        if (!isDibatalkan) {
          pesertaSudahDinilaiGlobal += 1;
          semuaNilaiAkhir.push(akhir);
        }
      }
      if (pre !== null && akhir !== null) {
        const diff = bulatkan2(akhir - pre);
        selisihKelas.push(diff);
        if (!isDibatalkan) semuaSelisihNilai.push(diff);
      }
    }

    const rerataKehadiranKelas = persen(hadirKelas, slotKelas);

    // Kuesioner pengajar per kelas (anonim, hanya skor agregat & jumlah respons)
    const kqBucket = kuesionerPerKelas.get(k.id_kelas) || { totalRespons: 0, skorList: [] };
    const rerataKuesionerKelas = rataRata(kqBucket.skorList, 2);

    // Akumulasi global & per jenis pelatihan
    const jenisBucket = jenisMap.get(k.jenis_pelatihan);
    if (jenisBucket) {
      jenisBucket.jumlah_kelas += 1;
      if (isAktif) jenisBucket.kelas_aktif += 1;
    }

    if (!isDibatalkan) {
      totalPendaftar += totalPendaftarKelas;
      totalTerverifikasi += terverifikasiList.length;
      totalMenungguPembayaran += menungguBayarKelas;
      totalKapasitas += kuotaMaks;
      totalTerisi += totalPendaftarKelas;
      totalHadirGlobal += hadirKelas;
      totalSlotGlobal += slotKelas;
      pesertaBerisikoEwsGlobal += pesertaBerisikoKelas;
      if (pesertaBerisikoKelas > 0) kelasTerdampakEws += 1;
      totalResponsKuesionerGlobal += kqBucket.totalRespons;
      for (const s of kqBucket.skorList) semuaSkorKuesioner.push(s);

      if (jenisBucket) {
        jenisBucket.total_pendaftar += totalPendaftarKelas;
        jenisBucket.peserta_terverifikasi += terverifikasiList.length;
        jenisBucket.menunggu_pembayaran += menungguBayarKelas;
        jenisBucket.total_kapasitas += kuotaMaks;
        jenisBucket.total_terisi += totalPendaftarKelas;
        jenisBucket._hadir += hadirKelas;
        jenisBucket._slot += slotKelas;
        jenisBucket.peserta_berisiko_ews += pesertaBerisikoKelas;
      }
    }

    const tanggalMulaiDate = k.tanggal_mulai ? new Date(k.tanggal_mulai) : null;
    const tanggalMulaiStr = tanggalMulaiDate && !Number.isNaN(tanggalMulaiDate.getTime())
      ? fmtTanggal(tanggalMulaiDate)
      : null;

    const persenDinilaiKelas = terverifikasiList.length > 0
      ? bulatkan2((sudahDinilaiKelas / terverifikasiList.length) * 100)
      : 0;

    const totalMenungguTagihanKelas = tagihanKelas.menunggu_pembayaran
      + tagihanKelas.menunggu_verifikasi
      + tagihanKelas.menunggu_persetujuan_angsuran;

    return {
      id_kelas: k.id_kelas,
      nama_kelas: k.nama_kelas,
      jenis_pelatihan: k.jenis_pelatihan,
      tipe_kelas: k.tipe_kelas,
      status: k.status,
      jumlah_materi: jumlahMateri,
      pengajar,
      belum_dijadwalkan: pengajar.length === 0,
      tanggal_mulai: tanggalMulaiStr,
      jumlah_pertemuan_target: targetPertemuan,
      pertemuan_terjadwal: pertemuanTerjadwal,
      pertemuan_terlaksana: pertemuanTerlaksana,
      progres_plotting_persen: progresPlottingPersen,
      jadwal_lengkap: jadwalLengkap,
      kuota_maks: kuotaMaks,
      peserta_terverifikasi: terverifikasiList.length,
      peserta_menunggu_pembayaran: menungguBayarKelas,
      total_pendaftar: totalPendaftarKelas,
      okupansi_persen: okupansiKelasPersen,
      pembayaran: {
        lunas: tagihanKelas.lunas,
        sebagian: tagihanKelas.sebagian,
        menunggu: totalMenungguTagihanKelas,
        menunggu_verifikasi: tagihanKelas.menunggu_verifikasi,
        menunggu_persetujuan_angsuran: tagihanKelas.menunggu_persetujuan_angsuran,
        menunggu_pembayaran: tagihanKelas.menunggu_pembayaran,
        kedaluwarsa_atau_batal: tagihanKelas.kedaluwarsa_atau_batal,
      },
      rerata_kehadiran: rerataKehadiranKelas,
      sesi_presensi_valid: jumlahSesiValid,
      peserta_berisiko_ews: pesertaBerisikoKelas,
      evaluasi: {
        sudah_dinilai: sudahDinilaiKelas,
        total_peserta: terverifikasiList.length,
        persen_dinilai: persenDinilaiKelas,
        rerata_pretest: rataRata(pretestKelas, 1),
        rerata_akhir: rataRata(akhirKelas, 1),
        rerata_selisih: rataRata(selisihKelas, 1),
      },
      kuesioner: {
        rerata_skor: rerataKuesionerKelas,
        total_respons: kqBucket.totalRespons,
      },
    };
  });

  const okupansiPersenGlobal = totalKapasitas > 0
    ? Math.min(100, bulatkan2((totalTerisi / totalKapasitas) * 100))
    : 0;
  const persenDinilaiGlobal = totalTerverifikasi > 0
    ? bulatkan2((pesertaSudahDinilaiGlobal / totalTerverifikasi) * 100)
    : 0;
  const tagihanMenungguPersetujuanAngsuran = distribusiTagihanMap.get('menunggu_persetujuan_angsuran') ?? 0;

  const ringkasan = {
    // KPI 1: Total Kelas
    total_kelas: data.length,
    kelas_dibuka: kelasDibuka,
    kelas_berjalan: kelasBerjalan,
    kelas_selesai: kelasSelesai,
    kelas_dibatalkan: kelasDibatalkan,
    // KPI 2: Peserta Aktif & Okupansi (pada kelas non-batal)
    total_pendaftar: totalPendaftar,
    total_terverifikasi: totalTerverifikasi,
    total_menunggu_pembayaran: totalMenungguPembayaran,
    total_kapasitas: totalKapasitas,
    total_terisi: totalTerisi,
    okupansi_persen: okupansiPersenGlobal,
    // KPI 3: Kehadiran & EWS
    rerata_kehadiran: persen(totalHadirGlobal, totalSlotGlobal),
    ambang_ews: ambangEwsPersen,
    peserta_berisiko_ews: pesertaBerisikoEwsGlobal,
    kelas_terdampak_ews: kelasTerdampakEws,
    // KPI 4: Progres Evaluasi & Kuesioner
    peserta_sudah_dinilai: pesertaSudahDinilaiGlobal,
    persen_dinilai: persenDinilaiGlobal,
    rerata_nilai_pretest: rataRata(semuaNilaiPretest, 1),
    rerata_nilai_akhir: rataRata(semuaNilaiAkhir, 1),
    rerata_selisih_nilai: rataRata(semuaSelisihNilai, 1),
    rerata_kuesioner: rataRata(semuaSkorKuesioner, 2),
    total_respons_kuesioner: totalResponsKuesionerGlobal,
    // Pendukung warning operasional
    kelas_jadwal_belum_lengkap: kelasJadwalBelumLengkap,
    tagihan_menunggu_persetujuan_angsuran: tagihanMenungguPersetujuanAngsuran,
  };

  const peringatan = {
    ews: {
      aktif: pesertaBerisikoEwsGlobal > 0,
      peserta_berisiko: pesertaBerisikoEwsGlobal,
      kelas_terdampak: kelasTerdampakEws,
      ambang_ews: ambangEwsPersen,
    },
    jadwal: {
      aktif: kelasJadwalBelumLengkap > 0,
      kelas_belum_lengkap: kelasJadwalBelumLengkap,
    },
    angsuran: {
      aktif: tagihanMenungguPersetujuanAngsuran > 0,
      menunggu_persetujuan: tagihanMenungguPersetujuanAngsuran,
    },
  };

  const distribusi_status = STATUS_KELAS_VALID.map((status) => ({
    status,
    jumlah: distribusiStatusMap.get(status) ?? 0,
  }));

  const distribusi_tagihan = STATUS_TAGIHAN_VALID.map((status) => ({
    status,
    jumlah: distribusiTagihanMap.get(status) ?? 0,
  }));

  const distribusi_pembayaran_tahap = TAHAP_PEMBAYARAN_DEF.map(({ tahap, label, statuses }) => ({
    tahap,
    label,
    jumlah: statuses.reduce((acc, st) => acc + (distribusiTagihanMap.get(st) ?? 0), 0),
  }));

  const distribusi_jenis = JENIS_PELATIHAN_VALID.map((jenis) => {
    const g = jenisMap.get(jenis);
    const okupansi = g.total_kapasitas > 0
      ? Math.min(100, bulatkan2((g.total_terisi / g.total_kapasitas) * 100))
      : 0;
    return {
      jenis_pelatihan: g.jenis_pelatihan,
      jumlah_kelas: g.jumlah_kelas,
      kelas_aktif: g.kelas_aktif,
      total_pendaftar: g.total_pendaftar,
      peserta_terverifikasi: g.peserta_terverifikasi,
      menunggu_pembayaran: g.menunggu_pembayaran,
      total_kapasitas: g.total_kapasitas,
      total_terisi: g.total_terisi,
      okupansi_persen: okupansi,
      rerata_kehadiran: persen(g._hadir, g._slot),
      peserta_berisiko_ews: g.peserta_berisiko_ews,
    };
  });

  const tren_pendaftaran = Array.from(trenMap.values()).sort((a, b) =>
    a.tanggal.localeCompare(b.tanggal),
  );

  return {
    ringkasan,
    peringatan,
    distribusi_status,
    distribusi_tagihan,
    distribusi_pembayaran_tahap,
    distribusi_jenis,
    tren_pendaftaran,
    data,
  };
}

/**
 * GET /api/pelatihan/monitoring
 * Query params opsional:
 *   - tanggal_mulai   (YYYY-MM-DD, batas awal kelas_pelatihan.tanggal_mulai)
 *   - tanggal_selesai (YYYY-MM-DD, batas akhir kelas_pelatihan.tanggal_mulai)
 *   - jenis_pelatihan (enum jenis_pelatihan)
 *   - status          (enum status_kelas)
 *   - tipe_kelas      (enum tipe_kelas: 'kelas' | 'intensif')
 *   - id_pengajar     (integer positif, pengajar yang mengajar pertemuan di kelas)
 *   - q               (pencarian non-PII: nama_kelas atau nama pengajar)
 */
export const getMonitoringPelatihan = async (req, res) => {
  try {
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({ message: 'Akses ditolak, hanya untuk Super Admin' });
    }

    const hasilFilter = parseFilterMonitoringPelatihan(req.query);
    if (!hasilFilter.ok) {
      return res.status(400).json({ message: hasilFilter.message });
    }

    const where = bangunWhereMonitoringPelatihan(hasilFilter.parsed);

    // Batch 1 (paralel): kelas terfilter + ambang EWS dari parameter_sistem + daftar pengajar pelatihan
    const [kelasList, ambang, pengajarRows] = await Promise.all([
      prisma.kelas_pelatihan.findMany({
        where,
        select: {
          id_kelas: true,
          nama_kelas: true,
          jenis_pelatihan: true,
          tipe_kelas: true,
          kuota_maks: true,
          jumlah_pertemuan: true,
          tanggal_mulai: true,
          status: true,
          _count: {
            select: { materi: true },
          },
          pertemuan_kelas: {
            select: {
              id_pertemuan: true,
              tanggal: true,
              jam_mulai: true,
              jam_selesai: true,
              status_presensi: true,
              pengajar: {
                select: {
                  id_pengguna: true,
                  nama_lengkap: true,
                },
              },
            },
          },
        },
        orderBy: [{ status: 'asc' }, { tanggal_mulai: 'desc' }, { id_kelas: 'desc' }],
      }),
      ambangEws(prisma),
      prisma.pertemuan_kelas.findMany({
        select: {
          pengajar: {
            select: {
              id_pengguna: true,
              nama_lengkap: true,
            },
          },
        },
        distinct: ['id_pengajar'],
      }),
    ]);

    const idKelasList = kelasList.map((k) => k.id_kelas);

    // Batch 2 (paralel, hanya bila ada kelas): pendaftaran + tagihan (1:1) + presensi, dan kuesioner (tanpa PII/komentar)
    const [pendaftaranList, kuesionerList] = idKelasList.length
      ? await Promise.all([
          prisma.pendaftaran_pelatihan.findMany({
            where: {
              id_kelas: { in: idKelasList },
              status: { not: 'dibatalkan' },
            },
            select: {
              id_pendaftaran: true,
              id_kelas: true,
              status: true,
              tanggal_daftar: true,
              nilai_pretest: true,
              nilai_akhir: true,
              tagihan: {
                select: { status: true },
              },
              presensi: {
                select: {
                  id_pertemuan: true,
                  status: true,
                },
              },
            },
          }),
          prisma.kuesioner_pengajar.findMany({
            where: {
              pendaftaran_pelatihan: {
                id_kelas: { in: idKelasList },
                status: 'terverifikasi',
              },
            },
            select: {
              id_kuesioner: true,
              pendaftaran_pelatihan: {
                select: { id_kelas: true },
              },
              jawaban_kuesioner: {
                select: { skor: true },
              },
            },
          }),
        ])
      : [[], []];

    const opsiPengajar = pengajarRows
      .map((row) => row.pengajar)
      .filter((p) => p && p.id_pengguna)
      .sort((a, b) => a.nama_lengkap.localeCompare(b.nama_lengkap, 'id-ID'));

    const agregasi = bangunAgregasiMonitoringPelatihan({
      kelasList,
      pendaftaranList,
      kuesionerList,
      ambangEwsPersen: ambang,
    });

    return res.json({
      message: 'Data monitoring pelatihan berhasil diambil',
      filter: hasilFilter.filter,
      opsi_filter: {
        pengajar: opsiPengajar,
      },
      ...agregasi,
    });
  } catch (error) {
    console.error('[getMonitoringPelatihan] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil data monitoring pelatihan' });
  }
};
