import test from 'node:test';
import assert from 'node:assert/strict';
import { buatPdfRekapPembayaran } from '../src/services/laporan-pembayaran-pdf.service.js';
import {
  buatPdfLaporanNilai,
  buatPdfLaporanKuesioner,
  buatPdfRekapKuesionerAdmin,
} from '../src/services/laporan-dosen-pdf.service.js';
import {
  buatPdfRekapPresensi,
  buatPdfRekapKelas,
} from '../src/services/rekap-presensi-pdf.service.js';
import {
  formatTanggalInggrisOrdinal,
  buatUrlValidasiSertifikat,
  buatNamaFilePdfSertifikat,
  generatePdfSertifikatToefl,
} from '../src/services/sertifikat-pdf.service.js';

function assertPdfBuffer(buf) {
  assert.ok(Buffer.isBuffer(buf), 'output must be a Buffer');
  assert.ok(buf.length > 500, 'PDF buffer must be non-trivial');
  assert.equal(buf.subarray(0, 5).toString('ascii'), '%PDF-', 'must start with %PDF-');
}

// ─── laporan-pembayaran-pdf.service.js ────────────────────────────────────────

test('buatPdfRekapPembayaran handles empty list and default filters', async () => {
  const buf = await buatPdfRekapPembayaran({
    daftar: [],
    filter: {},
  });
  assertPdfBuffer(buf);
});

test('buatPdfRekapPembayaran renders multi-page table with all statuses, cicilan, and filters', async () => {
  const statuses = ['menunggu', 'terverifikasi', 'ditolak'];
  const daftar = Array.from({ length: 35 }, (_, i) => ({
    status: statuses[i % 3],
    tanggal_unggah: i === 0 ? null : i === 1 ? 'invalid-date' : '2026-12-01T08:00:00Z',
    tanggal_verifikasi: '2026-12-02T09:00:00Z',
    pendaftar: {
      nama_lengkap: `Peserta Pembayaran Ke-${i + 1}`,
      nim: i % 2 === 0 ? `221000${String(i).padStart(2, '0')}` : null,
      email: i % 2 === 1 ? `peserta${i}@unidha.ac.id` : null,
    },
    layanan: { nama: i % 2 === 0 ? 'TOEFL Prediction Batch 1' : 'Pelatihan IELTS Intensif' },
    tagihan: {
      jenis_layanan: i % 3 === 0 ? 'toefl' : i % 3 === 1 ? 'pelatihan' : 'penerjemahan',
      kode_tagihan: `INV-2026-${String(i + 1).padStart(4, '0')}`,
      total_tagihan: 250000,
    },
    cicilan: i % 2 === 0 ? { cicilan_ke: 1, jumlah_cicilan: 2, nominal: 125000 } : null,
  }));

  const buf = await buatPdfRekapPembayaran({
    daftar,
    filter: {
      status: 'terverifikasi',
      jenisLayanan: 'toefl',
      bulan: '2026-12',
      q: 'Peserta',
    },
  });
  assertPdfBuffer(buf);
});

// ─── laporan-dosen-pdf.service.js ─────────────────────────────────────────────

