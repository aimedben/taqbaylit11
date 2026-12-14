import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Info,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Star,
  Trash2,
} from 'lucide-react';
import { formatGenderLabel, sanitizeParamsForModel } from '../shared/kabyle';
import {
  MODEL_DEFINITIONS,
  MODEL_ORDER,
  type AudioFormat,
  type GenerationParams,
  type ModelId,
  type ModelRuntimeConfig,
  type PlatformSettings,
  type SpeakerGender,
  type VoiceProfile,
} from '../shared/models';
import { ModelParamsForm } from './ModelParamsForm';
import { StatusLabel } from './StatusLabel';

type SettingsSection = 'general' | 'models' | 'speaker' | 'advanced' | 'profiles' | 'ui';

interface SettingsViewProps {
  settings: PlatformSettings;
  profiles: VoiceProfile[];
  initialModelFocus?: ModelId | null;
  onUpdateSettings: (patch: Partial<PlatformSettings>) => Promise<void>;
  onUpdateModelConfig: (modelId: ModelId, patch: Partial<ModelRuntimeConfig>) => Promise<void>;
  onTestModel: (modelId: ModelId, endpointUrl?: string) => Promise<{ ok: boolean; message: string }>;
  onResetModel: (modelId: ModelId) => Promise<void>;
  onSaveProfile: (profile: Partial<VoiceProfile> & { name: string; modelId: ModelId }) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  profiles,
  initialModelFocus,
  onUpdateSettings,
  onUpdateModelConfig,
  onTestModel,
  onResetModel,
  onSaveProfile,
  onDeleteProfile,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsSection>(
    initialModelFocus ? 'models' : 'general',
  );
  const [managedModelId, setManagedModelId] = useState<ModelId>(
    initialModelFocus ?? settings.defaultModel,
  );
  const [speakerModelId, setSpeakerModelId] = useState<ModelId>(settings.defaultModel);
  const [advancedModelId, setAdvancedModelId] = useState<ModelId>(
    initialModelFocus ?? settings.defaultModel,
  );

  // Local draft for model endpoint/path editing
  const [endpointDraft, setEndpointDraft] = useState(
    settings.modelConfigs[managedModelId].endpointUrl,
  );
  const [localPathDraft, setLocalPathDraft] = useState(
    settings.modelConfigs[managedModelId].localPath,
  );
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Voice Profile editor state
  const [editingProfileId, setEditingProfileId] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');
  const [profileModelId, setProfileModelId] = useState<ModelId>('omnivoice');
  const [profileParams, setProfileParams] = useState<GenerationParams>({
    ...MODEL_DEFINITIONS.omnivoice.defaultParams,
  });
  const [profileIsDefault, setProfileIsDefault] = useState(false);

  useEffect(() => {
    if (initialModelFocus) {
      setActiveTab('models');
      setManagedModelId(initialModelFocus);
      setAdvancedModelId(initialModelFocus);
    }
  }, [initialModelFocus]);

  useEffect(() => {
    setEndpointDraft(settings.modelConfigs[managedModelId].endpointUrl);
    setLocalPathDraft(settings.modelConfigs[managedModelId].localPath);
    setTestFeedback(null);
  }, [managedModelId, settings.modelConfigs]);

  const notifySaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleSaveModelPaths = async () => {
    await onUpdateModelConfig(managedModelId, {
      endpointUrl: endpointDraft.trim(),
      localPath: localPathDraft.trim(),
    });
    notifySaved(`Configuration de ${MODEL_DEFINITIONS[managedModelId].name} enregistrée.`);
  };

  const handleRunTest = async () => {
    setIsTesting(true);
    try {
      const res = await onTestModel(managedModelId, endpointDraft.trim());
      setTestFeedback({ ok: res.ok, message: res.message });
    } finally {
      setIsTesting(false);
    }
  };

  const handleResetModel = async () => {
    await onResetModel(managedModelId);
    notifySaved(`Configuration de ${MODEL_DEFINITIONS[managedModelId].name} réinitialisée.`);
  };

