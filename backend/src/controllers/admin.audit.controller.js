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

// GET /api/admin/audit-logs — Mutlak read-only, khusus Super Admin (UC-30 / Issue #40)
export const getAuditLogs = async (req, res) => {
  try {
    const page = parsePositiveInt(req.query.page, 1);
    const limit = parsePositiveInt(req.query.limit, DEFAULT_LIMIT, MAX_LIMIT);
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
          { pengguna: { nama_lengkap: { contains: q, mode: 'insensitive' } } },
          { pengguna: { email: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    if (aksi) filters.push({ aksi });
    if (entitas) filters.push({ entitas });
    if (role) {
      filters.push({
        pengguna: {
          OR: [
            { role: { nama_role: role } },
            { role_ekstra: { nama_role: role } },
          ],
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
        where: { waktu: { gte: startTodayWib, lte: endTodayWib } },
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

    const data = logs.map((item) => ({
      id_log: item.id_log,
      waktu: item.waktu,
      aksi: item.aksi,
      entitas: item.entitas,
      id_entitas: item.id_entitas,
      detail: item.detail,
      detail_parsed: parseDetailSafe(item.detail),
      alamat_ip: item.alamat_ip,
      pelaku: item.pengguna
        ? {
            id_pengguna: item.pengguna.id_pengguna,
            nama_lengkap: item.pengguna.nama_lengkap,
            email: item.pengguna.email,
            role: item.pengguna.role?.nama_role ?? null,
            role_ekstra: item.pengguna.role_ekstra?.nama_role ?? null,
          }
        : null,
    }));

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
