import PDFDocument from 'pdfkit';

const LABEL_JENIS = {
  toefl_preparation: 'TOEFL Preparation',
  toefl: 'TOEFL',
  ielts: 'IELTS',
  conversation: 'Conversation',
};

const fmtAngka = (n) => (n === null || n === undefined ? '—' : String(n).replace('.', ','));
const fmtSkor = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2).replace('.', ','));

const fmtTanggalId = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
      })
    : '—';

const fmtWaktuWib = (date) =>
  `${new Date(date).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  })} WIB`;

function drawKop(doc, left, right, contentW, judul) {
  doc
    .fillColor('#0f5c52')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text('UPT BAHASA UNIVERSITAS DHARMA ANDALAS', left, doc.y, { width: contentW, align: 'center' });

  doc
    .fillColor('#475467')
    .font('Helvetica')
    .fontSize(8.5)
    .text('Jl. Sawahan No. 103 A, Simpang Haru, Padang · Sistem Informasi Layanan UPT Bahasa', left, doc.y + 2, {
      width: contentW,
      align: 'center',
    });

  const lineY = doc.y + 8;
  doc.moveTo(left, lineY).lineTo(right, lineY).lineWidth(1.5).strokeColor('#0f5c52').stroke();
  doc.moveTo(left, lineY + 2.5).lineTo(right, lineY + 2.5).lineWidth(0.5).strokeColor('#0f5c52').stroke();

  doc
    .fillColor('#101828')
    .font('Helvetica-Bold')
    .fontSize(11.5)
    .text(judul, left, lineY + 13, { width: contentW, align: 'center' });

  return doc.y + 10;
}