  const startNewProfile = (modelId: ModelId = 'omnivoice') => {
    setEditingProfileId(null);
    setProfileName('');
    setProfileModelId(modelId);
    setProfileParams({ ...MODEL_DEFINITIONS[modelId].defaultParams });
    setProfileIsDefault(false);
  };

  const loadProfileIntoEditor = (p: VoiceProfile, asCopy = false) => {
    setEditingProfileId(asCopy ? null : p.id);
    setProfileName(asCopy ? `${p.name} (Copie)` : p.name);
    setProfileModelId(p.modelId);
    setProfileParams(
      sanitizeParamsForModel(p.modelId, {
        gender: p.gender,
        voiceId: p.voiceId,
        ...p.vocalParams,
        ...p.technicalParams,
      }),
    );
    setProfileIsDefault(asCopy ? false : p.isDefault);
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    const clean = sanitizeParamsForModel(profileModelId, profileParams);
    await onSaveProfile({
      id: editingProfileId ?? undefined,
      name: profileName.trim(),
      modelId: profileModelId,
      gender: clean.gender ?? 'unspecified',
      voiceId: clean.voiceId ?? '',
      vocalParams: clean,
      technicalParams: {
        sampleRate: clean.sampleRate,
        audioFormat: clean.audioFormat,
        bitrate: clean.bitrate,
        inferenceSteps: clean.inferenceSteps,
        temperature: clean.temperature,
        chunkSize: clean.chunkSize,
        batchSize: clean.batchSize,
        seed: clean.seed,
      },
      isDefault: profileIsDefault,
    });
    startNewProfile(profileModelId);
    notifySaved('Profil vocal enregistré.');
  };

  const tabs: { id: SettingsSection; label: string }[] = [
    { id: 'general', label: 'A. Généraux' },
    { id: 'models', label: 'B. Modèles TTS' },
    { id: 'speaker', label: 'C. Locuteur' },
    { id: 'advanced', label: 'D. Avancés par modèle' },
    { id: 'profiles', label: 'E. Profils vocaux' },
    { id: 'ui', label: 'F. Interface' },
  ];

  const speakerCaps = MODEL_DEFINITIONS[speakerModelId].capabilities;
  const speakerPref = settings.speakerPreferences[speakerModelId];
  const managedConfig = settings.modelConfigs[managedModelId];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#171638] dark:text-white">
            Paramètres de la plateforme
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Contrôlez l’ensemble du comportement TTS, les endpoints, les capacités par modèle et vos
            profils vocaux sans modifier le code source.
          </p>
        </div>

        {savedNotice && (
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#35C5A4] bg-[#35C5A4]/15 px-3 py-1.5 text-xs font-medium text-[#188C71] dark:text-[#35C5A4]">
            <CheckCircle2 className="w-4 h-4" />
            <span>{savedNotice}</span>
          </div>
        )}
      </div>

