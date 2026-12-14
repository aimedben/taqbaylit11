import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AudioFormat, GenerationParams, ModelId } from '../src/shared/models.ts';

const execFileAsync = promisify(execFile);

export function parseAudioDurationSec(wavBuffer: Buffer): number {
  if (wavBuffer.byteLength <= 44) return 1.0;
  try {
    if (wavBuffer.subarray(0, 4).toString('ascii') === 'RIFF') {
      const byteRate = wavBuffer.readUInt32LE(28);
      if (byteRate > 0) {
        return Math.max(0.4, Math.round(((wavBuffer.byteLength - 44) / byteRate) * 100) / 100);
      }
      const sampleRate = wavBuffer.readUInt32LE(24);
      if (sampleRate > 0) {
        return Math.max(0.4, Math.round(((wavBuffer.byteLength - 44) / (sampleRate * 2)) * 100) / 100);
      }
    }
  } catch {
    // Fallback
  }
  return 2.0;
}

function getWavPeakAmplitude(wavBuffer: Buffer): number | null {
  try {
    if (wavBuffer.byteLength <= 48 || wavBuffer.subarray(0, 4).toString('ascii') !== 'RIFF') {
      return null;
    }
    const bitsPerSample = wavBuffer.readUInt16LE(34);
    if (bitsPerSample !== 16) return null;
    let maxAbs = 0;
    for (let i = 44; i + 1 < wavBuffer.byteLength; i += 2) {
      const sample = Math.abs(wavBuffer.readInt16LE(i));
      if (sample > maxAbs) maxAbs = sample;
    }
    return maxAbs;
  } catch {
    return null;
  }
}

export async function shapeAudioWithFfmpeg(
  inputBuffer: Buffer,
  inputExt: string,
  params: GenerationParams,
  targetFormat: AudioFormat,
  targetSampleRate: number,
  options?: {
    pitchOffsetSemitones?: number;
    forceProcess?: boolean;
  },
): Promise<{ buffer: Buffer; durationSec: number; sampleRate: number }> {
  const speed = params.speechSpeed ?? 1.0;
  const totalPitch = (params.pitch ?? 0) + (options?.pitchOffsetSemitones ?? 0);
  const userVolume = params.volume ?? 1.0;

  let sourceSampleRate = targetSampleRate;
  if (inputExt === 'wav' && inputBuffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    sourceSampleRate = inputBuffer.readUInt32LE(24) || targetSampleRate;
  }

  const needsPost =
    Boolean(options?.forceProcess) ||
    Math.abs(speed - 1.0) > 0.02 ||
    Math.abs(totalPitch) > 0.1 ||
    Math.abs(userVolume - 1.0) > 0.02 ||
    sourceSampleRate !== targetSampleRate ||
    inputExt !== targetFormat;

  if (!needsPost) {
    return {
      buffer: inputBuffer,
      durationSec: parseAudioDurationSec(inputBuffer),
      sampleRate: sourceSampleRate,
    };
  }

  const rawPeak = inputExt === 'wav' ? getWavPeakAmplitude(inputBuffer) : null;
  const autoGain = rawPeak !== null && rawPeak > 0 && rawPeak < 12000 ? 1.55 : 1.0;
  const effectiveVolume = Math.min(2.6, Math.max(0.15, userVolume * autoGain));

  const tmpId = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(os.tmpdir(), `taq_hf_in_${tmpId}.${inputExt}`);
  const outPath = path.join(os.tmpdir(), `taq_hf_out_${tmpId}.${targetFormat}`);

  try {
    await fs.writeFile(inPath, inputBuffer);

    const lowpassFreq = sourceSampleRate <= 16000 ? 6400 : 9500;
    const filters: string[] = [
      'highpass=f=95',
      `lowpass=f=${lowpassFreq}`,
      'afftdn=nf=-20:tn=1',
    ];

    if (Math.abs(totalPitch) > 0.1) {
      const clampedPitch = Math.max(-6, Math.min(6, totalPitch));
      const pitchRatio = Math.pow(2, clampedPitch / 12);
      const clampedTempo = Math.min(2.0, Math.max(0.5, speed));
      filters.push(
        `rubberband=tempo=${clampedTempo.toFixed(4)}:pitch=${pitchRatio.toFixed(5)}:formant=preserved:pitchq=quality:transients=mixed`,
      );
    } else {
      const clampedTempo = Math.min(2.0, Math.max(0.5, speed));
      if (Math.abs(clampedTempo - 1.0) > 0.02) {
        filters.push(`atempo=${clampedTempo.toFixed(3)}`);
      }
    }

    if (sourceSampleRate !== targetSampleRate) {
      filters.push(`aresample=${targetSampleRate}:resampler=soxr`);
    }

    if (Math.abs(effectiveVolume - 1.0) > 0.02) {
      filters.push(`volume=${effectiveVolume.toFixed(2)}`);
    }
    filters.push('alimiter=limit=0.88:attack=5:release=50');

    const args = ['-y', '-i', inPath, '-af', filters.join(','), '-ar', String(targetSampleRate), '-ac', '1'];

    if (targetFormat === 'mp3') {
      args.push('-b:a', `${params.bitrate ?? 192}k`);
    } else if (targetFormat === 'ogg') {
      args.push('-c:a', 'libvorbis', '-b:a', `${params.bitrate ?? 192}k`);
    }

    args.push(outPath);
    await execFileAsync('ffmpeg', args, { timeout: 20000 });
    const outBuffer = await fs.readFile(outPath);

    let durationSec = parseAudioDurationSec(outBuffer);
    if (targetFormat !== 'wav') {
      const baseDur = parseAudioDurationSec(inputBuffer);
      durationSec = Math.max(0.4, Math.round((baseDur / speed) * 100) / 100);
    }

    return { buffer: outBuffer, durationSec, sampleRate: targetSampleRate };
  } finally {
    await fs.unlink(inPath).catch(() => {});
    await fs.unlink(outPath).catch(() => {});
  }
}

