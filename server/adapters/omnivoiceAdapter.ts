import type { GenerationParams } from '../../src/shared/models.ts';
import { BaseModelAdapter } from './base.ts';

export class OmniVoiceAdapter extends BaseModelAdapter {
  readonly modelId = 'omnivoice' as const;

  buildRemotePayload(text: string, params: GenerationParams): Record<string, unknown> {
    return {
      text,
      language: 'kab',
      speaker_id: params.speakerId ?? params.voiceId,
      gender: params.gender,
      voice_id: params.voiceId,
      reference_audio_name: params.referenceAudioName ?? null,
      speaking_style: params.speakingStyle,
      emotion: params.emotion,
      speed: params.speechSpeed,
      pitch_shift: params.pitch,
      volume: params.volume,
      expressiveness: params.expressiveness,
      similarity: params.similarity,
      sentence_pause_sec: params.sentencePause,
      sample_rate: params.sampleRate,
      output_format: params.audioFormat,
      bitrate: params.bitrate,
      num_inference_steps: params.inferenceSteps,
      temperature: params.temperature,
      seed: params.seed,
      chunk_size: params.chunkSize,
    };
  }
}
