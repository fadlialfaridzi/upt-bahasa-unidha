import prisma from '../lib/prisma.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

const parsePositiveInt = (raw, fallback, max = null) => {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (!/^\d+$/.test(String(raw))) return null;
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) return null;
  return max ? Math.min(n, max) : n;
};

const parseIsoDate = (raw) => {
  if (typeof raw !== 'string' || !DATE_RE.test(raw.trim())) return null;
  const iso = raw.trim();
  const parsed = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso) return null;
  return iso;
};

const wibTodayBounds = () => {
  const todayIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return {
    start: new Date(`${todayIso}T00:00:00.000+07:00`),
    end: new Date(`${todayIso}T23:59:59.999+07:00`),
  };
};

const parseDetailSafe = (raw) => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
};

const USER_ID_KEYS = ['id_pengaju', 'id_penyetuju', 'id_pengguna', 'id_peserta', 'id_pengajar', 'id_dosen'];
const SESI_ID_KEYS = ['id_sesi', 'id_sesi_asal', 'id_sesi_tujuan'];

const LABEL_KEY_HUMAN = {
  nama_sesi: 'Nama Sesi',
  nama_sesi_asal: 'Sesi Asal',
  nama_sesi_tujuan: 'Sesi Tujuan',
  nama_kelas: 'Nama Kelas',
  keputusan: 'Keputusan',
  catatan_putusan: 'Catatan Keputusan',
  catatan: 'Catatan',
  alasan: 'Alasan',
  jumlah_peserta: 'Jumlah Peserta',
  peserta: 'Daftar Peserta',
  kuota_min: 'Kuota Minimum',
  kuota_maks: 'Kuota Maksimum',
  jumlah_terverifikasi: 'Peserta Terverifikasi',
  status: 'Status',
  status_lama: 'Status Sebelumnya',
  status_baru: 'Status Baru',
  nominal: 'Nominal',
  total_tagihan: 'Total Tagihan',
  kode_tagihan: 'Kode Tagihan',
  email: 'Email',
  nama_lengkap: 'Nama Lengkap',
  role: 'Role',
  tarif_civitas: 'Tarif Civitas UNIDHA',
  tarif_umum: 'Tarif Peserta Umum',
};

const LABEL_VALUE_HUMAN = {
  setuju: 'Disetujui',
  disetujui: 'Disetujui',
  tolak: 'Ditolak',
  ditolak: 'Ditolak',
  terbuka: 'Pendaftaran dibuka',
  menunggu_override: 'Menunggu persetujuan',
  dijadwalkan: 'Terjadwal',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
  lunas: 'Lunas',
  menunggu_verifikasi: 'Menunggu verifikasi',
  menunggu_pembayaran: 'Belum dibayar',
  terverifikasi: 'Terverifikasi',
  hadir: 'Hadir',
  alpha: 'Alpha',
};

const formatHumanKey = (key) => LABEL_KEY_HUMAN[key] || String(key)
  .replace(/^id_/, '')
  .split('_')
  .filter(Boolean)
  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  .join(' ');

const formatHumanValue = (key, val) => {
  if (val === null || val === undefined || val === '') return 'Tidak ada';
  if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
  if (typeof val === 'string') {
    const mapped = LABEL_VALUE_HUMAN[val.toLowerCase()];
    return mapped || val;
  }
  if (typeof val === 'number') {
    if (/(tarif|nominal|tagihan|biaya)/i.test(key)) {
      return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);
    }
    return String(val);
  }
  if (Array.isArray(val)) {
    return val.length ? val.join(', ') : 'Tidak ada';
  }
  return val;
};

