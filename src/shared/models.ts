export type ModelId = 'omnivoice' | 'matoub' | 'mms' | 'phonnex';

export type ModelStatus =
  | 'non_connecte'
  | 'chargement'
  | 'disponible'
  | 'erreur'
  | 'desactive';

export type SpeakerGender = 'male' | 'female' | 'unspecified';
export type AudioFormat = 'wav' | 'mp3' | 'ogg';

export interface VoiceOption {
  id: string;
  label: string;
  gender: SpeakerGender;
  description: string;
}

export interface RangeSpec {
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
}

export interface ModelCapabilities {
  supportsGender: boolean;
  supportedGenders: SpeakerGender[];
  genderNote: string;
  supportsVoiceSelection: boolean;
  availableVoices: VoiceOption[];
  supportsSpeakerId: boolean;
  supportsReferenceAudio: boolean;
  supportsVoiceCloning: boolean;
  supportsSpeakingStyle: boolean;
  availableStyles: string[];
  supportsEmotion: boolean;
  availableEmotions: string[];
  supportsSpeechSpeed: boolean;
  speechSpeedRange?: RangeSpec;
  supportsPitch: boolean;
  pitchRange?: RangeSpec;
  supportsVolume: boolean;
  volumeRange?: RangeSpec;
  supportsExpressiveness: boolean;
  expressivenessRange?: RangeSpec;
  supportsStability: boolean;
  stabilityRange?: RangeSpec;
  supportsSimilarity: boolean;
  similarityRange?: RangeSpec;
  supportsSentencePause: boolean;
  sentencePauseRange?: RangeSpec;
  supportedSampleRates: number[];
  defaultSampleRate: number;
  supportedFormats: AudioFormat[];
  defaultFormat: AudioFormat;
  supportsBitrate: boolean;
  supportedBitrates: number[];
  supportsInferenceSteps: boolean;
  inferenceStepsRange?: RangeSpec;
  supportsTemperature: boolean;
  temperatureRange?: RangeSpec;
  supportsSeed: boolean;
  supportsChunkSize: boolean;
  chunkSizeRange?: RangeSpec;
  supportsBatchSize: boolean;
  batchSizeRange?: RangeSpec;
}

export interface GenerationParams {
  gender?: SpeakerGender;
  voiceId?: string;
  speakerId?: string;
  referenceAudioName?: string;
  speakingStyle?: string;
  emotion?: string;
  speechSpeed?: number;
  pitch?: number;
  volume?: number;
  expressiveness?: number;
  stability?: number;
  similarity?: number;
  sentencePause?: number;
  sampleRate?: number;
  audioFormat?: AudioFormat;
  bitrate?: number;
  inferenceSteps?: number;
  temperature?: number;
  seed?: number | null;
  chunkSize?: number;
  batchSize?: number;
}

export interface ModelDefinition {
  id: ModelId;
  name: string;
  version: string;
  architecture: string;
  huggingFaceRepo: string;
  defaultLocalPath: string;
  sizeLabel: string;
  lastUpdated: string;
  summary: string;
  capabilities: ModelCapabilities;
  defaultParams: GenerationParams;
}

export interface ModelRuntimeConfig {
  modelId: ModelId;
  enabled: boolean;
  endpointUrl: string;
  localPath: string;
  hasApiToken?: boolean;
  status: ModelStatus;
  statusMessage?: string;
  lastTestedAt?: string | null;
  lastLatencyMs?: number | null;
  defaultParams: GenerationParams;
}

export interface SpeakerPreference {
  gender: SpeakerGender;
  voiceId: string;
  speakerId: string;
  speechSpeed: number;
  pitch: number;
  volume: number;
  speakingStyle: string;
  emotion: string;
}

export interface UIPreferences {
  theme: 'light' | 'dark';
  defaultPlaybackVolume: number;
  defaultPlaybackRate: number;
  showAdvancedParams: boolean;
  uiLanguage: 'fr' | 'kab';
  notificationsEnabled: boolean;
  keepHistoryLimit: number;
}

