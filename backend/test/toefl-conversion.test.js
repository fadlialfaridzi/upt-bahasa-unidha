import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hitungSkorToeflDariRaw,
  parseRawScore,
} from '../src/config/toefl-conversion.js';

test('parseRawScore accepts the inclusive limits for each section', () => {
  assert.deepEqual(parseRawScore('0', 'listening'), { ok: true, empty: false, nilai: 0 });
  assert.deepEqual(parseRawScore('40', 'structure'), { ok: true, empty: false, nilai: 40 });
  assert.deepEqual(parseRawScore('50', 'reading'), { ok: true, empty: false, nilai: 50 });
});

test('parseRawScore distinguishes empty values from invalid values', () => {
  assert.deepEqual(parseRawScore('  ', 'listening'), { ok: true, empty: true, nilai: null });
  assert.equal(parseRawScore('-1', 'listening').ok, false);
  assert.equal(parseRawScore('41', 'structure').ok, false);
  assert.equal(parseRawScore('2.5', 'reading').ok, false);
  assert.equal(parseRawScore('20', 'unknown').ok, false);
});

test('hitungSkorToeflDariRaw converts all sections and rejects incomplete scores', () => {
  assert.deepEqual(hitungSkorToeflDariRaw({
    raw_listening: 50,
    raw_structure: 40,
    raw_reading: 50,
  }), {
    nilai_listening: 68,
    nilai_structure: 68,
    nilai_reading: 67,
    skor_toefl: 677,
  });

  assert.deepEqual(hitungSkorToeflDariRaw({
    raw_listening: 50,
    raw_structure: 41,
    raw_reading: 50,
  }), {
    nilai_listening: null,
    nilai_structure: null,
    nilai_reading: null,
    skor_toefl: null,
  });
});
