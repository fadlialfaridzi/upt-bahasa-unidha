import test from 'node:test';
import assert from 'node:assert/strict';
import { mengandungKataKasar } from '../src/utils/filter-bahasa.js';

// ─── Edge cases ───────────────────────────────────────────────────────────────

test('mengandungKataKasar returns false for empty input', () => {
  assert.equal(mengandungKataKasar(''), false);
  assert.equal(mengandungKataKasar(null), false);
  assert.equal(mengandungKataKasar(undefined), false);
});

// ─── Clean academic text ──────────────────────────────────────────────────────

test('mengandungKataKasar returns false for clean academic feedback', () => {
  assert.equal(mengandungKataKasar('Dosen sangat baik dalam menjelaskan materi'), false);
  assert.equal(mengandungKataKasar('Metode pengajaran perlu ditingkatkan'), false);
  assert.equal(mengandungKataKasar('Sangat membantu bagi mahasiswa'), false);
});

test('mengandungKataKasar does not false-positive on words containing kata substrings', () => {
  // "stupid" should not trigger inside "stupidly" via boundary mismatch — but \b makes it match
  // Real test: words like "babi" are in list; "babi" in phrase should trigger
  assert.equal(mengandungKataKasar('bakteri'), false); // contains "bak" but not on list
  assert.equal(mengandungKataKasar('monoton'), false); // contains "mono" similar to "monyet" but is not
});

// ─── Profanity detection ──────────────────────────────────────────────────────

test('mengandungKataKasar detects explicit Indonesian profanity', () => {
  assert.equal(mengandungKataKasar('dosen ini goblok banget'), true);
  assert.equal(mengandungKataKasar('Anjing betul dosen ini'), true);
  assert.equal(mengandungKataKasar('Sialan kamu!'), true);
});

test('mengandungKataKasar detects explicit English profanity', () => {
  assert.equal(mengandungKataKasar('This is bullshit'), true);
  assert.equal(mengandungKataKasar('What the fuck'), true);
});

test('mengandungKataKasar is case-insensitive', () => {
  assert.equal(mengandungKataKasar('GOBLOK'), true);
  assert.equal(mengandungKataKasar('GoBlok'), true);
  assert.equal(mengandungKataKasar('FUCK'), true);
});

// ─── Extended repeated characters ────────────────────────────────────────────

test('mengandungKataKasar detects repeated-character obfuscation', () => {
  // "gooooblok" -> collapsed to "goblok" via (.)\1{2,} -> 'g1'
  assert.equal(mengandungKataKasar('goooooblok'), true);
  assert.equal(mengandungKataKasar('anjiiiiing'), true);
});

// ─── Symbol separators ────────────────────────────────────────────────────────

test('mengandungKataKasar handles text with trailing punctuation correctly', () => {
  // Symbols become spaces, so words still get detected if they are standalone
  assert.equal(mengandungKataKasar('goblok!'), true); // ! stripped -> 'goblok' detected
  assert.equal(mengandungKataKasar('anjing.'), true); // . stripped -> 'anjing' detected
  assert.equal(mengandungKataKasar('sialan,'), true); // , stripped -> 'sialan' detected
});

// ─── Multi-word profanity ─────────────────────────────────────────────────────

test('mengandungKataKasar detects multi-word phrase "kurang ajar"', () => {
  assert.equal(mengandungKataKasar('dosen ini kurang ajar'), true);
  assert.equal(mengandungKataKasar('Kurang ajar!'), true);
});

// ─── Combined clean with potential false positives ────────────────────────────

test('mengandungKataKasar returns false for feedback with no profanity', () => {
  assert.equal(mengandungKataKasar('Dosen cukup sabar dan perhatian kepada mahasiswa'), false);
  assert.equal(mengandungKataKasar('Penjelasan materi terkadang terlalu cepat'), false);
});
