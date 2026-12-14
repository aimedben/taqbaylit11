import {
  MODEL_DEFINITIONS,
  type GenerationParams,
  type GenerationRecord,
  type ModelId,
  type ModelRuntimeConfig,
  type SpeakerGender,
} from './models';

export const KABYLE_LANGUAGE_CODE = 'kab' as const;

export const KABYLE_SPECIAL_CHARS = [
  'ɛ',
  'ɣ',
  'ḥ',
  'ḍ',
  'ṣ',
  'ṭ',
  'ẓ',
  'ṛ',
  'č',
  'ǧ',
  'Ɛ',
  'Ɣ',
  'Ḥ',
  'Ḍ',
  'Ṣ',
  'Ṭ',
  'Ẓ',
  'Ṛ',
] as const;

export interface KabyleSamplePhrase {
  id: string;
  label: string;
  text: string;
}

export const KABYLE_SAMPLE_PHRASES: KabyleSamplePhrase[] = [
  {
    id: 'salutation',
    label: 'Salutation & Patrimoine',
    text: 'Azul fell-awen, ɛzizen. Tutlayt taqbaylit d agerruj n yidles-nneɣ, ilaq ad tt-nḥrez.',
  },
  {
    id: 'djurdjura',
    label: 'Montagnes du Djurdjura',
    text: 'Deg yidurar n Ǧerǧer, adfel iḥemmel ad yers ɣef tqacuct n Lalla Xeddiǧa s ṭṭlaba.',
  },
  {
    id: 'phonetique',
    label: 'Test phonétique complet (ɛ, ɣ, ḥ, ḍ, ṣ, ṭ, ẓ, ṛ)',
    text: 'Aɛessas n taddart iḥader ɣef ubrid n ṣṣwab, iḍfer ṭṭlam s ṛṛay d ẓẓer n tmussni.',
  },
];

export function normalizeKabyleText(input: string): string {
  // Preserve all Kabyle Unicode characters (ɛ, ɣ, ḥ, ḍ, ṣ, ṭ, ẓ, ṛ) using NFC
  return input.normalize('NFC').replace(/\r\n/g, '\n').trim();
}