export interface PlatformSettings {
  ttsLanguage: 'kab'; // Exclusively Kabyle (immutable)
  defaultModel: ModelId;
  singleGenModel: ModelId;
  demoPreviewEnabled: boolean;
  maxTextLength: number;
  concurrentGenerations: number;
  defaultFormat: AudioFormat;
  autoSave: boolean;
  uiPreferences: UIPreferences;
  speakerPreferences: Record<ModelId, SpeakerPreference>;
  modelConfigs: Record<ModelId, ModelRuntimeConfig>;
}

export interface VoiceProfile {
  id: string;
  name: string;
  modelId: ModelId;
  gender: SpeakerGender;
  voiceId: string;
  vocalParams: Partial<GenerationParams>;
  technicalParams: Partial<GenerationParams>;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GenerationRecord {
  id: string;
  text: string;
  language: 'kab';
  modelId: ModelId;
  modelName: string;
  modelVersion: string;
  requestedGender: SpeakerGender;
  voiceId: string;
  voiceLabel: string;
  params: GenerationParams;
  generationTimeMs: number;
  audioDurationSec: number;
  audioFormat: AudioFormat;
  sampleRate: number;
  audioUrl: string;
  isDemo: boolean;
  comparisonGroupId?: string;
  createdAt: string;
}

export interface ComparisonItemResult {
  modelId: ModelId;
  modelName: string;
  modelVersion: string;
  status: 'disponible' | 'erreur' | 'indisponible';
  error?: string;
  record?: GenerationRecord;
}

export const MODEL_DEFINITIONS: Record<ModelId, ModelDefinition> = {
  omnivoice: {
    id: 'omnivoice',
    name: 'OmniVoice',
    version: 'v1.0',
    architecture: 'Zero-Shot Flow-Matching & Diffusion Multi-Speaker TTS',
    huggingFaceRepo: 'k2-fsa/OmniVoice',
    defaultLocalPath: './models/omnivoice',
    sizeLabel: '2.4 Go',
    lastUpdated: '2026-09-14',
    summary:
      'Modèle neural multi-locuteurs à clonage zéro-shot et contrôle expressif (émotion, style, étapes de diffusion).',
    capabilities: {
      supportsGender: true,
      supportedGenders: ['male', 'female'],
      genderNote: 'Sélectionnable via préréglage de locuteur ou audio de référence.',
      supportsVoiceSelection: true,
      availableVoices: [
        {
          id: 'omnivoice-kab-f1',
          label: 'Tiziri (Féminin · Studio)',
          gender: 'female',
          description: 'Voix féminine claire calibrée pour la prosodie kabyle.',
        },
        {
          id: 'omnivoice-kab-m1',
          label: 'Idir (Masculin · Studio)',
          gender: 'male',
          description: 'Voix masculine posée adaptée aux textes narratifs.',
        },
        {
          id: 'omnivoice-zero-shot',
          label: 'Zero-Shot (Audio de référence)',
          gender: 'unspecified',
          description: 'Clonage vocal conditionné par un extrait audio de référence.',
        },
      ],
      supportsSpeakerId: true,
      supportsReferenceAudio: true,
      supportsVoiceCloning: true,
      supportsSpeakingStyle: true,
      availableStyles: ['neutre', 'narratif', 'conversationnel', 'poétique'],
      supportsEmotion: true,
      availableEmotions: ['neutre', 'calme', 'chaleureux', 'emphatique'],
      supportsSpeechSpeed: true,
      speechSpeedRange: { min: 0.5, max: 2.0, step: 0.05, default: 1.0, unit: 'x' },
      supportsPitch: true,
      pitchRange: { min: -6, max: 6, step: 0.5, default: 0, unit: 'st' },
      supportsVolume: true,
      volumeRange: { min: 0.2, max: 1.5, step: 0.05, default: 1.0 },
      supportsExpressiveness: true,
      expressivenessRange: { min: 0.0, max: 1.0, step: 0.05, default: 0.65 },
      supportsStability: false,
      supportsSimilarity: true,
      similarityRange: { min: 0.0, max: 1.0, step: 0.05, default: 0.75 },
      supportsSentencePause: true,
      sentencePauseRange: { min: 0.0, max: 1.5, step: 0.05, default: 0.35, unit: 's' },
      supportedSampleRates: [24000, 44100],
      defaultSampleRate: 24000,
      supportedFormats: ['wav', 'mp3', 'ogg'],
      defaultFormat: 'wav',
      supportsBitrate: true,
      supportedBitrates: [128, 192, 320],
      supportsInferenceSteps: true,
      inferenceStepsRange: { min: 8, max: 64, step: 4, default: 32 },
      supportsTemperature: true,
      temperatureRange: { min: 0.1, max: 1.2, step: 0.05, default: 0.7 },
      supportsSeed: true,
      supportsChunkSize: true,
      chunkSizeRange: { min: 100, max: 500, step: 25, default: 250, unit: 'car.' },
      supportsBatchSize: false,
    },
    defaultParams: {
      gender: 'female',
      voiceId: 'omnivoice-kab-f1',
      speakerId: 'omni-kab-01',
      speakingStyle: 'neutre',
      emotion: 'neutre',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      expressiveness: 0.65,
      similarity: 0.75,
      sentencePause: 0.35,
      sampleRate: 24000,
      audioFormat: 'wav',
      bitrate: 192,
      inferenceSteps: 32,
      temperature: 0.7,
      seed: null,
      chunkSize: 250,
    },
  },
  matoub: {
    id: 'matoub',
    name: 'Matoub',
    version: '82M (StyleTTS2)',
    architecture: 'StyleTTS2 / Kokoro-82M + iSTFTNet (Kabyle 24 kHz)',
    huggingFaceRepo: 'agbalu/Matoub-82M',
    defaultLocalPath: './models/matoub-82m',
    sizeLabel: '327 Mo',
    lastUpdated: '2026-10-02',
    summary:
      'Modèle neural StyleTTS2 spécialisé pour le kabyle (agbalu/Matoub-82M, 24 kHz) avec préservation des emphatiques et pharyngales.',
    capabilities: {
      supportsGender: false,
      supportedGenders: ['male'],
      genderNote: 'Modèle mono-locuteur kabyle (voix masculine unique). La sélection de genre n’est pas disponible.',
      supportsVoiceSelection: true,
      availableVoices: [
        {
          id: 'matoub-kab-primary',
          label: 'Locuteur Matoub (Masculin · Corpus Kabyle)',
          gender: 'male',
          description: 'Voix kabyle native optimisée pour la poésie et la narration.',
        },
      ],
      supportsSpeakerId: false,
      supportsReferenceAudio: false,
      supportsVoiceCloning: false,
      supportsSpeakingStyle: true,
      availableStyles: ['récit', 'poésie kabyle', 'journal'],
      supportsEmotion: false,
      availableEmotions: [],
      supportsSpeechSpeed: true,
      speechSpeedRange: { min: 0.6, max: 1.6, step: 0.05, default: 1.0, unit: 'x' },
      supportsPitch: true,
      pitchRange: { min: -4, max: 4, step: 0.5, default: 0, unit: 'st' },
      supportsVolume: true,
      volumeRange: { min: 0.2, max: 1.5, step: 0.05, default: 1.0 },
      supportsExpressiveness: true,
      expressivenessRange: { min: 0.1, max: 1.0, step: 0.05, default: 0.6 },
      supportsStability: true,
      stabilityRange: { min: 0.1, max: 1.0, step: 0.05, default: 0.75 },
      supportsSimilarity: false,
      supportsSentencePause: true,
      sentencePauseRange: { min: 0.1, max: 1.5, step: 0.05, default: 0.4, unit: 's' },
      supportedSampleRates: [24000, 22050],
      defaultSampleRate: 24000,
      supportedFormats: ['wav', 'mp3'],
      defaultFormat: 'wav',
      supportsBitrate: true,
      supportedBitrates: [128, 192, 320],
      supportsInferenceSteps: false,
      supportsTemperature: false,
      supportsSeed: true,
      supportsChunkSize: true,
      chunkSizeRange: { min: 120, max: 400, step: 20, default: 220, unit: 'car.' },
      supportsBatchSize: false,
    },
    defaultParams: {
      gender: 'male',
      voiceId: 'matoub-kab-primary',
      speakingStyle: 'récit',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      expressiveness: 0.6,
      stability: 0.75,
      sentencePause: 0.4,
      sampleRate: 24000,
      audioFormat: 'wav',
      bitrate: 192,
      seed: null,
      chunkSize: 220,
    },
  },
  mms: {
    id: 'mms',
    name: 'MMS',
    version: 'mms-tts-kab (1.0)',
    architecture: 'Meta VITS End-to-End Multilingual Acoustic Model (ISO kab)',
    huggingFaceRepo: 'facebook/mms-tts-kab',
    defaultLocalPath: './models/mms-tts-kab',
    sizeLabel: '145 Mo',
    lastUpdated: '2025-11-20',
    summary:
      'Modèle Meta Massively Multilingual Speech pour le kabyle (kab). Mono-locuteur 16 kHz avec contrôle de débit et de variance VITS.',
    capabilities: {
      supportsGender: false,
      supportedGenders: ['unspecified'],
      genderNote: 'Modèle mono-locuteur VITS (facebook/mms-tts-kab) sans contrôle du genre ni clonage.',
      supportsVoiceSelection: false,
      availableVoices: [
        {
          id: 'mms-kab-default',
          label: 'Voix unique MMS (kab)',
          gender: 'unspecified',
          description: 'Locuteur unique intégré au checkpoint facebook/mms-tts-kab.',
        },
      ],
      supportsSpeakerId: false,
      supportsReferenceAudio: false,
      supportsVoiceCloning: false,
      supportsSpeakingStyle: false,
      availableStyles: [],
      supportsEmotion: false,
      availableEmotions: [],
      supportsSpeechSpeed: true,
      speechSpeedRange: { min: 0.5, max: 1.8, step: 0.05, default: 1.0, unit: 'x' },
      supportsPitch: false,
      supportsVolume: true,
      volumeRange: { min: 0.2, max: 1.5, step: 0.05, default: 1.0 },
      supportsExpressiveness: true,
      expressivenessRange: { min: 0.1, max: 1.0, step: 0.05, default: 0.67 },
      supportsStability: true,
      stabilityRange: { min: 0.1, max: 1.0, step: 0.05, default: 0.8 },
      supportsSimilarity: false,
      supportsSentencePause: true,
      sentencePauseRange: { min: 0.0, max: 1.2, step: 0.05, default: 0.25, unit: 's' },
      supportedSampleRates: [16000],
      defaultSampleRate: 16000,
      supportedFormats: ['wav', 'mp3'],
      defaultFormat: 'wav',
      supportsBitrate: true,
      supportedBitrates: [128, 192],
      supportsInferenceSteps: false,
      supportsTemperature: false,
      supportsSeed: true,
      supportsChunkSize: false,
      supportsBatchSize: false,
    },
    defaultParams: {
      gender: 'unspecified',
      voiceId: 'mms-kab-default',
      speechSpeed: 1.0,
      volume: 1.0,
      expressiveness: 0.67,
      stability: 0.8,
      sentencePause: 0.25,
      sampleRate: 16000,
      audioFormat: 'wav',
      bitrate: 128,
      seed: null,
    },
  },
  phonnex: {
    id: 'phonnex',
    name: 'Phonnex',
    version: 'v1.1-kab-DZ',
    architecture: 'Phoonnx VITS ONNX + Orthography2IPA Kabyle (22 050 Hz)',
    huggingFaceRepo: 'OpenVoiceOS/phoonnx_kab-DZ_miro_o2i',
    defaultLocalPath: './models/phoonnx-kab-onnx',
    sizeLabel: '63 Mo / voix',
    lastUpdated: '2026-10-12',
    summary:
      'Synthétiseur phonémique ONNX rapide (OpenVoiceOS Phoonnx + orthography2ipa kab) avec deux locuteurs kabyles natifs (Miro masculin et Dii féminin).',
    capabilities: {
      supportsGender: true,
      supportedGenders: ['male', 'female'],
      genderNote: 'Deux locuteurs phonémiques ONNX dédiés (Miro phx-kab-m1 et Dii phx-kab-f1).',
      supportsVoiceSelection: true,
      availableVoices: [
        {
          id: 'phx-kab-m1',
          label: 'Miro / Yugurten (Masculin · Phoonnx kab-DZ)',
          gender: 'male',
          description: 'Voix masculine native OpenVoiceOS/phoonnx_kab-DZ_miro_o2i.',
        },
        {
          id: 'phx-kab-f1',
          label: 'Dii / Numidia (Féminin · Phoonnx kab-DZ)',
          gender: 'female',
          description: 'Voix féminine native OpenVoiceOS/phoonnx_kab-DZ_dii_o2i.',
        },
      ],
      supportsSpeakerId: true,
      supportsReferenceAudio: false,
      supportsVoiceCloning: false,
      supportsSpeakingStyle: false,
      availableStyles: [],
      supportsEmotion: false,
      availableEmotions: [],
      supportsSpeechSpeed: true,
      speechSpeedRange: { min: 0.6, max: 1.8, step: 0.05, default: 1.0, unit: 'x' },
      supportsPitch: true,
      pitchRange: { min: -5, max: 5, step: 0.5, default: 0, unit: 'st' },
      supportsVolume: true,
      volumeRange: { min: 0.2, max: 1.5, step: 0.05, default: 1.0 },
      supportsExpressiveness: false,
      supportsStability: true,
      stabilityRange: { min: 0.1, max: 1.0, step: 0.05, default: 0.8 },
      supportsSimilarity: false,
      supportsSentencePause: true,
      sentencePauseRange: { min: 0.0, max: 1.5, step: 0.05, default: 0.3, unit: 's' },
      supportedSampleRates: [22050, 16000],
      defaultSampleRate: 22050,
      supportedFormats: ['wav', 'mp3', 'ogg'],
      defaultFormat: 'wav',
      supportsBitrate: true,
      supportedBitrates: [128, 192, 320],
      supportsInferenceSteps: false,
      supportsTemperature: true,
      temperatureRange: { min: 0.1, max: 1.0, step: 0.05, default: 0.5 },
      supportsSeed: true,
      supportsChunkSize: true,
      chunkSizeRange: { min: 100, max: 400, step: 25, default: 200, unit: 'car.' },
      supportsBatchSize: true,
      batchSizeRange: { min: 1, max: 8, step: 1, default: 1 },
    },
    defaultParams: {
      gender: 'female',
      voiceId: 'phx-kab-f1',
      speakerId: 'phx-kab-f1',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      stability: 0.8,
      sentencePause: 0.3,
      sampleRate: 22050,
      audioFormat: 'wav',
      bitrate: 192,
      temperature: 0.5,
      seed: null,
      chunkSize: 200,
      batchSize: 1,
    },
  },
};

export const MODEL_ORDER: ModelId[] = ['omnivoice', 'matoub', 'mms', 'phonnex'];

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  ttsLanguage: 'kab',
  defaultModel: 'omnivoice',
  singleGenModel: 'omnivoice',
  demoPreviewEnabled: true,
  maxTextLength: 1500,
  concurrentGenerations: 4,
  defaultFormat: 'wav',
  autoSave: true,
  uiPreferences: {
    theme: 'light',
    defaultPlaybackVolume: 0.9,
    defaultPlaybackRate: 1.0,
    showAdvancedParams: true,
    uiLanguage: 'fr',
    notificationsEnabled: true,
    keepHistoryLimit: 100,
  },
  speakerPreferences: {
    omnivoice: {
      gender: 'female',
      voiceId: 'omnivoice-kab-f1',
      speakerId: 'omni-kab-01',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      speakingStyle: 'neutre',
      emotion: 'neutre',
    },
    matoub: {
      gender: 'male',
      voiceId: 'matoub-kab-primary',
      speakerId: '',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      speakingStyle: 'récit',
      emotion: '',
    },
    mms: {
      gender: 'unspecified',
      voiceId: 'mms-kab-default',
      speakerId: '',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      speakingStyle: '',
      emotion: '',
    },
    phonnex: {
      gender: 'female',
      voiceId: 'phx-kab-f1',
      speakerId: 'phx-kab-f1',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      speakingStyle: '',
      emotion: '',
    },
  },
  modelConfigs: {
    omnivoice: {
      modelId: 'omnivoice',
      enabled: true,
      endpointUrl: 'https://boffire-omnivoice-kabyle.hf.space',
      localPath: './models/omnivoice',
      hasApiToken: false,
      status: 'disponible',
      statusMessage: 'Connecté au Space Hugging Face boffire/OmniVoice-kabyle (CPU · 24 kHz, Male/Female/Clone).',
      lastTestedAt: null,
      lastLatencyMs: null,
      defaultParams: { ...MODEL_DEFINITIONS.omnivoice.defaultParams },
    },
    matoub: {
      modelId: 'matoub',
      enabled: true,
      endpointUrl: '',
      localPath: 'agbalu/Matoub-82M (StyleTTS2 ONNX)',
      hasApiToken: false,
      status: 'disponible',
      statusMessage: 'Moteur Matoub-82M ONNX actif localement (agbalu/Matoub-82M · 24 kHz).',
      lastTestedAt: null,
      lastLatencyMs: null,
      defaultParams: { ...MODEL_DEFINITIONS.matoub.defaultParams },
    },
    mms: {
      modelId: 'mms',
      enabled: true,
      endpointUrl: 'https://dpc-mmstts.hf.space',
      localPath: './models/mms-tts-kab',
      hasApiToken: false,
      status: 'disponible',
      statusMessage: 'Connecté à Meta facebook/mms-tts-kab via Hugging Face (Amazigh kab).',
      lastTestedAt: null,
      lastLatencyMs: null,
      defaultParams: { ...MODEL_DEFINITIONS.mms.defaultParams },
    },
    phonnex: {
      modelId: 'phonnex',
      enabled: true,
      endpointUrl: '',
      localPath: 'OpenVoiceOS/phoonnx_kab-DZ (miro & dii ONNX)',
      hasApiToken: false,
      status: 'disponible',
      statusMessage: 'Moteur Phoonex ONNX actif localement (OpenVoiceOS/phoonnx_kab-DZ_miro_o2i & dii_o2i · 22 050 Hz).',
      lastTestedAt: null,
      lastLatencyMs: null,
      defaultParams: { ...MODEL_DEFINITIONS.phonnex.defaultParams },
    },
  },
};

