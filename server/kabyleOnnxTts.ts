import fs from 'node:fs/promises';
import path from 'node:path';
import sherpaOnnx from 'sherpa-onnx-node';
import type { GenerationParams } from '../src/shared/models.ts';

const CACHE_DIR = '/tmp/taqbaylit-hf-cache/mms-tts-kab-sherpa';
const HF_BASE_URL = 'https://huggingface.co/AitBAD/mms-tts-kab-sherpa/resolve/main';

interface SherpaOfflineTts {
  sampleRate: number;
  generate: (cfg: { text: string; sid?: number; speed?: number }) => {
    samples: Float32Array;
    sampleRate: number;
  };
}

let ttsInstancePromise: Promise<SherpaOfflineTts> | null = null;

async function ensureModelDownloaded(): Promise<{ modelPath: string; tokensPath: string }> {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const tokensPath = path.join(CACHE_DIR, 'tokens.txt');
  const modelPath = path.join(CACHE_DIR, 'model.onnx');

  const downloadIfMissing = async (filename: string, destPath: string, minSize: number) => {
    try {
      const stat = await fs.stat(destPath);
      if (stat.size >= minSize) return;
    } catch {
      // File missing
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`${HF_BASE_URL}/${filename}`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`Téléchargement Hugging Face (${filename}) échoué: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const tmpPath = `${destPath}.tmp_${Date.now()}`;
    await fs.writeFile(tmpPath, buf);
    await fs.rename(tmpPath, destPath);
  };

  await Promise.all([
    downloadIfMissing('tokens.txt', tokensPath, 100),
    downloadIfMissing('model.onnx', modelPath, 10_000_000),
  ]);

  return { modelPath, tokensPath };
}

async function getMmsKabOnnxTts(): Promise<SherpaOfflineTts> {
  if (!ttsInstancePromise) {
    ttsInstancePromise = (async () => {
      const { modelPath, tokensPath } = await ensureModelDownloaded();
      const tts = new sherpaOnnx.OfflineTts({
        model: {
          vits: {
            model: modelPath,
            tokens: tokensPath,
            noiseScale: 0.35,
            noiseScaleW: 0.45,
            lengthScale: 1.0,
          },
          numThreads: 2,
          debug: 0,
        },
      });
      return tts as unknown as SherpaOfflineTts;
    })().catch((err) => {
      ttsInstancePromise = null;
      throw err;
    });
  }
  return ttsInstancePromise;
}

/**
 * Splits Kabyle text into clauses on punctuation and sanitizes every character
 * so it matches facebook/mms-tts-kab's 38-symbol Kabyle alphabet without skipping tokens.
 */
function prepareKabyleClauses(rawText: string): { text: string; pauseAfterType: 'comma' | 'sentence' | 'none' }[] {
  const normalized = rawText
    .normalize('NFC')
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/[éèêë]/gi, 'e')
    .replace(/[àâä]/gi, 'a')
    .replace(/[îï]/gi, 'i')
    .replace(/[ôöo]/gi, 'u')
    .replace(/[ûùü]/gi, 'u')
    .replace(/[v]/gi, 'f')
    .replace(/[p]/gi, 'b');

  // Split preserving delimiter type for realistic sentencePause timing
  const rawParts = normalized.split(/([.!?;:,\n]+)/);
  const clauses: { text: string; pauseAfterType: 'comma' | 'sentence' | 'none' }[] = [];

  for (let i = 0; i < rawParts.length; i += 2) {
    const chunk = (rawParts[i] || '')
      .replace(/[^a-zA-ZɛƐɣƔḥḤḍḌṣṢṭṬẓẒṛṚčČǧǦ'‐\-\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const delim = rawParts[i + 1] || '';
    if (!chunk) continue;

    let pauseAfterType: 'comma' | 'sentence' | 'none' = 'none';
    if (/[.!?\n]/.test(delim)) pauseAfterType = 'sentence';
    else if (/[,;:]/.test(delim)) pauseAfterType = 'comma';

    clauses.push({ text: chunk, pauseAfterType });
  }

  return clauses;
}

function applyEdgeFade(samples: Float32Array, fadeSamples: number): Float32Array {
  const out = new Float32Array(samples);
  const count = Math.min(fadeSamples, Math.floor(out.length / 4));
  for (let i = 0; i < count; i++) {
    const gain = 0.5 * (1 - Math.cos((Math.PI * i) / count));
    out[i] *= gain;
    out[out.length - 1 - i] *= gain;
  }
  return out;
}

function encodeFloatSamplesToWav(samples: Float32Array[], sampleRate: number): Buffer {
  const totalSamples = samples.reduce((sum, arr) => sum + arr.length, 0);
  const dataBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (const chunk of samples) {
    for (let i = 0; i < chunk.length; i++) {
      const clamped = Math.max(-1, Math.min(1, chunk[i]));
      const int16 = Math.round(clamped * 32767);
      buf.writeInt16LE(int16, offset);
      offset += 2;
    }
  }
  return buf;
}

export async function synthesizeMmsKabOnnxWav(
  text: string,
  params: GenerationParams,
): Promise<{ wavBuffer: Buffer; sampleRate: number; durationSec: number }> {
  const tts = await getMmsKabOnnxTts();
  const clauses = prepareKabyleClauses(text);
  const sampleRate = tts.sampleRate || 16000;
  const sentencePauseSec = Math.min(1.5, Math.max(0.05, params.sentencePause ?? 0.32));
  const commaPauseSec = Math.min(0.35, sentencePauseSec * 0.5);
  const edgeFadeSamples = Math.round(sampleRate * 0.006);

  const segments: Float32Array[] = [new Float32Array(Math.round(sampleRate * 0.05))];
  if (clauses.length === 0) {
    const fallback = tts.generate({ text: 'azul', sid: 0, speed: 1.0 });
    segments.push(applyEdgeFade(fallback.samples, edgeFadeSamples));
  } else {
    for (let i = 0; i < clauses.length; i++) {
      const clause = clauses[i];
      const out = tts.generate({
        text: clause.text,
        sid: 0,
        speed: 1.0, // speed is shaped accurately with ffmpeg alongside pitch
      });
      if (out.samples && out.samples.length > 0) {
        segments.push(applyEdgeFade(out.samples, edgeFadeSamples));
      }
      if (i < clauses.length - 1 && clause.pauseAfterType !== 'none') {
        const pauseSec = clause.pauseAfterType === 'sentence' ? sentencePauseSec : commaPauseSec;
        const silenceSamples = Math.round(sampleRate * pauseSec);
        if (silenceSamples > 0) {
          segments.push(new Float32Array(silenceSamples));
        }
      }
    }
  }
  segments.push(new Float32Array(Math.round(sampleRate * 0.07)));

  const wavBuffer = encodeFloatSamplesToWav(segments, sampleRate);
  const totalSamples = segments.reduce((sum, arr) => sum + arr.length, 0);
  const durationSec = Math.max(0.4, Math.round((totalSamples / sampleRate) * 100) / 100);

  return { wavBuffer, sampleRate, durationSec };
}
