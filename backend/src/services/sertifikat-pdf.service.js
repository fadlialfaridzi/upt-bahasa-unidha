// Layanan generator PDF sertifikat TOEFL UPT Bahasa UNIDHA (reusable untuk Issue #123 Admin & Issue #37 Peserta).
// Menggunakan elemen grafis asli dari template resmi UPT Bahasa UNIDHA (Opsi B):
//   - Header hijau-emas & logo resmi UNIDHA
//   - Aksen garis dekoratif kiri (hijau) & kanan (emas)
//   - Judul kaligrafi "Certificate" asli
//   - Watermark diagonal "UPT BAHASA UNIDHA"
//   - Teks resmi, tabel Section | Scores (Raw | Converted) + FINAL SCORE, blok tanda tangan pejabat
//   - QR Code validasi Issue #41 (tengah antara dua blok tanda tangan) + "Scan to verify" + masa berlaku dinamis
//   - Footer hijau-emas resmi ("This certificate is valid for 2 years" & disclaimer ETS)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { tanggalWIB } from '../utils/waktu.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSETS_DIR = path.resolve(__dirname, '../assets/sertifikat');

const ASSET_PATHS = {
  header: path.join(ASSETS_DIR, 'toefl-header.png'),
  footer: path.join(ASSETS_DIR, 'toefl-footer.png'),
  title: path.join(ASSETS_DIR, 'toefl-title-certificate.png'),
  leftAccent: path.join(ASSETS_DIR, 'toefl-left-accent.png'),
  rightAccent: path.join(ASSETS_DIR, 'toefl-right-accent.png'),
};

const ENGLISH_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const PEJABAT_RESMI = {
  rektorJabatan: 'Rector of UNIDHA',
  rektorNama: 'Prof. Dr. Novesar Jamarun, M.S.',
  kepalaJabatan: 'The Head of UPT BAHASA UNIDHA,',
  kepalaNama: 'Yalmiadi, S.S., M.Pd.',
};

// Dimensi referensi gambar template asli (704 x 1024) dipetakan ke A4 Portrait (595.28 x 841.89 pt)
const SRC_W = 704;
const SRC_H = 1024;
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const SX = PAGE_W / SRC_W;
const SY = PAGE_H / SRC_H;

function akhiranOrdinalInggris(hari) {
  const mod100 = hari % 100;
  if (mod100 >= 11 && mod100 <= 13) return 'th';
  switch (hari % 10) {
    case 1: return 'st';
    case 2: return 'nd';
    case 3: return 'rd';
    default: return 'th';
  }
}

/**
 * Format tanggal bahasa Inggris dengan akhiran ordinal sesuai template resmi, mis.: "March 16th, 2025".
 * @param {Date|string|null} value
 * @param {{ mode?: 'date'|'timestamp' }} [options]
 *   - 'date'      : untuk kolom @db.Date (disimpan sebagai UTC midnight, mis. sesi.tanggal & berlaku_sampai)
 *   - 'timestamp' : untuk kolom DateTime (konversi ke tanggal kalender WIB, mis. tanggal_terbit)
 */
export function formatTanggalInggrisOrdinal(value, options = {}) {
  if (!value) return '-';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '-';

  const mode = options.mode || 'date';
  const ref = mode === 'timestamp' ? tanggalWIB(d) : d;
  const bulan = ENGLISH_MONTHS[ref.getUTCMonth()];
  const hari = ref.getUTCDate();
  const tahun = ref.getUTCFullYear();
  return `${bulan} ${hari}${akhiranOrdinalInggris(hari)}, ${tahun}`;
}

/**
 * Bangun URL validasi publik Issue #41 dari kode_verifikasi.
 */