function drawFooter(doc, left, contentW) {
  const range = doc.bufferedPageRange();
  const waktuCetak = fmtWaktuWib(new Date());
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const footY = doc.page.height - 28;
    doc.font('Helvetica').fontSize(7.5).fillColor('#98a2b3');
    doc.text(`Dicetak melalui SIM UPT Bahasa UNIDHA · ${waktuCetak}`, left, footY, {
      width: contentW * 0.72,
      align: 'left',
      lineBreak: false,
    });
    doc.text(`Halaman ${i + 1} dari ${range.count}`, left, footY, {
      width: contentW,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = savedBottom;
  }
}

function drawSignature(doc, curY, right, namaPenandatangan, jabatan = 'Dosen Pengampu,') {
  const sigBlockH = 88;
  let y = curY;
  if (y + sigBlockH > doc.page.height - doc.page.margins.bottom) {
    doc.addPage();
    y = doc.page.margins.top;
  } else {
    y += 22;
  }
  const sigX = right - 190;
  const tanggalCetak = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
  doc.font('Helvetica').fontSize(8.5).fillColor('#101828');
  doc.text(`Padang, ${tanggalCetak}`, sigX, y, { width: 190, align: 'center' });
  doc.text(jabatan, sigX, y + 13, { width: 190, align: 'center' });
  doc.moveTo(sigX + 16, y + 64).lineTo(sigX + 174, y + 64).lineWidth(0.6).strokeColor('#98a2b3').stroke();
  doc.font('Helvetica-Bold').fontSize(8.5).text(namaPenandatangan || 'Dosen Pengampu', sigX, y + 69, { width: 190, align: 'center' });
}

/**
 * Buat buffer PDF Laporan Nilai Evaluasi Peserta (A4 Portrait).
 * @param {object} data Hasil muatDetailNilaiKelas + namaPencetak
 * @returns {Promise<Buffer>}
 */
export function buatPdfLaporanNilai(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 42, bottom: 48, left: 40, right: 40 },
      bufferPages: true,
      info: {
        Title: `Laporan Nilai Evaluasi - ${data.kelas.nama_kelas}`,
        Author: 'UPT Bahasa Universitas Dharma Andalas',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { kelas, peserta, ringkasan, total_sesi: totalSesi, namaPencetak } = data;
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentW = right - left;

    let curY = drawKop(doc, left, right, contentW, 'LAPORAN NILAI EVALUASI PESERTA PELATIHAN');

    // Metadata
    const colMid = left + contentW / 2 + 8;
    const jenisLabel = LABEL_JENIS[kelas.jenis_pelatihan] || kelas.jenis_pelatihan;
    const pengajarStr = kelas.pengajar?.length ? kelas.pengajar.map((p) => p.nama).join(', ') : (namaPencetak || '—');

    const drawMeta = (items, x, startY, maxW) => {
      let y = startY;
      for (const [label, val] of items) {
        doc.font('Helvetica').fontSize(8.5).fillColor('#667085').text(label, x, y, { width: 78 });
        doc.fillColor('#101828').text(':', x + 78, y, { width: 8 });
        doc.font('Helvetica-Bold').text(String(val), x + 86, y, { width: maxW - 86 });
        y = Math.max(y + 15, doc.y + 4);
      }
      return y;
    };

    const y1 = drawMeta(
      [
        ['Nama Kelas', kelas.nama_kelas],
        ['Program', `${jenisLabel} (${kelas.tipe_kelas === 'intensif' ? 'Intensif' : 'Reguler'})`],
      ],
      left,
      curY,
      contentW / 2 - 4,
    );
    const y2 = drawMeta(
      [
        ['Dosen Pengampu', pengajarStr],
        ['Jumlah Peserta', `${ringkasan.total} peserta (${ringkasan.sudah_dinilai} sudah dinilai)`],
      ],
      colMid,
      curY,
      contentW / 2 - 8,
    );
    curY = Math.max(y1, y2) + 8;

    // 4 Kartu Statistik
    const selisihStr = ringkasan.rerata_selisih === null
      ? '—'
      : `${ringkasan.rerata_selisih > 0 ? '+' : ''}${fmtAngka(ringkasan.rerata_selisih)}`;
    const rentangStr = ringkasan.nilai_terendah === null
      ? '—'
      : `${fmtAngka(ringkasan.nilai_terendah)} – ${fmtAngka(ringkasan.nilai_tertinggi)}`;

    const kotak = [
      { label: 'Rerata Pre-test', nilai: fmtAngka(ringkasan.rerata_pretest), warna: '#101828' },
      { label: 'Rerata Post-test', nilai: fmtAngka(ringkasan.rerata_akhir), warna: '#0f5c52' },
      {
        label: 'Rerata Peningkatan (Δ)',
        nilai: selisihStr,
        warna: ringkasan.rerata_selisih > 0 ? '#166534' : ringkasan.rerata_selisih < 0 ? '#b42318' : '#101828',
      },
      { label: 'Rentang Nilai Akhir', nilai: rentangStr, warna: '#101828' },
    ];
    const gap = 8;
    const boxW = (contentW - gap * 3) / 4;
    const boxH = 38;
    kotak.forEach((k, i) => {
      const bx = left + i * (boxW + gap);
      doc.roundedRect(bx, curY, boxW, boxH, 5).fillAndStroke('#f8faf9', '#d0d5dd');
      doc.font('Helvetica').fontSize(7.5).fillColor('#667085').text(k.label, bx + 8, curY + 6, { width: boxW - 16 });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(k.warna).text(k.nilai, bx + 8, curY + 19, { width: boxW - 16 });
    });
    curY += boxH + 14;

    // Tabel Nilai Peserta
    const modeToefl = data.skala?.mode === 'toefl' || peserta.some((p) => p.rincian_pretest || p.rincian_akhir);
    const cols = [
      { label: 'No', w: 26, align: 'center' },
      { label: 'NIM', w: 74, align: 'left' },
      { label: 'Nama Lengkap', w: contentW - 26 - 74 - 84 - 84 - 42 - 70, align: 'left' },
      { label: 'Pre-test', w: 84, align: 'center' },
      { label: 'Post-test', w: 84, align: 'center' },
      { label: 'Δ', w: 42, align: 'center' },
      { label: 'Status', w: 70, align: 'center' },
    ];

    const headerH = 24;
    const drawTableHeader = (y) => {
      doc.rect(left, y, contentW, headerH).fill('#0f5c52');
      let cx = left;
      doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
      for (const c of cols) {
        doc.text(c.label, cx + 4, y + 7, { width: c.w - 8, align: c.align });
        cx += c.w;
      }
      return y + headerH;
    };

    curY = drawTableHeader(curY);
    const maxY = doc.page.height - doc.page.margins.bottom - 20;

    if (peserta.length === 0) {
      doc.rect(left, curY, contentW, 26).strokeColor('#d0d5dd').lineWidth(0.5).stroke();
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#667085').text('Belum ada peserta terverifikasi pada kelas ini.', left, curY + 8, {
        width: contentW,
        align: 'center',
      });
      curY += 26;
    } else {
      peserta.forEach((p, idx) => {
        const namaText = p.nama_lengkap || '—';
        const namaH = doc.font('Helvetica').fontSize(8).heightOfString(namaText, { width: cols[2].w - 8 });
        const adaRincian = modeToefl && (p.rincian_pretest || p.rincian_akhir);
        const rowH = Math.max(adaRincian ? 30 : 21, Math.ceil(namaH) + 9);

        if (curY + rowH > maxY) {
          doc.addPage();
          curY = drawTableHeader(doc.page.margins.top);
        }
        if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
        doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

        const deltaStr = p.selisih === null ? '—' : p.selisih > 0 ? `+${fmtAngka(p.selisih)}` : fmtAngka(p.selisih);
        const deltaColor = p.selisih > 0 ? '#166534' : p.selisih < 0 ? '#b42318' : '#475467';
        const statusLbl = p.nilai_akhir !== null ? 'Sudah dinilai' : p.nilai_pretest !== null ? 'Pre-test' : 'Belum dinilai';
        const statusColor = p.nilai_akhir !== null ? '#166534' : p.nilai_pretest !== null ? '#0f5c52' : '#667085';
        const subRincian = (r) => (r ? `L:${r.nilai_listening} S:${r.nilai_structure} R:${r.nilai_reading}` : null);

        const vals = [
          { text: String(idx + 1), color: '#475467', bold: false },
          { text: p.nim || '—', color: '#475467', bold: false },
          { text: namaText, color: '#101828', bold: false },
          { text: fmtAngka(p.nilai_pretest), sub: subRincian(p.rincian_pretest), color: '#101828', bold: true },
          { text: fmtAngka(p.nilai_akhir), sub: subRincian(p.rincian_akhir), color: '#0f5c52', bold: true },
          { text: deltaStr, color: deltaColor, bold: p.selisih !== null },
          { text: statusLbl, color: statusColor, bold: true },
        ];

        let cx = left;
        vals.forEach((v, ci) => {
          doc
            .font(v.bold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(8)
            .fillColor(v.color)
            .text(v.text, cx + 4, curY + 5, { width: cols[ci].w - 8, align: cols[ci].align });
          if (v.sub) {
            doc
              .font('Helvetica')
              .fontSize(6.5)
              .fillColor('#667085')
              .text(v.sub, cx + 2, curY + 16, { width: cols[ci].w - 4, align: 'center' });
          }
          cx += cols[ci].w;
        });

        curY += rowH;
      });
    }

    drawSignature(doc, curY, right, namaPencetak || pengajarStr);
    drawFooter(doc, left, contentW);
    doc.end();
  });
}

