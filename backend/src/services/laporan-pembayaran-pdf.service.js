// Generator PDF Rekap Pembayaran (Admin UPT Bahasa)
import PDFDocument from 'pdfkit';

const LABEL_STATUS = {
  menunggu: 'Menunggu',
  terverifikasi: 'Diterima',
  ditolak: 'Ditolak',
};

const LABEL_LAYANAN = {
  pelatihan: 'Pelatihan',
  toefl: 'TOEFL',
  penerjemahan: 'Penerjemahan',
};

const fmtRupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;

const fmtTanggalPendek = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: '2-digit' });
};

const fmtTanggalCetak = () =>
  new Date().toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const gambarKop = (doc, judul, subjudul) => {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const top = doc.page.margins.top;

  doc.font('Helvetica-Bold').fontSize(12).fillColor('#0f5c52')
    .text('UPT BAHASA — UNIVERSITAS DHARMA ANDALAS', left, top, { width });
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#101828')
    .text(judul, left, doc.y + 2, { width });
  if (subjudul) {
    doc.font('Helvetica').fontSize(8.5).fillColor('#475467')
      .text(subjudul, left, doc.y + 2, { width });
  }
  const lineY = doc.y + 8;
  doc.moveTo(left, lineY).lineTo(left + width, lineY).lineWidth(1.2).strokeColor('#0f5c52').stroke();
  return lineY + 12;
};

const gambarFooterSemuaHalaman = (doc) => {
  const range = doc.bufferedPageRange();
  const cetak = fmtTanggalCetak();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const left = doc.page.margins.left;
    const width = doc.page.width - left - doc.page.margins.right;
    const y = doc.page.height - 28;
    doc.moveTo(left, y - 6).lineTo(left + width, y - 6).lineWidth(0.5).strokeColor('#d0d5dd').stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor('#667085');
    doc.text(`Dicetak pada ${cetak} WIB · Portal UPT Bahasa UNIDHA`, left, y, { width: width * 0.7, lineBreak: false });
    doc.text(`Halaman ${i + 1} dari ${range.count}`, left + width * 0.7, y, { width: width * 0.3, align: 'right', lineBreak: false });
    doc.page.margins.bottom = savedBottom;
  }
};

