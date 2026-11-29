import PDFDocument from 'pdfkit';

const LABEL_STATUS = {
  hadir: 'Hadir',
  izin: 'Izin',
  sakit: 'Sakit',
  alpha: 'Alpha',
};

const WARNA_STATUS = {
  hadir: '#166534',
  izin: '#9a6700',
  sakit: '#0f5c52',
  alpha: '#b42318',
};

const LABEL_JENIS = {
  toefl_preparation: 'TOEFL Preparation',
  toefl: 'TOEFL',
  ielts: 'IELTS',
  conversation: 'Conversation',
};

const fmtTanggalPanjang = (iso) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '—';

const fmtWaktuWib = (date) =>
  date
    ? `${new Date(date).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
      })} WIB`
    : '—';

/**
 * Buat buffer PDF Laporan Rekap Presensi satu pertemuan (A4 Portrait).
 * @param {object} data Hasil bentukDetail(p) ditambah nama_pengajar.
 * @returns {Promise<Buffer>}
 */
export function buatPdfRekapPresensi(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 48, left: 44, right: 44 },
      bufferPages: true,
      info: {
        Title: `Rekap Presensi Pertemuan ${data.pertemuan.pertemuan_ke} - ${data.pertemuan.kelas.nama_kelas}`,
        Author: 'UPT Bahasa Universitas Dharma Andalas',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { pertemuan: p, peserta, ringkasan, nama_pengajar: namaPengajar } = data;
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentW = right - left;

    // ── Kop Surat ──────────────────────────────────────────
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

    // ── Judul Dokumen ──────────────────────────────────────
    doc
      .fillColor('#101828')
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('LAPORAN REKAP PRESENSI PERTEMUAN', left, lineY + 14, { width: contentW, align: 'center' });

    // ── Metadata Pertemuan ─────────────────────────────────
    const metaTop = doc.y + 12;
    const colMid = left + contentW / 2 + 8;
    const jenisLabel = LABEL_JENIS[p.kelas.jenis_pelatihan] || p.kelas.jenis_pelatihan;
    const ruangLabel = p.ruang ? (/^ruang/i.test(p.ruang) ? p.ruang : `Ruang ${p.ruang}`) : '—';

    const kiri = [
      ['Nama Kelas', p.kelas.nama_kelas],
      ['Program', `${jenisLabel} (${p.kelas.tipe_kelas === 'intensif' ? 'Intensif' : 'Reguler'})`],
      ['Pertemuan', `Ke-${p.pertemuan_ke}${p.topik ? ` · ${p.topik}` : ''}`],
    ];
    const kanan = [
      ['Hari / Tanggal', `${p.hari}, ${fmtTanggalPanjang(p.tanggal)}`],
      ['Waktu & Ruang', `${p.jam_mulai}–${p.jam_selesai} WIB · ${ruangLabel}`],
      ['Dosen Pengampu', namaPengajar || '—'],
    ];

    const drawMetaCol = (items, startX, startY, maxW) => {
      let y = startY;
      for (const [label, val] of items) {
        doc.font('Helvetica').fontSize(8.5).fillColor('#667085').text(label, startX, y, { width: 78 });
        doc.font('Helvetica').fontSize(8.5).fillColor('#101828').text(':', startX + 78, y, { width: 8 });
        const valY = y;
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#101828').text(String(val), startX + 86, valY, { width: maxW - 86 });
        y = Math.max(y + 15, doc.y + 4);
      }
      return y;
    };

    const yKiri = drawMetaCol(kiri, left, metaTop, contentW / 2 - 4);
    const yKanan = drawMetaCol(kanan, colMid, metaTop, contentW / 2 - 8);
    let curY = Math.max(yKiri, yKanan) + 8;

    // ── Kartu Ringkasan Kehadiran ──────────────────────────
    const persenHadir = ringkasan.total > 0 ? Math.round((ringkasan.hadir / ringkasan.total) * 100) : 0;
    const kotak = [
      { label: 'Total Peserta', nilai: String(ringkasan.total), warna: '#101828' },
      { label: 'Hadir', nilai: `${ringkasan.hadir} (${persenHadir}%)`, warna: WARNA_STATUS.hadir },
      { label: 'Izin', nilai: String(ringkasan.izin), warna: WARNA_STATUS.izin },
      { label: 'Sakit', nilai: String(ringkasan.sakit), warna: WARNA_STATUS.sakit },
      { label: 'Alpha', nilai: String(ringkasan.alpha), warna: WARNA_STATUS.alpha },
    ];
    const gap = 8;
    const boxW = (contentW - gap * (kotak.length - 1)) / kotak.length;
    const boxH = 40;

    kotak.forEach((k, i) => {
      const bx = left + i * (boxW + gap);
      doc.roundedRect(bx, curY, boxW, boxH, 5).fillAndStroke('#f8faf9', '#d0d5dd');
      doc.font('Helvetica').fontSize(7.5).fillColor('#667085').text(k.label, bx + 8, curY + 7, { width: boxW - 16 });
      doc.font('Helvetica-Bold').fontSize(11).fillColor(k.warna).text(k.nilai, bx + 8, curY + 20, { width: boxW - 16 });
    });

    curY += boxH + 14;

    // ── Tabel Daftar Kehadiran ─────────────────────────────
    const cols = [
      { key: 'no', label: 'No', w: 32, align: 'center' },
      { key: 'nim', label: 'NIM', w: 92, align: 'left' },
      { key: 'nama', label: 'Nama Lengkap', w: contentW - 32 - 92 - 80 - 110, align: 'left' },
      { key: 'status', label: 'Kehadiran', w: 80, align: 'center' },
      { key: 'waktu', label: 'Waktu Tercatat', w: 110, align: 'left' },
    ];

    const headerH = 24;
    const drawTableHeader = (y) => {
      doc.rect(left, y, contentW, headerH).fill('#0f5c52');
      let cx = left;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff');
      for (const c of cols) {
        doc.text(c.label, cx + 6, y + 7, { width: c.w - 12, align: c.align });
        cx += c.w;
      }
      return y + headerH;
    };

    curY = drawTableHeader(curY);
    const maxY = doc.page.height - doc.page.margins.bottom - 24;

    if (peserta.length === 0) {
      doc.rect(left, curY, contentW, 28).strokeColor('#d0d5dd').lineWidth(0.5).stroke();
      doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#667085').text('Belum ada peserta terverifikasi pada kelas ini.', left, curY + 9, {
        width: contentW,
        align: 'center',
      });
      curY += 28;
    } else {
      peserta.forEach((d, idx) => {
        const namaText = d.nama_lengkap || '—';
        const namaHeight = doc.font('Helvetica').fontSize(8.5).heightOfString(namaText, { width: cols[2].w - 12 });
        const rowH = Math.max(22, Math.ceil(namaHeight) + 10);

        if (curY + rowH > maxY) {
          doc.addPage();
          curY = drawTableHeader(doc.page.margins.top);
        }

        if (idx % 2 === 1) {
          doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
        }
        doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

        const st = d.status || 'alpha';
        const values = [
          { text: String(idx + 1), color: '#475467', bold: false },
          { text: d.nim || '—', color: '#475467', bold: false },
          { text: namaText, color: '#101828', bold: false },
          { text: LABEL_STATUS[st] || 'Alpha', color: WARNA_STATUS[st] || '#101828', bold: true },
          { text: fmtWaktuWib(d.waktu), color: '#475467', bold: false },
        ];

        let cx = left;
        values.forEach((v, ci) => {
          const c = cols[ci];
          doc
            .font(v.bold ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(8.5)
            .fillColor(v.color)
            .text(v.text, cx + 6, curY + 6, { width: c.w - 12, align: c.align });
          cx += c.w;
        });

        curY += rowH;
      });
    }

    // ── Blok Tanda Tangan Dosen ────────────────────────────
    const sigBlockH = 92;
    if (curY + sigBlockH > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      curY = doc.page.margins.top;
    } else {
      curY += 24;
    }

    const sigX = right - 190;
    const tanggalCetak = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });

    doc.font('Helvetica').fontSize(8.5).fillColor('#101828');
    doc.text(`Padang, ${tanggalCetak}`, sigX, curY, { width: 190, align: 'center' });
    doc.text('Dosen Pengampu,', sigX, curY + 13, { width: 190, align: 'center' });
    doc.moveTo(sigX + 16, curY + 66).lineTo(sigX + 174, curY + 66).lineWidth(0.6).strokeColor('#98a2b3').stroke();
    doc.font('Helvetica-Bold').fontSize(8.5).text(namaPengajar || 'Dosen Pengampu', sigX, curY + 71, { width: 190, align: 'center' });

    // ── Footer Nomor Halaman ───────────────────────────────
    const range = doc.bufferedPageRange();
    const waktuCetak = fmtWaktuWib(new Date());
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const footY = doc.page.height - 28;
      doc.font('Helvetica').fontSize(7.5).fillColor('#98a2b3');
      doc.text(`Dicetak melalui SIM UPT Bahasa UNIDHA · ${waktuCetak}`, left, footY, { width: contentW * 0.7, align: 'left', lineBreak: false });
      doc.text(`Halaman ${i + 1} dari ${range.count}`, left, footY, { width: contentW, align: 'right', lineBreak: false });
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}

