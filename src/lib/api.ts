import type {
  ComparisonItemResult,
  GenerationParams,
  GenerationRecord,
  ModelDefinition,
  ModelId,
  ModelRuntimeConfig,
  PlatformSettings,
  VoiceOption,
  VoiceProfile,
} from '../shared/models';

export interface ModelApiEntry extends ModelDefinition {
  config: ModelRuntimeConfig;
  demoPreviewAvailable: boolean;
}

export interface CompareApiResponse {
  comparisonGroupId: string;
  text: string;
  language: 'kab';
  results: ComparisonItemResult[];
  createdAt: string;
}

export interface SpeakerApiSummary {
  modelId: ModelId;
  modelName: string;
  supportsGender: boolean;
  supportedGenders: string[];
  genderNote: string;
  voices: VoiceOption[];
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Erreur HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  getHealth: () => fetchJson<{ status: string; ttsLanguage: 'kab' }>('/api/health'),

  getModels: () => fetchJson<{ models: ModelApiEntry[] }>('/api/models'),

  testModel: (modelId: ModelId, endpointUrl?: string) =>
    fetchJson<{
      ok: boolean;
      status: ModelRuntimeConfig['status'];
      latencyMs: number | null;
      message: string;
      config: ModelRuntimeConfig;
    }>(`/api/models/${modelId}/test`, {
      method: 'POST',
      body: JSON.stringify({ endpointUrl }),
    }),

  generateTTS: (payload: {
    text: string;
    modelId: ModelId;
    params: GenerationParams;
    saveToHistory?: boolean;
  }) =>
    fetchJson<{ record: GenerationRecord }>('/api/tts/generate', {
      method: 'POST',
      body: JSON.stringify({ ...payload, language: 'kab' }),
    }),

  compareTTS: (payload: {
    text: string;
    modelIds: ModelId[];
    commonParams?: GenerationParams;
    perModelParams?: Partial<Record<ModelId, GenerationParams>>;
  }) =>
    fetchJson<CompareApiResponse>('/api/tts/compare', {
      method: 'POST',
      body: JSON.stringify({ ...payload, language: 'kab' }),
    }),

  getSettings: () => fetchJson<{ settings: PlatformSettings }>('/api/settings'),

  updateSettings: (patch: Partial<PlatformSettings>) =>
    fetchJson<{ settings: PlatformSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  updateModelConfig: (modelId: ModelId, patch: Partial<ModelRuntimeConfig>) =>
    fetchJson<{ config: ModelRuntimeConfig }>(`/api/settings/models/${modelId}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  resetModelConfig: (modelId: ModelId) =>
    fetchJson<{ config: ModelRuntimeConfig }>(`/api/settings/models/${modelId}/reset`, {
      method: 'POST',
    }),

  getProfiles: () => fetchJson<{ profiles: VoiceProfile[] }>('/api/profiles'),

  saveProfile: (profile: Partial<VoiceProfile> & { name: string; modelId: ModelId }) =>
    fetchJson<{ profiles: VoiceProfile[] }>('/api/profiles', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  deleteProfile: (id: string) =>
    fetchJson<{ profiles: VoiceProfile[] }>(`/api/profiles/${id}`, {
      method: 'DELETE',
    }),

  getSpeakers: () => fetchJson<{ speakers: SpeakerApiSummary[] }>('/api/speakers'),

  getHistory: () => fetchJson<{ history: GenerationRecord[] }>('/api/history'),

  deleteHistory: (id: string) =>
    fetchJson<{ ok: boolean }>(`/api/history/${id}`, {
      method: 'DELETE',
    }),
};