export function countKabyleSpecialChars(text: string): number {
  const normalized = text.normalize('NFC');
  let count = 0;
  for (const ch of normalized) {
    if ((KABYLE_SPECIAL_CHARS as readonly string[]).includes(ch)) {
      count++;
    }
  }
  return count;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Strips any unsupported parameter and clamps valid parameters to the model's real capabilities.
 * Never forces incompatible parameters or invents gender selection where unsupported.
 */
export function sanitizeParamsForModel(
  modelId: ModelId,
  raw: GenerationParams = {},
): GenerationParams {
  const def = MODEL_DEFINITIONS[modelId];
  const caps = def.capabilities;
  const defaults = def.defaultParams;
  const clean: GenerationParams = {};

  // Gender & Voice
  if (caps.supportsGender) {
    const requested = raw.gender ?? defaults.gender ?? 'female';
    clean.gender = caps.supportedGenders.includes(requested)
      ? requested
      : caps.supportedGenders[0];
  } else {
    clean.gender = caps.supportedGenders[0] ?? 'unspecified';
  }

  if (caps.supportsVoiceSelection && caps.availableVoices.length > 0) {
    const matchByGender = caps.availableVoices.find(
      (v) => v.id === raw.voiceId && (!caps.supportsGender || v.gender === clean.gender || v.gender === 'unspecified'),
    );
    const fallbackByGender =
      caps.availableVoices.find((v) => v.gender === clean.gender) ?? caps.availableVoices[0];
    clean.voiceId = matchByGender ? matchByGender.id : fallbackByGender.id;
  } else {
    clean.voiceId = caps.availableVoices[0]?.id ?? defaults.voiceId;
  }

  if (caps.supportsSpeakerId && raw.speakerId !== undefined) {
    clean.speakerId = String(raw.speakerId).slice(0, 64);
  } else if (caps.supportsSpeakerId && defaults.speakerId) {
    clean.speakerId = defaults.speakerId;
  }

  if (caps.supportsReferenceAudio && raw.referenceAudioName) {
    clean.referenceAudioName = String(raw.referenceAudioName).slice(0, 128);
  }

  if (caps.supportsSpeakingStyle && caps.availableStyles.length > 0) {
    clean.speakingStyle =
      raw.speakingStyle && caps.availableStyles.includes(raw.speakingStyle)
        ? raw.speakingStyle
        : (defaults.speakingStyle ?? caps.availableStyles[0]);
  }

  if (caps.supportsEmotion && caps.availableEmotions.length > 0) {
    clean.emotion =
      raw.emotion && caps.availableEmotions.includes(raw.emotion)
        ? raw.emotion
        : (defaults.emotion ?? caps.availableEmotions[0]);
  }

  // Vocal ranges
  if (caps.supportsSpeechSpeed && caps.speechSpeedRange) {
    clean.speechSpeed = clamp(
      Number(raw.speechSpeed ?? caps.speechSpeedRange.default),
      caps.speechSpeedRange.min,
      caps.speechSpeedRange.max,
    );
  }
  if (caps.supportsPitch && caps.pitchRange) {
    clean.pitch = clamp(
      Number(raw.pitch ?? caps.pitchRange.default),
      caps.pitchRange.min,
      caps.pitchRange.max,
    );
  }
  if (caps.supportsVolume && caps.volumeRange) {
    clean.volume = clamp(
      Number(raw.volume ?? caps.volumeRange.default),
      caps.volumeRange.min,
      caps.volumeRange.max,
    );
  }
  if (caps.supportsExpressiveness && caps.expressivenessRange) {
    clean.expressiveness = clamp(
      Number(raw.expressiveness ?? caps.expressivenessRange.default),
      caps.expressivenessRange.min,
      caps.expressivenessRange.max,
    );
  }
  if (caps.supportsStability && caps.stabilityRange) {
    clean.stability = clamp(
      Number(raw.stability ?? caps.stabilityRange.default),
      caps.stabilityRange.min,
      caps.stabilityRange.max,
    );
  }
  if (caps.supportsSimilarity && caps.similarityRange) {
    clean.similarity = clamp(
      Number(raw.similarity ?? caps.similarityRange.default),
      caps.similarityRange.min,
      caps.similarityRange.max,
    );
  }
  if (caps.supportsSentencePause && caps.sentencePauseRange) {
    clean.sentencePause = clamp(
      Number(raw.sentencePause ?? caps.sentencePauseRange.default),
      caps.sentencePauseRange.min,
      caps.sentencePauseRange.max,
    );
  }

  // Technical parameters
  clean.sampleRate =
    raw.sampleRate && caps.supportedSampleRates.includes(Number(raw.sampleRate))
      ? Number(raw.sampleRate)
      : caps.defaultSampleRate;

  clean.audioFormat =
    raw.audioFormat && caps.supportedFormats.includes(raw.audioFormat)
      ? raw.audioFormat
      : caps.defaultFormat;

  if (caps.supportsBitrate && clean.audioFormat !== 'wav') {
    clean.bitrate =
      raw.bitrate && caps.supportedBitrates.includes(Number(raw.bitrate))
        ? Number(raw.bitrate)
        : caps.supportedBitrates[0];
  }

  if (caps.supportsInferenceSteps && caps.inferenceStepsRange) {
    clean.inferenceSteps = Math.round(
      clamp(
        Number(raw.inferenceSteps ?? caps.inferenceStepsRange.default),
        caps.inferenceStepsRange.min,
        caps.inferenceStepsRange.max,
      ),
    );
  }

  if (caps.supportsTemperature && caps.temperatureRange) {
    clean.temperature = clamp(
      Number(raw.temperature ?? caps.temperatureRange.default),
      caps.temperatureRange.min,
      caps.temperatureRange.max,
    );
  }

  if (caps.supportsSeed) {
    if (raw.seed !== undefined && raw.seed !== null && Number.isFinite(Number(raw.seed))) {
      clean.seed = Math.max(0, Math.floor(Number(raw.seed)));
    } else {
      clean.seed = null;
    }
  }

  if (caps.supportsChunkSize && caps.chunkSizeRange) {
    clean.chunkSize = Math.round(
      clamp(
        Number(raw.chunkSize ?? caps.chunkSizeRange.default),
        caps.chunkSizeRange.min,
        caps.chunkSizeRange.max,
      ),
    );
  }

  if (caps.supportsBatchSize && caps.batchSizeRange) {
    clean.batchSize = Math.round(
      clamp(
        Number(raw.batchSize ?? caps.batchSizeRange.default),
        caps.batchSizeRange.min,
        caps.batchSizeRange.max,
      ),
    );
  }

  return clean;
}

export function isModelSelectableForGeneration(
  config: ModelRuntimeConfig,
  demoPreviewEnabled: boolean,
): boolean {
  if (!config.enabled) return false;
  if (config.status === 'disponible') return true;
  if (demoPreviewEnabled && config.status !== 'desactive' && config.status !== 'erreur') {
    return true;
  }
  return false;
}

export interface ValidationResult {
  valid: boolean;
  error?: string;
  normalizedText: string;
}

export function validateGenerationRequest(
  text: string,
  maxTextLength: number,
  config: ModelRuntimeConfig,
  demoPreviewEnabled: boolean,
  requestedLanguage?: string,
): ValidationResult {
  if (requestedLanguage && requestedLanguage !== KABYLE_LANGUAGE_CODE) {
    return {
      valid: false,
      error: 'Langue non autorisée : Taqbaylit AI génère exclusivement en kabyle (kab).',
      normalizedText: '',
    };
  }

  const normalized = normalizeKabyleText(text);
  if (!normalized) {
    return {
      valid: false,
      error: 'Veuillez saisir un texte en kabyle avant de lancer la génération.',
      normalizedText: '',
    };
  }

  if (normalized.length > maxTextLength) {
    return {
      valid: false,
      error: `Le texte dépasse la limite configurée (${normalized.length}/${maxTextLength} caractères).`,
      normalizedText: normalized,
    };
  }

  if (!config.enabled) {
    return {
      valid: false,
      error: `Le modèle ${MODEL_DEFINITIONS[config.modelId].name} est actuellement désactivé dans les paramètres.`,
      normalizedText: normalized,
    };
  }

  if (config.status !== 'disponible' && !demoPreviewEnabled) {
    return {
      valid: false,
      error: `Le modèle ${MODEL_DEFINITIONS[config.modelId].name} n'est pas connecté à un serveur d'inférence réel. Configurez son endpoint API ou activez le mode aperçu démonstration dans Paramètres.`,
      normalizedText: normalized,
    };
  }

  return { valid: true, normalizedText: normalized };
}

export interface DashboardStats {
  totalGenerations: number;
  liveGenerations: number;
  demoGenerations: number;
  totalAudioDurationSec: number;
  mostUsedModel: ModelId | null;
  byModel: Record<
    ModelId,
    {
      count: number;
      liveCount: number;
      demoCount: number;
      avgGenTimeMs: number | null;
      totalAudioSec: number;
    }
  >;
}

export function computeDashboardStats(records: GenerationRecord[]): DashboardStats {
  const byModel: DashboardStats['byModel'] = {
    omnivoice: { count: 0, liveCount: 0, demoCount: 0, avgGenTimeMs: null, totalAudioSec: 0 },
    matoub: { count: 0, liveCount: 0, demoCount: 0, avgGenTimeMs: null, totalAudioSec: 0 },
    mms: { count: 0, liveCount: 0, demoCount: 0, avgGenTimeMs: null, totalAudioSec: 0 },
    phonnex: { count: 0, liveCount: 0, demoCount: 0, avgGenTimeMs: null, totalAudioSec: 0 },
  };

  const genTimeTotals: Record<ModelId, { sum: number; count: number }> = {
    omnivoice: { sum: 0, count: 0 },
    matoub: { sum: 0, count: 0 },
    mms: { sum: 0, count: 0 },
    phonnex: { sum: 0, count: 0 },
  };

  let totalAudioDurationSec = 0;
  let liveGenerations = 0;
  let demoGenerations = 0;

  for (const r of records) {
    const bucket = byModel[r.modelId];
    if (!bucket) continue;
    bucket.count += 1;
    if (r.isDemo) {
      bucket.demoCount += 1;
      demoGenerations += 1;
    } else {
      bucket.liveCount += 1;
      liveGenerations += 1;
    }
    bucket.totalAudioSec += r.audioDurationSec || 0;
    totalAudioDurationSec += r.audioDurationSec || 0;

    if (typeof r.generationTimeMs === 'number' && r.generationTimeMs > 0) {
      genTimeTotals[r.modelId].sum += r.generationTimeMs;
      genTimeTotals[r.modelId].count += 1;
    }
  }

  let mostUsedModel: ModelId | null = null;
  let highestCount = 0;
  (Object.keys(byModel) as ModelId[]).forEach((id) => {
    const t = genTimeTotals[id];
    if (t.count > 0) {
      byModel[id].avgGenTimeMs = Math.round(t.sum / t.count);
    }
    if (byModel[id].count > highestCount) {
      highestCount = byModel[id].count;
      mostUsedModel = id;
    }
  });

  return {
    totalGenerations: records.length,
    liveGenerations,
    demoGenerations,
    totalAudioDurationSec: Math.round(totalAudioDurationSec * 10) / 10,
    mostUsedModel,
    byModel,
  };
}

export function formatGenderLabel(gender: SpeakerGender): string {
  if (gender === 'male') return 'Masculin';
  if (gender === 'female') return 'Féminin';
  return 'Unique / Non spécifié';
}