export const DEFAULT_VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'prof_omnivoice_fem_naturel',
    name: 'Voix féminine naturelle (OmniVoice)',
    modelId: 'omnivoice',
    gender: 'female',
    voiceId: 'omnivoice-kab-f1',
    vocalParams: {
      speakingStyle: 'neutre',
      emotion: 'chaleureux',
      speechSpeed: 1.0,
      pitch: 0,
      volume: 1.0,
      expressiveness: 0.65,
      similarity: 0.8,
      sentencePause: 0.35,
    },
    technicalParams: {
      sampleRate: 24000,
      audioFormat: 'wav',
      inferenceSteps: 32,
      temperature: 0.65,
    },
    isDefault: true,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'prof_omnivoice_masc_expressif',
    name: 'Voix masculine expressive (OmniVoice)',
    modelId: 'omnivoice',
    gender: 'male',
    voiceId: 'omnivoice-kab-m1',
    vocalParams: {
      speakingStyle: 'narratif',
      emotion: 'emphatique',
      speechSpeed: 0.95,
      pitch: -0.5,
      volume: 1.05,
      expressiveness: 0.85,
      similarity: 0.75,
      sentencePause: 0.45,
    },
    technicalParams: {
      sampleRate: 24000,
      audioFormat: 'wav',
      inferenceSteps: 40,
      temperature: 0.75,
    },
    isDefault: false,
    createdAt: '2026-12-01T10:05:00.000Z',
    updatedAt: '2026-12-01T10:05:00.000Z',
  },
  {
    id: 'prof_matoub_poesie_lente',
    name: 'Voix lente & posée (Matoub)',
    modelId: 'matoub',
    gender: 'male',
    voiceId: 'matoub-kab-primary',
    vocalParams: {
      speakingStyle: 'poésie kabyle',
      speechSpeed: 0.85,
      pitch: -0.5,
      volume: 1.0,
      expressiveness: 0.7,
      stability: 0.82,
      sentencePause: 0.6,
    },
    technicalParams: {
      sampleRate: 22050,
      audioFormat: 'wav',
    },
    isDefault: false,
    createdAt: '2026-12-02T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
  },
  {
    id: 'prof_phonnex_rapide',
    name: 'Voix rapide ONNX (Phonnex)',
    modelId: 'phonnex',
    gender: 'female',
    voiceId: 'phx-kab-f1',
    vocalParams: {
      speechSpeed: 1.25,
      pitch: 0.5,
      volume: 1.0,
      stability: 0.85,
      sentencePause: 0.2,
    },
    technicalParams: {
      sampleRate: 22050,
      audioFormat: 'wav',
      temperature: 0.45,
      batchSize: 2,
    },
    isDefault: false,
    createdAt: '2026-12-03T11:30:00.000Z',
    updatedAt: '2026-12-03T11:30:00.000Z',
  },
];

