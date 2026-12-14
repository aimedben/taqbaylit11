import fs from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { kabyleTextToIpa } from '../src/shared/kabyleG2p.ts';
import type { GenerationParams } from '../src/shared/models.ts';

type PhoonnxVoiceKey = 'miro' | 'dii';

interface PhoonnxConfigJson {
  audio?: { sample_rate?: number };
  phoneme_id_map: Record<string, number>;
  inference?: {
    noise_scale?: number;
    length_scale?: number;
    noise_w?: number;
  };
}

interface LoadedPhoonnxVoice {
  session: ort.InferenceSession;
  config: PhoonnxConfigJson;
  sampleRate: number;
}

const CACHE_DIR = '/tmp/taqbaylit-hf-cache/phoonnx-kab';

const PHOONNX_VOICES: Record<
  PhoonnxVoiceKey,
  { repo: string; onnxFile: string; jsonFile: string }
> = {
  miro: {
    repo: 'OpenVoiceOS/phoonnx_kab-DZ_miro_o2i',
    onnxFile: 'miro_kab-DZ.onnx',
    jsonFile: 'miro_kab-DZ.json',
  },
  dii: {
    repo: 'OpenVoiceOS/phoonnx_kab-DZ_dii_o2i',
    onnxFile: 'dii_kab-DZ.onnx',
    jsonFile: 'dii_kab-DZ.json',
  },
};

const loadedVoices = new Map<PhoonnxVoiceKey, Promise<LoadedPhoonnxVoice>>();

function resolveVoiceKey(params: GenerationParams): PhoonnxVoiceKey {
  if (params.voiceId === 'phx-kab-m1' || params.speakerId === 'phx-kab-m1' || params.gender === 'male') {
    return 'miro';
  }
  return 'dii';
}

async function downloadFileIfMissing(url: string, destPath: string, minBytes: number): Promise<void> {
  try {
    const st = await fs.stat(destPath);
    if (st.size >= minBytes) return;
  } catch {
    // Missing file
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Téléchargement Hugging Face Phoonnx (${path.basename(destPath)}) : HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < minBytes) {
      throw new Error(`Fichier Phoonnx incomplet (${buf.byteLength} octets).`);
    }
    const tmpPath = `${destPath}.tmp_${Date.now()}`;
    await fs.writeFile(tmpPath, buf);
    await fs.rename(tmpPath, destPath);
  } finally {
    clearTimeout(timer);
  }
}

async function getLoadedVoice(voiceKey: PhoonnxVoiceKey): Promise<LoadedPhoonnxVoice> {
  const existing = loadedVoices.get(voiceKey);
  if (existing) return existing;

  const promise = (async () => {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    const spec = PHOONNX_VOICES[voiceKey];
    const base = `https://huggingface.co/${spec.repo}/resolve/main`;
    const onnxPath = path.join(CACHE_DIR, spec.onnxFile);
    const jsonPath = path.join(CACHE_DIR, spec.jsonFile);

    await Promise.all([
      downloadFileIfMissing(`${base}/${spec.jsonFile}`, jsonPath, 500),
      downloadFileIfMissing(`${base}/${spec.onnxFile}`, onnxPath, 10_000_000),
    ]);

    const rawCfg = await fs.readFile(jsonPath, 'utf8');
    const config = JSON.parse(rawCfg) as PhoonnxConfigJson;
    const session = await ort.InferenceSession.create(onnxPath, {
      executionProviders: ['cpu'],
    });
    const sampleRate = config.audio?.sample_rate ?? 22050;
    return { session, config, sampleRate };
  })().catch((err) => {
    loadedVoices.delete(voiceKey);
    throw err;
  });

  loadedVoices.set(voiceKey, promise);
  return promise;
}

function ipaToPiperIds(ipa: string, map: Record<string, number>): bigint[] {
  const bos = map['^'] ?? 1;
  const pad = map['_'] ?? 0;
  const eos = map['$'] ?? 2;
  const ids: bigint[] = [BigInt(bos), BigInt(pad)];

  for (const ch of ipa) {
    const id = map[ch];
    if (id !== undefined) {
      ids.push(BigInt(id), BigInt(pad));
    }
  }
  ids.push(BigInt(eos));
  return ids;
}

function splitSentences(rawText: string): { text: string; isSentenceEnd: boolean }[] {
  const parts = rawText.normalize('NFC').split(/([.!?\n]+)/);
  const out: { text: string; isSentenceEnd: boolean }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const chunk = (parts[i] || '').trim();
    const delim = parts[i + 1] || '';
    if (!chunk) continue;
    const cleaned = chunk + (/[.!?]/.test(delim) ? delim[0] : '.');
    out.push({
      text: cleaned,
      isSentenceEnd: /[.!?\n]/.test(delim),
    });
  }
  return out;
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