export function buatPdfRekapPembayaran({ daftar, filter }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'portrait',
      margins: { top: 40, bottom: 44, left: 40, right: 40 },
      bufferPages: true,
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const contentW = doc.page.width - left - doc.page.margins.right;

    const infoStatus = filter.status && filter.status !== 'semua'
      ? `Status: ${LABEL_STATUS[filter.status] || filter.status}`
      : 'Status: Semua';
    const infoLayanan = filter.jenisLayanan
      ? `Layanan: ${LABEL_LAYANAN[filter.jenisLayanan] || filter.jenisLayanan}`
      : 'Layanan: Semua';
    const infoBulan = filter.bulan
      ? ` · Periode: ${new Date(`${filter.bulan}-01T00:00:00Z`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`
      : ' · Periode: Semua waktu';
    const infoCari = filter.q ? ` · Pencarian: "${filter.q}"` : '';

    let curY = gambarKop(
      doc,
      'REKAPITULASI VALIDASI PEMBAYARAN',
      `${infoLayanan} · ${infoStatus}${infoBulan}${infoCari}`,
    );

    const totalNominal = daftar.reduce((s, p) => s + Number(p.cicilan ? p.cicilan.nominal : p.tagihan.total_tagihan), 0);
    const jmlMenunggu = daftar.filter((p) => p.status === 'menunggu').length;
    const jmlDiterima = daftar.filter((p) => p.status === 'terverifikasi').length;
    const jmlDitolak = daftar.filter((p) => p.status === 'ditolak').length;

    const kotak = [
      { label: 'Total Transaksi', nilai: String(daftar.length), warna: '#101828' },
      { label: 'Menunggu / Diterima / Ditolak', nilai: `${jmlMenunggu} / ${jmlDiterima} / ${jmlDitolak}`, warna: '#0f5c52' },
      { label: 'Total Nominal', nilai: fmtRupiah(totalNominal), warna: '#0f5c52' },
    ];
    const gap = 8;
    const boxW = (contentW - gap * 2) / 3;
    const boxH = 38;
    kotak.forEach((k, i) => {
      const bx = left + i * (boxW + gap);
      doc.roundedRect(bx, curY, boxW, boxH, 5).fillAndStroke('#f8faf9', '#d0d5dd');
      doc.font('Helvetica').fontSize(7.5).fillColor('#667085').text(k.label, bx + 8, curY + 6, { width: boxW - 16, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(10).fillColor(k.warna).text(k.nilai, bx + 8, curY + 19, { width: boxW - 16, lineBreak: false });
    });
    curY += boxH + 14;

    const cols = [
      { label: 'No', w: 22, align: 'center' },
      { label: 'Peserta', w: 112, align: 'left' },
      { label: 'Layanan & Kode Tagihan', w: 138, align: 'left' },
      { label: 'Skema', w: 58, align: 'left' },
      { label: 'Nominal', w: 78, align: 'right' },
      { label: 'Status', w: 55, align: 'center' },
      { label: 'Tanggal', w: contentW - 22 - 112 - 138 - 58 - 78 - 55, align: 'center' },
    ];

    const headerH = 22;
    const drawHeader = (y) => {
      doc.rect(left, y, contentW, headerH).fill('#0f5c52');
      let cx = left;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
      for (const c of cols) {
        doc.text(c.label, cx + 4, y + 7, { width: c.w - 8, align: c.align, lineBreak: false });
        cx += c.w;
      }
      return y + headerH;
    };

    curY = drawHeader(curY);
    const maxY = doc.page.height - doc.page.margins.bottom - 14;

    if (daftar.length === 0) {
      doc.rect(left, curY, contentW, 28).strokeColor('#e4e7ec').lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(8.5).fillColor('#667085')
        .text('Tidak ada data pembayaran sesuai filter yang dipilih.', left, curY + 9, { width: contentW, align: 'center' });
      curY += 28;
    } else {
      daftar.forEach((p, idx) => {
        const namaPeserta = p.pendaftar?.nama_lengkap || '—';
        const subPeserta = p.pendaftar?.nim || p.pendaftar?.email || '';
        const teksPeserta = subPeserta ? `${namaPeserta}\n${subPeserta}` : namaPeserta;

        const namaLayanan = p.layanan?.nama || '—';
        const jenisLbl = LABEL_LAYANAN[p.tagihan?.jenis_layanan] || p.tagihan?.jenis_layanan || '';
        const teksLayanan = `${namaLayanan}\n${jenisLbl} · ${p.tagihan?.kode_tagihan || ''}`;

        const skema = p.cicilan ? `Cicilan ${p.cicilan.cicilan_ke}/${p.cicilan.jumlah_cicilan ?? '?'}` : 'Lunas';
        const nominal = fmtRupiah(p.cicilan ? p.cicilan.nominal : p.tagihan.total_tagihan);
        const statusLbl = LABEL_STATUS[p.status] || p.status;
        const tgl = fmtTanggalPendek(p.status === 'menunggu' ? p.tanggal_unggah : p.tanggal_verifikasi);

        const h1 = doc.font('Helvetica').fontSize(7.5).heightOfString(teksPeserta, { width: cols[1].w - 8 });
        const h2 = doc.font('Helvetica').fontSize(7.5).heightOfString(teksLayanan, { width: cols[2].w - 8 });
        const rowH = Math.max(24, Math.ceil(Math.max(h1, h2)) + 10);

        if (curY + rowH > maxY) {
          doc.addPage();
          curY = drawHeader(doc.page.margins.top);
        }

        if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
        doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

        const statusColor = p.status === 'terverifikasi' ? '#166534' : p.status === 'ditolak' ? '#b42318' : '#b54708';
        const vals = [
          { text: String(idx + 1), color: '#475467', bold: false },
          { text: teksPeserta, color: '#101828', bold: false },
          { text: teksLayanan, color: '#101828', bold: false },
          { text: skema, color: '#475467', bold: false },
          { text: nominal, color: '#101828', bold: true },
          { text: statusLbl, color: statusColor, bold: true },
          { text: tgl, color: '#475467', bold: false },
        ];

        let cx = left;
        vals.forEach((v, ci) => {
          doc.font(v.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5).fillColor(v.color);
          doc.text(v.text, cx + 4, curY + 5, { width: cols[ci].w - 8, align: cols[ci].align });
          cx += cols[ci].w;
        });

        curY += rowH;
      });

      // Baris Total
      const totalH = 24;
      if (curY + totalH > maxY) {
        doc.addPage();
        curY = doc.page.margins.top;
      }
      doc.rect(left, curY, contentW, totalH).fillAndStroke('#eef5f3', '#0f5c52');
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#0f5c52')
        .text(`Total (${daftar.length} transaksi)`, left + 8, curY + 7, { width: 280, lineBreak: false });
      const nominalX = left + cols[0].w + cols[1].w + cols[2].w + cols[3].w;
      doc.text(fmtRupiah(totalNominal), nominalX + 4, curY + 7, { width: cols[4].w - 8, align: 'right', lineBreak: false });
    }

    gambarFooterSemuaHalaman(doc);
    doc.end();
  });
}
