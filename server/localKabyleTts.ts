import espeakNgFactory from '@echogarden/espeak-ng-emscripten';
import type { GenerationParams, ModelId } from '../src/shared/models.ts';

interface EspeakWorker {
  set_voice: (lang: string, gender?: number, age?: number) => void;
  set_rate: (rate: number) => void;
  set_pitch: (pitch: number) => void;
  set_volume: (volume: number) => void;
  set_range: (range: number) => void;
  get_samplerate: () => number;
  synthesize: (text: string, callback: (samples: Float32Array | null) => void) => void;
}

let workerPromise: Promise<EspeakWorker> | null = null;

async function getEspeakWorker(): Promise<EspeakWorker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const mod = await (espeakNgFactory as unknown as () => Promise<{ eSpeakNGWorker: new () => EspeakWorker }>)();
      return new mod.eSpeakNGWorker();
    })();
  }
  return workerPromise;
}

/**
 * Converts Kabyle Latin orthography (including ɛ, ɣ, ḥ, ḍ, ṣ, ṭ, ẓ, ṛ, č, ǧ)
 * into Arabic-script phonetic representation with explicit vowel cues for eSpeak-NG `ar`.
 */
export function kabyleToArabicPhonetic(input: string): string {
  const normalized = input.normalize('NFC').replace(/[-–—]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = normalized.split(' ');

  const mapWord = (rawWord: string): string => {
    const match = rawWord.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}]+)([^\p{L}\p{N}]*)$/u);
    if (!match) return rawWord;
    const [, lead, core, tail] = match;
    if (/^\d+$/.test(core)) return rawWord;

    const lower = core.toLowerCase();
    let out = '';
    let i = 0;

    while (i < lower.length) {
      const rest = lower.slice(i);

      // Digraphs in Kabyle orthography
      if (rest.startsWith('tch') || rest.startsWith('tč')) {
        out += 'تش';
        i += 3;
        continue;
      }
      if (rest.startsWith('dj')) {
        out += 'دج';
        i += 2;
        continue;
      }
      if (rest.startsWith('gh')) {
        out += 'غ';
        i += 2;
        continue;
      }
      if (rest.startsWith('kh')) {
        out += 'خ';
        i += 2;
        continue;
      }
      if (rest.startsWith('ch')) {
        out += 'ش';
        i += 2;
        continue;
      }
      if (rest.startsWith('th')) {
        out += 'ث';
        i += 2;
        continue;
      }
      if (rest.startsWith('dh')) {
        out += 'ذ';
        i += 2;
        continue;
      }

      const ch = lower[i];
      const isStart = i === 0;
      const prev = i > 0 ? lower[i - 1] : '';
      const isVowel = (c: string) => c === 'a' || c === 'i' || c === 'u' || c === 'e';

      switch (ch) {
        case 'a':
          out += isStart || isVowel(prev) ? 'أَا' : 'َا';
          break;
        case 'i':
          out += isStart ? 'إِي' : 'ِي';
          break;
        case 'u':
          out += isStart ? 'أُو' : 'ُو';
          break;
        case 'e':
          out += isStart ? 'أَ' : 'َ';
          break;
        case 'ɛ':
          out += 'ع';
          break;
        case 'ḥ':
          out += 'ح';
          break;
        case 'ɣ':
          out += 'غ';
          break;
        case 'ḍ':
          out += 'ض';
          break;
        case 'ṣ':
          out += 'ص';
          break;
        case 'ṭ':
          out += 'ط';
          break;
        case 'ẓ':
          out += 'ظ';
          break;
        case 'ṛ':
        case 'r':
          out += 'ر';
          break;
        case 'č':
          out += 'تش';
          break;
        case 'ǧ':
          out += 'دج';
          break;
        case 'c':
          out += 'ش';
          break;
        case 'x':
          out += 'خ';
          break;
        case 'q':
          out += 'ق';
          break;
        case 'g':
          out += 'گ';
          break;
        case 'k':
          out += 'ك';
          break;
        case 'b':
        case 'p':
          out += 'ب';
          break;
        case 'd':
          out += 'د';
          break;
        case 'f':
        case 'v':
          out += 'ف';
          break;
        case 'h':
          out += 'ه';
          break;
        case 'j':
          out += 'ج';
          break;
        case 'l':
          out += 'ل';
          break;
        case 'm':
          out += 'م';
          break;
        case 'n':
          out += 'ن';
          break;
        case 's':
          out += 'س';
          break;
        case 't':
          out += 'ت';
          break;
        case 'w':
          out += 'و';
          break;
        case 'y':
          out += 'ي';
          break;
        case 'z':
          out += 'ز';
          break;
        default:
          out += ch;
      }

      // Add subtle sukun on non-geminated consonant clusters to guide vowel clarity
      if (!isVowel(ch) && i + 1 < lower.length && !isVowel(lower[i + 1]) && lower[i + 1] !== ch) {
        out += 'ْ';
      }
      i++;
    }

    return `${lead}${out}${tail}`;
  };

  return words.map(mapWord).join(' ');
}

function buildWavFromFloatPcm(chunks: Float32Array[], sampleRate: number): Buffer {
  const totalSamples = chunks.reduce((sum, c) => sum + c.length, 0);
  const dataBytes = totalSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  // RIFF/WAVE PCM 16-bit mono header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const sample = Math.max(-32768, Math.min(32767, Math.round(chunk[i])));
      buffer.writeInt16LE(sample, offset);
      offset += 2;
    }
  }

  return buffer;
}

export async function synthesizeLocalKabyleWav(
  text: string,
  modelId: ModelId,
  params: GenerationParams,
): Promise<{ wavBuffer: Buffer; sampleRate: number; durationSec: number }> {
  const worker = await getEspeakWorker();

  const isFemale =
    (modelId === 'omnivoice' || modelId === 'phonnex') && params.gender === 'female';
  const espeakGender = isFemale ? 2 : 1;
  const basePitch =
    modelId === 'matoub' ? 38 : modelId === 'mms' ? 46 : isFemale ? 68 : 44;
  const baseRate = modelId === 'phonnex' ? 168 : modelId === 'matoub' ? 150 : 158;
  const baseRange = modelId === 'omnivoice' ? 62 : modelId === 'matoub' ? 54 : 46;

  worker.set_voice('ar', espeakGender, isFemale ? 28 : 34);
  worker.set_pitch(basePitch);
  worker.set_rate(baseRate);
  worker.set_range(baseRange);
  worker.set_volume(100);

  const phoneticText = kabyleToArabicPhonetic(text);
  const chunks: Float32Array[] = [];

  worker.synthesize(phoneticText, (samples) => {
    if (samples && samples.length > 0) {
      chunks.push(new Float32Array(samples));
    }
  });

  const sampleRate = worker.get_samplerate() || 22050;
  const wavBuffer = buildWavFromFloatPcm(chunks, sampleRate);
  const durationSec = Math.max(
    0.5,
    Math.round(((wavBuffer.byteLength - 44) / (sampleRate * 2)) * 100) / 100,
  );

  return { wavBuffer, sampleRate, durationSec };
}
