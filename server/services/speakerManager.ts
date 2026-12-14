import { MODEL_DEFINITIONS, MODEL_ORDER, type ModelId, type VoiceOption } from '../../src/shared/models.ts';

export interface ModelSpeakersSummary {
  modelId: ModelId;
  modelName: string;
  supportsGender: boolean;
  supportedGenders: string[];
  genderNote: string;
  voices: VoiceOption[];
}

export function listAllSpeakers(): ModelSpeakersSummary[] {
  return MODEL_ORDER.map((id) => {
    const def = MODEL_DEFINITIONS[id];
    return {
      modelId: id,
      modelName: def.name,
      supportsGender: def.capabilities.supportsGender,
      supportedGenders: def.capabilities.supportedGenders,
      genderNote: def.capabilities.genderNote,
      voices: def.capabilities.availableVoices,
    };
  });
}