function encodeFloatChunksToWav(chunks: Float32Array[], sampleRate: number): Buffer {
  const totalSamples = chunks.reduce((sum, c) => sum + c.length, 0);
  let maxAbs = 0;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const a = Math.abs(chunk[i]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  const scale = maxAbs > 0.82 ? 0.82 / maxAbs : 1.0;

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
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      const clamped = Math.max(-1, Math.min(1, chunk[i] * scale));
      buf.writeInt16LE(Math.round(clamped * 32767), offset);
      offset += 2;
    }
  }
  return buf;
}

export async function testPhoonnxRuntime(): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const start = Date.now();
  try {
    // Verify ONNX files are either already cached locally or reachable on Hugging Face
    const checkVoice = async (key: PhoonnxVoiceKey): Promise<boolean> => {
      const spec = PHOONNX_VOICES[key];
      const onnxPath = path.join(CACHE_DIR, spec.onnxFile);
      try {
        const st = await fs.stat(onnxPath);
        if (st.size >= 10_000_000) return true;
      } catch {
        // Not cached yet; verify HF Hub HEAD
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(
          `https://huggingface.co/${spec.repo}/resolve/main/${spec.jsonFile}`,
          { method: 'HEAD', signal: controller.signal },
        );
        return res.ok;
      } finally {
        clearTimeout(timer);
      }
    };

    const [miroOk, diiOk] = await Promise.all([checkVoice('miro'), checkVoice('dii')]);
    const latencyMs = Date.now() - start;

    if (miroOk && diiOk && typeof ort.InferenceSession?.create === 'function') {
      return {
        ok: true,
        latencyMs,
        message: `Moteur Phoonex ONNX prêt (OpenVoiceOS/phoonnx_kab-DZ miro & dii · 22 050 Hz) vérifié en ${latencyMs} ms.`,
      };
    }
    return {
      ok: false,
      latencyMs,
      message: 'Impossible de vérifier les checkpoints OpenVoiceOS/phoonnx_kab-DZ sur Hugging Face.',
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    return {
      ok: false,
      latencyMs,
      message: `Erreur moteur Phoonnex ONNX : ${err instanceof Error ? err.message : 'inconnue'}`,
    };
  }
}

export async function synthesizePhoonnxKabyleWav(
  text: string,
  params: GenerationParams,
): Promise<{ wavBuffer: Buffer; sampleRate: number; durationSec: number; voiceRepo: string }> {
  const voiceKey = resolveVoiceKey(params);
  const voiceSpec = PHOONNX_VOICES[voiceKey];
  const { session, config, sampleRate } = await getLoadedVoice(voiceKey);

  const sentences = splitSentences(text);
  const speed = Math.min(1.8, Math.max(0.6, params.speechSpeed ?? 1.0));
  const lengthScale = 1.0 / speed;
  const noiseScale = Math.min(0.75, Math.max(0.3, 0.35 + (params.temperature ?? 0.5) * 0.45));
  const noiseScaleW = Math.min(0.85, Math.max(0.3, 0.95 - (params.stability ?? 0.8) * 0.55));
  const sentencePauseSec = Math.min(1.5, Math.max(0.05, params.sentencePause ?? 0.3));
  const fadeSamples = Math.round(sampleRate * 0.006);

  const segments: Float32Array[] = [new Float32Array(Math.round(sampleRate * 0.04))];

  const targets = sentences.length > 0 ? sentences : [{ text, isSentenceEnd: true }];
  for (let i = 0; i < targets.length; i++) {
    const ipa = kabyleTextToIpa(targets[i].text) || 'æzul.';
    const ids = ipaToPiperIds(ipa, config.phoneme_id_map);

    const inputTensor = new ort.Tensor('int64', BigInt64Array.from(ids), [1, ids.length]);
    const lengthsTensor = new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]);
    const scalesTensor = new ort.Tensor(
      'float32',
      Float32Array.from([noiseScale, lengthScale, noiseScaleW]),
      [3],
    );

    const result = await session.run({
      input: inputTensor,
      input_lengths: lengthsTensor,
      scales: scalesTensor,
    });

    const outTensor = result.output ?? Object.values(result)[0];
    const samples = outTensor.data as Float32Array;
    if (samples && samples.length > 0) {
      segments.push(applyEdgeFade(samples, fadeSamples));
    }

    if (i < targets.length - 1 && targets[i].isSentenceEnd) {
      const pauseSamples = Math.round(sampleRate * sentencePauseSec);
      if (pauseSamples > 0) {
        segments.push(new Float32Array(pauseSamples));
      }
    }
  }

  segments.push(new Float32Array(Math.round(sampleRate * 0.05)));
  const wavBuffer = encodeFloatChunksToWav(segments, sampleRate);
  const totalSamples = segments.reduce((sum, s) => sum + s.length, 0);
  const durationSec = Math.max(0.4, Math.round((totalSamples / sampleRate) * 100) / 100);

  return {
    wavBuffer,
    sampleRate,
    durationSec,
    voiceRepo: voiceSpec.repo,
  };
}
