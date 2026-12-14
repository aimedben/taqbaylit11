import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  GitCompare,
  ListOrdered,
  Loader2,
  Play,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import type { CompareApiResponse, ModelApiEntry } from '../lib/api';
import {
  KABYLE_SAMPLE_PHRASES,
  KABYLE_SPECIAL_CHARS,
  formatGenderLabel,
  isModelSelectableForGeneration,
  sanitizeParamsForModel,
} from '../shared/kabyle';
import {
  MODEL_DEFINITIONS,
  MODEL_ORDER,
  type AudioFormat,
  type GenerationParams,
  type ModelId,
  type PlatformSettings,
} from '../shared/models';
import { ModelParamsForm } from './ModelParamsForm';
import { StatusLabel } from './StatusLabel';
import { WaveformPlayer } from './WaveformPlayer';

interface CompareViewProps {
  models: ModelApiEntry[];
  settings: PlatformSettings;
  onCompare: (payload: {
    text: string;
    modelIds: ModelId[];
    commonParams: GenerationParams;
    perModelParams: Partial<Record<ModelId, GenerationParams>>;
  }) => Promise<CompareApiResponse>;
}

export const CompareView: React.FC<CompareViewProps> = ({
  models,
  settings,
  onCompare,
}) => {
  const [text, setText] = useState(KABYLE_SAMPLE_PHRASES[1].text);
  const [selectedModels, setSelectedModels] = useState<ModelId[]>(() =>
    MODEL_ORDER.filter((id) => {
      const m = models.find((x) => x.id === id);
      return m ? isModelSelectableForGeneration(m.config, settings.demoPreviewEnabled) : true;
    }),
  );

  // Harmonized common parameters across models where supported
  const [commonParams, setCommonParams] = useState<GenerationParams>({
    speechSpeed: 1.0,
    volume: 1.0,
    sentencePause: 0.35,
    audioFormat: settings.defaultFormat,
  });

  // Individual overrides
  const [perModelParams, setPerModelParams] = useState<Partial<Record<ModelId, GenerationParams>>>({});
  const [expandedOverride, setExpandedOverride] = useState<ModelId | null>(null);

  const [isComparing, setIsComparing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [comparison, setComparison] = useState<CompareApiResponse | null>(null);

  // Audio comparison controls
  const [masterVolume, setMasterVolume] = useState(settings.uiPreferences.defaultPlaybackVolume);
  const [syncSeekRatio, setSyncSeekRatio] = useState<number | null>(null);
  const [playTriggers, setPlayTriggers] = useState<Record<string, number>>({});
  const [sequenceQueue, setSequenceQueue] = useState<ModelId[]>([]);
  const [activeSequenceModel, setActiveSequenceModel] = useState<ModelId | null>(null);
  const [pinnedCompareIds, setPinnedCompareIds] = useState<ModelId[]>([]);
  const [manualRatings, setManualRatings] = useState<Partial<Record<ModelId, string>>>({});

  const toggleModel = (id: ModelId) => {
    setSelectedModels((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id],
    );
  };

  const handleRunCompare = async () => {
    setErrorMsg(null);
    setSequenceQueue([]);
    setActiveSequenceModel(null);
    setIsComparing(true);
    try {
      const sanitizedOverrides: Partial<Record<ModelId, GenerationParams>> = {};
      for (const id of selectedModels) {
        if (perModelParams[id]) {
          sanitizedOverrides[id] = sanitizeParamsForModel(id, perModelParams[id]);
        }
      }
      const res = await onCompare({
        text,
        modelIds: selectedModels,
        commonParams,
        perModelParams: sanitizedOverrides,
      });
      setComparison(res);
      setManualRatings({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la comparaison.');
    } finally {
      setIsComparing(false);
    }
  };

  const startSequentialPlayback = () => {
    if (!comparison) return;
    const playable = comparison.results
      .filter((r) => r.status === 'disponible' && r.record)
      .map((r) => r.modelId);
    if (playable.length === 0) return;

    const [first, ...rest] = playable;
    setSequenceQueue(rest);
    setActiveSequenceModel(first);
    setPlayTriggers((prev) => ({ ...prev, [first]: (prev[first] ?? 0) + 1 }));
  };

  const handleItemEnded = (modelId: ModelId) => {
    if (activeSequenceModel !== modelId) return;
    if (sequenceQueue.length === 0) {
      setActiveSequenceModel(null);
      return;
    }
    const [next, ...rest] = sequenceQueue;
    setSequenceQueue(rest);
    setActiveSequenceModel(next);
    setPlayTriggers((prev) => ({ ...prev, [next]: (prev[next] ?? 0) + 1 }));
  };

  const triggerSinglePlay = (modelId: ModelId) => {
    setSequenceQueue([]);
    setActiveSequenceModel(null);
    setPlayTriggers((prev) => ({ ...prev, [modelId]: (prev[modelId] ?? 0) + 1 }));
  };

  const togglePinCompare = (modelId: ModelId) => {
    setPinnedCompareIds((prev) =>
      prev.includes(modelId) ? prev.filter((x) => x !== modelId) : [...prev, modelId],
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#171638] dark:text-white">
          Comparaison des modèles TTS
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Générez exactement le même texte kabyle avec OmniVoice, Matoub, MMS et Phonnex et comparez
          leurs temps d’inférence, durées et rendus audio.
        </p>
      </div>

      {/* Input & Harmonized Configuration */}
      <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5 space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="compare-kabyle-text"
              className="text-sm font-semibold text-[#171638] dark:text-white"
            >
              Texte kabyle unique (envoyé à l’identique aux modèles sélectionnés)
            </label>
            <div className="flex flex-wrap items-center gap-1">
              {KABYLE_SPECIAL_CHARS.slice(0, 8).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setText((prev) => prev + ch)}
                  className="w-7 h-7 rounded-md border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] hover:bg-[#5425CE] hover:text-white text-xs font-medium"
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <textarea
            id="compare-kabyle-text"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] p-3.5 text-sm text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
          />
        </div>

        {/* Select Models */}
        <div>
          <span className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-2">
            Modèles à comparer
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {models.map((m) => {
              const checked = selectedModels.includes(m.id);
              const selectable = isModelSelectableForGeneration(
                m.config,
                settings.demoPreviewEnabled,
              );
              const effectiveParams =
                perModelParams[m.id] ?? settings.modelConfigs[m.id].defaultParams;
              const currentGender =
                effectiveParams.gender ?? m.capabilities.supportedGenders[0] ?? 'unspecified';
              return (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${
                    checked
                      ? 'border-[#5425CE] bg-[#5425CE]/5 dark:bg-[#5425CE]/20'
                      : 'border-[#E5E2F3] dark:border-[#2C275E]'
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!selectable}
                      onChange={() => toggleModel(m.id)}
                      className="mt-0.5 accent-[#5425CE]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-semibold text-[#171638] dark:text-white">
                          {m.name}
                        </span>
                      </div>
                      <div className="mt-0.5">
                        <StatusLabel
                          status={m.config.status}
                          demoPreviewAvailable={m.demoPreviewAvailable}
                          compact
                        />
                      </div>
                    </div>
                  </label>

                  {/* Quick inline gender selector when supported (ElevenLabs-style simplicity) */}
                  {m.capabilities.supportsGender ? (
                    <div
                      className="grid grid-cols-2 gap-1 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] p-0.5 bg-white dark:bg-[#141133]"
                      role="group"
                      aria-label={`Genre pour ${m.name}`}
                    >
                      {m.capabilities.supportedGenders.map((g) => {
                        const active = currentGender === g;
                        return (
                          <button
                            key={g}
                            type="button"
                            onClick={() => {
                              const matchingVoice = m.capabilities.availableVoices.find(
                                (v) => v.gender === g,
                              );
                              setPerModelParams((prev) => ({
                                ...prev,
                                [m.id]: {
                                  ...effectiveParams,
                                  gender: g,
                                  ...(matchingVoice ? { voiceId: matchingVoice.id } : {}),
                                },
                              }));
                            }}
                            className={`py-1 rounded-md text-[11px] font-semibold transition-colors ${
                              active
                                ? 'bg-[#5425CE] text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-[#F7F6FD] dark:hover:bg-white/10'
                            }`}
                          >
                            {g === 'female' ? 'Féminin' : 'Masculin'}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[#EFEFFB] dark:border-[#272258] bg-[#FAF9FE] dark:bg-[#141133] px-2.5 py-1 text-[11px] text-slate-500 dark:text-slate-400 text-center">
                      {m.id === 'matoub' ? 'Voix masculine unique' : 'Mono-locuteur fixe'}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedOverride((prev) => (prev === m.id ? null : m.id))
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#5425CE] dark:hover:text-[#8059F5]"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>
                      {expandedOverride === m.id ? 'Masquer réglages' : 'Plus de réglages'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Individual model parameter override drawer */}
        {expandedOverride && (
          <div className="rounded-xl border border-[#8059F5]/40 bg-[#FAF9FE] dark:bg-[#141133] p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-[#171638] dark:text-white">
                Paramètres spécifiques — {MODEL_DEFINITIONS[expandedOverride].name}
              </h2>
              <button
                type="button"
                onClick={() => setExpandedOverride(null)}
                className="text-xs font-medium text-[#5425CE] dark:text-[#8059F5]"
              >
                Fermer
              </button>
            </div>
            <ModelParamsForm
              modelId={expandedOverride}
              params={
                perModelParams[expandedOverride] ??
                settings.modelConfigs[expandedOverride].defaultParams
              }
              onChange={(next) =>
                setPerModelParams((prev) => ({ ...prev, [expandedOverride]: next }))
              }
              showAdvanced
              collapsibleAdvanced
            />
          </div>
        )}

        {/* Common Harmonized Params */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-[#EFEFFB] dark:border-[#272258]">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="cmp-speed" className="font-medium text-[#171638] dark:text-slate-200">
                Vitesse commune
              </label>
              <span className="font-mono tabular-nums text-[#5425CE] dark:text-[#8059F5]">
                {commonParams.speechSpeed} x
              </span>
            </div>
            <input
              id="cmp-speed"
              type="range"
              min={0.6}
              max={1.6}
              step={0.05}
              value={commonParams.speechSpeed ?? 1.0}
              onChange={(e) =>
                setCommonParams((p) => ({ ...p, speechSpeed: Number(e.target.value) }))
              }
              className="w-full accent-[#5425CE]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="cmp-pause" className="font-medium text-[#171638] dark:text-slate-200">
                Pause phrases
              </label>
              <span className="font-mono tabular-nums text-[#5425CE] dark:text-[#8059F5]">
                {commonParams.sentencePause} s
              </span>
            </div>
            <input
              id="cmp-pause"
              type="range"
              min={0}
              max={1.2}
              step={0.05}
              value={commonParams.sentencePause ?? 0.35}
              onChange={(e) =>
                setCommonParams((p) => ({ ...p, sentencePause: Number(e.target.value) }))
              }
              className="w-full accent-[#5425CE]"
            />
          </div>

          <div>
            <label
              htmlFor="cmp-format"
              className="block text-xs font-medium text-[#171638] dark:text-slate-200 mb-1"
            >
              Format audio harmonisé
            </label>
            <select
              id="cmp-format"
              value={commonParams.audioFormat ?? 'wav'}
              onChange={(e) =>
                setCommonParams((p) => ({ ...p, audioFormat: e.target.value as AudioFormat }))
              }
              className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] px-2.5 py-1.5 text-xs font-mono uppercase text-[#171638] dark:text-white"
            >
              <option value="wav">WAV</option>
              <option value="mp3">MP3 (selon modèle)</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={handleRunCompare}
              disabled={isComparing || selectedModels.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#5425CE] hover:bg-[#451DB0] disabled:opacity-50 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {isComparing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Génération comparative...</span>
                </>
              ) : (
                <>
                  <GitCompare className="w-4 h-4" />
                  <span>Lancer la comparaison</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Comparison Results & Playback Toolbar */}
      {comparison && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={startSequentialPlayback}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#35C5A4] hover:bg-[#2BAE90] text-[#17143B] text-xs font-bold transition-colors whitespace-nowrap"
              >
                <ListOrdered className="w-4 h-4" />
                <span>
                  {activeSequenceModel
                    ? `Lecture en cours : ${MODEL_DEFINITIONS[activeSequenceModel].name}`
                    : 'Écouter les audios à la suite'}
                </span>
              </button>

              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <label htmlFor="sync-seek" className="whitespace-nowrap">
                  Point de départ commun :
                </label>
                <input
                  id="sync-seek"
                  type="range"
                  min={0}
                  max={0.9}
                  step={0.05}
                  value={syncSeekRatio ?? 0}
                  onChange={(e) => setSyncSeekRatio(Number(e.target.value))}
                  className="w-24 accent-[#5425CE]"
                />
                <span className="font-mono tabular-nums w-9">
                  {Math.round((syncSeekRatio ?? 0) * 100)}%
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <Volume2 className="w-4 h-4" />
              <label htmlFor="master-volume">Volume global</label>
              <input
                id="master-volume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={masterVolume}
                onChange={(e) => setMasterVolume(Number(e.target.value))}
                className="w-24 accent-[#5425CE]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {comparison.results.map((item) => {
              const isPinned = pinnedCompareIds.includes(item.modelId);
              const isActiveSeq = activeSequenceModel === item.modelId;
              return (
                <article
                  key={item.modelId}
                  className={`rounded-xl border p-5 space-y-4 bg-white dark:bg-[#17143B] transition-colors ${
                    isActiveSeq || isPinned
                      ? 'border-[#35C5A4]'
                      : 'border-[#E5E2F3] dark:border-[#2C275E]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-[#171638] dark:text-white flex items-center gap-2">
                        <span>{item.modelName}</span>
                        {item.record?.isDemo && (
                          <span className="text-xs font-medium text-[#B86314] dark:text-[#FFA34B]">
                            · Aperçu démo
                          </span>
                        )}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                        {item.modelVersion}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {item.status === 'disponible' && item.record ? (
                        <>
                          <button
                            type="button"
                            onClick={() => triggerSinglePlay(item.modelId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] text-white text-xs font-medium"
                          >
                            <Play className="w-3 h-3" />
                            <span>Écouter</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => togglePinCompare(item.modelId)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                              isPinned
                                ? 'border-[#35C5A4] bg-[#35C5A4]/15 text-[#188C71] dark:text-[#35C5A4]'
                                : 'border-[#DCD7F0] dark:border-[#342F6E] text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>Comparer</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-xs font-medium text-red-600 dark:text-red-400">
                          Indisponible
                        </span>
                      )}
                    </div>
                  </div>

                  {item.record ? (
                    <>
                      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-y border-[#EFEFFB] dark:border-[#272258] py-3">
                        <div>
                          <dt className="text-slate-500 dark:text-slate-400">Génération</dt>
                          <dd className="font-mono tabular-nums font-semibold text-[#171638] dark:text-white">
                            {item.record.generationTimeMs} ms
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500 dark:text-slate-400">Durée audio</dt>
                          <dd className="font-mono tabular-nums font-semibold text-[#171638] dark:text-white">
                            {item.record.audioDurationSec} s
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500 dark:text-slate-400">Sample Rate</dt>
                          <dd className="font-mono tabular-nums text-[#171638] dark:text-white">
                            {item.record.sampleRate} Hz
                          </dd>
                        </div>
                        <div>
                          <dt className="text-slate-500 dark:text-slate-400">Genre</dt>
                          <dd className="text-[#171638] dark:text-white truncate">
                            {formatGenderLabel(item.record.requestedGender)}
                          </dd>
                        </div>
                      </dl>

                      <WaveformPlayer
                        audioUrl={item.record.audioUrl}
                        title={item.modelName}
                        durationHintSec={item.record.audioDurationSec}
                        initialVolume={masterVolume}
                        externalSeekRatio={syncSeekRatio}
                        externalPlayTrigger={playTriggers[item.modelId] ?? 0}
                        onEnded={() => handleItemEnded(item.modelId)}
                        compact
                      />
                    </>
                  ) : (
                    <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                      {item.error || 'Ce modèle n’a pas pu générer d’audio.'}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Structured Comparative Matrix Table */}
      <section className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E2F3] dark:border-[#2C275E] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#171638] dark:text-white">
            Tableau comparatif des modèles
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Aucune note de qualité automatique inventée — évaluation humaine ou métriques objectives à venir
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE] dark:bg-[#141133]">
                <th className="py-3 px-4 font-semibold text-[#171638] dark:text-white">Critère</th>
                {MODEL_ORDER.map((id) => (
                  <th key={id} className="py-3 px-4 font-semibold text-[#171638] dark:text-white">
                    {MODEL_DEFINITIONS[id].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFFB] dark:divide-[#272258]">
              <tr>
                <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-300">
                  Disponibilité
                </td>
                {MODEL_ORDER.map((id) => {
                  const m = models.find((x) => x.id === id);
                  return (
                    <td key={id} className="py-3 px-4">
                      {m ? (
                        <StatusLabel
                          status={m.config.status}
                          demoPreviewAvailable={m.demoPreviewAvailable}
                          compact
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-300">
                  Temps de génération
                </td>
                {MODEL_ORDER.map((id) => {
                  const res = comparison?.results.find((r) => r.modelId === id);
                  return (
                    <td key={id} className="py-3 px-4 font-mono tabular-nums text-[#171638] dark:text-white">
                      {res?.record ? `${res.record.generationTimeMs} ms` : 'Non mesuré'}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-300">
                  Durée audio
                </td>
                {MODEL_ORDER.map((id) => {
                  const res = comparison?.results.find((r) => r.modelId === id);
                  return (
                    <td key={id} className="py-3 px-4 font-mono tabular-nums text-[#171638] dark:text-white">
                      {res?.record ? `${res.record.audioDurationSec} s` : 'Non mesurée'}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-300">
                  Genre sélectionnable
                </td>
                {MODEL_ORDER.map((id) => {
                  const caps = MODEL_DEFINITIONS[id].capabilities;
                  return (
                    <td key={id} className="py-3 px-4 text-[#171638] dark:text-slate-200">
                      {caps.supportsGender ? 'Oui (Masculin / Féminin)' : 'Non (Mono-locuteur)'}
                    </td>
                  );
                })}
              </tr>

              <tr>
                <td className="py-3 px-4 font-medium text-slate-600 dark:text-slate-300">
                  Qualité audio (MOS humain)
                </td>
                {MODEL_ORDER.map((id) => (
                  <td key={id} className="py-3 px-4">
                    {comparison?.results.some((r) => r.modelId === id && r.record) ? (
                      <select
                        aria-label={`Évaluation humaine pour ${MODEL_DEFINITIONS[id].name}`}
                        value={manualRatings[id] ?? ''}
                        onChange={(e) =>
                          setManualRatings((prev) => ({ ...prev, [id]: e.target.value }))
                        }
                        className="rounded-md border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] px-2 py-1 text-xs text-[#171638] dark:text-white"
                      >
                        <option value="">À évaluer manuellement</option>
                        <option value="5">5 / 5 · Naturel</option>
                        <option value="4">4 / 5 · Clair</option>
                        <option value="3">3 / 5 · Correct</option>
                        <option value="2">2 / 5 · Perfectible</option>
                        <option value="1">1 / 5 · Insuffisant</option>
                      </select>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">
                        En attente d’écoute / protocole MOS
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