test('buatPdfLaporanNilai renders empty and populated multi-page TOEFL & reguler tables', async () => {
  const emptyBuf = await buatPdfLaporanNilai({
    kelas: { nama_kelas: 'IELTS Reguler A', jenis_pelatihan: 'ielts', tipe_kelas: 'reguler', pengajar: [] },
    peserta: [],
    ringkasan: {
      total: 0,
      sudah_dinilai: 0,
      rerata_pretest: null,
      rerata_akhir: null,
      rerata_selisih: null,
      nilai_terendah: null,
      nilai_tertinggi: null,
    },
    total_sesi: 0,
    namaPencetak: 'Dr. Budi',
  });
  assertPdfBuffer(emptyBuf);

  const peserta = Array.from({ length: 32 }, (_, i) => ({
    nim: `22110${String(i + 1).padStart(3, '0')}`,
    nama_lengkap: `Mahasiswa Evaluasi Ke-${i + 1}`,
    nilai_pretest: i === 0 ? null : 420 + i,
    nilai_akhir: i === 0 ? null : i === 1 ? null : 480 + (i % 5 === 0 ? -100 : i),
    selisih: i === 0 || i === 1 ? null : (i % 5 === 0 ? -40 : 60),
    rincian_pretest: i > 1 ? { nilai_listening: 42, nilai_structure: 41, nilai_reading: 43 } : null,
    rincian_akhir: i > 1 ? { nilai_listening: 50, nilai_structure: 48, nilai_reading: 51 } : null,
  }));

  const fullBuf = await buatPdfLaporanNilai({
    kelas: {
      nama_kelas: 'TOEFL Prep Intensif 1',
      jenis_pelatihan: 'toefl_preparation',
      tipe_kelas: 'intensif',
      pengajar: [{ nama: 'Dr. Siti Aminah' }],
    },
    skala: { mode: 'toefl' },
    peserta,
    ringkasan: {
      total: 32,
      sudah_dinilai: 30,
      rerata_pretest: 435.5,
      rerata_akhir: 505.2,
      rerata_selisih: 69.7,
      nilai_terendah: 380,
      nilai_tertinggi: 560,
    },
    total_sesi: 12,
    namaPencetak: 'Dr. Siti Aminah',
  });
  assertPdfBuffer(fullBuf);
});

test('buatPdfLaporanKuesioner renders with and without komentar across multiple pages', async () => {
  const makeInstrumen = (count) =>
    Array.from({ length: count }, (_, i) => ({
      teks_pertanyaan: `Pertanyaan evaluasi pengajar nomor ${i + 1} tentang penyampaian materi di kelas.`,
      rata_rata: i === 0 ? null : 4.5,
      persen_kepuasan: i === 0 ? null : 90,
      predikat: i === 0 ? null : { label: 'Sangat Baik' },
      distribusi: { 5: 10, 4: 5, 3: 1, 2: 0, 1: 0 },
    }));

  const emptyKomentarBuf = await buatPdfLaporanKuesioner({
    namaPengajar: 'Dr. Ani',
    lingkup: 'Kelas TOEFL A',
    ringkasan: {
      total_responden: 0,
      total_peserta: 20,
      partisipasi_persen: 0,
      predikat: null,
      rerata_skor: null,
      persen_kepuasan: null,
      jumlah_komentar: 0,
    },
    instrumen: makeInstrumen(5),
    komentar: [],
  });
  assertPdfBuffer(emptyKomentarBuf);

  const fullBuf = await buatPdfLaporanKuesioner({
    namaPengajar: 'Dr. Ani',
    lingkup: 'Semua Kelas Semester Ganjil',
    ringkasan: {
      total_responden: 18,
      total_peserta: 20,
      partisipasi_persen: 90,
      predikat: { label: 'Sangat Baik' },
      rerata_skor: 4.65,
      persen_kepuasan: 93,
      jumlah_komentar: 20,
    },
    instrumen: makeInstrumen(22),
    komentar: Array.from({ length: 20 }, (_, i) => ({
      nama_kelas: `Kelas ${i + 1}`,
      tanggal_isi: '2026-12-05T10:00:00Z',
      rerata_skor: i === 0 ? null : 4.8,
      komentar: `Penyampaian materi sangat jelas, interaktif, dan mudah dipahami pada pertemuan ke-${i + 1}.`,
    })),
  });
  assertPdfBuffer(fullBuf);
});

