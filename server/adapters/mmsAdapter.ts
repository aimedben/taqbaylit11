import type { GenerationParams } from '../../src/shared/models.ts';
import { BaseModelAdapter } from './base.ts';

export class MmsAdapter extends BaseModelAdapter {
  readonly modelId = 'mms' as const;

  buildRemotePayload(text: string, params: GenerationParams): Record<string, unknown> {
    // Meta facebook/mms-tts-kab native VITS parameters
    return {
      inputs: text,
      language: 'kab',
      speaking_rate: params.speechSpeed ?? 1.0,
      noise_scale: params.expressiveness ?? 0.667,
      noise_scale_duration: params.stability ?? 0.8,
      sentence_pause_sec: params.sentencePause ?? 0.25,
      volume: params.volume ?? 1.0,
      sample_rate: 16000,
      output_format: params.audioFormat ?? 'wav',
      seed: params.seed,
    };
  }
}
