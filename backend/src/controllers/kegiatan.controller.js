// Jadwal kegiatan dosen (#71 Pemilihan Jadwal Dosen).
// Dosen mencatat waktu ia TIDAK bisa mengajar di UPT; plotting jadwal hanya menawarkan dosen yang tersedia.
import prisma from '../lib/prisma.js';
import { ADMIN_ROLES } from '../middlewares/auth.middleware.js';
import { catatAudit } from '../utils/audit.js';
import { NAMA_HARI, fmtJam, fmtTanggal, menit, parseJam, parseTanggal } from '../utils/waktu.js';

const MAX_RENTANG_HARI = 366;

const toResponse = (g, pertemuanBentrok = []) => ({
  id_kegiatan: g.id_kegiatan,
  judul: g.judul,
  hari: g.hari,
  nama_hari: NAMA_HARI[g.hari],
  jam_mulai: fmtJam(g.jam_mulai),
  jam_selesai: fmtJam(g.jam_selesai),
  tanggal_mulai: fmtTanggal(g.tanggal_mulai),
  tanggal_selesai: fmtTanggal(g.tanggal_selesai),
  jenis: g.tanggal_mulai.getTime() === g.tanggal_selesai.getTime() ? 'sekali' : 'rutin',
  status_jadwal: pertemuanBentrok.length > 0 ? 'menunggu_admin' : 'aktif',
  pertemuan_bentrok: pertemuanBentrok,
});

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

/**
 * Validasi input. Mengembalikan { rows, errors } dengan rows = data siap disimpan.
 * Body rutin (batch) : { jenis: 'rutin', tanggal_mulai, tanggal_selesai, daftar: [{ judul, hari, jam_mulai, jam_selesai }] }
 * Body rutin (lama)  : { jenis: 'rutin', judul, hari: [1,3], tanggal_mulai, tanggal_selesai, jam_mulai, jam_selesai }
 * Body sekali        : { jenis: 'sekali', judul, tanggal, jam_mulai, jam_selesai }
 */