test('buatPdfRekapKuesionerAdmin renders empty and multi-page admin summaries', async () => {
  const emptyBuf = await buatPdfRekapKuesionerAdmin({
    ringkasan: { pertanyaan_aktif: 0, total_pertanyaan: 0, total_isian_kuesioner: 0 },
    rekap_pengajar: [],
    rekap_kelas: [],
  });
  assertPdfBuffer(emptyBuf);

  const fullBuf = await buatPdfRekapKuesionerAdmin({
    ringkasan: { pertanyaan_aktif: 10, total_pertanyaan: 12, total_isian_kuesioner: 150 },
    rekap_pengajar: Array.from({ length: 28 }, (_, i) => ({
      nama_lengkap: `Dosen Pengajar ${i + 1}, M.Pd.`,
      kelas: i % 2 === 0 ? ['TOEFL A', 'IELTS B'] : [],
      responden: 15,
      rerata_skor: i === 0 ? null : 4.4,
      persen_kepuasan: i === 0 ? null : 88,
      predikat: i === 0 ? null : { label: 'Baik' },
    })),
    rekap_kelas: Array.from({ length: 25 }, (_, i) => ({
      nama_kelas: `Kelas Pelatihan ${i + 1}`,
      pengajar: i % 2 === 0 ? ['Dr. Budi'] : [],
      peserta: 20,
      isian_kuesioner: 18,
      rerata_skor: i === 0 ? null : 4.6,
    })),
  });
  assertPdfBuffer(fullBuf);
});

// ─── rekap-presensi-pdf.service.js ────────────────────────────────────────────

test('buatPdfRekapPresensi renders empty and multi-page attendance lists', async () => {
  const basePertemuan = {
    pertemuan_ke: 3,
    topik: 'Listening Comprehension',
    hari: 'Senin',
    tanggal: '2026-12-07',
    jam_mulai: '08:00',
    jam_selesai: '10:00',
    ruang: 'Lab Bahasa 1',
    kelas: {
      nama_kelas: 'TOEFL Reguler 1',
      jenis_pelatihan: 'toefl',
      tipe_kelas: 'reguler',
    },
  };

  const emptyBuf = await buatPdfRekapPresensi({
    pertemuan: { ...basePertemuan, ruang: 'Ruang 201', tanggal: null, topik: null },
    peserta: [],
    ringkasan: { total: 0, hadir: 0, izin: 0, sakit: 0, alpha: 0 },
    nama_pengajar: null,
  });
  assertPdfBuffer(emptyBuf);

  const statuses = ['hadir', 'izin', 'sakit', 'alpha'];
  const peserta = Array.from({ length: 36 }, (_, i) => ({
    nim: `22120${String(i + 1).padStart(3, '0')}`,
    nama_lengkap: `Peserta Presensi ${i + 1}`,
    status: statuses[i % 4],
    waktu: i % 4 === 3 ? null : '2026-12-07T01:15:00Z',
  }));

  const fullBuf = await buatPdfRekapPresensi({
    pertemuan: {
      ...basePertemuan,
      kelas: { ...basePertemuan.kelas, tipe_kelas: 'intensif' },
    },
    peserta,
    ringkasan: { total: 36, hadir: 9, izin: 9, sakit: 9, alpha: 9 },
    nama_pengajar: 'Yalmiadi, S.S., M.Pd.',
  });
  assertPdfBuffer(fullBuf);
});

test('buatPdfRekapKelas renders empty, normal, and >24 meeting landscape reports', async () => {
  const emptyBuf = await buatPdfRekapKelas({
    kelas: { nama_kelas: 'Conversation A', jenis_pelatihan: 'conversation', tipe_kelas: 'reguler' },
    pengajarList: [],
    pertemuan: [],
    peserta: [],
    totalSesi: 0,
    namaPencetak: 'Admin UPT',
  });
  assertPdfBuffer(emptyBuf);

  const pertemuan = Array.from({ length: 26 }, (_, i) => ({
    id_pertemuan: i + 1,
    pertemuan_ke: i + 1,
  }));
  const statuses = ['hadir', 'izin', 'sakit', 'alpha', null];
  const peserta = Array.from({ length: 30 }, (_, i) => {
    const per_pertemuan = {};
    for (const p of pertemuan) {
      per_pertemuan[p.id_pertemuan] = statuses[(i + p.pertemuan_ke) % statuses.length];
    }
    return {
      nim: `22130${String(i + 1).padStart(3, '0')}`,
      nama_lengkap: `Peserta Kelas Rekap ${i + 1}`,
      per_pertemuan,
      hadir: 12,
      izin: 2,
      sakit: 1,
      alpha: 3,
      persen: i === 0 ? null : 75,
    };
  });

  const fullBuf = await buatPdfRekapKelas({
    kelas: { nama_kelas: 'TOEFL Intensif B', jenis_pelatihan: 'toefl_preparation', tipe_kelas: 'intensif' },
    pengajarList: ['Dr. A', 'Dr. B'],
    pertemuan,
    peserta,
    totalSesi: 18,
    namaPencetak: 'Dr. A',
  });
  assertPdfBuffer(fullBuf);
});

