import { GoogleGenAI } from '@google/genai';
import type { AudioFormat, GenerationParams, ModelId } from '../src/shared/models.ts';
import { callHuggingFaceSpaceTTS, shapeAudioWithFfmpeg } from './hfClient.ts';
import { synthesizeMmsKabOnnxWav } from './kabyleOnnxTts.ts';
import { synthesizeLocalKabyleWav } from './localKabyleTts.ts';

let cachedClient: GoogleGenAI | null = null;
function getTtsClient(): GoogleGenAI {
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

function selectVoiceName(modelId: ModelId, params: GenerationParams): string {
  if (modelId === 'matoub') return 'Fenrir';
  if (modelId === 'mms') return 'Puck';
  if (modelId === 'phonnex') {
    return params.gender === 'male' ? 'Puck' : 'Zephyr';
  }
  if (params.gender === 'male') return 'Charon';
  if (params.gender === 'female') return 'Kore';
  return 'Zephyr';
}

function buildStylePrompt(params: GenerationParams): string {
  const cues: string[] = [
    'Read the Kabyle (Taqbaylit) text clearly and naturally, articulating Kabyle consonants (ɛ, ɣ, ḥ, ḍ, ṣ, ṭ, ẓ, ṛ) faithfully.',
  ];
  if (params.speakingStyle) cues.push(`Speaking style: ${params.speakingStyle}.`);
  if (params.emotion) cues.push(`Tone/emotion: ${params.emotion}.`);
  if (params.speechSpeed && params.speechSpeed < 0.85) {
    cues.push('Speak slowly and deliberately.');
  } else if (params.speechSpeed && params.speechSpeed > 1.2) {
    cues.push('Speak briskly and fluently.');
  }
  return cues.join(' ');
}

export interface GeminiTtsResult {
  audioBuffer: Buffer;
  audioFormat: AudioFormat;
  sampleRate: number;
  durationSec: number;
}

export async function synthesizeKabyleSpeechPreview(
  text: string,
  modelId: ModelId,
  params: GenerationParams,
): Promise<GeminiTtsResult> {
  const targetFormat: AudioFormat = params.audioFormat ?? 'wav';
  const targetSampleRate = params.sampleRate ?? 24000;

  let rawWav: Buffer | null = null;

  // 1. Gemini neural TTS when GEMINI_API_KEY is available
  if (process.env.GEMINI_API_KEY) {
    try {
      const voiceName = selectVoiceName(modelId, params);
      const stylePrompt = buildStylePrompt(params);

      const response = await getTtsClient().models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: { style: stylePrompt },
              } as unknown as { text: string },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find((p) => p.inlineData?.data);
      const base64Audio = audioPart?.inlineData?.data;
      if (base64Audio) {
        rawWav = Buffer.from(base64Audio, 'base64');
      }
    } catch (err) {
      console.warn(
        'Gemini TTS fallback to Hugging Face Kabyle TTS:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  // 2. Direct Hugging Face Meta facebook/mms-tts-kab PyTorch inference (cleanest Kabyle speech, -51 dB floor)
  if (!rawWav) {
    try {
      const hfRes = await callHuggingFaceSpaceTTS(
        'https://dpc-mmstts.hf.space',
        'mms',
        text,
        params,
        process.env.HUGGINGFACE_API_TOKEN,
      );
      if (hfRes.audioBuffer.byteLength > 1000) {
        rawWav = hfRes.audioBuffer;
      }
    } catch (err) {
      console.warn(
        'HF Space MMS fallback to local Kabyle ONNX:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  // 3. Local Hugging Face Kabyle neural VITS ONNX (AitBAD/mms-tts-kab-sherpa)
  if (!rawWav) {
    try {
      const onnx = await synthesizeMmsKabOnnxWav(text, params);
      rawWav = onnx.wavBuffer;
    } catch (err) {
      console.warn(
        'ONNX Kabyle TTS fallback to local phonetic engine:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  // 4. Emergency offline fallback if HF Space & HF Hub cache are unreachable
  if (!rawWav) {
    const local = await synthesizeLocalKabyleWav(text, modelId, params);
    rawWav = local.wavBuffer;
  }

  const processed = await shapeAudioWithFfmpeg(
    rawWav,
    'wav',
    params,
    targetFormat,
    targetSampleRate,
    { pitchOffsetSemitones: 0, forceProcess: true },
  );

  return {
    audioBuffer: processed.buffer,
    audioFormat: targetFormat,
    sampleRate: processed.sampleRate,
    durationSec: processed.durationSec,
  };
}
