// Filter kata kasar dasar untuk menjaga etika komentar kuesioner evaluasi pengajar.
// Menggunakan batas kata (\b) agar tidak salah memblokir kata akademik yang normal.

const DAFTAR_KATA_KASAR = [
  // Bahasa Indonesia / daerah yang umum dipakai sebagai makian
  'anjing', 'anjir', 'anjrit', 'anjay', 'bangsat', 'bajingan', 'brengsek', 'bedebah',
  'bego', 'bodoh', 'goblok', 'tolol', 'dungu', 'idiot', 'kampret', 'keparat',
  'kontol', 'memek', 'ngentot', 'ngewe', 'pepek', 'perek', 'lonte', 'pelacur',
  'pantek', 'pukimak', 'jancok', 'jancuk', 'asu', 'taik', 'tai', 'babi', 'monyet',
  'setan', 'iblis', 'sampah', 'bacot', 'congok', 'sialan', 'kurang ajar',
  // Bahasa Inggris
  'fuck', 'fucking', 'fucker', 'shit', 'bullshit', 'bitch', 'asshole', 'bastard',
  'dick', 'pussy', 'slut', 'whore', 'moron', 'stupid', 'dumbass',
];

const POLA_KATA_KASAR = new RegExp(
  `\\b(${DAFTAR_KATA_KASAR.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
  'i',
);

/**
 * Normalisasi ringan (hapus simbol pemisah aneh & huruf berulang ekstrem seperti "gooooblok")
 * lalu cek apakah teks mengandung kata kasar eksplisit.
 */
export function mengandungKataKasar(teks) {
  if (!teks) return false;
  const bersih = String(teks)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (POLA_KATA_KASAR.test(bersih)) return true;

  // Cek juga variasi huruf berulang (mis. "gooooblok" -> "goblok", "begoook" -> "begok")
  const ringkas = bersih.replace(/(.)\1{2,}/g, '$1');
  return POLA_KATA_KASAR.test(ringkas);
}
