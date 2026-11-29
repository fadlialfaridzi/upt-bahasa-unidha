import { jenis_pelatihan, tipe_kelas, status_kelas } from '@prisma/client';
import prisma from '../lib/prisma.js';
import { catatAudit } from '../utils/audit.js';
import { aturanTipe } from '../config/pelatihan.js';
import { sinkronStatusKelas } from '../services/pelatihan.service.js';

const JENIS = Object.values(jenis_pelatihan);
const TIPE = Object.values(tipe_kelas);
const STATUS = Object.values(status_kelas);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Hitung peserta aktif (pendaftaran yang tidak dibatalkan), rincian status, pertemuan, dan daftar pengajar.
const withCounts = {
  _count: {
    select: {
      pendaftaran_pelatihan: { where: { status: { not: 'dibatalkan' } } },
      pertemuan_kelas: true,
    },
  },
  pendaftaran_pelatihan: {
    where: { status: { not: 'dibatalkan' } },
    select: { status: true },
  },
  pertemuan_kelas: {
    select: { pengajar: { select: { nama_lengkap: true } } },
  },
};

const toResponse = ({ _count, pendaftaran_pelatihan = [], pertemuan_kelas = [], ...kelas }) => {
  const peserta_terverifikasi = pendaftaran_pelatihan.filter((p) => p.status === 'terverifikasi').length;
  const peserta_menunggu = pendaftaran_pelatihan.filter((p) => p.status === 'menunggu_pembayaran').length;
  const pengajar = [...new Set(pertemuan_kelas.map((p) => p.pengajar?.nama_lengkap).filter(Boolean))];
  return {
    ...kelas,
    jumlah_peserta: _count.pendaftaran_pelatihan,
    peserta_terverifikasi,
    peserta_menunggu,
    pertemuan_terjadwal: _count.pertemuan_kelas,
    pengajar,
  };
};

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const parseDate = (value, label, errors) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) {
    errors.push(`${label} harus berformat tanggal YYYY-MM-DD`);
    return undefined;
  }
  return new Date(`${value}T00:00:00.000Z`);
};

const parseInteger = (value, label, min, max, errors) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (value === '' || value === null || !Number.isInteger(n) || n < min || n > max) {
    errors.push(`${label} harus bilangan bulat ${min}–${max}`);
    return undefined;
  }
  return n;
};

/**
 * Validasi input kelas. Mode `partial` dipakai saat update (field yang tidak dikirim dibiarkan).
 * Mengembalikan { data, errors }.
 */
const parseKelasInput = (body, { partial = false } = {}) => {
  const errors = [];
  const data = {};
  const required = (field, label) => {
    if (!partial && (body[field] === undefined || body[field] === null || body[field] === '')) {
      errors.push(`${label} wajib diisi`);
      return false;
    }
    return body[field] !== undefined;
  };

  if (required('nama_kelas', 'Nama kelas')) {
    const nama = String(body.nama_kelas ?? '').trim();
    if (nama.length < 3 || nama.length > 100) errors.push('Nama kelas harus 3–100 karakter');
    else data.nama_kelas = nama;
  }

  if (required('jenis_pelatihan', 'Jenis pelatihan')) {
    if (!JENIS.includes(body.jenis_pelatihan)) errors.push('Jenis pelatihan tidak valid');
    else data.jenis_pelatihan = body.jenis_pelatihan;
  }

  if (body.tipe_kelas !== undefined) {
    if (!TIPE.includes(body.tipe_kelas)) errors.push('Tipe kelas tidak valid');
    else data.tipe_kelas = body.tipe_kelas;
  }

  if (body.status !== undefined) {
    if (!STATUS.includes(body.status)) errors.push('Status kelas tidak valid');
    else data.status = body.status;
  }

  const kuota = parseInteger(body.kuota_maks, 'Kuota maksimal', 1, 500, errors);
  if (kuota !== undefined) data.kuota_maks = kuota;

  const pertemuan = parseInteger(body.jumlah_pertemuan, 'Jumlah pertemuan', 1, 100, errors);
  if (pertemuan !== undefined) data.jumlah_pertemuan = pertemuan;

  if (required('tarif', 'Tarif')) {
    const tarif = Number(body.tarif);
    if (body.tarif === '' || !Number.isFinite(tarif) || tarif < 0 || tarif > 1e10) {
      errors.push('Tarif harus angka 0 atau lebih');
    } else {
      data.tarif = tarif;
    }
  }

  for (const [field, label] of [['tanggal_mulai', 'Tanggal mulai']]) {
    const value = parseDate(body[field], label, errors);
    if (value !== undefined) data[field] = value;
  }

  return { data, errors };
};