export function isHuggingFaceSpaceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.endsWith('.hf.space') || parsed.hostname === 'hf.space';
  } catch {
    return false;
  }
}

export function isHuggingFaceInferenceUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === 'router.huggingface.co' ||
      parsed.hostname === 'api-inference.huggingface.co'
    );
  } catch {
    return false;
  }
}

function mapOmniVoicePitch(pitch?: number): string {
  const p = pitch ?? 0;
  if (p <= -3.5) return 'Very Low Pitch / 极低音调';
  if (p <= -1.0) return 'Low Pitch / 低音调';
  if (p >= 3.5) return 'Very High Pitch / 极高音调';
  if (p >= 1.0) return 'High Pitch / 高音调';
  return 'Moderate Pitch / 中音调';
}

function mapOmniVoiceGender(gender?: string): string {
  if (gender === 'male') return 'Male / 男';
  if (gender === 'female') return 'Female / 女';
  return 'Auto';
}

// Per-Space serial queue to avoid concurrent ZeroGPU bursts
const spaceQueues = new Map<string, Promise<unknown>>();
function enqueueForHost<T>(host: string, task: () => Promise<T>): Promise<T> {
  const prev = spaceQueues.get(host) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  spaceQueues.set(host, next);
  return next;
}

export async function testHuggingFaceEndpoint(
  endpointUrl: string,
  token?: string,
): Promise<{ ok: boolean; status: number; latencyMs: number; message: string }> {
  const start = Date.now();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const parsed = new URL(endpointUrl);
  const probeUrls: string[] = isHuggingFaceSpaceUrl(endpointUrl)
    ? [`${parsed.origin}/gradio_api/info`, `${parsed.origin}/info`, parsed.origin]
    : [endpointUrl];

  for (const probe of probeUrls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(probe, { method: 'GET', headers, signal: controller.signal });
      clearTimeout(timeout);
      const latencyMs = Date.now() - start;
      if (res.ok) {
        return {
          ok: true,
          status: res.status,
          latencyMs,
          message: `Connexion Hugging Face établie (${res.status}) en ${latencyMs} ms.`,
        };
      }
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          status: res.status,
          latencyMs,
          message: `Authentification requise (${res.status}) — configurez HUGGINGFACE_API_TOKEN côté serveur.`,
        };
      }
    } catch {
      // Try next probe
    }
  }

  const latencyMs = Date.now() - start;
  return {
    ok: false,
    status: 0,
    latencyMs,
    message: 'Impossible de joindre cet endpoint Hugging Face.',
  };
}

function mapBoffirePitch(pitch?: number): string {
  const p = pitch ?? 0;
  if (p <= -3.5) return 'Very low';
  if (p <= -1.0) return 'Low';
  if (p >= 3.5) return 'Very high';
  if (p >= 1.0) return 'High';
  return 'Moderate';
}

