import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hitungEstimasiTerjemahan,
  resolveKategoriTerjemahan,
  tambahHariKerjaIso,
} from '../src/utils/terjemahan-aturan.js';

test('resolveKategoriTerjemahan recognizes official and legacy document names', () => {
  assert.equal(resolveKategoriTerjemahan(' IJAZAH ').key, 'dokumen_legal');
  assert.equal(resolveKategoriTerjemahan('Kuesioner penelitian').key, 'abstract_questionnaire');
  assert.equal(resolveKategoriTerjemahan('jurnal').key, 'artikel_buku');
  assert.equal(resolveKategoriTerjemahan('').key, 'artikel_buku');
});

test('hitungEstimasiTerjemahan uses duration tiers and manual deadlines beyond the limit', () => {
  const legalMinimum = hitungEstimasiTerjemahan({ jenisDokumen: 'legal', jumlahHalaman: 1 });
  assert.equal(legalMinimum.estimasi_biaya, 100000);
  assert.equal(legalMinimum.estimasi_hari, 3);

  const legalTierBoundary = hitungEstimasiTerjemahan({ jenisDokumen: 'legal', jumlahHalaman: 11 });
  assert.equal(legalTierBoundary.estimasi_hari, 5);

  const aboveLimit = hitungEstimasiTerjemahan({ jenisDokumen: 'legal', jumlahHalaman: 51 });
  assert.equal(aboveLimit.estimasi_hari, null);
  assert.equal(aboveLimit.perlu_tenggat_manual, true);

  assert.equal(hitungEstimasiTerjemahan({ jumlahHalaman: 0 }), null);
  assert.equal(hitungEstimasiTerjemahan({ jumlahHalaman: 1.5 }), null);
});

test('hitungEstimasiTerjemahan honors a positive custom per-page tariff', () => {
  const estimate = hitungEstimasiTerjemahan({
    jenisDokumen: 'legal',
    jumlahHalaman: 2,
    tarifPerHalaman: 125000,
  });
  assert.equal(estimate.tarif_per_halaman, 125000);
  assert.equal(estimate.estimasi_biaya, 250000);
});

test('tambahHariKerjaIso skips weekends and listed public holidays', () => {
  assert.equal(tambahHariKerjaIso('2026-01-02', 1), '2026-01-05');
  assert.equal(tambahHariKerjaIso('2026-03-18', 1), '2026-03-20');
  assert.equal(tambahHariKerjaIso('not-a-date', 2), 'not-a-date');
});
