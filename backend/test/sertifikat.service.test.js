import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buatKodeVerifikasi,
  buatHasilRingkasToefl,
  cekKedaluwarsaWIB,
  evaluasiKelayakanSertifikatToefl,
  ekstrakUrutanNomorSertifikat,
  formatNomorSertifikatToefl,
  hitungBerlakuSampaiDuaTahun,
  normalisasiInputValidasi,
} from '../src/services/sertifikat.service.js';

test('normalisasiInputValidasi trims ordinary values and extracts QR URL parameters', () => {
  assert.equal(normalisasiInputValidasi('  SPTFT/001  '), 'SPTFT/001');
  assert.equal(normalisasiInputValidasi('https://upt.test/scan?kode_verifikasi=abc123'), 'abc123');
  assert.equal(normalisasiInputValidasi('https://upt.test/validasi-sertifikat/nomor%2F123'), 'nomor/123');
  assert.equal(normalisasiInputValidasi(null), '');
});

test('cekKedaluwarsaWIB treats the expiration date as inclusive', () => {
  const nowWib = { tanggal: new Date('2026-06-08T00:00:00.000Z'), menit: 600 };
  assert.equal(cekKedaluwarsaWIB('2026-06-07', nowWib), true);
  assert.equal(cekKedaluwarsaWIB('2026-06-08', nowWib), false);
  assert.equal(cekKedaluwarsaWIB('invalid', nowWib), false);
});

test('certificate numbers use WIB calendar dates and reject invalid sequence values', () => {
  assert.equal(
    formatNomorSertifikatToefl(1, new Date('2025-12-31T17:00:00.000Z')),
    '001/SPTFT/MB/UPT-BAHASA/UNIDHA/I/2026',
  );
  assert.equal(ekstrakUrutanNomorSertifikat(' 015/SPTFT/UNIDHA/V/2026'), 15);
  assert.equal(ekstrakUrutanNomorSertifikat('invalid'), 0);
  assert.throws(() => formatNomorSertifikatToefl(0), /bilangan bulat positif/);
});

test('certificate expiry is two calendar years and handles leap-day issuance', () => {
  assert.equal(
    hitungBerlakuSampaiDuaTahun(new Date('2024-02-29T12:00:00.000Z')).toISOString(),
    '2026-02-28T00:00:00.000Z',
  );
  assert.match(buatKodeVerifikasi(), /^[a-f0-9]{64}$/);
});

test('TOEFL certificate summary validates and formats the stored score', () => {
  assert.equal(buatHasilRingkasToefl(500), 'Skor TOEFL: 500');
  assert.equal(buatHasilRingkasToefl(500.126), 'Skor TOEFL: 500.13');
  assert.throws(() => buatHasilRingkasToefl('x'), /Skor TOEFL tidak valid/);
});

test('eligibility requires completed session, verified attendance, and all score fields', () => {
  const sesi = { status: 'selesai' };
  const pendaftaran = {
    status: 'terverifikasi',
    status_kehadiran: 'hadir',
    raw_listening: 25,
    raw_structure: 20,
    raw_reading: 24,
    nilai_listening: 48,
    nilai_structure: 44,
    nilai_reading: 43,
    skor_toefl: 450,
    id_sertifikat: null,
  };
  assert.deepEqual(evaluasiKelayakanSertifikatToefl(sesi, pendaftaran), {
    eligible: true,
    sudah_terbit: false,
    alasan_tidak_eligible: null,
    daftar_alasan: [],
  });
  assert.equal(evaluasiKelayakanSertifikatToefl(sesi, {
    ...pendaftaran,
    id_sertifikat: 8,
  }).sudah_terbit, true);
  assert.equal(evaluasiKelayakanSertifikatToefl(sesi, {
    ...pendaftaran,
    nilai_reading: null,
  }).eligible, false);
});