const buildHumanDetails = (detailParsed, { userMap, sesiMap, kelasMap, pendaftaranMap }) => {
  if (!detailParsed || typeof detailParsed !== 'object' || Array.isArray(detailParsed)) return null;

  const items = [];
  const usedKeys = new Set();

  // Resolusi nama sesi (gabungkan id_sesi + nama_sesi agar tidak dobel)
  if (detailParsed.nama_sesi || detailParsed.id_sesi) {
    const nama = detailParsed.nama_sesi || sesiMap.get(Number(detailParsed.id_sesi)) || `Sesi #${detailParsed.id_sesi}`;
    items.push({ label: 'Nama Sesi', value: nama });
    usedKeys.add('nama_sesi');
    usedKeys.add('id_sesi');
  }
  if (detailParsed.nama_sesi_asal || detailParsed.id_sesi_asal) {
    const nama = detailParsed.nama_sesi_asal || sesiMap.get(Number(detailParsed.id_sesi_asal)) || `Sesi #${detailParsed.id_sesi_asal}`;
    items.push({ label: 'Sesi Asal', value: nama });
    usedKeys.add('nama_sesi_asal');
    usedKeys.add('id_sesi_asal');
  }
  if (detailParsed.nama_sesi_tujuan || detailParsed.id_sesi_tujuan) {
    const nama = detailParsed.nama_sesi_tujuan || sesiMap.get(Number(detailParsed.id_sesi_tujuan)) || `Sesi #${detailParsed.id_sesi_tujuan}`;
    items.push({ label: 'Sesi Tujuan', value: nama });
    usedKeys.add('nama_sesi_tujuan');
    usedKeys.add('id_sesi_tujuan');
  }
  if (detailParsed.nama_kelas || detailParsed.id_kelas) {
    const nama = detailParsed.nama_kelas || kelasMap.get(Number(detailParsed.id_kelas)) || `Kelas #${detailParsed.id_kelas}`;
    items.push({ label: 'Kelas Pelatihan', value: nama });
    usedKeys.add('nama_kelas');
    usedKeys.add('id_kelas');
  }

  // Resolusi peserta dari id_pendaftaran (array atau tunggal)
  if (Array.isArray(detailParsed.peserta) && detailParsed.peserta.length > 0) {
    items.push({ label: 'Peserta', value: detailParsed.peserta.join(', ') });
    usedKeys.add('peserta');
    usedKeys.add('id_pendaftaran');
  } else if (detailParsed.id_pendaftaran !== undefined) {
    const ids = Array.isArray(detailParsed.id_pendaftaran) ? detailParsed.id_pendaftaran : [detailParsed.id_pendaftaran];
    const names = ids.map((id) => pendaftaranMap.get(Number(id))).filter(Boolean);
    if (names.length > 0) {
      items.push({ label: 'Peserta', value: names.join(', ') });
      usedKeys.add('id_pendaftaran');
    }
  }

  // Resolusi ID pengguna -> nama lengkap
  const userLabels = {
    id_pengaju: 'Diajukan Oleh',
    id_penyetuju: 'Diputuskan Oleh',
    id_pengguna: 'Pengguna',
    id_peserta: 'Peserta',
    id_pengajar: 'Pengajar',
    id_dosen: 'Dosen',
  };
  for (const key of USER_ID_KEYS) {
    if (detailParsed[key] !== undefined && detailParsed[key] !== null) {
      const nama = userMap.get(Number(detailParsed[key]));
      items.push({ label: userLabels[key], value: nama || `Pengguna #${detailParsed[key]}` });
      usedKeys.add(key);
    }
  }

  // Sisa field lain yang bukan ID teknis mentah
  for (const [k, v] of Object.entries(detailParsed)) {
    if (usedKeys.has(k)) continue;
    items.push({ label: formatHumanKey(k), value: formatHumanValue(k, v) });
  }

  return items;
};