const parseInput = (body, { satuHari = false } = {}) => {
  const errors = [];

  if (body.jenis === 'rutin' && Array.isArray(body.daftar) && !satuHari) {
    const tanggal_mulai = parseTanggal(body.tanggal_mulai);
    const tanggal_selesai = parseTanggal(body.tanggal_selesai);
    if (!tanggal_mulai || !tanggal_selesai) errors.push('Periode berlaku tidak valid');
    else if (tanggal_mulai > tanggal_selesai) errors.push('Tanggal mulai berlaku harus sebelum tanggal selesai');
    else if ((tanggal_selesai - tanggal_mulai) / 86400000 > MAX_RENTANG_HARI) errors.push('Periode berlaku maksimal 1 tahun');

    if (body.daftar.length === 0) errors.push('Tambahkan minimal satu baris kegiatan');
    if (body.daftar.length > 30) errors.push('Maksimal 30 baris kegiatan sekaligus');

    const rows = [];
    body.daftar.forEach((item, idx) => {
      const no = idx + 1;
      const judul = String(item?.judul ?? '').trim();
      const hari = Number(item?.hari);
      const jam_mulai = parseJam(item?.jam_mulai);
      const jam_selesai = parseJam(item?.jam_selesai);
      if (judul.length < 2 || judul.length > 100) errors.push(`Baris ${no}: nama kegiatan harus 2–100 karakter`);
      if (!Number.isInteger(hari) || hari < 0 || hari > 6) errors.push(`Baris ${no}: pilih hari yang valid`);
      if (!jam_mulai || !jam_selesai) errors.push(`Baris ${no}: jam harus berformat HH:MM`);
      else if (menit(jam_mulai) >= menit(jam_selesai)) errors.push(`Baris ${no}: jam mulai harus sebelum jam selesai`);
      if (tanggal_mulai && tanggal_selesai && jam_mulai && jam_selesai && Number.isInteger(hari)) {
        rows.push({ judul, hari, jam_mulai, jam_selesai, tanggal_mulai, tanggal_selesai });
      }
    });

    // Cek bentrok antar baris yang sedang diinput bersamaan
    if (!errors.length) {
      for (let i = 0; i < rows.length; i += 1) {
        for (let j = i + 1; j < rows.length; j += 1) {
          const a = rows[i];
          const b = rows[j];
          if (a.hari === b.hari && menit(a.jam_mulai) < menit(b.jam_selesai) && menit(b.jam_mulai) < menit(a.jam_selesai)) {
            errors.push(`Baris ${i + 1} ("${a.judul}") dan baris ${j + 1} ("${b.judul}") bertabrakan pada hari ${NAMA_HARI[a.hari]}`);
          }
        }
      }
    }

    return { rows: errors.length ? [] : rows, errors };
  }

  if (body.jenis === 'sekali' && Array.isArray(body.daftar) && !satuHari) {
    if (body.daftar.length === 0) errors.push('Tambahkan minimal satu baris kegiatan');
    if (body.daftar.length > 30) errors.push('Maksimal 30 baris kegiatan sekaligus');

    const rows = [];
    body.daftar.forEach((item, idx) => {
      const no = idx + 1;
      const judul = String(item?.judul ?? '').trim();
      const tglMulai = parseTanggal(item?.tanggal ?? item?.tanggal_mulai);
      const tglSelesaiRaw = item?.tanggal_selesai ? parseTanggal(item.tanggal_selesai) : tglMulai;
      const jam_mulai = parseJam(item?.jam_mulai);
      const jam_selesai = parseJam(item?.jam_selesai);
      if (judul.length < 2 || judul.length > 100) errors.push(`Baris ${no}: nama kegiatan harus 2–100 karakter`);
      if (!tglMulai || !tglSelesaiRaw) errors.push(`Baris ${no}: tanggal kegiatan tidak valid`);
      else if (tglMulai > tglSelesaiRaw) errors.push(`Baris ${no}: tanggal mulai harus sebelum atau sama dengan tanggal selesai`);
      else if ((tglSelesaiRaw - tglMulai) / 86400000 > MAX_RENTANG_HARI) errors.push(`Baris ${no}: rentang tanggal maksimal 1 tahun`);
      if (!jam_mulai || !jam_selesai) errors.push(`Baris ${no}: jam harus berformat HH:MM`);
      else if (menit(jam_mulai) >= menit(jam_selesai)) errors.push(`Baris ${no}: jam mulai harus sebelum jam selesai`);

      if (tglMulai && tglSelesaiRaw && tglMulai <= tglSelesaiRaw && jam_mulai && jam_selesai) {
        const hariUnik = new Set();
        const batasIterasi = Math.min(7, Math.floor((tglSelesaiRaw - tglMulai) / 86400000) + 1);
        for (let offset = 0; offset < batasIterasi; offset += 1) {
          hariUnik.add(new Date(tglMulai.getTime() + offset * 86400000).getUTCDay());
        }
        for (const h of hariUnik) {
          rows.push({
            _baris: no,
            judul,
            hari: h,
            jam_mulai,
            jam_selesai,
            tanggal_mulai: tglMulai,
            tanggal_selesai: tglSelesaiRaw,
          });
        }
      }
    });

    if (!errors.length) {
      for (let i = 0; i < rows.length; i += 1) {
        for (let j = i + 1; j < rows.length; j += 1) {
          const a = rows[i];
          const b = rows[j];
          if (a._baris === b._baris) continue;
          if (
            a.hari === b.hari &&
            a.tanggal_mulai <= b.tanggal_selesai &&
            a.tanggal_selesai >= b.tanggal_mulai &&
            menit(a.jam_mulai) < menit(b.jam_selesai) &&
            menit(b.jam_mulai) < menit(a.jam_selesai)
          ) {
            errors.push(`Baris ${a._baris} ("${a.judul}") dan baris ${b._baris} ("${b.judul}") bertabrakan pada hari ${NAMA_HARI[a.hari]}`);
            break;
          }
        }
        if (errors.length) break;
      }
    }

    const bersih = rows.map(({ _baris, ...r }) => r);
    return { rows: errors.length ? [] : bersih, errors };
  }

  const judul = String(body.judul ?? '').trim();
  if (judul.length < 2 || judul.length > 100) errors.push('Nama kegiatan harus 2–100 karakter');

  const jam_mulai = parseJam(body.jam_mulai);
  const jam_selesai = parseJam(body.jam_selesai);
  if (!jam_mulai || !jam_selesai) errors.push('Jam harus berformat HH:MM');
  else if (menit(jam_mulai) >= menit(jam_selesai)) errors.push('Jam mulai harus sebelum jam selesai');

  let tanggal_mulai;
  let tanggal_selesai;
  let hari = [];

  if (body.jenis === 'sekali') {
    const tgl = parseTanggal(body.tanggal);
    if (!tgl) errors.push('Tanggal kegiatan tidak valid');
    else {
      tanggal_mulai = tgl;
      tanggal_selesai = tgl;
      hari = [tgl.getUTCDay()];
    }
  } else if (body.jenis === 'rutin') {
    tanggal_mulai = parseTanggal(body.tanggal_mulai);
    tanggal_selesai = parseTanggal(body.tanggal_selesai);
    hari = Array.isArray(body.hari) ? [...new Set(body.hari.map(Number))] : [];
    if (!hari.length || hari.some((h) => !Number.isInteger(h) || h < 0 || h > 6)) errors.push('Pilih minimal satu hari');
    if (satuHari && hari.length > 1) errors.push('Saat mengubah, pilih satu hari saja');
    if (!tanggal_mulai || !tanggal_selesai) errors.push('Periode berlaku tidak valid');
    else if (tanggal_mulai > tanggal_selesai) errors.push('Tanggal mulai berlaku harus sebelum tanggal selesai');
    else if ((tanggal_selesai - tanggal_mulai) / 86400000 > MAX_RENTANG_HARI) errors.push('Periode berlaku maksimal 1 tahun');
  } else {
    errors.push('Jenis kegiatan harus "rutin" atau "sekali"');
  }

  const rows = errors.length
    ? []
    : hari.map((h) => ({ judul, hari: h, jam_mulai, jam_selesai, tanggal_mulai, tanggal_selesai }));
  return { rows, errors };
};

