/**
 * Native TypeScript port of agbalu/Matoub-82M `tokenization_matoub.py`
 * Converts Kabyle Latin orthography into the exact 178-symbol IPA vocabulary
 * expected by Matoub-82M (Kokoro-82M / StyleTTS2 Kabyle).
 */

export const MATOUB_VOCAB: Record<string, number> = {
  $: 0,
  ';': 1,
  ':': 2,
  ',': 3,
  '.': 4,
  '!': 5,
  '?': 6,
  ħ: 7,
  ʕ: 8,
  '—': 9,
  '…': 10,
  '"': 11,
  '(': 12,
  ')': 13,
  '“': 14,
  '”': 15,
  ' ': 16,
  '\u0303': 17,
  ʣ: 18,
  ʥ: 19,
  ʦ: 20,
  ʨ: 21,
  ᵝ: 22,
  ꭧ: 23,
  A: 24,
  I: 25,
  ˤ: 26,
  O: 31,
  Q: 33,
  S: 35,
  T: 36,
  W: 39,
  Y: 41,
  ᵊ: 42,
  a: 43,
  b: 44,
  c: 45,
  d: 46,
  e: 47,
  f: 48,
  h: 50,
  i: 51,
  j: 52,
  k: 53,
  l: 54,
  m: 55,
  n: 56,
  o: 57,
  p: 58,
  q: 59,
  r: 60,
  s: 61,
  t: 62,
  u: 63,
  v: 64,
  w: 65,
  x: 66,
  y: 67,
  z: 68,
  ɑ: 69,
  ɐ: 70,
  ɒ: 71,
  æ: 72,
  β: 75,
  ɔ: 76,
  ɕ: 77,
  ç: 78,
  ɖ: 80,
  ð: 81,
  ʤ: 82,
  ə: 83,
  ɚ: 85,
  ɛ: 86,
  ɜ: 87,
  ɟ: 90,
  ɡ: 92,
  ɥ: 99,
  ɨ: 101,
  ɪ: 102,
  ʝ: 103,
  ɯ: 110,
  ɰ: 111,
  ŋ: 112,
  ɳ: 113,
  ɲ: 114,
  ɴ: 115,
  ø: 116,
  ɸ: 118,
  θ: 119,
  œ: 120,
  ɹ: 123,
  ɾ: 125,
  ɻ: 126,
  ʁ: 128,
  ɽ: 129,
  ʂ: 130,
  ʃ: 131,
  ʈ: 132,
  ʧ: 133,
  ʊ: 135,
  ʋ: 136,
  ʌ: 138,
  ɣ: 139,
  ɤ: 140,
  χ: 142,
  ʎ: 143,
  ʒ: 147,
  ʔ: 148,
  ˈ: 156,
  ˌ: 157,
  'ː': 158,
  ʰ: 162,
  ʲ: 164,
  '↓': 169,
  '→': 171,
  '↗': 172,
  '↘': 173,
  ᵻ: 177,
};

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const BACKING_TRIGGERS = new Set(['ḍ', 'ṣ', 'ṭ', 'ẓ', 'ṛ', 'q', 'ɣ', 'x']);

const SPIRANTS: Record<string, [string, string]> = {
  b: ['β', 'b'],
  d: ['ð', 'd'],
  g: ['ʝ', 'ɡ'],
  k: ['ç', 'k'],
  t: ['θ', 't'],
  ḍ: ['ðˤ', 'dˤ'],
};

const PLAIN: Record<string, string> = {
  a: 'æ',
  c: 'ʃ',
  e: 'ə',
  f: 'f',
  h: 'h',
  i: 'i',
  j: 'ʒ',
  l: 'l',
  m: 'm',
  n: 'n',
  o: 'o',
  p: 'p',
  q: 'q',
  r: 'r',
  s: 's',
  u: 'u',
  v: 'v',
  w: 'w',
  x: 'χ',
  y: 'j',
  z: 'z',
  č: 't͡ʃ',
  ǧ: 'd͡ʒ',
  ɛ: 'ʕ',
  ɣ: 'ʁ',
  ḥ: 'ħ',
  ṛ: 'rˤ',
  ṣ: 'sˤ',
  ṭ: 'tˤ',
  ẓ: 'zˤ',
};

const NASAL_ASSIMILATION: Record<string, string> = {
  f: 'm',
  m: 'm',
  y: 'ɲ',
  q: 'ŋ',
  x: 'ŋ',
};

