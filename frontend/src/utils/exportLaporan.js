import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import logoUnidha from '../assets/logo-unidha.png';

export const slugifyFile = (text = '') => String(text)
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '') || 'laporan';

let cachedLogoDataUrl = null;
const loadLogoDataUrl = () => new Promise((resolve) => {
  if (cachedLogoDataUrl) return resolve(cachedLogoDataUrl);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 160;
      canvas.height = img.naturalHeight || 160;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      cachedLogoDataUrl = canvas.toDataURL('image/png');
      resolve(cachedLogoDataUrl);
    } catch {
      resolve(null);
    }
  };
  img.onerror = () => resolve(null);
  img.src = logoUnidha;
});

/**
 * Mengunduh laporan dalam format Microsoft Excel (.xlsx) asli
 * lengkap dengan judul laporan, metadata, lebar kolom otomatis, dan auto-filter.
 */
export function unduhExcel({
  filename,
  sheetName = 'Laporan',
  title = '',
  subtitle = '',
  headers = [],
  rows = [],
}) {
  const aoa = [];
  let headerRowIdx = 0;

  if (title) {
    aoa.push([title]);
    aoa.push([subtitle || 'UPT Bahasa Universitas Dharma Andalas']);
    aoa.push([]);
    headerRowIdx = 3;
  }

  aoa.push(headers);
  for (const row of rows) {
    aoa.push(row);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Merge judul & subjudul selebar tabel
  if (title && headers.length > 1) {
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: headers.length - 1 } },
    ];
  }

  // Lebar kolom otomatis berdasarkan header & isi data
  ws['!cols'] = headers.map((h, colIdx) => {
    let maxLen = String(h ?? '').length;
    for (const row of rows) {
      const cellStr = String(row[colIdx] ?? '');
      const longestLine = Math.max(...cellStr.split('\n').map((s) => s.length));
      if (longestLine > maxLen) maxLen = longestLine;
    }
    return { wch: Math.min(46, Math.max(10, maxLen + 3)) };
  });

  // Tinggi baris judul & header agar lega
  ws['!rows'] = [];
  if (title) {
    ws['!rows'][0] = { hpt: 22 };
    ws['!rows'][1] = { hpt: 16 };
    ws['!rows'][2] = { hpt: 8 };
  }
  ws['!rows'][headerRowIdx] = { hpt: 22 };

  // AutoFilter pada baris header tabel
  if (headers.length > 0 && rows.length > 0) {
    const startCol = XLSX.utils.encode_col(0);
    const endCol = XLSX.utils.encode_col(headers.length - 1);
    const headerRowNum = headerRowIdx + 1;
    const endRowNum = headerRowNum + rows.length;
    ws['!autofilter'] = { ref: `${startCol}${headerRowNum}:${endCol}${endRowNum}` };
  }

  const wb = XLSX.utils.book_new();
  const safeSheet = String(sheetName).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Laporan';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName);
}

/**
 * Mengunduh laporan langsung sebagai file PDF (.pdf) ber-kop resmi UPT Bahasa UNIDHA
 * dengan logo UNIDHA, metadata rapi, tabel bergaris multi-halaman, dan nomor halaman.
 */
export async function unduhPdf({
  filename,
  title,
  subtitle = 'UPT Bahasa Universitas Dharma Andalas',
  metaLeft = [],
  metaRight = [],
  headers = [],
  rows = [],
  landscape = false,
  columnStyles = {},
}) {
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  // Kop Surat Resmi
  const logoData = await loadLogoDataUrl();
  if (logoData) {
    doc.addImage(logoData, 'PNG', marginX, 11, 15, 15);
  }

  const textStartX = logoData ? marginX + 19 : marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(31, 60, 55);
  doc.text('UPT BAHASA UNIVERSITAS DHARMA ANDALAS', textStartX, 16.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(82, 102, 98);
  doc.text(title || subtitle, textStartX, 22);

  // Garis pemisah kop
  doc.setDrawColor(46, 85, 78);
  doc.setLineWidth(0.7);
  doc.line(marginX, 28.5, pageWidth - marginX, 28.5);
  doc.setDrawColor(213, 224, 221);
  doc.setLineWidth(0.25);
  doc.line(marginX, 29.6, pageWidth - marginX, 29.6);

  // Blok metadata kiri & kanan
  let cursorY = 35;
  const maxMetaRows = Math.max(metaLeft.length, metaRight.length);
  if (maxMetaRows > 0) {
    doc.setFontSize(8.8);
    const rightColX = pageWidth / 2 + 4;
    for (let i = 0; i < maxMetaRows; i += 1) {
      if (metaLeft[i]) {
        const [k, v] = metaLeft[i];
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(46, 85, 78);
        doc.text(`${k}:`, marginX, cursorY);
        const labelWidth = doc.getTextWidth(`${k}: `);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(27, 42, 39);
        doc.text(String(v ?? '-'), marginX + labelWidth, cursorY, { maxWidth: rightColX - marginX - labelWidth - 6 });
      }
      if (metaRight[i]) {
        const [k, v] = metaRight[i];
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(46, 85, 78);
        doc.text(`${k}:`, rightColX, cursorY);
        const labelWidth = doc.getTextWidth(`${k}: `);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(27, 42, 39);
        doc.text(String(v ?? '-'), rightColX + labelWidth, cursorY, { maxWidth: pageWidth - marginX - rightColX - labelWidth });
      }
      cursorY += 5;
    }
    cursorY += 2;
  }

  // Tabel utama (autoTable multi-halaman)
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [headers],
    body: rows.length > 0 ? rows : [[{ content: 'Tidak ada data untuk ditampilkan.', colSpan: Math.max(1, headers.length), styles: { halign: 'center', textColor: [95, 114, 110] } }]],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: landscape ? 8 : 8.5,
      cellPadding: { top: 2.8, right: 3, bottom: 2.8, left: 3 },
      textColor: [27, 42, 39],
      lineColor: [213, 224, 221],
      lineWidth: 0.2,
      valign: 'top',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [46, 85, 78],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: landscape ? 8 : 8.5,
      halign: 'left',
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [246, 249, 248],
    },
    columnStyles,
  });

  // Footer resmi + nomor halaman di setiap halaman
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(213, 224, 221);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(95, 114, 110);
    doc.text('UPT Bahasa Universitas Dharma Andalas · Portal Layanan Terpusat', marginX, pageHeight - 7.5);
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, { align: 'right' });
  }

  const finalName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(finalName);
}