/**
 * Cek tumpang tindih dengan kegiatan pribadi dosen lainnya:
 * - Persis duplikat (judul, hari, tanggal, jam sama) ditolak agar tidak terjadi double-input.
 * - Tumpang tindih dengan kegiatan pribadi lain TETAP diizinkan (bisa ditimpa) dengan mengembalikan peringatan.
 */
const cekKegiatanPribadi = async (id_pengajar, rows, { excludeId = null } = {}) => {
  if (!rows.length) return { duplikat: null, peringatan: [] };
  const mulai = new Date(Math.min(...rows.map((r) => r.tanggal_mulai.getTime())));
  const selesai = new Date(Math.max(...rows.map((r) => r.tanggal_selesai.getTime())));
  const existing = await prisma.kegiatan_dosen.findMany({
    where: {
      id_pengajar,
      ...(excludeId ? { id_kegiatan: { not: excludeId } } : {}),
      tanggal_mulai: { lte: selesai },
      tanggal_selesai: { gte: mulai },
    },
  });
  const peringatanSet = new Set();
  for (const r of rows) {
    const duplikat = existing.find(
      (e) =>
        e.hari === r.hari &&
        e.judul.toLowerCase() === r.judul.toLowerCase() &&
        e.tanggal_mulai.getTime() === r.tanggal_mulai.getTime() &&
        e.tanggal_selesai.getTime() === r.tanggal_selesai.getTime() &&
        menit(e.jam_mulai) === menit(r.jam_mulai) &&
        menit(e.jam_selesai) === menit(r.jam_selesai)
    );
    if (duplikat) {
      return {
        duplikat: `Kegiatan "${duplikat.judul}" pada ${NAMA_HARI[duplikat.hari]} sudah tercatat sebelumnya`,
        peringatan: [],
      };
    }
    for (const e of existing) {
      if (
        e.hari === r.hari &&
        e.tanggal_mulai <= r.tanggal_selesai &&
        e.tanggal_selesai >= r.tanggal_mulai &&
        menit(e.jam_mulai) < menit(r.jam_selesai) &&
        menit(r.jam_mulai) < menit(e.jam_selesai)
      ) {
        peringatanSet.add(
          `"${r.judul}" bertumpuk dengan kegiatan Anda "${e.judul}" (${NAMA_HARI[e.hari]} ${fmtJam(e.jam_mulai)}–${fmtJam(e.jam_selesai)})`
        );
      }
    }
  }
  return { duplikat: null, peringatan: [...peringatanSet] };
};