const KODE_STATUS = {
  hadir: 'H',
  izin: 'I',
  sakit: 'S',
  alpha: 'A',
};

/**
 * Buat buffer PDF Laporan Rekap Presensi seluruh pertemuan dalam 1 kelas (A4 Landscape).
 * @param {object} data { kelas, pengajarList, pertemuan, peserta, totalSesi, namaPencetak }
 * @returns {Promise<Buffer>}
 */
export function buatPdfRekapKelas(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margins: { top: 34, bottom: 40, left: 32, right: 32 },
      bufferPages: true,
      info: {
        Title: `Rekap Presensi Kelas - ${data.kelas.nama_kelas}`,
        Author: 'UPT Bahasa Universitas Dharma Andalas',
      },
    });

    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { kelas, pengajarList, pertemuan, peserta, totalSesi, namaPencetak } = data;
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const contentW = right - left; // ~778pt on A4 landscape

    // ── Kop Surat ──────────────────────────────────────────
    doc
      .fillColor('#0f5c52')
      .font('Helvetica-Bold')
      .fontSize(12.5)
      .text('UPT BAHASA UNIVERSITAS DHARMA ANDALAS', left, doc.y, { width: contentW, align: 'center' });

    doc
      .fillColor('#475467')
      .font('Helvetica')
      .fontSize(8)
      .text('Jl. Sawahan No. 103 A, Simpang Haru, Padang · Sistem Informasi Layanan UPT Bahasa', left, doc.y + 1, {
        width: contentW,
        align: 'center',
      });

    const lineY = doc.y + 6;
    doc.moveTo(left, lineY).lineTo(right, lineY).lineWidth(1.4).strokeColor('#0f5c52').stroke();
    doc.moveTo(left, lineY + 2.2).lineTo(right, lineY + 2.2).lineWidth(0.5).strokeColor('#0f5c52').stroke();

    // ── Judul & Metadata ───────────────────────────────────
    doc
      .fillColor('#101828')
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('LAPORAN REKAP PRESENSI KELAS PELATIHAN', left, lineY + 10, { width: contentW, align: 'center' });

    const jenisLabel = LABEL_JENIS[kelas.jenis_pelatihan] || kelas.jenis_pelatihan;
    const tipeLabel = kelas.tipe_kelas === 'intensif' ? 'Intensif' : 'Reguler';
    const pengajarStr = pengajarList.length ? pengajarList.join(', ') : (namaPencetak || '—');

    const metaY = doc.y + 8;
    const metaMid = left + contentW * 0.52;
    doc.font('Helvetica').fontSize(8).fillColor('#667085').text('Nama Kelas', left, metaY, { width: 72 });
    doc.fillColor('#101828').font('Helvetica-Bold').text(`: ${kelas.nama_kelas} (${jenisLabel} · ${tipeLabel})`, left + 72, metaY, { width: contentW * 0.5 - 74 });

    doc.font('Helvetica').fontSize(8).fillColor('#667085').text('Dosen Pengampu', left, metaY + 13, { width: 72 });
    doc.fillColor('#101828').font('Helvetica-Bold').text(`: ${pengajarStr}`, left + 72, metaY + 13, { width: contentW * 0.5 - 74 });

    doc.font('Helvetica').fontSize(8).fillColor('#667085').text('Jumlah Peserta', metaMid, metaY, { width: 84 });
    doc.fillColor('#101828').font('Helvetica-Bold').text(`: ${peserta.length} peserta terverifikasi`, metaMid + 84, metaY, { width: right - (metaMid + 84) });

    doc.font('Helvetica').fontSize(8).fillColor('#667085').text('Progress Pertemuan', metaMid, metaY + 13, { width: 84 });
    doc.fillColor('#101828').font('Helvetica-Bold').text(`: ${totalSesi} dari ${pertemuan.length} pertemuan tercatat`, metaMid + 84, metaY + 13, { width: right - (metaMid + 84) });

    let curY = metaY + 32;

    // ── Lebar Kolom Dinamis ────────────────────────────────
    const jmlPertemuan = pertemuan.length;
    const noW = 24;
    const nimW = 66;
    const sumW = 22; // H, I, S, A masing-masing
    const pctW = 34;
    const fixedSummaryW = sumW * 4 + pctW;
    // Batasi maksimal 24 kolom pertemuan per halaman agar tetap terbaca jelas
    const maxCols = Math.min(jmlPertemuan, 24);
    const pColW = maxCols > 0 ? Math.min(24, Math.max(16, Math.floor((contentW - noW - nimW - 140 - fixedSummaryW) / maxCols))) : 0;
    const namaW = Math.max(120, contentW - noW - nimW - pColW * maxCols - fixedSummaryW);

    const pertemuanTampil = pertemuan.slice(0, maxCols);
    const headerH = 22;

    const drawHeader = (y) => {
      doc.rect(left, y, contentW, headerH).fill('#0f5c52');
      let cx = left;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#ffffff');

      doc.text('No', cx + 2, y + 7, { width: noW - 4, align: 'center' });
      cx += noW;
      doc.text('NIM', cx + 4, y + 7, { width: nimW - 8, align: 'left' });
      cx += nimW;
      doc.text('Nama Lengkap', cx + 4, y + 7, { width: namaW - 8, align: 'left' });
      cx += namaW;

      for (const p of pertemuanTampil) {
        doc.text(`P${p.pertemuan_ke}`, cx + 1, y + 7, { width: pColW - 2, align: 'center' });
        cx += pColW;
      }

      for (const lbl of ['H', 'I', 'S', 'A']) {
        doc.text(lbl, cx + 1, y + 7, { width: sumW - 2, align: 'center' });
        cx += sumW;
      }
      doc.text('%', cx + 1, y + 7, { width: pctW - 2, align: 'center' });

      return y + headerH;
    };

    curY = drawHeader(curY);
    const maxY = doc.page.height - doc.page.margins.bottom - 26;

    if (peserta.length === 0) {
      doc.rect(left, curY, contentW, 26).strokeColor('#d0d5dd').lineWidth(0.5).stroke();
      doc.font('Helvetica-Oblique').fontSize(8).fillColor('#667085').text('Belum ada peserta terverifikasi pada kelas ini.', left, curY + 8, {
        width: contentW,
        align: 'center',
      });
      curY += 26;
    } else {
      peserta.forEach((d, idx) => {
        const namaText = d.nama_lengkap || '—';
        const namaH = doc.font('Helvetica').fontSize(7.5).heightOfString(namaText, { width: namaW - 8 });
        const rowH = Math.max(19, Math.ceil(namaH) + 8);

        if (curY + rowH > maxY) {
          doc.addPage();
          curY = drawHeader(doc.page.margins.top);
        }

        if (idx % 2 === 1) {
          doc.rect(left, curY, contentW, rowH).fill('#f9fafb');
        }
        doc.rect(left, curY, contentW, rowH).strokeColor('#e4e7ec').lineWidth(0.5).stroke();

        let cx = left;
        const textY = curY + 5;

        doc.font('Helvetica').fontSize(7.5).fillColor('#475467').text(String(idx + 1), cx + 2, textY, { width: noW - 4, align: 'center' });
        cx += noW;
        doc.text(d.nim || '—', cx + 4, textY, { width: nimW - 8, align: 'left' });
        cx += nimW;
        doc.fillColor('#101828').text(namaText, cx + 4, textY, { width: namaW - 8, align: 'left' });
        cx += namaW;

        for (const p of pertemuanTampil) {
          const st = d.per_pertemuan[p.id_pertemuan];
          if (st) {
            doc
              .font('Helvetica-Bold')
              .fontSize(7.5)
              .fillColor(WARNA_STATUS[st] || '#101828')
              .text(KODE_STATUS[st] || 'A', cx + 1, textY, { width: pColW - 2, align: 'center' });
          } else {
            doc
              .font('Helvetica')
              .fontSize(7.5)
              .fillColor('#98a2b3')
              .text('-', cx + 1, textY, { width: pColW - 2, align: 'center' });
          }
          cx += pColW;
        }

        doc.font('Helvetica-Bold').fontSize(7.5);
        doc.fillColor(WARNA_STATUS.hadir).text(String(d.hadir), cx + 1, textY, { width: sumW - 2, align: 'center' });
        cx += sumW;
        doc.fillColor(WARNA_STATUS.izin).text(String(d.izin), cx + 1, textY, { width: sumW - 2, align: 'center' });
        cx += sumW;
        doc.fillColor(WARNA_STATUS.sakit).text(String(d.sakit), cx + 1, textY, { width: sumW - 2, align: 'center' });
        cx += sumW;
        doc.fillColor(WARNA_STATUS.alpha).text(String(d.alpha), cx + 1, textY, { width: sumW - 2, align: 'center' });
        cx += sumW;
        doc.fillColor('#101828').text(d.persen === null ? '—' : `${d.persen}%`, cx + 1, textY, { width: pctW - 2, align: 'center' });

        curY += rowH;
      });
    }

    // ── Keterangan & Tanda Tangan ──────────────────────────
    curY += 8;
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor('#667085')
      .text(
        `Keterangan: H = Hadir, I = Izin, S = Sakit, A = Alpha, - = Pertemuan belum berlangsung / belum dicatat.${
          jmlPertemuan > maxCols ? ` (Menampilkan P1–P${maxCols} dari ${jmlPertemuan} pertemuan; total H/I/S/A dihitung dari seluruh pertemuan.)` : ''
        }`,
        left,
        curY,
        { width: contentW },
      );

    const sigBlockH = 82;
    if (curY + sigBlockH + 14 > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      curY = doc.page.margins.top;
    } else {
      curY += 16;
    }

    const sigX = right - 200;
    const tanggalCetak = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    });

    doc.font('Helvetica').fontSize(8).fillColor('#101828');
    doc.text(`Padang, ${tanggalCetak}`, sigX, curY, { width: 200, align: 'center' });
    doc.text('Dosen Pengampu,', sigX, curY + 12, { width: 200, align: 'center' });
    doc.moveTo(sigX + 18, curY + 58).lineTo(sigX + 182, curY + 58).lineWidth(0.6).strokeColor('#98a2b3').stroke();
    doc.font('Helvetica-Bold').fontSize(8).text(namaPencetak || pengajarStr, sigX, curY + 63, { width: 200, align: 'center' });

    // ── Footer Nomor Halaman ───────────────────────────────
    const range = doc.bufferedPageRange();
    const waktuCetak = fmtWaktuWib(new Date());
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const footY = doc.page.height - 24;
      doc.font('Helvetica').fontSize(7.5).fillColor('#98a2b3');
      doc.text(`Dicetak melalui SIM UPT Bahasa UNIDHA · ${waktuCetak}`, left, footY, { width: contentW * 0.7, align: 'left', lineBreak: false });
      doc.text(`Halaman ${i + 1} dari ${range.count}`, left, footY, { width: contentW, align: 'right', lineBreak: false });
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });
}
