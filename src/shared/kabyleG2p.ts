const GRAPHEME_MAP: Record<string, string> = {
  bb: 'bː',
  dd: 'dː',
  tt: 'tː',
  kk: 'kː',
  gg: 'ɡː',
  ḍḍ: 'dˤː',
  ṭṭ: 'tˤː',
  ff: 'fː',
  ll: 'lː',
  mm: 'mː',
  nn: 'nː',
  rr: 'rː',
  ṛṛ: 'rˤː',
  ss: 'sː',
  ṣṣ: 'sˤː',
  zz: 'zː',
  ẓẓ: 'zˤː',
  cc: 'ʃː',
  čč: 't͡ʃː',
  ǧǧ: 'd͡ʒː',
  ɣɣ: 'ɣː',
  ḥḥ: 'ħː',
  qq: 'qː',
  ɛɛ: 'ʕː',
  xx: 'χː',
  ww: 'wː',
  yy: 'jː',
  pp: 'pː',
  jj: 'ʒː',
  hh: 'hː',
  a: 'a',
  e: 'ə',
  i: 'i',
  u: 'u',
  y: 'j',
  w: 'w',
  b: 'b',
  c: 'ʃ',
  č: 't͡ʃ',
  d: 'd',
  ḍ: 'dˤ',
  f: 'f',
  g: 'ɡ',
  ǧ: 'd͡ʒ',
  ɣ: 'ɣ',
  h: 'h',
  ḥ: 'ħ',
  j: 'ʒ',
  k: 'k',
  l: 'l',
  m: 'm',
  n: 'n',
  p: 'p',
  q: 'q',
  r: 'r',
  ṛ: 'rˤ',
  s: 's',
  ṣ: 'sˤ',
  t: 't',
  ṭ: 'tˤ',
  v: 'v',
  x: 'χ',
  z: 'z',
  ẓ: 'zˤ',
  ɛ: 'ʕ',
  // Fallback handling for accented Latin loan graphemes if any appear
  é: 'ə',
  è: 'ə',
  ê: 'ə',
  à: 'a',
  â: 'a',
  î: 'i',
  ï: 'i',
  ô: 'u',
  o: 'u',
  û: 'u',
  ù: 'u',
};

const VOWEL_PHONEMES = new Set(['a', 'ə', 'i', 'u', 'æ', 'ɑ', 'ɪ', 'ʊ']);

const BACKING_CONSONANTS = new Set([
  'rˤ',
  'rˤː',
  'sˤ',
  'sˤː',
  'dˤ',
  'dˤː',
  'tˤ',
  'tˤː',
  'zˤ',
  'zˤː',
  'q',
  'qː',
  'χ',
  'χː',
  'ɣ',
  'ɣː',
  'ʁ',
  'ʁː',
]);

const VELAR_UVULAR_FOLLOWERS = new Set([
  'k',
  'ɡ',
  'kː',
  'ɡː',
  'q',
  'qː',
  'χ',
  'ɣ',
  'ʁ',
  'χː',
  'ɣː',
  'ʁː',
]);

const LABIAL_FOLLOWERS = new Set(['b', 'bː', 'p', 'f', 'm', 'mː']);
const PALATAL_FOLLOWERS = new Set(['j', 'jː']);

function isConsonantPhoneme(p: string): boolean {
  return !VOWEL_PHONEMES.has(p);
}

function tokenizeWordToBasePhonemes(word: string): string[] {
  const lower = word.normalize('NFC').toLowerCase();
  const out: string[] = [];
  let i = 0;
  while (i < lower.length) {
    if (i + 1 < lower.length) {
      const pair = lower.slice(i, i + 2);
      if (GRAPHEME_MAP[pair]) {
        out.push(GRAPHEME_MAP[pair]);
        i += 2;
        continue;
      }
    }
    const ch = lower[i];
    if (GRAPHEME_MAP[ch]) {
      out.push(GRAPHEME_MAP[ch]);
    }
    i += 1;
  }
  return out;
}