/** Pertemuan UPT milik dosen yang bertumpuk dengan kegiatan baru (sebagai peringatan, bukan penolakan). */
const cariPertemuanTerdampak = async (id_pengajar, rows) => {
  if (!rows.length) return [];
  const mulai = new Date(Math.min(...rows.map((r) => r.tanggal_mulai.getTime())));
  const selesai = new Date(Math.max(...rows.map((r) => r.tanggal_selesai.getTime())));
  const pertemuan = await prisma.pertemuan_kelas.findMany({
    where: {
      id_pengajar,
      tanggal: { gte: mulai, lte: selesai },
      kelas_pelatihan: { status: { notIn: ['dibatalkan', 'selesai'] } },
    },
    include: { kelas_pelatihan: { select: { nama_kelas: true } } },
    orderBy: { tanggal: 'asc' },
  });
  return pertemuan
    .filter((p) =>
      rows.some(
        (r) =>
          r.hari === p.tanggal.getUTCDay() &&
          r.tanggal_mulai <= p.tanggal &&
          r.tanggal_selesai >= p.tanggal &&
          menit(r.jam_mulai) < menit(p.jam_selesai) &&
          menit(p.jam_mulai) < menit(r.jam_selesai)
      )
    )
    .map((p) => `${p.kelas_pelatihan.nama_kelas} pertemuan ${p.pertemuan_ke}, ${fmtTanggal(p.tanggal)} ${fmtJam(p.jam_mulai)}–${fmtJam(p.jam_selesai)}`);
};

/** Kirim notifikasi lonceng ke Admin UPT saat kegiatan baru/ubah dosen bertabrakan dengan jadwal kelas UPT. */
const kirimNotifikasiBentrokAdmin = async (idPengajar, terdampak) => {
  if (!terdampak.length) return;
  const [dosen, admins] = await Promise.all([
    prisma.pengguna.findUnique({ where: { id_pengguna: idPengajar }, select: { nama_lengkap: true } }),
    prisma.pengguna.findMany({
      where: {
        status_aktif: true,
        OR: [
          { role: { nama_role: { in: ADMIN_ROLES } } },
          { role_ekstra: { nama_role: { in: ADMIN_ROLES } } },
        ],
      },
      select: { id_pengguna: true },
    }),
  ]);
  if (!admins.length) return;
  const namaDosen = dosen?.nama_lengkap || 'Dosen';
  const ringkas = terdampak.length > 1
    ? `${terdampak[0]} (+${terdampak.length - 1} pertemuan lainnya)`
    : terdampak[0];
  const pesan = `${namaDosen} mencatat jadwal berhalangan yang bertabrakan dengan ${ringkas}. Mohon tinjau di Jadwal Kelas (ganti pengajar atau jadwalkan ulang).`.slice(0, 255);
  await prisma.notifikasi.createMany({
    data: admins.map((a) => ({
      id_pengguna: a.id_pengguna,
      jenis: 'bentrok_jadwal_dosen',
      judul: 'Bentrok jadwal mengajar dosen',
      pesan,
    })),
  });
};

const daftarMilik = async (id_pengajar) => {
  const [list, pertemuanAktif] = await Promise.all([
    prisma.kegiatan_dosen.findMany({
      where: { id_pengajar },
      orderBy: [{ tanggal_selesai: 'desc' }, { hari: 'asc' }, { jam_mulai: 'asc' }],
    }),
    prisma.pertemuan_kelas.findMany({
      where: {
        id_pengajar,
        kelas_pelatihan: { status: { notIn: ['dibatalkan', 'selesai'] } },
      },
      include: { kelas_pelatihan: { select: { nama_kelas: true } } },
      orderBy: { tanggal: 'asc' },
    }),
  ]);

  return list.map((g) => {
    const bentrok = pertemuanAktif
      .filter(
        (p) =>
          g.hari === p.tanggal.getUTCDay() &&
          g.tanggal_mulai <= p.tanggal &&
          g.tanggal_selesai >= p.tanggal &&
          menit(g.jam_mulai) < menit(p.jam_selesai) &&
          menit(p.jam_mulai) < menit(g.jam_selesai)
      )
      .map(
        (p) =>
          `${p.kelas_pelatihan.nama_kelas} pertemuan ${p.pertemuan_ke}, ${fmtTanggal(p.tanggal)} ${fmtJam(p.jam_mulai)}–${fmtJam(p.jam_selesai)}`
      );
    return toResponse(g, bentrok);
  });
};