export const DEMO_HISTORY_SEED: GenerationRecord[] = [
  {
    id: 'demo_hist_1',
    text: 'Azul fell-awen, ɛzizen. Tutlayt-nneɣ d agerruj n yidles aqbayli, ilaq ad tt-nḥrez.',
    language: 'kab',
    modelId: 'omnivoice',
    modelName: 'OmniVoice',
    modelVersion: 'v1.0',
    requestedGender: 'female',
    voiceId: 'omnivoice-kab-f1',
    voiceLabel: 'Tiziri (Féminin · Studio)',
    params: { ...MODEL_DEFINITIONS.omnivoice.defaultParams },
    generationTimeMs: 840,
    audioDurationSec: 5.4,
    audioFormat: 'wav',
    sampleRate: 24000,
    audioUrl: '/api/demo-audio/demo_hist_1',
    isDemo: true,
    createdAt: '2026-12-10T14:20:00.000Z',
  },
  {
    id: 'demo_hist_2',
    text: 'Deg yidurar n Ǧerǧer, adfel iḥemmel ad yers ɣef tqacuct n Lalla Xeddiǧa.',
    language: 'kab',
    modelId: 'matoub',
    modelName: 'Matoub',
    modelVersion: '82M (StyleTTS2)',
    requestedGender: 'male',
    voiceId: 'matoub-kab-primary',
    voiceLabel: 'Locuteur Matoub (Masculin · Corpus Kabyle)',
    params: { ...MODEL_DEFINITIONS.matoub.defaultParams },
    generationTimeMs: 510,
    audioDurationSec: 4.8,
    audioFormat: 'wav',
    sampleRate: 24000,
    audioUrl: '/api/demo-audio/demo_hist_2',
    isDemo: true,
    createdAt: '2026-12-10T15:05:00.000Z',
  },
  {
    id: 'demo_hist_3',
    text: 'Ṣṣbeḥ lxir a tamurt-iw, ṭṭef abrid n ṣṣwab d tmusni.',
    language: 'kab',
    modelId: 'mms',
    modelName: 'MMS',
    modelVersion: 'mms-tts-kab (1.0)',
    requestedGender: 'unspecified',
    voiceId: 'mms-kab-default',
    voiceLabel: 'Voix unique MMS (kab)',
    params: { ...MODEL_DEFINITIONS.mms.defaultParams },
    generationTimeMs: 390,
    audioDurationSec: 4.1,
    audioFormat: 'wav',
    sampleRate: 16000,
    audioUrl: '/api/demo-audio/demo_hist_3',
    isDemo: true,
    createdAt: '2026-12-10T16:12:00.000Z',
  },
  {
    id: 'demo_hist_4',
    text: 'Ṛebbi ad iɛiwen wid iqeddcen ɣef tutlayt taqbaylit s tidet d leqder.',
    language: 'kab',
    modelId: 'phonnex',
    modelName: 'Phonnex',
    modelVersion: 'v0.9-kab',
    requestedGender: 'male',
    voiceId: 'phx-kab-m1',
    voiceLabel: 'Yugurten (Masculin · Phonémique)',
    params: { ...MODEL_DEFINITIONS.phonnex.defaultParams, gender: 'male', voiceId: 'phx-kab-m1' },
    generationTimeMs: 260,
    audioDurationSec: 4.5,
    audioFormat: 'wav',
    sampleRate: 22050,
    audioUrl: '/api/demo-audio/demo_hist_4',
    isDemo: true,
    createdAt: '2026-12-10T17:45:00.000Z',
  },
];
