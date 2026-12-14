import net from 'node:net';
import {
  MODEL_DEFINITIONS,
  type AudioFormat,
  type GenerationParams,
  type ModelCapabilities,
  type ModelDefinition,
  type ModelId,
  type ModelRuntimeConfig,
  type ModelStatus,
} from '../../src/shared/models.ts';
import { sanitizeParamsForModel } from '../../src/shared/kabyle.ts';
import {
  callHuggingFaceInferenceApi,
  callHuggingFaceSpaceTTS,
  isHuggingFaceInferenceUrl,
  isHuggingFaceSpaceUrl,
  parseAudioDurationSec,
  shapeAudioWithFfmpeg,
  testHuggingFaceEndpoint,
} from '../hfClient.ts';
import { synthesizeKabyleSpeechPreview } from '../geminiTts.ts';

export interface AdapterGenerateRequest {
  text: string;
  language: 'kab';
  params: GenerationParams;
  config: ModelRuntimeConfig;
  demoPreviewEnabled: boolean;
}

export interface AdapterGenerateResponse {
  audioBuffer: Buffer;
  audioFormat: AudioFormat;
  sampleRate: number;
  audioDurationSec: number;
  generationTimeMs: number;
  appliedParams: GenerationParams;
  isDemo: boolean;
}

export interface AdapterTestResponse {
  ok: boolean;
  status: ModelStatus;
  latencyMs: number | null;
  message: string;
}

export interface ModelAdapter {
  readonly modelId: ModelId;
  getDefinition(): ModelDefinition;
  getCapabilities(): ModelCapabilities;
  checkAvailability(config: ModelRuntimeConfig, demoPreviewEnabled: boolean): ModelStatus;
  buildRemotePayload(text: string, params: GenerationParams): Record<string, unknown>;
  testConnection(config: ModelRuntimeConfig): Promise<AdapterTestResponse>;
  generate(req: AdapterGenerateRequest): Promise<AdapterGenerateResponse>;
}

const DEFAULT_HF_SPACES = new Set([
  'https://boffire-omnivoice-kabyle.hf.space',
  'https://k2-fsa-omnivoice.hf.space',
  'https://dpc-mmstts.hf.space',
]);

/**
 * Validates external TTS inference endpoint URLs against SSRF vectors.
 * Blocks loopback, link-local metadata IPs, and private RFC1918 ranges.
 */
export function validateEndpointUrl(rawUrl: string): { valid: boolean; url?: URL; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Aucune URL endpoint configurée.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'URL invalide (format attendu : https://...)' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Seuls les protocoles HTTP et HTTPS sont pris en charge.' };
  }

  const host = parsed.hostname.toLowerCase();
  const blockedHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '169.254.169.254', 'metadata.google.internal']);
  if (blockedHosts.has(host)) {
    return { valid: false, error: 'Les adresses locales ou métadonnées cloud ne sont pas autorisées.' };
  }

  if (net.isIPv4(host)) {
    const parts = host.split('.').map(Number);
    if (
      parts[0] === 10 ||
      parts[0] === 127 ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254)
    ) {
      return { valid: false, error: 'Les plages IP privées ne sont pas autorisées.' };
    }
  }

  return { valid: true, url: parsed };
}

export function getServerTokenForModel(modelId: ModelId): string | undefined {
  const key = `TTS_TOKEN_${modelId.toUpperCase()}`;
  return process.env[key] || process.env.HUGGINGFACE_API_TOKEN || undefined;
}

export abstract class BaseModelAdapter implements ModelAdapter {
  abstract readonly modelId: ModelId;

  getDefinition(): ModelDefinition {
    return MODEL_DEFINITIONS[this.modelId];
  }

  getCapabilities(): ModelCapabilities {
    return MODEL_DEFINITIONS[this.modelId].capabilities;
  }

  checkAvailability(config: ModelRuntimeConfig, demoPreviewEnabled: boolean): ModelStatus {
    if (!config.enabled) return 'desactive';
    if (config.endpointUrl && config.status === 'disponible') return 'disponible';
    if (config.status === 'erreur') return 'erreur';
    if (demoPreviewEnabled) return 'non_connecte';
    return config.status;
  }

  abstract buildRemotePayload(text: string, params: GenerationParams): Record<string, unknown>;