function applyKabyleAllophones(base: string[]): string[] {
  const surface = [...base];

  // Pass 1: Spirantization & occlusivization + uvular /ɣ/ -> [ʁ]
  for (let i = 0; i < base.length; i++) {
    const p = base[i];
    const prev = i > 0 ? base[i - 1] : null;
    const isFinal = i === base.length - 1;

    if (p === 'b') {
      surface[i] = prev === 'm' ? 'b' : 'β';
    } else if (p === 'd') {
      surface[i] = prev === 'n' || prev === 'l' || prev === 'm' ? 'd' : 'ð';
    } else if (p === 't') {
      const blocked = prev === 'n' || prev === 'm' || (prev === 'l' && isFinal);
      surface[i] = blocked ? 't' : 'θ';
    } else if (p === 'dˤ') {
      surface[i] = prev === 'n' ? 'dˤ' : 'ðˤ';
    } else if (p === 'k') {
      surface[i] = prev !== null && isConsonantPhoneme(prev) ? 'k' : 'ç';
    } else if (p === 'ɡ') {
      surface[i] = prev !== null && prev !== 'm' && isConsonantPhoneme(prev) ? 'ɡ' : 'ʝ';
    } else if (p === 'ɣ') {
      surface[i] = 'ʁ';
    } else if (p === 'ɣː') {
      surface[i] = 'ʁː';
    }
  }

  // Pass 2: Vowel backing/lowering & closed-syllable laxing + nasal assimilation
  for (let i = 0; i < surface.length; i++) {
    const p = surface[i];
    const prev = i > 0 ? surface[i - 1] : null;
    const next = i + 1 < surface.length ? surface[i + 1] : null;
    const next2 = i + 2 < surface.length ? surface[i + 2] : null;

    if (p === 'a') {
      if ((prev && BACKING_CONSONANTS.has(prev)) || (next && BACKING_CONSONANTS.has(next))) {
        surface[i] = 'ɑ';
      } else {
        surface[i] = 'æ';
      }
    } else if (p === 'i' || p === 'u') {
      const followedByCluster =
        next !== null &&
        isConsonantPhoneme(next) &&
        (next.endsWith('ː') || (next2 !== null && isConsonantPhoneme(next2)));
      if (followedByCluster) {
        surface[i] = p === 'i' ? 'ɪ' : 'ʊ';
      }
    } else if (p === 'n' && next !== null) {
      if (VELAR_UVULAR_FOLLOWERS.has(next)) {
        surface[i] = 'ŋ';
      } else if (LABIAL_FOLLOWERS.has(next)) {
        surface[i] = 'm';
      } else if (PALATAL_FOLLOWERS.has(next)) {
        surface[i] = 'ɲ';
      }
    }
  }

  return surface;
}

/**
 * Converts Kabyle Latin orthography into IPA following the orthography2ipa (`kab`) specification
 * used by OpenVoiceOS Phoonnx Kabyle ONNX voices (`miro_kab-DZ`, `dii_kab-DZ`).
 */
export function kabyleWordToIpa(word: string): string {
  const base = tokenizeWordToBasePhonemes(word);
  if (base.length === 0) return '';
  return applyKabyleAllophones(base).join('');
}

export function kabyleTextToIpa(text: string): string {
  const normalized = text
    .normalize('NFC')
    .replace(/[’‘]/g, "'")
    .replace(/[–—‐-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return '';

  // Tokenize words vs supported punctuation marks
  const tokens = normalized.match(/[a-zA-ZɛƐɣƔḥḤḍḌṣṢṭṬẓẒṛṚčČǧǦéèêàâîïôûù0-9]+|[.,!?;:]/g);
  if (!tokens) return '';

  const out: string[] = [];
  for (const tok of tokens) {
    if (/^[.,!?;:]$/.test(tok)) {
      if (out.length > 0) {
        out[out.length - 1] += tok;
      }
    } else if (/^\d+$/.test(tok)) {
      out.push(tok);
    } else {
      const ipa = kabyleWordToIpa(tok);
      if (ipa) out.push(ipa);
    }
  }

  return out.join(' ');
}
