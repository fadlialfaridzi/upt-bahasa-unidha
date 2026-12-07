import test from 'node:test';
import assert from 'node:assert/strict';
import { batasPengajuanPindah, masihDalamBatasPindah } from '../src/utils/batas-pindah-toefl.js';
import { mengandungKataKasar } from '../src/utils/filter-bahasa.js';

test('batas pindah TOEFL jatuh pada hari kerja sebelum ujian pukul 15 WIB', () => {
  const batas = batasPengajuanPindah('2026-06-07');
  assert.equal(batas.toISOString(), '2026-06-05T08:00:00.000Z');
  assert.equal(batasPengajuanPindah('invalid'), null);
  assert.equal(masihDalamBatasPindah('2026-06-07', new Date('2026-06-05T07:59:59.999Z')), true);
  assert.equal(masihDalamBatasPindah('2026-06-07', new Date('2026-06-05T08:00:00.000Z')), false);
});

test('filter bahasa detects explicit insults without blocking ordinary words', () => {
  assert.equal(mengandungKataKasar('Komentar yang sangat kasar: goblok!'), true);
  assert.equal(mengandungKataKasar('gooooblok'), true);
  assert.equal(mengandungKataKasar('Buku ini bagus untuk pembelajaran'), false);
  assert.equal(mengandungKataKasar(''), false);
});