      {/* Section Navigation Tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B]"
        role="tablist"
        aria-label="Sections des paramètres"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#5425CE] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-[#F7F6FD] dark:hover:bg-white/10'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* A. Paramètres généraux */}
      {activeTab === 'general' && (
        <section className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-6">
          <h2 className="text-lg font-semibold text-[#171638] dark:text-white">
            A. Paramètres généraux
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="fixed-tts-lang"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Langue de génération TTS
              </label>
              <div
                id="fixed-tts-lang"
                className="flex items-center justify-between rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] px-3.5 py-2.5 text-sm font-medium text-[#171638] dark:text-white"
              >
                <span>Kabyle (Taqbaylit · ISO 639-3: kab)</span>
                <Lock className="w-4 h-4 text-[#5425CE] dark:text-[#8059F5]" />
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Verrouillée exclusivement sur le kabyle.
              </p>
            </div>

            <div>
              <label
                htmlFor="default-model-select"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Modèle TTS par défaut
              </label>
              <select
                id="default-model-select"
                value={settings.defaultModel}
                onChange={async (e) => {
                  await onUpdateSettings({ defaultModel: e.target.value as ModelId });
                  notifySaved('Modèle par défaut mis à jour.');
                }}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2.5 text-sm text-[#171638] dark:text-white"
              >
                {MODEL_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {MODEL_DEFINITIONS[id].name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="single-gen-model-select"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Modèle utilisé pour les générations individuelles
              </label>
              <select
                id="single-gen-model-select"
                value={settings.singleGenModel}
                onChange={async (e) => {
                  await onUpdateSettings({ singleGenModel: e.target.value as ModelId });
                  notifySaved('Modèle de génération individuelle mis à jour.');
                }}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2.5 text-sm text-[#171638] dark:text-white"
              >
                {MODEL_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {MODEL_DEFINITIONS[id].name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="default-format-select"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Format audio par défaut
              </label>
              <select
                id="default-format-select"
                value={settings.defaultFormat}
                onChange={async (e) => {
                  await onUpdateSettings({ defaultFormat: e.target.value as AudioFormat });
                  notifySaved('Format audio par défaut mis à jour.');
                }}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2.5 text-sm font-mono uppercase text-[#171638] dark:text-white"
              >
                <option value="wav">WAV (Sans perte)</option>
                <option value="mp3">MP3</option>
                <option value="ogg">OGG</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="max-text-length"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Taille maximale du texte (caractères)
              </label>
              <input
                id="max-text-length"
                type="number"
                min={50}
                max={10000}
                step={50}
                value={settings.maxTextLength}
                onChange={(e) =>
                  onUpdateSettings({ maxTextLength: Number(e.target.value) || 1500 })
                }
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2.5 text-sm font-mono tabular-nums text-[#171638] dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="concurrent-gen"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Nombre de générations simultanées (Comparateur)
              </label>
              <input
                id="concurrent-gen"
                type="number"
                min={1}
                max={4}
                value={settings.concurrentGenerations}
                onChange={(e) =>
                  onUpdateSettings({ concurrentGenerations: Number(e.target.value) || 4 })
                }
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2.5 text-sm font-mono tabular-nums text-[#171638] dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-[#EFEFFB] dark:border-[#272258]">
            <h3 className="text-sm font-semibold text-[#171638] dark:text-white">
              Activation des modèles
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {MODEL_ORDER.map((id) => {
                const cfg = settings.modelConfigs[id];
                return (
                  <label
                    key={id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E2F3] dark:border-[#2C275E] px-3.5 py-2.5 cursor-pointer"
                  >
                    <span className="text-sm font-medium text-[#171638] dark:text-white">
                      {MODEL_DEFINITIONS[id].name}
                    </span>
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={async (e) => {
                        await onUpdateModelConfig(id, { enabled: e.target.checked });
                        notifySaved(
                          `${MODEL_DEFINITIONS[id].name} ${e.target.checked ? 'activé' : 'désactivé'}.`,
                        );
                      }}
                      className="accent-[#5425CE]"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#EFEFFB] dark:border-[#272258]">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoSave}
                onChange={(e) => onUpdateSettings({ autoSave: e.target.checked })}
                className="mt-1 accent-[#5425CE]"
              />
              <div>
                <span className="text-sm font-medium text-[#171638] dark:text-white">
                  Sauvegarde automatique des générations
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ajoute automatiquement chaque audio produit à l’historique.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.demoPreviewEnabled}
                onChange={(e) => onUpdateSettings({ demoPreviewEnabled: e.target.checked })}
                className="mt-1 accent-[#5425CE]"
              />
              <div>
                <span className="text-sm font-medium text-[#171638] dark:text-white">
                  Mode aperçu acoustique de démonstration
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Permet de générer un audio de test WAV lorsqu’aucun endpoint distant n’est
                  connecté (toujours identifié comme « Aperçu démo »).
                </p>
              </div>
            </label>
          </div>
        </section>
      )}

      {/* B. Gestion du modèle TTS */}
      {activeTab === 'models' && (
        <section className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#171638] dark:text-white">
              B. Gestion du modèle TTS
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {MODEL_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setManagedModelId(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    managedModelId === id
                      ? 'bg-[#5425CE] text-white'
                      : 'border border-[#DCD7F0] dark:border-[#342F6E] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {MODEL_DEFINITIONS[id].name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#EFEFFB] dark:border-[#272258] bg-[#FAF9FE] dark:bg-[#141133] p-4">
            <div>
              <h3 className="text-base font-bold text-[#171638] dark:text-white">
                {MODEL_DEFINITIONS[managedModelId].name}{' '}
                <span className="text-xs font-mono font-normal text-slate-500">
                  ({MODEL_DEFINITIONS[managedModelId].version})
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {managedConfig.statusMessage}
              </p>
            </div>
            <StatusLabel
              status={managedConfig.status}
              demoPreviewAvailable={settings.demoPreviewEnabled && managedConfig.enabled}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="model-endpoint-url"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Endpoint API d’inférence (HTTPS)
              </label>
              <input
                id="model-endpoint-url"
                type="url"
                value={endpointDraft}
                onChange={(e) => setEndpointDraft(e.target.value)}
                placeholder={`https://...hf.space ou https://router.huggingface.co/hf-inference/models/${MODEL_DEFINITIONS[managedModelId].huggingFaceRepo}`}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm font-mono text-[#171638] dark:text-white"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {managedModelId === 'omnivoice' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setEndpointDraft('https://boffire-omnivoice-kabyle.hf.space')}
                      className="px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] text-[11px] font-medium text-[#5425CE] dark:text-[#8059F5] hover:bg-[#5425CE]/10"
                    >
                      Space HF boffire/OmniVoice-kabyle
                    </button>
                    <button
                      type="button"
                      onClick={() => setEndpointDraft('https://k2-fsa-omnivoice.hf.space')}
                      className="px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      Space HF k2-fsa/OmniVoice
                    </button>
                  </>
                )}
                {managedModelId === 'mms' && (
                  <button
                    type="button"
                    onClick={() => setEndpointDraft('https://dpc-mmstts.hf.space')}
                    className="px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] text-[11px] font-medium text-[#5425CE] dark:text-[#8059F5] hover:bg-[#5425CE]/10"
                  >
                    Space HF facebook/mms-tts-kab
                  </button>
                )}
                {managedModelId === 'matoub' && (
                  <button
                    type="button"
                    onClick={() => setEndpointDraft('')}
                    className="px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] text-[11px] font-medium text-[#5425CE] dark:text-[#8059F5] hover:bg-[#5425CE]/10"
                  >
                    Moteur ONNX local intégré (agbalu/Matoub-82M)
                  </button>
                )}
                {managedModelId === 'phonnex' && (
                  <button
                    type="button"
                    onClick={() => setEndpointDraft('')}
                    className="px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] text-[11px] font-medium text-[#5425CE] dark:text-[#8059F5] hover:bg-[#5425CE]/10"
                  >
                    Moteur ONNX local intégré (OpenVoiceOS kab-DZ)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setEndpointDraft(
                      `https://router.huggingface.co/hf-inference/models/${MODEL_DEFINITIONS[managedModelId].huggingFaceRepo}`,
                    )
                  }
                  className="px-2.5 py-1 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                >
                  HF Inference Router ({MODEL_DEFINITIONS[managedModelId].huggingFaceRepo})
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Supporte les Spaces Hugging Face (<code className="font-mono">*.hf.space</code>),
                l’API Inference Router et les serveurs REST. Les jetons restent côté serveur (
                <code className="font-mono">HUGGINGFACE_API_TOKEN</code> ou{' '}
                <code className="font-mono">TTS_TOKEN_{managedModelId.toUpperCase()}</code>).
              </p>
            </div>

            <div>
              <label
                htmlFor="model-local-path"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Chemin local des poids / checkpoint
              </label>
              <input
                id="model-local-path"
                type="text"
                value={localPathDraft}
                onChange={(e) => setLocalPathDraft(e.target.value)}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm font-mono text-[#171638] dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-[#171638] dark:text-white mr-4 cursor-pointer">
              <input
                type="checkbox"
                checked={managedConfig.enabled}
                onChange={(e) =>
                  onUpdateModelConfig(managedModelId, { enabled: e.target.checked })
                }
                className="accent-[#5425CE]"
              />
              <span>Modèle activé</span>
            </label>

            <button
              type="button"
              onClick={handleSaveModelPaths}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] text-white text-xs font-semibold"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Enregistrer l’endpoint</span>
            </button>

            <button
              type="button"
              onClick={handleRunTest}
              disabled={isTesting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-semibold text-[#171638] dark:text-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? 'Vérification...' : 'Tester la connexion & disponibilité'}</span>
            </button>

            <button
              type="button"
              onClick={handleResetModel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Réinitialiser</span>
            </button>
          </div>

          {testFeedback && (
            <div
              className={`rounded-lg border p-3 text-xs ${
                testFeedback.ok
                  ? 'border-[#35C5A4] bg-[#35C5A4]/15 text-[#188C71] dark:text-[#35C5A4]'
                  : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
              }`}
            >
              {testFeedback.message}
            </div>
          )}
        </section>
      )}

      {/* C. Préférences du locuteur */}
      {activeTab === 'speaker' && (
        <section className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#171638] dark:text-white">
                C. Préférences du locuteur par modèle
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ces valeurs sont sauvegardées et réutilisées automatiquement lors des prochaines
                générations.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {MODEL_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSpeakerModelId(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    speakerModelId === id
                      ? 'bg-[#5425CE] text-white'
                      : 'border border-[#DCD7F0] dark:border-[#342F6E] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {MODEL_DEFINITIONS[id].name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <span className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5">
                Genre préféré
              </span>
              {speakerCaps.supportsGender ? (
                <select
                  value={speakerPref.gender}
                  onChange={(e) => {
                    const nextGender = e.target.value as SpeakerGender;
                    onUpdateSettings({
                      speakerPreferences: {
                        ...settings.speakerPreferences,
                        [speakerModelId]: { ...speakerPref, gender: nextGender },
                      },
                    });
                    notifySaved('Préférence de genre enregistrée.');
                  }}
                  className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
                >
                  {speakerCaps.supportedGenders.map((g) => (
                    <option key={g} value={g}>
                      {formatGenderLabel(g)}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex items-start gap-2 rounded-lg border border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE] dark:bg-[#141133] p-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Info className="w-4 h-4 text-[#5425CE] shrink-0" />
                  <span>{speakerCaps.genderNote}</span>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="pref-voice"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Voix préférée
              </label>
              <select
                id="pref-voice"
                value={speakerPref.voiceId}
                onChange={(e) => {
                  onUpdateSettings({
                    speakerPreferences: {
                      ...settings.speakerPreferences,
                      [speakerModelId]: { ...speakerPref, voiceId: e.target.value },
                    },
                  });
                  notifySaved('Voix préférée enregistrée.');
                }}
                disabled={!speakerCaps.supportsVoiceSelection}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white disabled:opacity-60"
              >
                {speakerCaps.availableVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            {speakerCaps.supportsSpeakerId && (
              <div>
                <label
                  htmlFor="pref-speaker-id"
                  className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                >
                  Speaker ID par défaut
                </label>
                <input
                  id="pref-speaker-id"
                  type="text"
                  value={speakerPref.speakerId}
                  onChange={(e) =>
                    onUpdateSettings({
                      speakerPreferences: {
                        ...settings.speakerPreferences,
                        [speakerModelId]: { ...speakerPref, speakerId: e.target.value },
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm font-mono text-[#171638] dark:text-white"
                />
              </div>
            )}

            {speakerCaps.supportsSpeakingStyle && (
              <div>
                <label
                  htmlFor="pref-style"
                  className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                >
                  Style vocal par défaut
                </label>
                <select
                  id="pref-style"
                  value={speakerPref.speakingStyle}
                  onChange={(e) =>
                    onUpdateSettings({
                      speakerPreferences: {
                        ...settings.speakerPreferences,
                        [speakerModelId]: { ...speakerPref, speakingStyle: e.target.value },
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
                >
                  {speakerCaps.availableStyles.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {speakerCaps.supportsEmotion && (
              <div>
                <label
                  htmlFor="pref-emotion"
                  className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                >
                  Émotion par défaut
                </label>
                <select
                  id="pref-emotion"
                  value={speakerPref.emotion}
                  onChange={(e) =>
                    onUpdateSettings({
                      speakerPreferences: {
                        ...settings.speakerPreferences,
                        [speakerModelId]: { ...speakerPref, emotion: e.target.value },
                      },
                    })
                  }
                  className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
                >
                  {speakerCaps.availableEmotions.map((emo) => (
                    <option key={emo} value={emo}>
                      {emo}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="pref-speed" className="font-semibold text-[#171638] dark:text-slate-200">
                  Vitesse par défaut
                </label>
                <span className="font-mono tabular-nums">{speakerPref.speechSpeed} x</span>
              </div>
              <input
                id="pref-speed"
                type="range"
                min={0.6}
                max={1.8}
                step={0.05}
                value={speakerPref.speechSpeed}
                onChange={(e) =>
                  onUpdateSettings({
                    speakerPreferences: {
                      ...settings.speakerPreferences,
                      [speakerModelId]: { ...speakerPref, speechSpeed: Number(e.target.value) },
                    },
                  })
                }
                className="w-full accent-[#5425CE]"
              />
            </div>

            {speakerCaps.supportsPitch && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor="pref-pitch" className="font-semibold text-[#171638] dark:text-slate-200">
                    Hauteur (Pitch) par défaut
                  </label>
                  <span className="font-mono tabular-nums">{speakerPref.pitch} st</span>
                </div>
                <input
                  id="pref-pitch"
                  type="range"
                  min={-4}
                  max={4}
                  step={0.5}
                  value={speakerPref.pitch}
                  onChange={(e) =>
                    onUpdateSettings({
                      speakerPreferences: {
                        ...settings.speakerPreferences,
                        [speakerModelId]: { ...speakerPref, pitch: Number(e.target.value) },
                      },
                    })
                  }
                  className="w-full accent-[#5425CE]"
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="pref-vol" className="font-semibold text-[#171638] dark:text-slate-200">
                  Volume par défaut
                </label>
                <span className="font-mono tabular-nums">{speakerPref.volume}</span>
              </div>
              <input
                id="pref-vol"
                type="range"
                min={0.2}
                max={1.5}
                step={0.05}
                value={speakerPref.volume}
                onChange={(e) =>
                  onUpdateSettings({
                    speakerPreferences: {
                      ...settings.speakerPreferences,
                      [speakerModelId]: { ...speakerPref, volume: Number(e.target.value) },
                    },
                  })
                }
                className="w-full accent-[#5425CE]"
              />
            </div>
          </div>
        </section>
      )}

      {/* D. Paramètres avancés par modèle */}
      {activeTab === 'advanced' && (
        <section className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[#171638] dark:text-white">
                D. Paramètres avancés par modèle
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Panneau indépendant affichant strictement les capacités réelles de chaque
                architecture TTS.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {MODEL_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAdvancedModelId(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    advancedModelId === id
                      ? 'bg-[#5425CE] text-white'
                      : 'border border-[#DCD7F0] dark:border-[#342F6E] text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {MODEL_DEFINITIONS[id].name}
                </button>
              ))}
            </div>
          </div>

          <ModelParamsForm
            modelId={advancedModelId}
            params={settings.modelConfigs[advancedModelId].defaultParams}
            onChange={(nextParams) => {
              onUpdateModelConfig(advancedModelId, { defaultParams: nextParams });
              notifySaved(
                `Paramètres avancés de ${MODEL_DEFINITIONS[advancedModelId].name} mis à jour.`,
              );
            }}
            showAdvanced
          />
        </section>
      )}

      {/* E. Gestion des profils de génération */}
      {activeTab === 'profiles' && (
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#171638] dark:text-white">
                E. Profils vocaux enregistrés
              </h2>
              <button
                type="button"
                onClick={() => startNewProfile('omnivoice')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5425CE] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau profil</span>
              </button>
            </div>

            <div className="space-y-3">
              {profiles.map((p) => (
                <article
                  key={p.id}
                  className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#171638] dark:text-white">
                        {p.name}
                      </h3>
                      {p.isDefault && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#188C71] dark:text-[#35C5A4]">
                          <Star className="w-3 h-3 fill-current" />
                          Par défaut
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {MODEL_DEFINITIONS[p.modelId].name} · Genre : {formatGenderLabel(p.gender)} ·{' '}
                      {p.vocalParams.speechSpeed ?? 1.0}x
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!p.isDefault && (
                      <button
                        type="button"
                        onClick={() =>
                          onSaveProfile({ ...p, isDefault: true }).then(() =>
                            notifySaved(`"${p.name}" défini par défaut.`),
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] text-xs font-medium hover:bg-[#F7F6FD] dark:hover:bg-white/10"
                      >
                        Définir par défaut
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => loadProfileIntoEditor(p, false)}
                      className="px-2.5 py-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] text-xs font-medium hover:bg-[#F7F6FD] dark:hover:bg-white/10"
                    >
                      Modifier
                    </button>
                    <button
                      type="button"
                      onClick={() => loadProfileIntoEditor(p, true)}
                      aria-label={`Dupliquer ${p.name}`}
                      className="p-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(p.id)}
                      aria-label={`Supprimer ${p.name}`}
                      className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Profile Editor */}
          <form
            onSubmit={handleSaveProfileForm}
            className="xl:col-span-5 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#171638] dark:text-white">
              {editingProfileId ? 'Modifier le profil' : 'Créer un profil compatible'}
            </h3>

            <div>
              <label
                htmlFor="profile-name-input"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1"
              >
                Nom du profil
              </label>
              <input
                id="profile-name-input"
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="ex: Voix kabyle expressive"
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="profile-model-select"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1"
              >
                Modèle concerné
              </label>
              <select
                id="profile-model-select"
                value={profileModelId}
                onChange={(e) => {
                  const mId = e.target.value as ModelId;
                  setProfileModelId(mId);
                  setProfileParams({ ...MODEL_DEFINITIONS[mId].defaultParams });
                }}
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
              >
                {MODEL_ORDER.map((id) => (
                  <option key={id} value={id}>
                    {MODEL_DEFINITIONS[id].name}
                  </option>
                ))}
              </select>
            </div>

            <ModelParamsForm
              modelId={profileModelId}
              params={profileParams}
              onChange={setProfileParams}
              showAdvanced
              compact
            />

            <label className="flex items-center gap-2 text-xs font-medium text-[#171638] dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={profileIsDefault}
                onChange={(e) => setProfileIsDefault(e.target.checked)}
                className="accent-[#5425CE]"
              />
              <span>Définir comme profil par défaut</span>
            </label>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#5425CE] hover:bg-[#451DB0] text-white text-sm font-semibold"
            >
              <Save className="w-4 h-4" />
              <span>Enregistrer le profil</span>
            </button>
          </form>
        </section>
      )}

      {/* F. Interface et préférences utilisateur */}
      {activeTab === 'ui' && (
        <section className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-6">
          <div>
            <h2 className="text-lg font-semibold text-[#171638] dark:text-white">
              F. Interface & préférences utilisateur
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              La langue de l’interface peut être personnalisée, tandis que la langue de synthèse
              vocale reste exclusivement le Kabyle (Taqbaylit).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <span className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5">
                Thème visuel
              </span>
              <div className="inline-flex rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] p-1 bg-[#FAF9FE] dark:bg-[#141133]">
                {(['light', 'dark'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        uiPreferences: { ...settings.uiPreferences, theme: mode },
                      })
                    }
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold ${
                      settings.uiPreferences.theme === mode
                        ? 'bg-[#5425CE] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {mode === 'light' ? 'Mode clair' : 'Mode sombre'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="ui-lang-select"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Langue de l’interface (TTS toujours Kabyle)
              </label>
              <select
                id="ui-lang-select"
                value={settings.uiPreferences.uiLanguage}
                onChange={(e) =>
                  onUpdateSettings({
                    uiPreferences: {
                      ...settings.uiPreferences,
                      uiLanguage: e.target.value as 'fr' | 'kab',
                    },
                  })
                }
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
              >
                <option value="fr">Français</option>
                <option value="kab">Taqbaylit (Kabyle)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="ui-vol" className="font-semibold text-[#171638] dark:text-slate-200">
                  Volume de lecture par défaut
                </label>
                <span className="font-mono tabular-nums">
                  {Math.round(settings.uiPreferences.defaultPlaybackVolume * 100)}%
                </span>
              </div>
              <input
                id="ui-vol"
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={settings.uiPreferences.defaultPlaybackVolume}
                onChange={(e) =>
                  onUpdateSettings({
                    uiPreferences: {
                      ...settings.uiPreferences,
                      defaultPlaybackVolume: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-[#5425CE]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="ui-rate" className="font-semibold text-[#171638] dark:text-slate-200">
                  Vitesse de lecture audio
                </label>
                <span className="font-mono tabular-nums">
                  {settings.uiPreferences.defaultPlaybackRate} x
                </span>
              </div>
              <input
                id="ui-rate"
                type="range"
                min={0.5}
                max={1.5}
                step={0.1}
                value={settings.uiPreferences.defaultPlaybackRate}
                onChange={(e) =>
                  onUpdateSettings({
                    uiPreferences: {
                      ...settings.uiPreferences,
                      defaultPlaybackRate: Number(e.target.value),
                    },
                  })
                }
                className="w-full accent-[#5425CE]"
              />
            </div>

            <div>
              <label
                htmlFor="ui-hist-limit"
                className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
              >
                Limite d’historique conservé
              </label>
              <input
                id="ui-hist-limit"
                type="number"
                min={10}
                max={500}
                value={settings.uiPreferences.keepHistoryLimit}
                onChange={(e) =>
                  onUpdateSettings({
                    uiPreferences: {
                      ...settings.uiPreferences,
                      keepHistoryLimit: Number(e.target.value) || 100,
                    },
                  })
                }
                className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-sm font-mono tabular-nums text-[#171638] dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-[#EFEFFB] dark:border-[#272258]">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.uiPreferences.showAdvancedParams}
                onChange={(e) =>
                  onUpdateSettings({
                    uiPreferences: {
                      ...settings.uiPreferences,
                      showAdvancedParams: e.target.checked,
                    },
                  })
                }
                className="accent-[#5425CE]"
              />
              <span className="text-sm font-medium text-[#171638] dark:text-white">
                Afficher les paramètres techniques avancés dans le générateur
              </span>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.uiPreferences.notificationsEnabled}
                onChange={(e) =>
                  onUpdateSettings({
                    uiPreferences: {
                      ...settings.uiPreferences,
                      notificationsEnabled: e.target.checked,
                    },
                  })
                }
                className="accent-[#5425CE]"
              />
              <span className="text-sm font-medium text-[#171638] dark:text-white">
                Activer les notifications d’activité
              </span>
            </label>
          </div>
        </section>
      )}
    </div>
  );
};