  async testConnection(config: ModelRuntimeConfig): Promise<AdapterTestResponse> {
    if (!config.enabled) {
      return {
        ok: false,
        status: 'desactive',
        latencyMs: null,
        message: 'Le modèle est désactivé dans les paramètres.',
      };
    }

    const urlCheck = validateEndpointUrl(config.endpointUrl);
    if (!urlCheck.valid || !urlCheck.url) {
      return {
        ok: false,
        status: 'non_connecte',
        latencyMs: null,
        message: urlCheck.error || 'Endpoint non configuré.',
      };
    }

    const token = getServerTokenForModel(this.modelId);
    if (isHuggingFaceSpaceUrl(urlCheck.url.toString()) || isHuggingFaceInferenceUrl(urlCheck.url.toString())) {
      const hfRes = await testHuggingFaceEndpoint(urlCheck.url.toString(), token);
      return {
        ok: hfRes.ok,
        status: hfRes.ok ? 'disponible' : 'erreur',
        latencyMs: hfRes.latencyMs,
        message: hfRes.message,
      };
    }

    const start = Date.now();
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch(urlCheck.url.toString(), {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);
      const latencyMs = Date.now() - start;

      if (res.ok) {
        return {
          ok: true,
          status: 'disponible',
          latencyMs,
          message: `Connexion établie (${res.status}) en ${latencyMs} ms.`,
        };
      }

      return {
        ok: false,
        status: 'erreur',
        latencyMs,
        message: `Le serveur distant a répondu avec le statut HTTP ${res.status}.`,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      const msg = err instanceof Error ? err.message : 'Erreur réseau';
      return {
        ok: false,
        status: 'erreur',
        latencyMs,
        message: `Échec de connexion à l'endpoint : ${msg}`,
      };
    }
  }

  async generate(req: AdapterGenerateRequest): Promise<AdapterGenerateResponse> {
    const start = Date.now();
    const cleanParams = sanitizeParamsForModel(this.modelId, req.params);
    const targetFormat = cleanParams.audioFormat ?? this.getCapabilities().defaultFormat;
    const targetSampleRate = cleanParams.sampleRate ?? this.getCapabilities().defaultSampleRate;

    if (!req.config.enabled) {
      throw new Error(`Le modèle ${this.getDefinition().name} est désactivé.`);
    }

    const token = getServerTokenForModel(this.modelId);
    const trimmedUrl = (req.config.endpointUrl || '').trim();
    const hasEndpoint = trimmedUrl.length > 0;

    if (hasEndpoint) {
      const urlCheck = validateEndpointUrl(trimmedUrl);
      if (!urlCheck.valid || !urlCheck.url) {
        throw new Error(urlCheck.error || 'URL endpoint invalide.');
      }
      const endpointStr = urlCheck.url.toString();

      try {
        // A. Hugging Face Gradio Space (e.g., k2-fsa/OmniVoice, dpc/mmstts, or custom Space)
        if (isHuggingFaceSpaceUrl(endpointStr)) {
          const hfAudio = await callHuggingFaceSpaceTTS(
            endpointStr,
            this.modelId,
            req.text,
            cleanParams,
            token,
          );
          const spaceHandlesProsody =
            endpointStr.includes('boffire-omnivoice-kabyle') ||
            endpointStr.includes('k2-fsa-omnivoice');
          const shaped = await shapeAudioWithFfmpeg(
            hfAudio.audioBuffer,
            hfAudio.ext,
            spaceHandlesProsody ? { ...cleanParams, speechSpeed: 1.0, pitch: 0 } : cleanParams,
            targetFormat,
            targetSampleRate,
            { forceProcess: true },
          );
          return {
            audioBuffer: shaped.buffer,
            audioFormat: targetFormat,
            sampleRate: shaped.sampleRate,
            audioDurationSec: shaped.durationSec,
            generationTimeMs: Date.now() - start,
            appliedParams: {
              ...cleanParams,
              audioFormat: targetFormat,
              sampleRate: shaped.sampleRate,
            },
            isDemo: false,
          };
        }

        // B. Hugging Face Inference Router API
        if (isHuggingFaceInferenceUrl(endpointStr)) {
          const hfAudio = await callHuggingFaceInferenceApi(endpointStr, req.text, token);
          const shaped = await shapeAudioWithFfmpeg(
            hfAudio.audioBuffer,
            hfAudio.ext,
            cleanParams,
            targetFormat,
            targetSampleRate,
            { forceProcess: true },
          );
          return {
            audioBuffer: shaped.buffer,
            audioFormat: targetFormat,
            sampleRate: shaped.sampleRate,
            audioDurationSec: shaped.durationSec,
            generationTimeMs: Date.now() - start,
            appliedParams: {
              ...cleanParams,
              audioFormat: targetFormat,
              sampleRate: shaped.sampleRate,
            },
            isDemo: false,
          };
        }

        // C. Standard REST / FastAPI TTS Endpoint
        const payload = this.buildRemotePayload(req.text, cleanParams);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 30000);

        const response = await fetch(endpointStr, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!response.ok) {
          throw new Error(`L'endpoint ${this.getDefinition().name} a retourné HTTP ${response.status}.`);
        }

        const contentType = response.headers.get('content-type') || '';
        let audioBuffer: Buffer;
        if (contentType.includes('application/json')) {
          const json = (await response.json()) as { audio_base64?: string };
          if (!json.audio_base64) {
            throw new Error('Réponse JSON distante invalide : champ audio_base64 manquant.');
          }
          audioBuffer = Buffer.from(json.audio_base64, 'base64');
        } else {
          const arr = await response.arrayBuffer();
          audioBuffer = Buffer.from(arr);
        }

        return {
          audioBuffer,
          audioFormat: targetFormat,
          sampleRate: targetSampleRate,
          audioDurationSec: parseAudioDurationSec(audioBuffer),
          generationTimeMs: Date.now() - start,
          appliedParams: cleanParams,
          isDemo: false,
        };
      } catch (err) {
        // For default public HF Spaces, gracefully degrade to local HF Kabyle neural ONNX on ZeroGPU quota limits
        const origin = urlCheck.url.origin;
        if (DEFAULT_HF_SPACES.has(origin) && req.demoPreviewEnabled) {
          console.warn(
            `HF Space ${origin} unavailable (${err instanceof Error ? err.message : err}), using local Kabyle neural VITS ONNX.`,
          );
        } else {
          throw err;
        }
      }
    } else if (token && this.getDefinition().huggingFaceRepo) {
      // Optional direct HF Router inference when HUGGINGFACE_API_TOKEN / TTS_TOKEN_* is set server-side
      try {
        const routerUrl = `https://router.huggingface.co/hf-inference/models/${this.getDefinition().huggingFaceRepo}`;
        const hfAudio = await callHuggingFaceInferenceApi(routerUrl, req.text, token);
        const shaped = await shapeAudioWithFfmpeg(
          hfAudio.audioBuffer,
          hfAudio.ext,
          cleanParams,
          targetFormat,
          targetSampleRate,
        );
        return {
          audioBuffer: shaped.buffer,
          audioFormat: targetFormat,
          sampleRate: shaped.sampleRate,
          audioDurationSec: shaped.durationSec,
          generationTimeMs: Date.now() - start,
          appliedParams: {
            ...cleanParams,
            audioFormat: targetFormat,
            sampleRate: shaped.sampleRate,
          },
          isDemo: false,
        };
      } catch (err) {
        console.warn(
          `HF Inference Router fallback for ${this.modelId}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }

    if (!req.demoPreviewEnabled) {
      throw new Error(
        `Le modèle ${this.getDefinition().name} n'est pas connecté. Configurez un endpoint API ou activez l'aperçu de démonstration.`,
      );
    }

    // Neural Kabyle speech fallback (Gemini TTS if key set, otherwise AitBAD/mms-tts-kab-sherpa neural VITS ONNX)
    const synth = await synthesizeKabyleSpeechPreview(req.text, this.modelId, cleanParams);
    const generationTimeMs = Math.max(45, Date.now() - start);

    return {
      audioBuffer: synth.audioBuffer,
      audioFormat: synth.audioFormat,
      sampleRate: synth.sampleRate,
      audioDurationSec: synth.durationSec,
      generationTimeMs,
      appliedParams: {
        ...cleanParams,
        audioFormat: synth.audioFormat,
        sampleRate: synth.sampleRate,
      },
      isDemo: true,
    };
  }
}