export function buatUrlValidasiSertifikat(kodeVerifikasi, baseUrl) {
  const origin = String(baseUrl || process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const kode = String(kodeVerifikasi || '').trim();
  return `${origin}/validasi-sertifikat/${encodeURIComponent(kode)}`;
}

/**
 * Buat nama file PDF yang aman untuk header Content-Disposition.
 */
export function buatNamaFilePdfSertifikat(noSertifikat, namaPeserta = '') {
  const nomorAman = String(noSertifikat || 'sertifikat')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const namaAman = String(namaPeserta || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const bagian = ['Sertifikat-TOEFL', nomorAman, namaAman].filter(Boolean).join('-');
  return `${bagian}.pdf`;
}

function formatNilaiAngka(val) {
  if (val === null || val === undefined) return '-';
  const n = Number(val);
  if (!Number.isFinite(n)) return '-';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function loadAssetBuffer(assetKey) {
  const assetPath = ASSET_PATHS[assetKey];
  if (!fs.existsSync(assetPath)) {
    throw new Error(`Aset template sertifikat tidak ditemukan: ${path.basename(assetPath)}`);
  }
  return fs.readFileSync(assetPath);
}

/**
 * Gambar watermark diagonal "UPT BAHASA UNIDHA" di area konten putih secara halus
 * mengikuti pola template resmi tanpa terpotong oleh teks dinamis.
 */
function gambarWatermarkDiagonal(doc) {
  doc.save();
  doc.fillColor('#EAEAEA');
  doc.font('Helvetica-Bold').fontSize(15);

  const posisi = [
    { x: 25, y: 310 },
    { x: 235, y: 245 },
    { x: 145, y: 425 },
    { x: 365, y: 355 },
    { x: 275, y: 530 },
    { x: 135, y: 635 },
    { x: 355, y: 610 },
  ];

  for (const pos of posisi) {
    doc.save();
    doc.rotate(-32, { origin: [pos.x, pos.y] });
    doc.text('UPT BAHASA UNIDHA', pos.x, pos.y, { lineBreak: false });
    doc.restore();
  }

  doc.restore();
}

/**
 * Gambar teks dengan garis bawah presisi sesuai blok tanda tangan template resmi.
 */
function gambarNamaBergarisBawah(doc, teks, centerX, y, maxWidth) {
  doc.font('Helvetica-Bold').fontSize(10.8).fillColor('#111111');
  const textWidth = Math.min(doc.widthOfString(teks), maxWidth);
  const xStart = centerX - textWidth / 2;
  doc.text(teks, centerX - maxWidth / 2, y, {
    width: maxWidth,
    align: 'center',
    lineBreak: false,
  });
  doc.save()
    .lineWidth(0.9)
    .strokeColor('#111111')
    .moveTo(xStart, y + 13)
    .lineTo(xStart + textWidth, y + 13)
    .stroke()
    .restore();
}

/**
 * Generate PDF sertifikat TOEFL (A4 Portrait) sesuai template resmi UPT Bahasa UNIDHA.
 * Dapat dipakai ulang oleh Admin (Issue #123) maupun Peserta (Issue #37).
 *
 * @param {{
 *   no_sertifikat: string,
 *   kode_verifikasi: string,
 *   nama_peserta: string,
 *   nama_sesi?: string|null,
 *   tanggal_ujian?: Date|string|null,
 *   tanggal_terbit: Date|string,
 *   berlaku_sampai?: Date|string|null,
 *   raw_listening: number|string|null,
 *   raw_structure: number|string|null,
 *   raw_reading: number|string|null,
 *   nilai_listening: number|string|null,
 *   nilai_structure: number|string|null,
 *   nilai_reading: number|string|null,
 *   skor_toefl: number|string|null,
 *   status?: string,
 * }} data
 * @param {{ frontendUrl?: string }} [options]
 * @returns {Promise<Buffer>}
 */
export async function generatePdfSertifikatToefl(data, options = {}) {
  const headerBuf = loadAssetBuffer('header');
  const footerBuf = loadAssetBuffer('footer');
  const titleBuf = loadAssetBuffer('title');
  const leftAccentBuf = loadAssetBuffer('leftAccent');
  const rightAccentBuf = loadAssetBuffer('rightAccent');

  const validationUrl = buatUrlValidasiSertifikat(data.kode_verifikasi, options.frontendUrl);
  const qrBuffer = await QRCode.toBuffer(validationUrl, {
    type: 'png',
    width: 320,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#1B2A1D', light: '#FFFFFF' },
  });

  const tanggalUjianTeks = formatTanggalInggrisOrdinal(
    data.tanggal_ujian ?? data.tanggal_terbit,
    { mode: data.tanggal_ujian ? 'date' : 'timestamp' },
  );
  const tanggalTerbitTeks = formatTanggalInggrisOrdinal(data.tanggal_terbit, { mode: 'timestamp' });
  const berlakuSampaiTeks = data.berlaku_sampai
    ? formatTanggalInggrisOrdinal(data.berlaku_sampai, { mode: 'date' })
    : null;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: [PAGE_W, PAGE_H],
      margin: 0,
      autoFirstPage: true,
      info: {
        Title: `TOEFL Certificate - ${data.no_sertifikat}`,
        Author: 'UPT Bahasa Universitas Dharma Andalas',
        Subject: `Score Prediction Test for TOEFL - ${data.nama_peserta || ''}`,
        Keywords: `TOEFL, UNIDHA, UPT Bahasa, ${data.no_sertifikat}`,
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // 1. Latar putih bersih + watermark diagonal "UPT BAHASA UNIDHA"
    doc.rect(0, 0, PAGE_W, PAGE_H).fill('#FFFFFF');
    gambarWatermarkDiagonal(doc);

    // 2. Elemen grafis resmi asli (header + logo UNIDHA, aksen samping kiri/kanan, footer hijau-emas)
    doc.image(headerBuf, 0, 0, { width: PAGE_W, height: 194 * SY });
    doc.image(rightAccentBuf, 646 * SX, 194 * SY, { width: (SRC_W - 646) * SX, height: (390 - 194) * SY });
    doc.image(leftAccentBuf, 0, 520 * SY, { width: 48 * SX, height: (854 - 520) * SY });
    doc.image(footerBuf, 0, 854 * SY, { width: PAGE_W, height: (SRC_H - 854) * SY });

    // 3. Judul kaligrafi "Certificate" asli + garis bawah
    const titleW = 268 * SX;
    const titleH = 59 * SY;
    doc.image(titleBuf, (PAGE_W - titleW) / 2, 194 * SY, { width: titleW, height: titleH });

    // 4. Nomor sertifikat resmi
    doc.fillColor('#1A1A1A').font('Helvetica').fontSize(10.5);
    doc.text(String(data.no_sertifikat || '-'), 55, 255 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    // 5. Blok teks utama & Nama Peserta (dinamis dari database)
    doc.fillColor('#111111').font('Helvetica').fontSize(12);
    doc.text('This is to certify that', 55, 290 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    const namaTampil = String(data.nama_peserta || '-').trim().toUpperCase();
    let ukuranNama = 18;
    if (namaTampil.length > 36) ukuranNama = 13.5;
    else if (namaTampil.length > 26) ukuranNama = 15.5;

    doc.fillColor('#0B0B0B').font('Helvetica-Bold').fontSize(ukuranNama);
    doc.text(namaTampil, 55, 326 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    doc.fillColor('#111111').font('Helvetica').fontSize(12);
    doc.text('has completed', 55, 372 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    doc.font('Helvetica-Bold').fontSize(12.8);
    doc.text('Score Prediction Test for TOEFL\u00AE', 55, 396 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    doc.font('Helvetica').fontSize(12);
    doc.text(`on ${tanggalUjianTeks}`, 55, 420 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    doc.text('with the following score:', 55, 443 * SY, {
      width: PAGE_W - 110,
      align: 'center',
      lineBreak: false,
    });

    // 6. Tabel Nilai: Section | Scores (Raw | Converted) + FINAL SCORE
    const tableW = 472;
    const tableX = (PAGE_W - tableW) / 2;
    const tableY = 480 * SY;
    const col1W = 256;
    const col2W = 108;
    const col3W = tableW - col1W - col2W; // 108
    const headRowH = 22;
    const dataRowH = 28;
    const finalRowH = 30;
    const headerFill = '#E9E5E6';
    const borderColor = '#1A1A1A';

    // Latar abu-abu header tabel persis template resmi
    doc.save();
    doc.rect(tableX, tableY, tableW, headRowH * 2).fill(headerFill);
    doc.restore();

    // Garis luar & dalam tabel
    const totalTableH = headRowH * 2 + dataRowH * 3 + finalRowH;
    doc.save().lineWidth(0.9).strokeColor(borderColor);
    // Border luar
    doc.rect(tableX, tableY, tableW, totalTableH).stroke();
    // Garis horizontal
    doc.moveTo(tableX + col1W, tableY + headRowH).lineTo(tableX + tableW, tableY + headRowH).stroke();
    const bodyStartY = tableY + headRowH * 2;
    doc.moveTo(tableX, bodyStartY).lineTo(tableX + tableW, bodyStartY).stroke();
    doc.moveTo(tableX, bodyStartY + dataRowH).lineTo(tableX + tableW, bodyStartY + dataRowH).stroke();
    doc.moveTo(tableX, bodyStartY + dataRowH * 2).lineTo(tableX + tableW, bodyStartY + dataRowH * 2).stroke();
    const finalRowY = bodyStartY + dataRowH * 3;
    doc.moveTo(tableX, finalRowY).lineTo(tableX + tableW, finalRowY).stroke();
    // Garis vertikal
    doc.moveTo(tableX + col1W, tableY).lineTo(tableX + col1W, finalRowY).stroke();
    doc.moveTo(tableX + col1W + col2W, tableY + headRowH).lineTo(tableX + col1W + col2W, tableY + totalTableH).stroke();
    doc.restore();

    // Teks header tabel
    doc.fillColor('#111111').font('Helvetica-Bold').fontSize(11.5);
    doc.text('Section', tableX, tableY + 16, { width: col1W, align: 'center', lineBreak: false });
    doc.text('Scores', tableX + col1W, tableY + 5.5, { width: col2W + col3W, align: 'center', lineBreak: false });
    doc.text('Raw', tableX + col1W, tableY + headRowH + 5.5, { width: col2W, align: 'center', lineBreak: false });
    doc.text('Converted', tableX + col1W + col2W, tableY + headRowH + 5.5, { width: col3W, align: 'center', lineBreak: false });

    // Baris nilai section (dinamis dari Issue #122)
    const rows = [
      { label: 'Listening', raw: formatNilaiAngka(data.raw_listening), conv: formatNilaiAngka(data.nilai_listening) },
      { label: 'Structure and Written Expression', raw: formatNilaiAngka(data.raw_structure), conv: formatNilaiAngka(data.nilai_structure) },
      { label: 'Reading Comprehension', raw: formatNilaiAngka(data.raw_reading), conv: formatNilaiAngka(data.nilai_reading) },
    ];

    rows.forEach((row, idx) => {
      const ry = bodyStartY + idx * dataRowH + 8.5;
      doc.font('Helvetica').fontSize(11).fillColor('#111111');
      doc.text(row.label, tableX + 8, ry, { width: col1W - 14, align: 'left', lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(11.5);
      doc.text(row.raw, tableX + col1W, ry, { width: col2W, align: 'center', lineBreak: false });
      doc.text(row.conv, tableX + col1W + col2W, ry, { width: col3W, align: 'center', lineBreak: false });
    });

    // Baris FINAL SCORE (menggunakan skor_toefl tersimpan dari Issue #122)
    doc.font('Helvetica-Bold').fontSize(12).fillColor('#111111');
    doc.text('FINAL SCORE', tableX, finalRowY + 9, {
      width: col1W + col2W - 10,
      align: 'right',
      lineBreak: false,
    });
    doc.font('Helvetica-Bold').fontSize(13);
    doc.text(formatNilaiAngka(data.skor_toefl), tableX + col1W + col2W, finalRowY + 8.5, {
      width: col3W,
      align: 'center',
      lineBreak: false,
    });

    // 7. Area Tanda Tangan Resmi (kiri & kanan tetap kosong untuk tanda tangan basah)
    const leftCenterX = 148;
    const rightCenterX = 447;
    const sigWidth = 186;

    doc.font('Helvetica').fontSize(10.8).fillColor('#111111');
    doc.text(`Padang, ${tanggalTerbitTeks},`, rightCenterX - sigWidth / 2, 581, {
      width: sigWidth,
      align: 'center',
      lineBreak: false,
    });

    doc.text(PEJABAT_RESMI.rektorJabatan, leftCenterX - sigWidth / 2, 601, {
      width: sigWidth,
      align: 'center',
      lineBreak: false,
    });
    doc.text(PEJABAT_RESMI.kepalaJabatan, rightCenterX - sigWidth / 2, 601, {
      width: sigWidth,
      align: 'center',
      lineBreak: false,
    });

    gambarNamaBergarisBawah(doc, PEJABAT_RESMI.rektorNama, leftCenterX, 672, sigWidth);
    gambarNamaBergarisBawah(doc, PEJABAT_RESMI.kepalaNama, rightCenterX, 672, sigWidth);

    // 8. QR Code Validasi Issue #41 (kompak di tengah antara kedua blok tanda tangan, tidak menutupi teks pejabat)
    const qrSize = 66;
    const qrX = (PAGE_W - qrSize) / 2;
    const qrY = 592;
    doc.save()
      .lineWidth(0.6)
      .strokeColor('#D4D8D2')
      .rect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6)
      .fillAndStroke('#FFFFFF', '#D4D8D2')
      .restore();
    doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });

    doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#2C3E2E');
    doc.text('Scan to verify', PAGE_W / 2 - 58, qrY + qrSize + 6, {
      width: 116,
      align: 'center',
      lineBreak: false,
    });

    if (berlakuSampaiTeks) {
      doc.font('Helvetica').fontSize(6.8).fillColor('#555555');
      doc.text(`Valid until ${berlakuSampaiTeks}`, PAGE_W / 2 - 64, qrY + qrSize + 16, {
        width: 128,
        align: 'center',
        lineBreak: false,
      });
    }

    doc.end();
  });
}
