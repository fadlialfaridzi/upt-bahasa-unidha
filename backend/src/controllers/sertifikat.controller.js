// Controller sertifikat: validasi publik (Issue #41) & cetak/PDF sertifikat peserta (Issue #37).
import {
  STATUS_VALIDASI,
  getDaftarSertifikatPeserta,
  getDataPdfSertifikatToeflPeserta,
  getDetailSertifikatPeserta,
  normalisasiInputValidasi,
  validasiSertifikatPublik,
} from '../services/sertifikat.service.js';
import {
  buatNamaFilePdfSertifikat,
  generatePdfSertifikatToefl,
} from '../services/sertifikat-pdf.service.js';

const MIN_INPUT_LEN = 3;
const MAX_RAW_LEN = 512;

const parseId = (raw) => {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

/**
 * Validasi sertifikat publik melalui nomor sertifikat atau kode verifikasi QR.
 * Mendukung:
 *   - GET  /api/sertifikat/validasi?kode=... (atau ?no_sertifikat=... / ?kode_verifikasi=... / ?q=...)
 *   - GET  /api/sertifikat/validasi/:kode
 *   - POST /api/sertifikat/validasi  body: { kode } | { no_sertifikat } | { kode_verifikasi }
 */
export const validasiSertifikat = async (req, res) => {
  try {
    const rawNoSertifikat = req.body?.no_sertifikat ?? req.query?.no_sertifikat;
    const rawKodeVerifikasi = req.body?.kode_verifikasi ?? req.query?.kode_verifikasi;
    const rawKode = req.params?.kode ?? req.body?.kode ?? req.query?.kode ?? req.query?.q;

    const kandidat = [rawKodeVerifikasi, rawNoSertifikat, rawKode].find(
      (val) => val !== undefined && val !== null && val !== '',
    );

    if (kandidat === undefined) {
      return res.status(400).json({
        valid: false,
        status: 'input_tidak_valid',
        message: 'Nomor sertifikat atau kode verifikasi wajib diisi',
        data: null,
      });
    }

    if (typeof kandidat !== 'string') {
      return res.status(400).json({
        valid: false,
        status: 'input_tidak_valid',
        message: 'Format nomor sertifikat atau kode verifikasi tidak valid',
        data: null,
      });
    }

    if (kandidat.length > MAX_RAW_LEN) {
      return res.status(400).json({
        valid: false,
        status: 'input_tidak_valid',
        message: 'Nomor sertifikat atau kode verifikasi terlalu panjang',
        data: null,
      });
    }

    const bersih = normalisasiInputValidasi(kandidat);
    if (!bersih) {
      return res.status(400).json({
        valid: false,
        status: 'input_tidak_valid',
        message: 'Nomor sertifikat atau kode verifikasi wajib diisi',
        data: null,
      });
    }

    if (bersih.length < MIN_INPUT_LEN) {
      return res.status(400).json({
        valid: false,
        status: 'input_tidak_valid',
        message: `Nomor sertifikat atau kode verifikasi minimal ${MIN_INPUT_LEN} karakter`,
        data: null,
      });
    }

    const hasil = await validasiSertifikatPublik({
      no_sertifikat: typeof rawNoSertifikat === 'string' ? rawNoSertifikat : undefined,
      kode_verifikasi: typeof rawKodeVerifikasi === 'string' ? rawKodeVerifikasi : undefined,
      kode: typeof rawKode === 'string' ? rawKode : undefined,
    });

    const httpStatus = hasil.status === STATUS_VALIDASI.TIDAK_DITEMUKAN ? 404 : 200;
    return res.status(httpStatus).json(hasil);
  } catch (error) {
    console.error('[validasiSertifikat] Internal Error:', error);
    return res.status(500).json({
      valid: false,
      status: 'error',
      message: 'Terjadi kesalahan saat memvalidasi sertifikat',
      data: null,
    });
  }
};

/**
 * GET /api/sertifikat/saya
 * Mengambil seluruh daftar sertifikat milik peserta yang sedang login.
 */
export const getSertifikatSaya = async (req, res) => {
  try {
    const idPengguna = parseId(req.user?.id);
    if (!idPengguna) {
      return res.status(401).json({ message: 'Identitas pengguna tidak valid' });
    }

    const data = await getDaftarSertifikatPeserta(idPengguna);
    return res.json({
      message: 'Daftar sertifikat peserta berhasil diambil',
      data,
    });
  } catch (error) {
    console.error('[getSertifikatSaya] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil daftar sertifikat Anda' });
  }
};

/**
 * GET /api/sertifikat/saya/:id
 * Mengambil detail satu sertifikat milik peserta untuk kebutuhan preview dan pencetakan.
 */
export const getDetailSertifikatSaya = async (req, res) => {
  try {
    const idPengguna = parseId(req.user?.id);
    if (!idPengguna) {
      return res.status(401).json({ message: 'Identitas pengguna tidak valid' });
    }

    const idSertifikat = parseId(req.params?.id);
    if (!idSertifikat) {
      return res.status(400).json({ message: 'ID sertifikat tidak valid' });
    }

    const hasil = await getDetailSertifikatPeserta(idSertifikat, idPengguna);
    if (!hasil.ok) {
      return res.status(hasil.statusCode).json({
        message: hasil.message,
        ...(hasil.meta || {}),
      });
    }

    return res.json({
      message: 'Detail sertifikat berhasil diambil',
      data: hasil.data,
    });
  } catch (error) {
    console.error('[getDetailSertifikatSaya] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal mengambil detail sertifikat' });
  }
};

/**
 * GET /api/sertifikat/saya/:id/pdf
 * Menghasilkan PDF sertifikat TOEFL resmi (reusing sertifikat-pdf.service.js dari Issue #123)
 * khusus untuk pemilik sertifikat (peserta terautentikasi).
 * Mendukung ?download=1 untuk Content-Disposition: attachment; default inline untuk preview.
 */
export const getPdfSertifikatSaya = async (req, res) => {
  try {
    const idPengguna = parseId(req.user?.id);
    if (!idPengguna) {
      return res.status(401).json({ message: 'Identitas pengguna tidak valid' });
    }

    const idSertifikat = parseId(req.params?.id);
    if (!idSertifikat) {
      return res.status(400).json({ message: 'ID sertifikat tidak valid' });
    }

    const hasil = await getDataPdfSertifikatToeflPeserta(idSertifikat, idPengguna);
    if (!hasil.ok) {
      return res.status(hasil.statusCode).json({
        message: hasil.message,
        ...(hasil.meta || {}),
      });
    }

    const pdfBuffer = await generatePdfSertifikatToefl(hasil.data, {
      frontendUrl: process.env.FRONTEND_URL,
    });

    const isDownload = req.query?.download === '1'
      || req.query?.download === 'true'
      || req.query?.disposition === 'attachment';
    const disposition = isDownload ? 'attachment' : 'inline';
    const namaFile = buatNamaFilePdfSertifikat(hasil.data.no_sertifikat, hasil.data.nama_peserta);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${namaFile}"`);
    res.setHeader('Content-Length', String(pdfBuffer.length));
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    console.error('[getPdfSertifikatSaya] Internal Error:', error);
    return res.status(500).json({ message: 'Gagal menghasilkan file PDF sertifikat Anda' });
  }
};