const LOAN_CHAR_FOLD: Record<string, string> = {
  à: 'a',
  â: 'a',
  ä: 'a',
  é: 'e',
  è: 'e',
  ê: 'e',
  ë: 'e',
  î: 'i',
  ï: 'i',
  ô: 'o',
  ö: 'o',
  ù: 'u',
  û: 'u',
  ü: 'u',
  ç: 's',
  γ: 'ɣ',
  ε: 'ɛ',
};

const LENGTH = 'ː';
const LEGACY_TENSE_T = 'ţ';
const STRIP_CHARS = new Set([...'«»"\'“”‘’.,;:!?()[]{}…/\\|@#*_~`+^=<>']);

function stripPunct(token: string): string {
  let start = 0;
  let end = token.length;
  while (start < end && STRIP_CHARS.has(token[start])) start++;
  while (end > start && STRIP_CHARS.has(token[end - 1])) end--;
  return token.slice(start, end);
}

function normalizeLoanChars(word: string): string {
  let out = '';
  for (const ch of word.normalize('NFC').toLowerCase()) {
    if (ch in LOAN_CHAR_FOLD) {
      out += LOAN_CHAR_FOLD[ch];
    } else if (ch in SPIRANTS || ch in PLAIN || ch === LEGACY_TENSE_T) {
      out += ch;
    } else if (ch === '\'' || ch === '’') {
      // ignore internal apostrophes
    }
  }
  return out;
}

function segmentWord(word: string): Array<[string, boolean]> {
  const segments: Array<[string, boolean]> = [];
  let i = 0;
  while (i < word.length) {
    const ch = word[i];
    const paired = i + 1 < word.length && word[i + 1] === ch && !VOWELS.has(ch);
    segments.push([ch, paired]);
    i += paired ? 2 : 1;
  }
  return segments;
}

function isBacked(chars: string[], pos: number): boolean {
  const before = pos > 0 ? chars[pos - 1] : '';
  const after = pos + 1 < chars.length ? chars[pos + 1] : '';
  return BACKING_TRIGGERS.has(before) || BACKING_TRIGGERS.has(after);
}

export function matoubPhonemizeWord(rawWord: string): string {
  const word = normalizeLoanChars(rawWord);
  if (!word) return '';
  const segments = segmentWord(word);
  const chars = segments.map(([c]) => c);
  const out: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    const [ch, geminate] = segments[i];
    if (ch === LEGACY_TENSE_T) {
      out.push(SPIRANTS.t[1] + LENGTH);
      continue;
    }
    if (ch in SPIRANTS) {
      const [shortSym, stopSym] = SPIRANTS[ch];
      out.push(geminate ? stopSym + LENGTH : shortSym);
      continue;
    }
    if (!(ch in PLAIN)) continue;

    let symbol: string;
    if (ch === 'a' && isBacked(chars, i)) {
      symbol = 'ɑ';
    } else if (ch === 'n' && !geminate && i + 1 < chars.length) {
      symbol = NASAL_ASSIMILATION[chars[i + 1]] ?? PLAIN.n;
    } else {
      symbol = PLAIN[ch];
    }
    out.push(geminate ? symbol + LENGTH : symbol);
  }
  return out.join('');
}

export function matoubFoldIpa(ipa: string): string {
  return ipa.replace(/t͡ʃ/g, 'ʧ').replace(/d͡ʒ/g, 'ʤ');
}

export function matoubPhonemize(text: string): string {
  const rawTokens = text.normalize('NFC').split(/[\s\-]+/);
  const words: string[] = [];
  for (const tok of rawTokens) {
    const stripped = stripPunct(tok);
    if (!stripped) continue;
    const phon = matoubPhonemizeWord(stripped);
    if (phon) words.push(phon);
  }
  return matoubFoldIpa(words.join(' '));
}

export function encodeMatoubTokenIds(
  text: string,
  vocab: Record<string, number> = MATOUB_VOCAB,
): { ipa: string; ids: number[] } {
  const ipa = matoubPhonemize(text) || matoubPhonemize('Azul');
  const ids: number[] = [vocab.$ ?? 0];
  for (const ch of ipa) {
    const id = vocab[ch];
    if (id !== undefined) {
      ids.push(id);
    }
    if (ids.length >= 510) break;
  }
  ids.push(vocab.$ ?? 0);
  return { ipa, ids };
}