/**
 * Kelas reguler selalu 20 pertemuan (lihat config/pelatihan.js); intensif bebas.
 * Mengisi/menimpa data.jumlah_pertemuan bila tipe efektifnya reguler.
 */
const terapkanAturanTipe = (data, tipe, jumlahLama) => {
  const { jumlahPertemuan } = aturanTipe(tipe);
  if (jumlahPertemuan && (data.jumlah_pertemuan !== undefined || data.tipe_kelas !== undefined || jumlahLama !== jumlahPertemuan)) {
    data.jumlah_pertemuan = jumlahPertemuan;
  }
};

// GET /api/kelas?status=dibuka&jenis=ielts
export const getAllKelas = async (req, res) => {
  try {
    await sinkronStatusKelas(prisma);
    const { status, jenis } = req.query;
    const where = {};
    if (status) {
      const list = String(status).split(',').filter((s) => STATUS.includes(s));
      if (list.length) where.status = { in: list };
    }
    if (jenis && JENIS.includes(jenis)) where.jenis_pelatihan = jenis;

    const kelas = await prisma.kelas_pelatihan.findMany({
      where,
      include: withCounts,
      // Urutan enum status: dibuka, berjalan, selesai, dibatalkan
      orderBy: [{ status: 'asc' }, { tanggal_mulai: 'desc' }, { id_kelas: 'desc' }],
    });
    res.json({ data: kelas.map(toResponse) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data kelas', error: error.message });
  }
};

// GET /api/kelas/:id
export const getKelasById = async (req, res) => {
  try {
    await sinkronStatusKelas(prisma);
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID kelas tidak valid' });

    const kelas = await prisma.kelas_pelatihan.findUnique({ where: { id_kelas: id }, include: withCounts });
    if (!kelas) return res.status(404).json({ message: 'Kelas tidak ditemukan' });
    res.json({ data: toResponse(kelas) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data kelas', error: error.message });
  }
};

// POST /api/kelas (admin)
export const createKelas = async (req, res) => {
  try {
    const { data, errors } = parseKelasInput(req.body);
    terapkanAturanTipe(data, data.tipe_kelas ?? 'kelas');
    if (errors.length) return res.status(400).json({ message: errors[0], errors });

    // Cek duplikasi nama pada kelas aktif (dibuka / berjalan)
    const duplikat = await prisma.kelas_pelatihan.findFirst({
      where: {
        nama_kelas: { equals: data.nama_kelas, mode: 'insensitive' },
        status: { in: ['dibuka', 'berjalan'] },
      },
      select: { id_kelas: true },
    });
    if (duplikat) {
      return res.status(409).json({ message: `Kelas aktif dengan nama "${data.nama_kelas}" sudah ada` });
    }

    const kelas = await prisma.$transaction(async (tx) => {
      const created = await tx.kelas_pelatihan.create({ data, include: withCounts });
      await catatAudit(tx, req, {
        aksi: 'tambah',
        entitas: 'kelas_pelatihan',
        idEntitas: created.id_kelas,
        detail: { nama_kelas: created.nama_kelas },
      });
      return created;
    });

    res.status(201).json({ message: 'Kelas berhasil dibuat', data: toResponse(kelas) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal membuat kelas', error: error.message });
  }
};

// PUT /api/kelas/:id (admin) - update sebagian field
export const updateKelas = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID kelas tidak valid' });

    const existing = await prisma.kelas_pelatihan.findUnique({ where: { id_kelas: id }, include: withCounts });
    if (!existing) return res.status(404).json({ message: 'Kelas tidak ditemukan' });

    const { data, errors } = parseKelasInput(req.body, { partial: true });
    if (!errors.length && Object.keys(data).length === 0) errors.push('Tidak ada data yang diubah');
    terapkanAturanTipe(data, data.tipe_kelas ?? existing.tipe_kelas, existing.jumlah_pertemuan);

    const pesertaAktif = existing._count.pendaftaran_pelatihan;
    if (data.kuota_maks !== undefined && data.kuota_maks < pesertaAktif) {
      errors.push(`Kuota tidak boleh kurang dari jumlah peserta terdaftar (${pesertaAktif})`);
    }
    if (data.jumlah_pertemuan !== undefined && data.jumlah_pertemuan < existing._count.pertemuan_kelas) {
      errors.push(`Jumlah pertemuan tidak boleh kurang dari pertemuan yang sudah dijadwalkan (${existing._count.pertemuan_kelas})`);
    }
    if (data.status === 'selesai' && existing._count.pertemuan_kelas === 0) {
      errors.push('Kelas belum memiliki jadwal pertemuan, tidak dapat ditandai selesai');
    }
    if (data.status === 'dibatalkan' && pesertaAktif > 0) {
      const terverif = existing.pendaftaran_pelatihan.filter((p) => p.status === 'terverifikasi').length;
      const menunggu = existing.pendaftaran_pelatihan.filter((p) => p.status === 'menunggu_pembayaran').length;
      return res.status(409).json({
        message: `Kelas tidak dapat dibatalkan karena masih memiliki ${pesertaAktif} pendaftar aktif (${terverif} terverifikasi, ${menunggu} menunggu pembayaran). Ubah status ke "Pendaftaran ditutup" dahulu, lalu relokasi peserta ke kelas setara.`,
      });
    }
    if (errors.length) return res.status(400).json({ message: errors[0], errors });

    // Cek duplikasi nama pada kelas aktif lain (dibuka / berjalan)
    const statusEfektif = data.status ?? existing.status;
    const namaEfektif = data.nama_kelas ?? existing.nama_kelas;
    if (['dibuka', 'berjalan'].includes(statusEfektif)) {
      const duplikat = await prisma.kelas_pelatihan.findFirst({
        where: {
          id_kelas: { not: id },
          nama_kelas: { equals: namaEfektif, mode: 'insensitive' },
          status: { in: ['dibuka', 'berjalan'] },
        },
        select: { id_kelas: true },
      });
      if (duplikat) {
        return res.status(409).json({ message: `Kelas aktif dengan nama "${namaEfektif}" sudah ada` });
      }
    }

    const baruDibatalkan = data.status === 'dibatalkan' && existing.status !== 'dibatalkan';

    const kelas = await prisma.$transaction(async (tx) => {
      const updated = await tx.kelas_pelatihan.update({ where: { id_kelas: id }, data, include: withCounts });

      // Kirim notifikasi ke peserta aktif & pengajar bila kelas dibatalkan
      if (baruDibatalkan) {
        const [pendaftar, pertemuan] = await Promise.all([
          tx.pendaftaran_pelatihan.findMany({
            where: { id_kelas: id, status: { not: 'dibatalkan' } },
            select: { id_pengguna: true },
          }),
          tx.pertemuan_kelas.findMany({
            where: { id_kelas: id },
            select: { id_pengajar: true },
            distinct: ['id_pengajar'],
          }),
        ]);
        const penerima = [...new Set([...pendaftar.map((p) => p.id_pengguna), ...pertemuan.map((p) => p.id_pengajar)])];
        if (penerima.length > 0) {
          await tx.notifikasi.createMany({
            data: penerima.map((id_pengguna) => ({
              id_pengguna,
              jenis: `kelas:${id}:dibatalkan`,
              judul: `Kelas Dibatalkan · ${updated.nama_kelas}`.slice(0, 100),
              pesan: `Kelas pelatihan ${updated.nama_kelas} telah dibatalkan oleh Admin UPT Bahasa.`.slice(0, 255),
            })),
          });
        }
      }

      await catatAudit(tx, req, {
        aksi: data.status && data.status !== existing.status ? 'ubah_status' : 'ubah',
        entitas: 'kelas_pelatihan',
        idEntitas: id,
        detail: { field: Object.keys(data), status_lama: existing.status, status_baru: updated.status },
      });
      return updated;
    });

    res.json({ message: 'Kelas berhasil diperbarui', data: toResponse(kelas) });
  } catch (error) {
    res.status(500).json({ message: 'Gagal memperbarui kelas', error: error.message });
  }
};

// DELETE /api/kelas/:id (admin) - hanya untuk kelas yang belum dipakai
export const deleteKelas = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID kelas tidak valid' });

    const kelas = await prisma.kelas_pelatihan.findUnique({
      where: { id_kelas: id },
      include: { _count: { select: { pendaftaran_pelatihan: true, pertemuan_kelas: true, materi: true } } },
    });
    if (!kelas) return res.status(404).json({ message: 'Kelas tidak ditemukan' });

    const { pendaftaran_pelatihan, pertemuan_kelas, materi } = kelas._count;
    if (pendaftaran_pelatihan || pertemuan_kelas || materi) {
      return res.status(409).json({
        message: 'Kelas sudah memiliki pendaftar, jadwal, atau materi. Ubah statusnya menjadi "Dibatalkan" sebagai gantinya.',
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.kelas_pelatihan.delete({ where: { id_kelas: id } });
      await catatAudit(tx, req, {
        aksi: 'hapus',
        entitas: 'kelas_pelatihan',
        idEntitas: id,
        detail: { nama_kelas: kelas.nama_kelas },
      });
    });

    res.json({ message: 'Kelas berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ message: 'Gagal menghapus kelas', error: error.message });
  }
};

// GET /api/kelas/:id/peserta (admin) - daftar pendaftar aktif & kandidat kelas tujuan setara untuk relokasi
export const getPesertaKelas = async (req, res) => {
  try {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID kelas tidak valid' });

    await sinkronStatusKelas(prisma);
    const kelas = await prisma.kelas_pelatihan.findUnique({
      where: { id_kelas: id },
      select: {
        id_kelas: true,
        nama_kelas: true,
        jenis_pelatihan: true,
        tipe_kelas: true,
        tarif: true,
        kuota_maks: true,
        status: true,
      },
    });
    if (!kelas) return res.status(404).json({ message: 'Kelas tidak ditemukan' });

    const [pesertaList, kandidatTujuan] = await Promise.all([
      prisma.pendaftaran_pelatihan.findMany({
        where: { id_kelas: id, status: { not: 'dibatalkan' } },
        select: {
          id_pendaftaran: true,
          id_pengguna: true,
          status: true,
          tanggal_daftar: true,
          pengguna: { select: { nama_lengkap: true, nim: true, program_studi: true, email: true } },
          tagihan: { select: { kode_tagihan: true, status: true, total_tagihan: true } },
          _count: { select: { presensi: true } },
        },
        orderBy: [{ status: 'asc' }, { pengguna: { nama_lengkap: 'asc' } }],
      }),
      prisma.kelas_pelatihan.findMany({
        where: {
          id_kelas: { not: id },
          jenis_pelatihan: kelas.jenis_pelatihan,
          tarif: kelas.tarif,
          status: { notIn: ['berjalan', 'selesai', 'dibatalkan'] },
        },
        include: {
          _count: {
            select: { pendaftaran_pelatihan: { where: { status: { not: 'dibatalkan' } } } },
          },
        },
        orderBy: [{ status: 'asc' }, { tanggal_mulai: 'asc' }, { nama_kelas: 'asc' }],
      }),
    ]);

    const peserta = pesertaList.map((p) => ({
      id_pendaftaran: p.id_pendaftaran,
      id_pengguna: p.id_pengguna,
      nama_lengkap: p.pengguna.nama_lengkap,
      nim: p.pengguna.nim,
      program_studi: p.pengguna.program_studi,
      email: p.pengguna.email,
      status: p.status,
      tanggal_daftar: p.tanggal_daftar,
      tagihan: p.tagihan
        ? {
            kode_tagihan: p.tagihan.kode_tagihan,
            status: p.tagihan.status,
            total_tagihan: Number(p.tagihan.total_tagihan),
          }
        : null,
      jumlah_presensi: p._count.presensi,
    }));

    const kelas_tujuan = kandidatTujuan
      .map((k) => {
        const terisi = k._count.pendaftaran_pelatihan;
        const sisa_kuota = Math.max(0, k.kuota_maks - terisi);
        return {
          id_kelas: k.id_kelas,
          nama_kelas: k.nama_kelas,
          jenis_pelatihan: k.jenis_pelatihan,
          tipe_kelas: k.tipe_kelas,
          tarif: Number(k.tarif),
          status: k.status,
          tanggal_mulai: k.tanggal_mulai,
          kuota_maks: k.kuota_maks,
          jumlah_peserta: terisi,
          sisa_kuota,
        };
      })
      .filter((k) => k.sisa_kuota > 0);

    res.json({
      data: {
        kelas: { ...kelas, tarif: Number(kelas.tarif) },
        peserta,
        kelas_tujuan,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal mengambil data peserta kelas', error: error.message });
  }
};

// POST /api/kelas/:id/relokasi (admin) - pindahkan peserta ke kelas lain yang setara (jenis & tarif sama)
// Body: { id_kelas_tujuan: number, id_pendaftaran: number[] }
export const relokasiPeserta = async (req, res) => {
  try {
    const idAsal = parseId(req.params.id);
    const idTujuan = parseId(req.body?.id_kelas_tujuan);
    if (!idAsal || !idTujuan) {
      return res.status(400).json({ message: 'ID kelas asal dan kelas tujuan harus valid' });
    }
    if (idAsal === idTujuan) {
      return res.status(400).json({ message: 'Kelas tujuan harus berbeda dari kelas asal' });
    }

    const ids = Array.isArray(req.body?.id_pendaftaran)
      ? [...new Set(req.body.id_pendaftaran.map(Number))].filter((n) => Number.isInteger(n) && n > 0)
      : [];
    if (!ids.length) {
      return res.status(400).json({ message: 'Pilih minimal satu peserta yang akan direlokasi' });
    }

    const [kelasAsal, kelasTujuan, targetPendaftar, terdaftarDiTujuan] = await Promise.all([
      prisma.kelas_pelatihan.findUnique({ where: { id_kelas: idAsal } }),
      prisma.kelas_pelatihan.findUnique({
        where: { id_kelas: idTujuan },
        include: {
          _count: { select: { pendaftaran_pelatihan: { where: { status: { not: 'dibatalkan' } } } } },
        },
      }),
      prisma.pendaftaran_pelatihan.findMany({
        where: { id_pendaftaran: { in: ids }, id_kelas: idAsal, status: { not: 'dibatalkan' } },
        include: {
          pengguna: { select: { nama_lengkap: true } },
          _count: { select: { presensi: true } },
        },
      }),
      prisma.pendaftaran_pelatihan.findMany({
        where: { id_kelas: idTujuan, status: { not: 'dibatalkan' } },
        select: { id_pengguna: true },
      }),
    ]);

    if (!kelasAsal) return res.status(404).json({ message: 'Kelas asal tidak ditemukan' });
    if (!kelasTujuan) return res.status(404).json({ message: 'Kelas tujuan tidak ditemukan' });

    if (['berjalan', 'selesai', 'dibatalkan'].includes(kelasAsal.status)) {
      return res.status(400).json({ message: `Kelas berstatus "${kelasAsal.status}" tidak dapat direlokasi` });
    }
    if (['berjalan', 'selesai', 'dibatalkan'].includes(kelasTujuan.status)) {
      return res.status(400).json({ message: `Tidak dapat merelokasi ke kelas berstatus "${kelasTujuan.status}"` });
    }
    if (kelasTujuan.jenis_pelatihan !== kelasAsal.jenis_pelatihan) {
      return res.status(400).json({ message: 'Relokasi hanya diizinkan ke kelas dengan jenis pelatihan yang sama' });
    }
    if (Number(kelasTujuan.tarif) !== Number(kelasAsal.tarif)) {
      return res.status(400).json({
        message: 'Relokasi hanya diizinkan ke kelas dengan tarif yang sama agar tagihan dan cicilan peserta tetap valid',
      });
    }
    if (targetPendaftar.length !== ids.length) {
      return res.status(404).json({ message: 'Sebagian peserta tidak ditemukan atau sudah dipindahkan. Muat ulang halaman.' });
    }

    const sudahPresensi = targetPendaftar.filter((p) => p._count.presensi > 0);
    if (sudahPresensi.length > 0) {
      return res.status(409).json({
        message: `${sudahPresensi.map((p) => p.pengguna.nama_lengkap).join(', ')} sudah memiliki catatan presensi di kelas asal dan tidak dapat direlokasi otomatis`,
      });
    }

    const setTujuan = new Set(terdaftarDiTujuan.map((p) => p.id_pengguna));
    const duplikat = targetPendaftar.filter((p) => setTujuan.has(p.id_pengguna));
    if (duplikat.length > 0) {
      return res.status(409).json({
        message: `${duplikat.map((p) => p.pengguna.nama_lengkap).join(', ')} sudah terdaftar di kelas ${kelasTujuan.nama_kelas}`,
      });
    }

    const sisaKuota = kelasTujuan.kuota_maks - kelasTujuan._count.pendaftaran_pelatihan;
    if (targetPendaftar.length > sisaKuota) {
      return res.status(409).json({
        message: `Sisa kuota kelas ${kelasTujuan.nama_kelas} tidak mencukupi (tersisa ${Math.max(0, sisaKuota)}, dipilih ${targetPendaftar.length})`,
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.pendaftaran_pelatihan.updateMany({
        where: { id_pendaftaran: { in: ids }, id_kelas: idAsal },
        data: { id_kelas: idTujuan },
      });

      await tx.notifikasi.createMany({
        data: targetPendaftar.map((p) => ({
          id_pengguna: p.id_pengguna,
          jenis: `kelas:${idTujuan}:relokasi`,
          judul: `Relokasi Kelas · ${kelasTujuan.nama_kelas}`.slice(0, 100),
          pesan: `Pendaftaran Anda dari kelas ${kelasAsal.nama_kelas} telah dipindahkan ke kelas ${kelasTujuan.nama_kelas} dengan tarif dan status pembayaran yang sama.`.slice(0, 255),
        })),
      });

      await catatAudit(tx, req, {
        aksi: 'relokasi_peserta',
        entitas: 'kelas_pelatihan',
        idEntitas: idAsal,
        detail: {
          dari_kelas: kelasAsal.nama_kelas,
          ke_kelas: kelasTujuan.nama_kelas,
          id_kelas_tujuan: idTujuan,
          jumlah_peserta: targetPendaftar.length,
        },
      });
    });

    res.json({
      message: `${targetPendaftar.length} peserta berhasil direlokasi ke kelas ${kelasTujuan.nama_kelas}`,
    });
  } catch (error) {
    res.status(500).json({ message: 'Gagal merelokasi peserta', error: error.message });
  }
};