// ─── sertifikat-pdf.service.js ────────────────────────────────────────────────

test('sertifikat-pdf helpers format dates, URLs, and filenames properly', () => {
  assert.equal(formatTanggalInggrisOrdinal(null), '-');
  assert.equal(formatTanggalInggrisOrdinal('not-a-date'), '-');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-01T00:00:00Z'), 'March 1st, 2025');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-02T00:00:00Z'), 'March 2nd, 2025');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-03T00:00:00Z'), 'March 3rd, 2025');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-11T00:00:00Z'), 'March 11th, 2025');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-12T00:00:00Z'), 'March 12th, 2025');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-13T00:00:00Z'), 'March 13th, 2025');
  assert.equal(formatTanggalInggrisOrdinal('2025-03-21T00:00:00Z'), 'March 21st, 2025');
  assert.equal(
    formatTanggalInggrisOrdinal(new Date('2025-03-16T05:00:00Z'), { mode: 'timestamp' }),
    'March 16th, 2025',
  );

  assert.equal(
    buatUrlValidasiSertifikat('ABC-123', 'https://upt.unidha.ac.id///'),
    'https://upt.unidha.ac.id/validasi-sertifikat/ABC-123',
  );
  assert.equal(
    buatNamaFilePdfSertifikat('001/UPT/2026', 'Budi Santoso'),
    'Sertifikat-TOEFL-001-UPT-2026-Budi-Santoso.pdf',
  );
});

test('generatePdfSertifikatToefl generates valid PDF for short, medium, and very long participant names', async () => {
  const baseData = {
    no_sertifikat: '001/UPT-BHS/UNIDHA/XII/2026',
    kode_verifikasi: 'VERIF-TOEFL-2026-0001',
    nama_peserta: 'Budi Santoso',
    nama_sesi: 'TOEFL Desember 2026',
    tanggal_ujian: new Date('2026-12-10T00:00:00Z'),
    tanggal_terbit: new Date('2026-12-12T04:00:00Z'),
    berlaku_sampai: new Date('2028-12-10T00:00:00Z'),
    raw_listening: 42,
    raw_structure: 35,
    raw_reading: 44,
    nilai_listening: 57,
    nilai_structure: 58,
    nilai_reading: 59,
    skor_toefl: 580,
  };

  const buf1 = await generatePdfSertifikatToefl(baseData, { frontendUrl: 'https://upt.unidha.ac.id' });
  assertPdfBuffer(buf1);

  const buf2 = await generatePdfSertifikatToefl({
    ...baseData,
    nama_peserta: 'Muhammad Alexander Wijaya Kusuma', // > 26 chars
    tanggal_ujian: null,
    berlaku_sampai: null,
    raw_listening: null,
    nilai_listening: 55.5,
  });
  assertPdfBuffer(buf2);

  const buf3 = await generatePdfSertifikatToefl({
    ...baseData,
    nama_peserta: 'Muhammad Alexander Wijaya Kusuma Negara Pratama', // > 36 chars
    skor_toefl: 'invalid',
  });
  assertPdfBuffer(buf3);
});
