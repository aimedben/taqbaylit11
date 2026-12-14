import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { ModelApiEntry } from '../lib/api';
import {
  KABYLE_SAMPLE_PHRASES,
  KABYLE_SPECIAL_CHARS,
  countKabyleSpecialChars,
  formatGenderLabel,
  isModelSelectableForGeneration,
  sanitizeParamsForModel,
} from '../shared/kabyle';
import {
  MODEL_DEFINITIONS,
  type GenerationParams,
  type GenerationRecord,
  type ModelId,
  type PlatformSettings,
  type VoiceProfile,
} from '../shared/models';
import { ModelParamsForm } from './ModelParamsForm';
import { StatusLabel } from './StatusLabel';
import { WaveformPlayer } from './WaveformPlayer';

interface GeneratorViewProps {
  models: ModelApiEntry[];
  settings: PlatformSettings;
  profiles: VoiceProfile[];
  initialDraft?: { text: string; modelId: ModelId; params: GenerationParams } | null;
  onGenerate: (
    text: string,
    modelId: ModelId,
    params: GenerationParams,
  ) => Promise<GenerationRecord>;
  onOpenSettings: () => void;
}

export const GeneratorView: React.FC<GeneratorViewProps> = ({
  models,
  settings,
  profiles,
  initialDraft,
  onGenerate,
  onOpenSettings,
}) => {
  const selectableModels = models.filter((m) =>
    isModelSelectableForGeneration(m.config, settings.demoPreviewEnabled),
  );

  const defaultSelectableId =
    selectableModels.find((m) => m.id === settings.singleGenModel)?.id ??
    selectableModels.find((m) => m.id === settings.defaultModel)?.id ??
    selectableModels[0]?.id ??
    settings.singleGenModel;

  const [selectedModelId, setSelectedModelId] = useState<ModelId>(
    initialDraft?.modelId ?? defaultSelectableId,
  );
  const [text, setText] = useState<string>(
    initialDraft?.text ?? KABYLE_SAMPLE_PHRASES[0].text,
  );
  const [params, setParams] = useState<GenerationParams>(() =>
    initialDraft?.params
      ? sanitizeParamsForModel(initialDraft.modelId, initialDraft.params)
      : sanitizeParamsForModel(defaultSelectableId, {
          ...settings.modelConfigs[defaultSelectableId].defaultParams,
          ...settings.speakerPreferences[defaultSelectableId],
          audioFormat: settings.defaultFormat,
        }),
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<GenerationRecord | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialDraft) {
      setSelectedModelId(initialDraft.modelId);
      setText(initialDraft.text);
      setParams(sanitizeParamsForModel(initialDraft.modelId, initialDraft.params));
    }
  }, [initialDraft]);

  const handleModelSwitch = (nextId: ModelId) => {
    setSelectedModelId(nextId);
    const modelCfg = settings.modelConfigs[nextId];
    const spkPref = settings.speakerPreferences[nextId];
    setParams(
      sanitizeParamsForModel(nextId, {
        ...modelCfg.defaultParams,
        gender: spkPref?.gender,
        voiceId: spkPref?.voiceId,
        speakerId: spkPref?.speakerId,
        speechSpeed: spkPref?.speechSpeed,
        pitch: spkPref?.pitch,
        volume: spkPref?.volume,
        speakingStyle: spkPref?.speakingStyle,
        emotion: spkPref?.emotion,
        audioFormat: settings.defaultFormat,
      }),
    );
    setErrorMsg(null);
  };

  const compatibleProfiles = profiles.filter((p) => p.modelId === selectedModelId);

  const applyProfile = (profileId: string) => {
    const prof = compatibleProfiles.find((p) => p.id === profileId);
    if (!prof) return;
    setParams(
      sanitizeParamsForModel(selectedModelId, {
        ...params,
        gender: prof.gender,
        voiceId: prof.voiceId,
        ...prof.vocalParams,
        ...prof.technicalParams,
      }),
    );
  };

  const insertSpecialChar = (char: string) => {
    const el = textareaRef.current;
    if (!el) {
      setText((prev) => prev + char);
      return;
    }
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + char + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + char.length, start + char.length);
    });
  };

  const triggerGeneration = async () => {
    setErrorMsg(null);
    setIsGenerating(true);
    setProgressMsg(`Synthèse vocale kabyle via ${MODEL_DEFINITIONS[selectedModelId].name}...`);
    try {
      const record = await onGenerate(text, selectedModelId, params);
      setLatestResult(record);
      setProgressMsg(null);
      requestAnimationFrame(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la génération.');
      setProgressMsg(null);
    } finally {
      setIsGenerating(false);
    }
  };

  const activeModelEntry = models.find((m) => m.id === selectedModelId);
  const activeDef = MODEL_DEFINITIONS[selectedModelId];
  const kabyleSpecialCount = countKabyleSpecialChars(text);
  const charLimitExceeded = text.length > settings.maxTextLength;
  const activeVoiceLabel =
    activeDef.capabilities.availableVoices.find((v) => v.id === params.voiceId)?.label ??
    activeDef.capabilities.availableVoices[0]?.label ??
    activeDef.name;

  const engineLabel =
    activeModelEntry?.config.status === 'disponible'
      ? activeModelEntry.config.endpointUrl
        ? 'Endpoint Hugging Face connecté'
        : selectedModelId === 'matoub'
          ? 'Moteur ONNX local · Matoub-82M (24 kHz)'
          : 'Moteur ONNX local · OpenVoiceOS Phoonnx (22 kHz)'
      : 'Aperçu acoustique de démonstration';

  return (
    <div className="space-y-5">
      {/* Studio Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#171638] dark:text-white tracking-tight">
            Studio de Synthèse Vocale
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Synthèse vocale kabyle — choisissez votre modèle, ajustez la voix et générez l’audio.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#17143B] px-3.5 py-2 text-xs font-semibold text-[#171638] dark:text-white">
          <Lock className="w-3.5 h-3.5 text-[#5425CE] dark:text-[#8059F5]" />
          <span>Taqbaylit (Kabyle · kab)</span>
        </div>
      </div>

      {selectableModels.length === 0 ? (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-6 space-y-3">
          <h2 className="text-base font-semibold text-amber-900 dark:text-amber-200">
            Aucun modèle TTS disponible pour la génération
          </h2>
          <p className="text-sm text-amber-800 dark:text-amber-300">
            Aucun endpoint de modèle distant n’est connecté et l’aperçu de démonstration est
            désactivé. Configurez un endpoint API ou activez le mode aperçu démonstration dans les
            paramètres.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="px-4 py-2 rounded-lg bg-[#5425CE] text-white text-sm font-medium hover:bg-[#451DB0]"
          >
            Ouvrir les paramètres des modèles
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Workspace: Model Switcher + Editor + Bottom Generate Bar + Output Player */}
          <div className="xl:col-span-7 space-y-5">
            {/* Unified ElevenLabs-style Synthesis Card */}
            <div className="rounded-2xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] shadow-sm overflow-hidden">
              {/* Top Model Selector Bar */}
              <div className="px-5 py-3.5 border-b border-[#EFEFFB] dark:border-[#272258] bg-[#FAF9FE] dark:bg-[#141133] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sélection du modèle TTS">
                  {selectableModels.map((m) => {
                    const isSelected = selectedModelId === m.id;
                    const isLive = m.config.status === 'disponible';
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleModelSwitch(m.id)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#5425CE] text-white shadow-sm'
                            : 'border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#17143B] text-[#171638] dark:text-slate-200 hover:border-[#8059F5]'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isLive ? 'bg-[#35C5A4]' : 'bg-[#FFA34B]'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{m.name}</span>
                        <span
                          className={`text-[10px] font-mono ${
                            isSelected ? 'text-white/80' : 'text-slate-400'
                          }`}
                        >
                          {Math.round(m.capabilities.defaultSampleRate / 1000)}k
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeModelEntry && (
                  <StatusLabel
                    status={activeModelEntry.config.status}
                    demoPreviewAvailable={activeModelEntry.demoPreviewAvailable}
                    compact
                  />
                )}
              </div>

              {/* Text Editor Workspace */}
              <div className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="kabyle-tts-input"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Texte en kabyle (UTF-8)
                  </label>

                  <div className="flex items-center gap-2">
                    <label htmlFor="sample-phrase-select" className="sr-only">
                      Exemples kabyles
                    </label>
                    <select
                      id="sample-phrase-select"
                      value=""
                      onChange={(e) => {
                        const found = KABYLE_SAMPLE_PHRASES.find((p) => p.id === e.target.value);
                        if (found) setText(found.text);
                      }}
                      className="rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] px-2.5 py-1.5 text-xs font-medium text-[#171638] dark:text-slate-200"
                    >
                      <option value="">Exemples kabyles...</option>
                      {KABYLE_SAMPLE_PHRASES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <textarea
                  id="kabyle-tts-input"
                  ref={textareaRef}
                  rows={6}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Aru awal-ik s teqbaylit dagi... (ex: Azul fell-awen, ɛzizen)"
                  className="w-full rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE]/60 dark:bg-[#141133] p-4 text-base text-[#171638] dark:text-white leading-relaxed resize-y focus:outline-2 focus:outline-[#5425CE]"
                />

                {/* Kabyle Unicode Quick Keys + Counters */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div
                    className="flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Caractères spéciaux kabyles"
                  >
                    {KABYLE_SPECIAL_CHARS.slice(0, 10).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => insertSpecialChar(ch)}
                        className="min-w-7 h-7 px-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] hover:bg-[#5425CE] hover:text-white hover:border-[#5425CE] text-xs font-semibold transition-colors"
                      >
                        {ch}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Graphèmes kabyles :{' '}
                      <strong className="font-mono tabular-nums text-[#171638] dark:text-white">
                        {kabyleSpecialCount}
                      </strong>
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        charLimitExceeded
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {text.length} / {settings.maxTextLength}
                    </span>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}
              </div>

              {/* Studio Action Footer (ElevenLabs-style CTA Bar) */}
              <div className="px-5 py-4 border-t border-[#EFEFFB] dark:border-[#272258] bg-[#FAF9FE] dark:bg-[#141133] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-[#171638] dark:text-white truncate">
                    {activeVoiceLabel}
                    {activeDef.capabilities.supportsGender && params.gender
                      ? ` · ${formatGenderLabel(params.gender)}`
                      : ''}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {progressMsg ?? engineLabel}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={triggerGeneration}
                  disabled={isGenerating || charLimitExceeded || !text.trim()}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#5425CE] hover:bg-[#451DB0] disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition-all whitespace-nowrap"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Génération...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Générer l’audio</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Inline Audio Output Player */}
            {latestResult && (
              <div
                ref={resultRef}
                className="rounded-2xl border border-[#35C5A4]/50 dark:border-[#35C5A4]/35 bg-white dark:bg-[#17143B] p-5 space-y-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#171638] dark:text-white flex items-center gap-2">
                      <span>Audio généré — {latestResult.modelName}</span>
                      {latestResult.isDemo && (
                        <span className="text-xs font-medium text-[#B86314] dark:text-[#FFA34B]">
                          · Aperçu démo
                        </span>
                      )}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {latestResult.voiceLabel} · Genre :{' '}
                      {formatGenderLabel(latestResult.requestedGender)} ·{' '}
                      <span className="font-mono tabular-nums">
                        {latestResult.generationTimeMs} ms
                      </span>{' '}
                      ·{' '}
                      <span className="font-mono tabular-nums">
                        {latestResult.sampleRate} Hz
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={triggerGeneration}
                    disabled={isGenerating}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-semibold text-[#171638] dark:text-white transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Régénérer</span>
                  </button>
                </div>

                <WaveformPlayer
                  audioUrl={latestResult.audioUrl}
                  title={`${latestResult.modelName} kabyle`}
                  durationHintSec={latestResult.audioDurationSec}
                  initialVolume={settings.uiPreferences.defaultPlaybackVolume}
                  initialRate={settings.uiPreferences.defaultPlaybackRate}
                />
              </div>
            )}
          </div>

          {/* Right Inspector: ElevenLabs-style Voice & Parameters Panel */}
          <aside
            aria-label="Paramètres de la voix"
            className="xl:col-span-5 rounded-2xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5 shadow-sm xl:sticky xl:top-20 space-y-5"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFEFFB] dark:border-[#272258]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#5425CE] dark:text-[#8059F5]" />
                <h2 className="text-base font-bold text-[#171638] dark:text-white">
                  Paramètres de la voix
                </h2>
              </div>

              <button
                type="button"
                onClick={() => handleModelSwitch(selectedModelId)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#5425CE] dark:text-slate-400 dark:hover:text-[#A58CFF]"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Réinitialiser</span>
              </button>
            </div>

            {compatibleProfiles.length > 0 && (
              <div className="rounded-xl border border-[#EFEFFB] dark:border-[#272258] bg-[#FAF9FE] dark:bg-[#141133] p-3 flex items-center justify-between gap-2">
                <label
                  htmlFor="quick-profile-select"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#171638] dark:text-slate-200 shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#5425CE] dark:text-[#8059F5]" />
                  <span>Préréglage :</span>
                </label>
                <select
                  id="quick-profile-select"
                  defaultValue=""
                  onChange={(e) => applyProfile(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#17143B] px-2.5 py-1.5 text-xs text-[#171638] dark:text-white"
                >
                  <option value="">Choisir un profil enregistré...</option>
                  {compatibleProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <ModelParamsForm
              modelId={selectedModelId}
              params={params}
              onChange={setParams}
              showAdvanced
              collapsibleAdvanced
              compact
            />
          </aside>
        </div>
      )}
    </div>
  );
};