export async function callHuggingFaceSpaceTTS(
  spaceUrl: string,
  modelId: ModelId,
  text: string,
  params: GenerationParams,
  token?: string,
): Promise<{ audioBuffer: Buffer; ext: string }> {
  const origin = new URL(spaceUrl).origin;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  return enqueueForHost(origin, async () => {
    // 1A. Dedicated Kabyle OmniVoice CPU Space (boffire/OmniVoice-kabyle)
    if (origin.includes('boffire-omnivoice-kabyle')) {
      const steps = Math.min(64, Math.max(8, Math.round(params.inferenceSteps ?? 32)));
      const speed = Math.min(1.5, Math.max(0.5, params.speechSpeed ?? 1.0));
      const temp = Math.min(1.2, Math.max(0.1, params.temperature ?? 0.7));
      const seed = params.seed !== undefined && params.seed !== null ? params.seed : -1;
      const isClonePreset = params.voiceId === 'omnivoice-zero-shot';

      const endpointName = isClonePreset ? 'generate_clone' : 'generate_design';
      const dataPayload = isClonePreset
        ? [
            'OmniVoice',
            text,
            'Muhya — female Kabyle (OmniVoice)',
            null,
            null,
            'Kabyle (default)',
            speed,
            0,
            steps,
            2.0,
            true,
            true,
            temp,
            0.95,
            50,
            2048,
            seed,
            'auto',
          ]
        : [
            'OmniVoice',
            text,
            'Voice Design',
            'Kabyle (default)',
            params.gender === 'male' ? 'Male' : params.gender === 'female' ? 'Female' : 'Auto',
            'Auto',
            mapBoffirePitch(params.pitch),
            params.emotion === 'calme' ? 'Whisper' : 'Auto',
            speed,
            0,
            steps,
            2.0,
            true,
            true,
            temp,
            0.95,
            50,
            2048,
            seed,
            'auto',
          ];

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const callRes = await fetch(`${origin}/gradio_api/call/${endpointName}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ data: dataPayload }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!callRes.ok) {
        throw new Error(`Space boffire/OmniVoice-kabyle HTTP ${callRes.status}.`);
      }

      const { event_id } = (await callRes.json()) as { event_id?: string };
      if (!event_id) {
        throw new Error('Identifiant Gradio manquant sur boffire/OmniVoice-kabyle.');
      }

      const sseController = new AbortController();
      const sseTimeout = setTimeout(() => sseController.abort(), 65000);
      const sseRes = await fetch(`${origin}/gradio_api/call/${endpointName}/${event_id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: sseController.signal,
      });
      clearTimeout(sseTimeout);
      const sseText = await sseRes.text();
      if (sseText.includes('event: error')) {
        throw new Error('Erreur d’inférence sur boffire/OmniVoice-kabyle.');
      }

      const urlMatch = sseText.match(/"url":\s*"([^"]+)"/);
      const pathMatch = sseText.match(/"path":\s*"([^"]+)"/);
      const fileUrl =
        urlMatch?.[1] ||
        (pathMatch?.[1] ? `${origin}/gradio_api/file=${pathMatch[1]}` : null);
      if (!fileUrl) {
        throw new Error('Fichier audio manquant dans la réponse boffire/OmniVoice-kabyle.');
      }

      const wavRes = await fetch(fileUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!wavRes.ok) {
        throw new Error(`Téléchargement audio OmniVoice-kabyle impossible (${wavRes.status}).`);
      }
      const buf = Buffer.from(await wavRes.arrayBuffer());
      if (buf.byteLength < 1000) {
        throw new Error('Fichier audio OmniVoice-kabyle vide.');
      }
      return { audioBuffer: buf, ext: 'wav' };
    }

    // 1B. Official k2-fsa/OmniVoice ZeroGPU Space
    if (origin.includes('k2-fsa-omnivoice')) {
      try {
        const steps = Math.min(64, Math.max(8, Math.round(params.inferenceSteps ?? 32)));
        const speed = Math.min(1.5, Math.max(0.5, params.speechSpeed ?? 1.0));
        const gender = mapOmniVoiceGender(params.gender);
        const pitchLabel = mapOmniVoicePitch(params.pitch);
        const styleLabel =
          params.emotion === 'calme' ? 'Whisper / 耳语' : 'Auto';

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 25000);
        const callRes = await fetch(`${origin}/gradio_api/call/_design_fn`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            data: [
              text,
              'Kabyle',
              steps,
              2.0,
              true,
              speed,
              null,
              true,
              true,
              gender,
              'Auto',
              pitchLabel,
              styleLabel,
              'Auto',
              'Auto',
            ],
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (callRes.ok) {
          const { event_id } = (await callRes.json()) as { event_id?: string };
          if (event_id) {
            const sseController = new AbortController();
            const sseTimeout = setTimeout(() => sseController.abort(), 25000);
            const sseRes = await fetch(`${origin}/gradio_api/call/_design_fn/${event_id}`, {
              headers: token ? { Authorization: `Bearer ${token}` } : undefined,
              signal: sseController.signal,
            });
            clearTimeout(sseTimeout);
            const sseText = await sseRes.text();
            if (!sseText.includes('event: error')) {
              const urlMatch = sseText.match(/"url":\s*"([^"]+)"/);
              const pathMatch = sseText.match(/"path":\s*"([^"]+)"/);
              const fileUrl =
                urlMatch?.[1] ||
                (pathMatch?.[1] ? `${origin}/gradio_api/file=${pathMatch[1]}` : null);
              if (fileUrl) {
                const wavRes = await fetch(fileUrl, {
                  headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                });
                if (wavRes.ok) {
                  const buf = Buffer.from(await wavRes.arrayBuffer());
                  if (buf.byteLength > 1000) {
                    return { audioBuffer: buf, ext: 'wav' };
                  }
                }
              }
            }
          }
        }
      } catch (err) {
        if (origin !== 'https://k2-fsa-omnivoice.hf.space') {
          throw err;
        }
      }
      if (origin === 'https://k2-fsa-omnivoice.hf.space') {
        throw new Error('Quota ZeroGPU temporairement saturé sur k2-fsa/OmniVoice.');
      }
    }

    // 2. Official dpc/mmstts Space (facebook/mms-tts-kab)
    if (origin.includes('dpc-mmstts') || modelId === 'mms') {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 18000);
      const res = await fetch(`${origin}/api/predict`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          data: [text, 'Amazigh (kab)'],
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        throw new Error(`Le Space MMS Hugging Face a retourné HTTP ${res.status}.`);
      }
      const json = (await res.json()) as {
        data?: Array<{ name?: string; url?: string }>;
      };
      const filePath = json?.data?.[0]?.url || json?.data?.[0]?.name;
      if (!filePath) {
        throw new Error('Réponse Gradio MMS invalide (fichier audio manquant).');
      }
      const fileUrl = filePath.startsWith('http') ? filePath : `${origin}/file=${filePath}`;
      const wavRes = await fetch(fileUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!wavRes.ok) {
        throw new Error(`Téléchargement audio Space MMS impossible (${wavRes.status}).`);
      }
      const buf = Buffer.from(await wavRes.arrayBuffer());
      if (buf.byteLength < 500) {
        throw new Error('Fichier audio Space MMS vide.');
      }
      return { audioBuffer: buf, ext: 'wav' };
    }

    // 3. Generic Gradio 4/5 Hugging Face Space fallback (e.g. custom Matoub/Phonnex Space)
    const callRes = await fetch(`${origin}/gradio_api/call/predict`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: [text] }),
    });
    if (callRes.ok) {
      const { event_id } = (await callRes.json()) as { event_id?: string };
      if (event_id) {
        const sseText = await (
          await fetch(`${origin}/gradio_api/call/predict/${event_id}`)
        ).text();
        const urlMatch = sseText.match(/"url":\s*"([^"]+)"/);
        const pathMatch = sseText.match(/"path":\s*"([^"]+)"/);
        const fileUrl =
          urlMatch?.[1] ||
          (pathMatch?.[1] ? `${origin}/gradio_api/file=${pathMatch[1]}` : null);
        if (fileUrl) {
          const wavRes = await fetch(fileUrl);
          if (wavRes.ok) {
            return { audioBuffer: Buffer.from(await wavRes.arrayBuffer()), ext: 'wav' };
          }
        }
      }
    }

    const legacyRes = await fetch(`${origin}/api/predict`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: [text] }),
    });
    if (!legacyRes.ok) {
      throw new Error(`Space Hugging Face ${origin} indisponible (${legacyRes.status}).`);
    }
    const legacyJson = (await legacyRes.json()) as {
      data?: Array<{ name?: string; url?: string }>;
    };
    const legacyFile = legacyJson?.data?.[0]?.url || legacyJson?.data?.[0]?.name;
    if (!legacyFile) {
      throw new Error(`Réponse Gradio invalide depuis ${origin}.`);
    }
    const legacyUrl = legacyFile.startsWith('http') ? legacyFile : `${origin}/file=${legacyFile}`;
    const audioRes = await fetch(legacyUrl);
    return { audioBuffer: Buffer.from(await audioRes.arrayBuffer()), ext: 'wav' };
  });
}

export async function callHuggingFaceInferenceApi(
  endpointUrl: string,
  text: string,
  token?: string,
): Promise<{ audioBuffer: Buffer; ext: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const attempt = async () =>
    fetch(endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ inputs: text }),
    });

  let res = await attempt();
  if (res.status === 503) {
    const waitInfo = (await res.json().catch(() => ({}))) as { estimated_time?: number };
    const delayMs = Math.min(12000, Math.max(2000, Math.round((waitInfo.estimated_time ?? 4) * 1000)));
    await new Promise((r) => setTimeout(r, delayMs));
    res = await attempt();
  }

  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(
      `Hugging Face Inference API (${res.status}) : ${errTxt.slice(0, 180) || 'Erreur de requête.'}`,
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const buf = Buffer.from(await res.arrayBuffer());
  const ext = contentType.includes('flac')
    ? 'flac'
    : contentType.includes('mpeg') || contentType.includes('mp3')
      ? 'mp3'
      : 'wav';
  return { audioBuffer: buf, ext };
}