// GET /api/admin/audit-logs — Mutlak read-only, khusus Super Admin (UC-30 / Issue #40)
export const getAuditLogs = async (req, res) => {
  try {
    const maxLimit = req.query.export === '1' ? 5000 : MAX_LIMIT;
    const page = parsePositiveInt(req.query.page, 1);
    const limit = parsePositiveInt(req.query.limit, DEFAULT_LIMIT, maxLimit);
    if (!page || !limit) {
      return res.status(400).json({ message: 'Parameter paginasi (page/limit) tidak valid' });
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const aksi = typeof req.query.aksi === 'string' ? req.query.aksi.trim() : '';
    const entitas = typeof req.query.entitas === 'string' ? req.query.entitas.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';

    let tanggalMulaiIso = null;
    let tanggalSelesaiIso = null;

    if (req.query.tanggal_mulai !== undefined && String(req.query.tanggal_mulai).trim() !== '') {
      tanggalMulaiIso = parseIsoDate(String(req.query.tanggal_mulai));
      if (!tanggalMulaiIso) {
        return res.status(400).json({ message: 'Format tanggal_mulai harus YYYY-MM-DD' });
      }
    }
    if (req.query.tanggal_selesai !== undefined && String(req.query.tanggal_selesai).trim() !== '') {
      tanggalSelesaiIso = parseIsoDate(String(req.query.tanggal_selesai));
      if (!tanggalSelesaiIso) {
        return res.status(400).json({ message: 'Format tanggal_selesai harus YYYY-MM-DD' });
      }
    }
    if (tanggalMulaiIso && tanggalSelesaiIso && tanggalMulaiIso > tanggalSelesaiIso) {
      return res.status(400).json({
        message: 'Tanggal mulai tidak boleh lebih besar dari tanggal selesai',
      });
    }

    const filters = [];

    if (q) {
      filters.push({
        OR: [
          { aksi: { contains: q, mode: 'insensitive' } },
          { entitas: { contains: q, mode: 'insensitive' } },
          { id_entitas: { contains: q, mode: 'insensitive' } },
          { detail: { contains: q, mode: 'insensitive' } },
          { alamat_ip: { contains: q, mode: 'insensitive' } },
          { email_aktor: { contains: q, mode: 'insensitive' } },
          { pengguna: { is: { nama_lengkap: { contains: q, mode: 'insensitive' } } } },
          { pengguna: { is: { email: { contains: q, mode: 'insensitive' } } } },
        ],
      });
    }

    if (aksi) filters.push({ aksi });
    if (entitas) filters.push({ entitas });
    if (role) {
      filters.push({
        pengguna: {
          is: {
            OR: [
              { role: { is: { nama_role: role } } },
              { role_ekstra: { is: { nama_role: role } } },
            ],
          },
        },
      });
    }

    if (tanggalMulaiIso || tanggalSelesaiIso) {
      const waktuRange = {};
      if (tanggalMulaiIso) waktuRange.gte = new Date(`${tanggalMulaiIso}T00:00:00.000+07:00`);
      if (tanggalSelesaiIso) waktuRange.lte = new Date(`${tanggalSelesaiIso}T23:59:59.999+07:00`);
      filters.push({ waktu: waktuRange });
    }

    const where = filters.length ? { AND: filters } : {};
    const { start: startTodayWib, end: endTodayWib } = wibTodayBounds();

    const [
      logs,
      totalFiltered,
      totalAll,
      aktivitasHariIni,
      pelakuHariIni,
      distinctAksi,
      distinctEntitas,
      roles,
    ] = await Promise.all([
      prisma.audit_log.findMany({
        where,
        orderBy: [{ waktu: 'desc' }, { id_log: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          pengguna: {
            select: {
              id_pengguna: true,
              nama_lengkap: true,
              email: true,
              foto_profil: true,
              role: { select: { nama_role: true } },
              role_ekstra: { select: { nama_role: true } },
            },
          },
        },
      }),
      prisma.audit_log.count({ where }),
      prisma.audit_log.count(),
      prisma.audit_log.count({
        where: { waktu: { gte: startTodayWib, lte: endTodayWib } },
      }),
      prisma.audit_log.groupBy({
        by: ['id_pengguna'],
        where: {
          id_pengguna: { not: null },
          waktu: { gte: startTodayWib, lte: endTodayWib },
        },
      }),
      prisma.audit_log.findMany({
        distinct: ['aksi'],
        select: { aksi: true },
        orderBy: { aksi: 'asc' },
      }),
      prisma.audit_log.findMany({
        distinct: ['entitas'],
        select: { entitas: true },
        orderBy: { entitas: 'asc' },
      }),
      prisma.role.findMany({
        select: { nama_role: true },
        orderBy: { id_role: 'asc' },
      }),
    ]);

    const parsedDetails = logs.map((item) => parseDetailSafe(item.detail));
    const userIds = new Set();
    const sesiIds = new Set();
    const kelasIds = new Set();
    const pendaftaranIds = new Set();

    for (const d of parsedDetails) {
      if (!d || typeof d !== 'object' || Array.isArray(d)) continue;
      for (const k of USER_ID_KEYS) {
        const n = Number(d[k]);
        if (Number.isInteger(n) && n > 0) userIds.add(n);
      }
      for (const k of SESI_ID_KEYS) {
        const n = Number(d[k]);
        if (Number.isInteger(n) && n > 0) sesiIds.add(n);
      }
      if (d.id_kelas) {
        const n = Number(d.id_kelas);
        if (Number.isInteger(n) && n > 0) kelasIds.add(n);
      }
      if (d.id_pendaftaran !== undefined) {
        const arr = Array.isArray(d.id_pendaftaran) ? d.id_pendaftaran : [d.id_pendaftaran];
        for (const raw of arr) {
          const n = Number(raw);
          if (Number.isInteger(n) && n > 0) pendaftaranIds.add(n);
        }
      }
    }

    const [refUsers, refSesi, refKelas, refPendaftaran] = await Promise.all([
      userIds.size > 0
        ? prisma.pengguna.findMany({ where: { id_pengguna: { in: [...userIds] } }, select: { id_pengguna: true, nama_lengkap: true } })
        : [],
      sesiIds.size > 0
        ? prisma.sesi_toefl.findMany({ where: { id_sesi: { in: [...sesiIds] } }, select: { id_sesi: true, nama_sesi: true } })
        : [],
      kelasIds.size > 0
        ? prisma.kelas_pelatihan.findMany({ where: { id_kelas: { in: [...kelasIds] } }, select: { id_kelas: true, nama_kelas: true } })
        : [],
      pendaftaranIds.size > 0
        ? prisma.pendaftaran_toefl.findMany({
            where: { id_pendaftaran: { in: [...pendaftaranIds] } },
            select: { id_pendaftaran: true, pengguna: { select: { nama_lengkap: true } } },
          })
        : [],
    ]);

    const refMaps = {
      userMap: new Map(refUsers.map((u) => [u.id_pengguna, u.nama_lengkap])),
      sesiMap: new Map(refSesi.map((s) => [s.id_sesi, s.nama_sesi])),
      kelasMap: new Map(refKelas.map((k) => [k.id_kelas, k.nama_kelas])),
      pendaftaranMap: new Map(refPendaftaran.map((p) => [p.id_pendaftaran, p.pengguna?.nama_lengkap])),
    };

    const data = logs.map((item, idx) => {
      const detailParsed = parsedDetails[idx];
      return {
        id_log: item.id_log,
        waktu: item.waktu,
        aksi: item.aksi,
        entitas: item.entitas,
        id_entitas: item.id_entitas,
        detail: item.detail,
        detail_parsed: detailParsed,
        detail_ringkas: buildHumanDetails(detailParsed, refMaps),
        alamat_ip: item.alamat_ip,
        email_aktor: item.email_aktor || item.pengguna?.email || null,
        pelaku: item.pengguna
          ? {
              id_pengguna: item.pengguna.id_pengguna,
              nama_lengkap: item.pengguna.nama_lengkap,
              email: item.pengguna.email,
              foto_profil: item.pengguna.foto_profil ?? null,
              role: item.pengguna.role?.nama_role ?? null,
              role_ekstra: item.pengguna.role_ekstra?.nama_role ?? null,
            }
          : null,
      };
    });

    return res.json({
      data,
      pagination: {
        page,
        limit,
        total: totalFiltered,
        total_pages: Math.max(1, Math.ceil(totalFiltered / limit)),
      },
      ringkasan: {
        total_log: totalAll,
        aktivitas_hari_ini: aktivitasHariIni,
        pelaku_aktif_hari_ini: pelakuHariIni.length,
        jenis_aksi_unik: distinctAksi.length,
      },
      filter_options: {
        aksi: distinctAksi.map((row) => row.aksi),
        entitas: distinctEntitas.map((row) => row.entitas),
        role: roles.map((row) => row.nama_role),
      },
    });
  } catch (error) {
    console.error('[getAuditLogs] Error:', error);
    return res.status(500).json({ message: 'Gagal memuat data audit log' });
  }
};
