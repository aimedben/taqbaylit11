import {
  DEFAULT_PLATFORM_SETTINGS,
  DEFAULT_VOICE_PROFILES,
  MODEL_DEFINITIONS,
  MODEL_ORDER,
  type ModelId,
  type ModelRuntimeConfig,
  type PlatformSettings,
  type VoiceProfile,
} from '../../src/shared/models.ts';
import { sanitizeParamsForModel } from '../../src/shared/kabyle.ts';

let currentSettings: PlatformSettings = structuredClone(DEFAULT_PLATFORM_SETTINGS);
let voiceProfiles: VoiceProfile[] = structuredClone(DEFAULT_VOICE_PROFILES);

export function getSettings(): PlatformSettings {
  return structuredClone(currentSettings);
}

export function updateSettings(patch: Partial<PlatformSettings>): PlatformSettings {
  const next: PlatformSettings = {
    ...currentSettings,
    ...patch,
    ttsLanguage: 'kab', // Always locked to Kabyle
    uiPreferences: {
      ...currentSettings.uiPreferences,
      ...(patch.uiPreferences ?? {}),
    },
    speakerPreferences: {
      ...currentSettings.speakerPreferences,
      ...(patch.speakerPreferences ?? {}),
    },
    modelConfigs: {
      ...currentSettings.modelConfigs,
      ...(patch.modelConfigs ?? {}),
    },
  };

  // Validate bounds
  next.maxTextLength = Math.min(10000, Math.max(50, Number(next.maxTextLength || 1500)));
  next.concurrentGenerations = Math.min(4, Math.max(1, Number(next.concurrentGenerations || 4)));

  for (const id of MODEL_ORDER) {
    if (next.modelConfigs[id]) {
      next.modelConfigs[id] = {
        ...currentSettings.modelConfigs[id],
        ...next.modelConfigs[id],
        modelId: id,
        defaultParams: sanitizeParamsForModel(id, next.modelConfigs[id].defaultParams),
      };
      if (!next.modelConfigs[id].enabled) {
        next.modelConfigs[id].status = 'desactive';
      } else if (next.modelConfigs[id].status === 'desactive') {
        next.modelConfigs[id].status =
          (id === 'phonnex' || id === 'matoub') && !next.modelConfigs[id].endpointUrl
            ? 'disponible'
            : 'non_connecte';
      }
    }
  }

  currentSettings = next;
  return getSettings();
}

export function getModelConfig(modelId: ModelId): ModelRuntimeConfig {
  return structuredClone(currentSettings.modelConfigs[modelId]);
}

export function updateModelConfig(
  modelId: ModelId,
  patch: Partial<ModelRuntimeConfig>,
): ModelRuntimeConfig {
  const existing = currentSettings.modelConfigs[modelId];
  const merged: ModelRuntimeConfig = {
    ...existing,
    ...patch,
    modelId,
    defaultParams: sanitizeParamsForModel(modelId, patch.defaultParams ?? existing.defaultParams),
  };

  if (!merged.enabled) {
    merged.status = 'desactive';
    merged.statusMessage = 'Modèle désactivé manuellement.';
  } else if (merged.status === 'desactive') {
    if (modelId === 'phonnex' && !merged.endpointUrl) {
      merged.status = 'disponible';
      merged.statusMessage =
        'Moteur Phoonex ONNX actif localement (OpenVoiceOS/phoonnx_kab-DZ_miro_o2i & dii_o2i · 22 050 Hz).';
    } else if (modelId === 'matoub' && !merged.endpointUrl) {
      merged.status = 'disponible';
      merged.statusMessage =
        'Moteur Matoub-82M ONNX actif localement (agbalu/Matoub-82M · 24 kHz).';
    } else {
      merged.status = 'non_connecte';
      merged.statusMessage = merged.endpointUrl
        ? 'Endpoint configuré — test de connexion requis.'
        : 'Aucun endpoint distant configuré — mode aperçu démo disponible.';
    }
  }

  currentSettings.modelConfigs[modelId] = merged;
  return structuredClone(merged);
}

export function resetModelConfig(modelId: ModelId): ModelRuntimeConfig {
  const fresh = structuredClone(DEFAULT_PLATFORM_SETTINGS.modelConfigs[modelId]);
  fresh.defaultParams = structuredClone(MODEL_DEFINITIONS[modelId].defaultParams);
  currentSettings.modelConfigs[modelId] = fresh;
  return structuredClone(fresh);
}

export function getVoiceProfiles(): VoiceProfile[] {
  return structuredClone(voiceProfiles);
}

export function saveVoiceProfile(profile: VoiceProfile): VoiceProfile[] {
  const cleanVocal = sanitizeParamsForModel(profile.modelId, profile.vocalParams);
  const cleanTech = sanitizeParamsForModel(profile.modelId, profile.technicalParams);
  const sanitized: VoiceProfile = {
    ...profile,
    vocalParams: cleanVocal,
    technicalParams: cleanTech,
    updatedAt: new Date().toISOString(),
  };

  if (sanitized.isDefault) {
    voiceProfiles = voiceProfiles.map((p) => ({ ...p, isDefault: false }));
  }

  const idx = voiceProfiles.findIndex((p) => p.id === sanitized.id);
  if (idx >= 0) {
    voiceProfiles[idx] = sanitized;
  } else {
    voiceProfiles.unshift(sanitized);
  }
  return getVoiceProfiles();
}

export function deleteVoiceProfile(id: string): VoiceProfile[] {
  voiceProfiles = voiceProfiles.filter((p) => p.id !== id);
  return getVoiceProfiles();
}
