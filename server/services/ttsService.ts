import crypto from 'node:crypto';
import {
  MODEL_DEFINITIONS,
  type GenerationParams,
  type GenerationRecord,
  type ModelId,
} from '../../src/shared/models.ts';
import { validateGenerationRequest } from '../../src/shared/kabyle.ts';
import { getAdapter } from './modelManager.ts';
import { getSettings } from './settingsService.ts';
import { addHistoryRecord, storeAudioBuffer } from './historyService.ts';

export interface GenerateInput {
  text: string;
  language?: string;
  modelId: ModelId;
  params?: GenerationParams;
  saveToHistory?: boolean;
  comparisonGroupId?: string;
}

export async function generateKabyleSpeech(input: GenerateInput): Promise<GenerationRecord> {
  const settings = getSettings();
  const modelId = input.modelId;
  const config = settings.modelConfigs[modelId];
  if (!config) {
    throw new Error(`Modèle inconnu : ${modelId}`);
  }

  const check = validateGenerationRequest(
    input.text,
    settings.maxTextLength,
    config,
    settings.demoPreviewEnabled,
    input.language ?? 'kab',
  );

  if (!check.valid) {
    throw new Error(check.error || 'Requête de génération invalide.');
  }

  const adapter = getAdapter(modelId);
  const def = MODEL_DEFINITIONS[modelId];

  // Merge user-configured model defaults + speaker prefs + request overrides
  const speakerPref = settings.speakerPreferences[modelId];
  const mergedParams: GenerationParams = {
    ...config.defaultParams,
    gender: speakerPref?.gender,
    voiceId: speakerPref?.voiceId,
    speakerId: speakerPref?.speakerId,
    speechSpeed: speakerPref?.speechSpeed,
    pitch: speakerPref?.pitch,
    volume: speakerPref?.volume,
    speakingStyle: speakerPref?.speakingStyle,
    emotion: speakerPref?.emotion,
    audioFormat: settings.defaultFormat,
    ...(input.params ?? {}),
  };

  const result = await adapter.generate({
    text: check.normalizedText,
    language: 'kab',
    params: mergedParams,
    config,
    demoPreviewEnabled: settings.demoPreviewEnabled,
  });

  const id = `gen_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  storeAudioBuffer(id, result.audioBuffer, result.audioFormat, modelId);

  const selectedVoice = def.capabilities.availableVoices.find(
    (v) => v.id === result.appliedParams.voiceId,
  );

  const record: GenerationRecord = {
    id,
    text: check.normalizedText,
    language: 'kab',
    modelId,
    modelName: def.name,
    modelVersion: def.version,
    requestedGender: result.appliedParams.gender ?? 'unspecified',
    voiceId: result.appliedParams.voiceId ?? def.capabilities.availableVoices[0]?.id ?? '',
    voiceLabel: selectedVoice?.label ?? def.name,
    params: result.appliedParams,
    generationTimeMs: result.generationTimeMs,
    audioDurationSec: result.audioDurationSec,
    audioFormat: result.audioFormat,
    sampleRate: result.sampleRate,
    audioUrl: `/api/audio/${id}`,
    isDemo: result.isDemo,
    comparisonGroupId: input.comparisonGroupId,
    createdAt: new Date().toISOString(),
  };

  const shouldSave = input.saveToHistory ?? settings.autoSave;
  if (shouldSave) {
    addHistoryRecord(record, settings.uiPreferences.keepHistoryLimit);
  }

  return record;
}