/**
 * Buat buffer PDF Laporan Kuesioner Evaluasi Pengajar (A4 Portrait).
 * @param {object} data { namaPengajar, lingkup, ringkasan, distribusi, instrumen, komentar }
 * @returns {Promise<Buffer>}
 */
export function buatPdfLaporanKuesioner(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 42, bottom: 48, left: 40, right: 40 },
      bufferPages: true,
      info: {
        Title: `Laporan Kuesioner Evaluasi - ${data.lingkup}`,
        Author: 'UPT Bahasa Universitas Dharma Andalas',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { namaPengajar, lingkup, ringkasan, instrumen, komentar } = data;
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentW = right - left;

    let curY = drawKop(doc, left, right, contentW, 'LAPORAN KUESIONER EVALUASI PENGAJAR');

    // Metadata
    const colMid = left + contentW / 2 + 8;
    const drawMeta = (items, x, startY, maxW) => {
      let y = startY;
      for (const [label, val] of items) {
        doc.font('Helvetica').fontSize(8.5).fillColor('#667085').text(label, x, y, { width: 82 });
        doc.fillColor('#101828').text(':', x + 82, y, { width: 8 });
        doc.font('Helvetica-Bold').text(String(val), x + 90, y, { width: maxW - 90 });
        y = Math.max(y + 15, doc.y + 4);
      }
      return y;
    };

    const y1 = drawMeta(
      [
        ['Dosen Pengajar', namaPengajar || '—'],
        ['Lingkup Laporan', lingkup],
      ],
      left,
      curY,
      contentW / 2 - 4,
    );
    const y2 = drawMeta(
      [
        ['Partisipasi', `${ringkasan.total_responden} / ${ringkasan.total_peserta} peserta (${ringkasan.partisipasi_persen ?? 0}%)`],
        ['Predikat', ringkasan.predikat?.label || 'Belum ada penilaian'],
      ],
      colMid,
      curY,
      contentW / 2 - 8,
    );
    curY = Math.max(y1, y2) + 8;

    // 4 Kartu Statistik
    const kotak = [
      { label: 'Rerata Skor', nilai: ringkasan.rerata_skor !== null ? `${fmtSkor(ringkasan.rerata_skor)} / 5,00` : '—', warna: '#0f5c52' },
      { label: 'Tingkat Kepuasan', nilai: ringkasan.persen_kepuasan !== null ? `${ringkasan.persen_kepuasan}%` : '—', warna: '#166534' },
      { label: 'Total Responden', nilai: `${ringkasan.total_responden}/${ringkasan.total_peserta}`, warna: '#101828' },
      { label: 'Masukan Tertulis', nilai: String(ringkasan.jumlah_komentar), warna: '#101828' },
    ];
    const gap = 8;
    const boxW = (contentW - gap * 3) / 4;
    const boxH = 38;
    kotak.forEach((k, i) => {
      const bx = left + i * (boxW + gap);
      doc.roundedRect(bx, curY, boxW, boxH, 5).fillAndStroke('#f8faf9', '#d0d5dd');
      doc.font('Helvetica').fontSize(7.5).fillColor('#667085').text(k.label, bx + 8, curY + 6, { width: boxW - 16 });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(k.warna).text(k.nilai, bx + 8, curY + 19, { width: boxW - 16 });
    });
    curY += boxH + 14;

    // Tabel Skor per Instrumen
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#101828').text('A. Skor per Instrumen Pertanyaan (Skala Likert 1–5)', left, curY);
    curY = doc.y + 6;

    const cols = [
      { label: 'No', w: 24, align: 'center' },
      { label: 'Instrumen Pertanyaan', w: contentW - 24 - 46 - 42 - 66 - 22 * 5, align: 'left' },
      { label: 'Rerata', w: 46, align: 'center' },
      { label: '%', w: 42, align: 'center' },
      { label: 'Predikat', w: 66, align: 'center' },
      { label: '5', w: 22, align: 'center' },
      { label: '4', w: 22, align: 'center' },
      { label: '3', w: 22, align: 'center' },
      { label: '2', w: 22, align: 'center' },
      { label: '1', w: 22, align: 'center' },
    ];

    const headerH = 22;
    const drawInstrumenHeader = (y) => {
      doc.rect(left, y, contentW, headerH).fill('#0f5c52');
      let cx = left;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
      for (const c of cols) {
        doc.text(c.label, cx + 3, y + 7, { width: c.w - 6, align: c.align });
        cx += c.w;
      }
      return y + headerH;
    };

    curY = drawInstrumenHeader(curY);
    const maxY = doc.page.height - doc.page.margins.bottom - 20;

    instrumen.forEach((q, idx) => {
      const teksH = doc.font('Helvetica').fontSize(8).heightOfString(q.teks_pertanyaan, { width: cols[1].w - 8 });
      const rowH = Math.max(22, Math.ceil(teksH) + 10);
      if (curY + rowH > maxY) {
        doc.addPage();
        curY = drawInstrumenHeader(doc.page.margins.top);
      }
      if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
      doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

      const vals = [
        { text: String(idx + 1), color: '#475467', bold: false },
        { text: q.teks_pertanyaan, color: '#101828', bold: false },
        { text: fmtSkor(q.rata_rata), color: '#0f5c52', bold: true },
        { text: q.persen_kepuasan !== null ? `${q.persen_kepuasan}%` : '—', color: '#475467', bold: false },
        { text: q.predikat?.label || '—', color: '#101828', bold: false },
        { text: String(q.distribusi[5] || 0), color: '#166534', bold: false },
        { text: String(q.distribusi[4] || 0), color: '#2d8a6e', bold: false },
        { text: String(q.distribusi[3] || 0), color: '#9a6700', bold: false },
        { text: String(q.distribusi[2] || 0), color: '#b54708', bold: false },
        { text: String(q.distribusi[1] || 0), color: '#b42318', bold: false },
      ];
      let cx = left;
      vals.forEach((v, ci) => {
        doc
          .font(v.bold ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(7.8)
          .fillColor(v.color)
          .text(v.text, cx + 3, curY + 5, { width: cols[ci].w - 6, align: cols[ci].align });
        cx += cols[ci].w;
      });
      curY += rowH;
    });

    // Daftar Masukan & Komentar Anonim
    curY += 16;
    if (curY + 40 > maxY) {
      doc.addPage();
      curY = doc.page.margins.top;
    }
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#101828').text('B. Masukan & Komentar Peserta (Anonim)', left, curY);
    curY = doc.y + 6;

    if (!komentar || komentar.length === 0) {
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#667085').text('Belum ada komentar tertulis dari peserta.', left, curY);
      curY = doc.y + 8;
    } else {
      komentar.forEach((k, idx) => {
        const headerLine = `${idx + 1}. ${k.nama_kelas || lingkup} · ${fmtTanggalId(k.tanggal_isi)}${k.rerata_skor !== null ? ` · Skor ★ ${fmtSkor(k.rerata_skor)}` : ''}`;
        const bodyText = `“${k.komentar}”`;
        const bodyH = doc.font('Helvetica').fontSize(8.2).heightOfString(bodyText, { width: contentW - 16 });
        const cardH = Math.ceil(bodyH) + 24;

        if (curY + cardH > maxY) {
          doc.addPage();
          curY = doc.page.margins.top;
        }
        doc.roundedRect(left, curY, contentW, cardH, 4).fillAndStroke('#f9fafb', '#e4e7ec');
        doc.font('Helvetica-Bold').fontSize(7.8).fillColor('#475467').text(headerLine, left + 8, curY + 6, { width: contentW - 16 });
        doc.font('Helvetica').fontSize(8.2).fillColor('#101828').text(bodyText, left + 8, curY + 18, { width: contentW - 16 });
        curY += cardH + 6;
      });
    }

    drawSignature(doc, curY, right, namaPengajar, 'Dosen Pengajar,');
    drawFooter(doc, left, contentW);
    doc.end();
  });
}

