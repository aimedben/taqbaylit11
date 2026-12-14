import type { GenerationParams, ModelRuntimeConfig, ModelStatus } from '../../src/shared/models.ts';
import { sanitizeParamsForModel } from '../../src/shared/kabyle.ts';
import { shapeAudioWithFfmpeg } from '../hfClient.ts';
import { synthesizeMatoubKabyleWav, testMatoubRuntime } from '../matoubKabyleTts.ts';
import {
  BaseModelAdapter,
  type AdapterGenerateRequest,
  type AdapterGenerateResponse,
  type AdapterTestResponse,
} from './base.ts';

export class MatoubAdapter extends BaseModelAdapter {
  readonly modelId = 'matoub' as const;

  override checkAvailability(config: ModelRuntimeConfig, demoPreviewEnabled: boolean): ModelStatus {
    if (!config.enabled) return 'desactive';
    if (config.status === 'erreur') return 'erreur';
    if (!config.endpointUrl?.trim()) {
      return 'disponible';
    }
    return super.checkAvailability(config, demoPreviewEnabled);
  }

  override async testConnection(config: ModelRuntimeConfig): Promise<AdapterTestResponse> {
    if (!config.enabled) {
      return {
        ok: false,
        status: 'desactive',
        latencyMs: null,
        message: 'Le modèle est désactivé dans les paramètres.',
      };
    }

    if (!config.endpointUrl?.trim()) {
      const res = await testMatoubRuntime();
      return {
        ok: res.ok,
        status: res.ok ? 'disponible' : 'erreur',
        latencyMs: res.latencyMs,
        message: res.message,
      };
    }

    return super.testConnection(config);
  }

  override async generate(req: AdapterGenerateRequest): Promise<AdapterGenerateResponse> {
    if (req.config.endpointUrl?.trim()) {
      return super.generate(req);
    }

    if (!req.config.enabled) {
      throw new Error(`Le modèle ${this.getDefinition().name} est désactivé.`);
    }

    const start = Date.now();
    const cleanParams = sanitizeParamsForModel(this.modelId, req.params);
    const targetFormat = cleanParams.audioFormat ?? this.getCapabilities().defaultFormat;
    const targetSampleRate = cleanParams.sampleRate ?? this.getCapabilities().defaultSampleRate;

    const matoub = await synthesizeMatoubKabyleWav(req.text, cleanParams);
    const shaped = await shapeAudioWithFfmpeg(
      matoub.wavBuffer,
      'wav',
      {
        ...cleanParams,
        // Speech speed is applied natively via StyleTTS2 duration scaling in ONNX inference
        speechSpeed: 1.0,
      },
      targetFormat,
      targetSampleRate,
      { pitchOffsetSemitones: 0, forceProcess: true },
    );

    return {
      audioBuffer: shaped.buffer,
      audioFormat: targetFormat,
      sampleRate: shaped.sampleRate,
      audioDurationSec: shaped.durationSec,
      generationTimeMs: Math.max(25, Date.now() - start),
      appliedParams: {
        ...cleanParams,
        audioFormat: targetFormat,
        sampleRate: shaped.sampleRate,
      },
      isDemo: false,
    };
  }

  buildRemotePayload(text: string, params: GenerationParams): Record<string, unknown> {
    return {
      text,
      language: 'kab',
      voice_id: 'matoub-kab-primary',
      speaking_style: params.speakingStyle,
      speech_speed: params.speechSpeed,
      pitch: params.pitch,
      volume: params.volume,
      expressiveness: params.expressiveness,
      stability: params.stability,
      sentence_pause_sec: params.sentencePause,
      sample_rate: params.sampleRate,
      output_format: params.audioFormat,
      bitrate: params.bitrate,
      seed: params.seed,
      chunk_size: params.chunkSize,
    };
  }
}