// GET /api/kegiatan-dosen (dosen) - kegiatan milik sendiri
export const getKegiatanSaya = async (req, res) => {
  try {
    const data = await daftarMilik(req.user.id);
    res.json({ data });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil jadwal kegiatan', error: error.message });
  }
};

// POST /api/kegiatan-dosen (dosen)
export const tambahKegiatan = async (req, res) => {
  try {
    const { rows, errors } = parseInput(req.body);
    if (errors.length) return res.status(400).json({ message: errors[0], errors });

    const { duplikat, peringatan } = await cekKegiatanPribadi(req.user.id, rows);
    if (duplikat) return res.status(409).json({ message: duplikat });

    await prisma.kegiatan_dosen.createMany({ data: rows.map((r) => ({ ...r, id_pengajar: req.user.id })) });
    await catatAudit(prisma, req, {
      aksi: 'tambah_kegiatan_dosen',
      entitas: 'kegiatan_dosen',
      idEntitas: null,
      detail: { judul: rows[0].judul, jumlah: rows.length, hari: rows.map((r) => r.hari) },
    });
    const [data, terdampak] = await Promise.all([daftarMilik(req.user.id), cariPertemuanTerdampak(req.user.id, rows)]);
    if (terdampak.length) await kirimNotifikasiBentrokAdmin(req.user.id, terdampak);
    res.status(201).json({
      message: terdampak.length
        ? 'Kegiatan disimpan sebagai draf (menunggu penyesuaian jadwal oleh admin UPT)'
        : rows.length > 1
          ? `${rows.length} kegiatan ditambahkan`
          : 'Kegiatan ditambahkan',
      data,
      pertemuan_terdampak: terdampak,
      peringatan_pribadi: peringatan,
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal menambah kegiatan', error: error.message });
  }
};

// PUT /api/kegiatan-dosen/:id (dosen) - ubah satu kegiatan milik sendiri
export const ubahKegiatan = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const ada = id && (await prisma.kegiatan_dosen.findFirst({ where: { id_kegiatan: id, id_pengajar: req.user.id } }));
    if (!ada) return res.status(404).json({ message: 'Kegiatan tidak ditemukan' });

    const { rows, errors } = parseInput(req.body, { satuHari: true });
    if (errors.length) return res.status(400).json({ message: errors[0], errors });

    const { duplikat, peringatan } = await cekKegiatanPribadi(req.user.id, rows, { excludeId: id });
    if (duplikat) return res.status(409).json({ message: duplikat });

    await prisma.kegiatan_dosen.update({ where: { id_kegiatan: id }, data: rows[0] });
    await catatAudit(prisma, req, {
      aksi: 'ubah_kegiatan_dosen',
      entitas: 'kegiatan_dosen',
      idEntitas: id,
      detail: { judul: rows[0].judul, hari: rows[0].hari },
    });
    const [data, terdampak] = await Promise.all([daftarMilik(req.user.id), cariPertemuanTerdampak(req.user.id, rows)]);
    if (terdampak.length) await kirimNotifikasiBentrokAdmin(req.user.id, terdampak);
    res.json({
      message: terdampak.length
        ? 'Kegiatan diperbarui sebagai draf (menunggu penyesuaian jadwal oleh admin UPT)'
        : 'Kegiatan diperbarui',
      data,
      pertemuan_terdampak: terdampak,
      peringatan_pribadi: peringatan,
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui kegiatan', error: error.message });
  }
};

// DELETE /api/kegiatan-dosen/:id (dosen)
export const hapusKegiatan = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    const ada = id && (await prisma.kegiatan_dosen.findFirst({ where: { id_kegiatan: id, id_pengajar: req.user.id } }));
    if (!ada) return res.status(404).json({ message: 'Kegiatan tidak ditemukan' });

    await prisma.kegiatan_dosen.delete({ where: { id_kegiatan: id } });
    await catatAudit(prisma, req, {
      aksi: 'hapus_kegiatan_dosen',
      entitas: 'kegiatan_dosen',
      idEntitas: id,
      detail: { judul: ada.judul, hari: ada.hari },
    });
    const data = await daftarMilik(req.user.id);
    res.json({ message: 'Kegiatan dihapus', data });
  } catch (error) {
    res.status(500).json({ message: 'Gagal menghapus kegiatan', error: error.message });
  }
};