/**
 * Buat buffer PDF Rekapitulasi Kuesioner Evaluasi Pengajar untuk Admin UPT (A4 Portrait).
 * @param {object} data { ringkasan, rekap_pengajar, rekap_kelas }
 * @returns {Promise<Buffer>}
 */
export function buatPdfRekapKuesionerAdmin(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 42, bottom: 48, left: 40, right: 40 },
      bufferPages: true,
      info: {
        Title: 'Laporan Rekapitulasi Kuesioner Evaluasi Pengajar - UPT Bahasa UNIDHA',
        Author: 'UPT Bahasa Universitas Dharma Andalas',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { ringkasan, rekap_pengajar: rekapPengajar, rekap_kelas: rekapKelas } = data;
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentW = right - left;
    const maxY = doc.page.height - doc.page.margins.bottom - 20;

    let curY = drawKop(doc, left, right, contentW, 'REKAPITULASI KUESIONER EVALUASI PENGAJAR');

    // 4 Kartu Ringkasan
    const kotak = [
      { label: 'Instrumen Aktif', nilai: `${ringkasan.pertanyaan_aktif} / ${ringkasan.total_pertanyaan}`, warna: '#101828' },
      { label: 'Total Kuesioner Terisi', nilai: String(ringkasan.total_isian_kuesioner), warna: '#0f5c52' },
      { label: 'Dosen Terevaluasi', nilai: String(rekapPengajar.length), warna: '#166534' },
      { label: 'Kelas Aktif', nilai: String(rekapKelas.length), warna: '#101828' },
    ];
    const gap = 8;
    const boxW = (contentW - gap * 3) / 4;
    const boxH = 38;
    kotak.forEach((k, i) => {
      const bx = left + i * (boxW + gap);
      doc.roundedRect(bx, curY, boxW, boxH, 5).fillAndStroke('#f8faf9', '#d0d5dd');
      doc.font('Helvetica').fontSize(7.5).fillColor('#667085').text(k.label, bx + 8, curY + 6, { width: boxW - 16 });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(k.warna).text(k.nilai, bx + 8, curY + 19, { width: boxW - 16 });
    });
    curY += boxH + 16;

    // Bagian A: Rekap per Dosen Pengajar
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#101828').text('A. Rekapitulasi Evaluasi per Dosen Pengajar', left, curY);
    curY = doc.y + 6;

    const colsDosen = [
      { label: 'No', w: 24, align: 'center' },
      { label: 'Nama Dosen Pengajar', w: 145, align: 'left' },
      { label: 'Kelas Diampu', w: contentW - 24 - 145 - 56 - 56 - 42 - 74, align: 'left' },
      { label: 'Responden', w: 56, align: 'center' },
      { label: 'Rerata', w: 56, align: 'center' },
      { label: '%', w: 42, align: 'center' },
      { label: 'Predikat', w: 74, align: 'center' },
    ];

    const drawHeader = (cols, y) => {
      doc.rect(left, y, contentW, 22).fill('#0f5c52');
      let cx = left;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');
      for (const c of cols) {
        doc.text(c.label, cx + 4, y + 7, { width: c.w - 8, align: c.align });
        cx += c.w;
      }
      return y + 22;
    };

    curY = drawHeader(colsDosen, curY);
    if (rekapPengajar.length === 0) {
      doc.rect(left, curY, contentW, 24).strokeColor('#d0d5dd').lineWidth(0.5).stroke();
      doc.font('Helvetica-Oblique').fontSize(8).fillColor('#667085').text('Belum ada evaluasi dosen yang masuk.', left, curY + 7, {
        width: contentW,
        align: 'center',
      });
      curY += 24;
    } else {
      rekapPengajar.forEach((p, idx) => {
        const kelasTxt = p.kelas?.length ? p.kelas.join(', ') : '—';
        const h1 = doc.font('Helvetica').fontSize(8).heightOfString(p.nama_lengkap, { width: colsDosen[1].w - 8 });
        const h2 = doc.font('Helvetica').fontSize(7.5).heightOfString(kelasTxt, { width: colsDosen[2].w - 8 });
        const rowH = Math.max(21, Math.ceil(Math.max(h1, h2)) + 9);
        if (curY + rowH > maxY) {
          doc.addPage();
          curY = drawHeader(colsDosen, doc.page.margins.top);
        }
        if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
        doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

        const vals = [
          { text: String(idx + 1), color: '#475467', bold: false },
          { text: p.nama_lengkap, color: '#101828', bold: true },
          { text: kelasTxt, color: '#475467', bold: false },
          { text: String(p.responden), color: '#101828', bold: false },
          { text: fmtSkor(p.rerata_skor), color: '#0f5c52', bold: true },
          { text: p.persen_kepuasan !== null ? `${p.persen_kepuasan}%` : '—', color: '#475467', bold: false },
          { text: p.predikat?.label || '—', color: '#166534', bold: true },
        ];
        let cx = left;
        vals.forEach((v, ci) => {
          doc.font(v.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.8).fillColor(v.color).text(v.text, cx + 4, curY + 5, {
            width: colsDosen[ci].w - 8,
            align: colsDosen[ci].align,
          });
          cx += colsDosen[ci].w;
        });
        curY += rowH;
      });
    }

    // Bagian B: Rekap per Kelas
    curY += 16;
    if (curY + 50 > maxY) {
      doc.addPage();
      curY = doc.page.margins.top;
    }
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#101828').text('B. Rekapitulasi Partisipasi & Skor per Kelas', left, curY);
    curY = doc.y + 6;

    const colsKelas = [
      { label: 'No', w: 24, align: 'center' },
      { label: 'Nama Kelas', w: 145, align: 'left' },
      { label: 'Dosen Pengampu', w: contentW - 24 - 145 - 64 - 64 - 58, align: 'left' },
      { label: 'Peserta', w: 64, align: 'center' },
      { label: 'Isian', w: 64, align: 'center' },
      { label: 'Rerata', w: 58, align: 'center' },
    ];

    curY = drawHeader(colsKelas, curY);
    if (rekapKelas.length === 0) {
      doc.rect(left, curY, contentW, 24).strokeColor('#d0d5dd').lineWidth(0.5).stroke();
      doc.font('Helvetica-Oblique').fontSize(8).fillColor('#667085').text('Belum ada kelas aktif.', left, curY + 7, {
        width: contentW,
        align: 'center',
      });
      curY += 24;
    } else {
      rekapKelas.forEach((k, idx) => {
        const pengajarTxt = k.pengajar?.length ? k.pengajar.join(', ') : '—';
        const h1 = doc.font('Helvetica').fontSize(8).heightOfString(k.nama_kelas, { width: colsKelas[1].w - 8 });
        const h2 = doc.font('Helvetica').fontSize(7.5).heightOfString(pengajarTxt, { width: colsKelas[2].w - 8 });
        const rowH = Math.max(21, Math.ceil(Math.max(h1, h2)) + 9);
        if (curY + rowH > maxY) {
          doc.addPage();
          curY = drawHeader(colsKelas, doc.page.margins.top);
        }
        if (idx % 2 === 1) doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
        doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

        const vals = [
          { text: String(idx + 1), color: '#475467', bold: false },
          { text: k.nama_kelas, color: '#101828', bold: true },
          { text: pengajarTxt, color: '#475467', bold: false },
          { text: String(k.peserta), color: '#101828', bold: false },
          { text: String(k.isian_kuesioner), color: '#101828', bold: false },
          { text: fmtSkor(k.rerata_skor), color: '#0f5c52', bold: true },
        ];
        let cx = left;
        vals.forEach((v, ci) => {
          doc.font(v.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.8).fillColor(v.color).text(v.text, cx + 4, curY + 5, {
            width: colsKelas[ci].w - 8,
            align: colsKelas[ci].align,
          });
          cx += colsKelas[ci].w;
        });
        curY += rowH;
      });
    }

    drawSignature(doc, curY, right, 'Kepala UPT Bahasa UNIDHA', 'Mengetahui,');
    drawFooter(doc, left, contentW);
    doc.end();
  });
}
