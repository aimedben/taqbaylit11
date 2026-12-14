import React, { useMemo, useState } from 'react';
import { Download, Play, Search, Sliders, Trash2 } from 'lucide-react';
import { formatGenderLabel } from '../shared/kabyle';
import {
  MODEL_DEFINITIONS,
  MODEL_ORDER,
  type GenerationParams,
  type GenerationRecord,
  type ModelId,
} from '../shared/models';
import { WaveformPlayer } from './WaveformPlayer';

interface HistoryViewProps {
  history: GenerationRecord[];
  onDelete: (id: string) => Promise<void>;
  onReproduce: (record: GenerationRecord) => void;
  onEditParams: (record: GenerationRecord) => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onDelete,
  onReproduce,
  onEditParams,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [modelFilter, setModelFilter] = useState<'all' | ModelId>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'male' | 'female' | 'unspecified'>('all');
  const [expandedAudioId, setExpandedAudioId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (modelFilter !== 'all' && item.modelId !== modelFilter) return false;
      if (genderFilter !== 'all' && item.requestedGender !== genderFilter) return false;
      if (q && !item.text.toLowerCase().includes(q) && !item.modelName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [history, modelFilter, genderFilter, searchQuery]);

  const formatParamsSummary = (params: GenerationParams): string => {
    const parts: string[] = [];
    if (params.speechSpeed !== undefined) parts.push(`vitesse ${params.speechSpeed}x`);
    if (params.pitch !== undefined && params.pitch !== 0) parts.push(`pitch ${params.pitch}st`);
    if (params.speakingStyle) parts.push(params.speakingStyle);
    if (params.emotion) parts.push(params.emotion);
    return parts.join(' · ') || 'Paramètres par défaut';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#171638] dark:text-white">
            Historique des générations
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Consultez, réécoutez, téléchargez ou reproduisez vos synthèses vocales kabyles.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {filtered.length} / {history.length} enregistrement(s)
        </span>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un texte kabyle..."
            aria-label="Rechercher dans l'historique"
            className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] pl-9 pr-3 py-2 text-sm text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
          />
        </div>

        <div>
          <label htmlFor="hist-model-filter" className="sr-only">
            Filtrer par modèle
          </label>
          <select
            id="hist-model-filter"
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value as 'all' | ModelId)}
            className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
          >
            <option value="all">Tous les modèles</option>
            {MODEL_ORDER.map((id) => (
              <option key={id} value={id}>
                {MODEL_DEFINITIONS[id].name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="hist-gender-filter" className="sr-only">
            Filtrer par genre
          </label>
          <select
            id="hist-gender-filter"
            value={genderFilter}
            onChange={(e) =>
              setGenderFilter(e.target.value as 'all' | 'male' | 'female' | 'unspecified')
            }
            className="w-full rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] bg-[#FAF9FE] dark:bg-[#141133] px-3 py-2 text-sm text-[#171638] dark:text-white"
          >
            <option value="all">Tous les genres</option>
            <option value="female">Féminin</option>
            <option value="male">Masculin</option>
            <option value="unspecified">Unique / Non spécifié</option>
          </select>
        </div>
      </div>

      {/* Records */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Aucune génération ne correspond à ces critères.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isOpen = expandedAudioId === item.id;
            return (
              <article
                key={item.id}
                className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#5425CE] dark:text-[#8059F5]">
                        {item.modelName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.voiceLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>Genre : {formatGenderLabel(item.requestedGender)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(item.createdAt).toLocaleString('fr-FR')}
                      </span>
                      {item.isDemo && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#B86314] dark:text-[#FFA34B]">
                            Démo
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-sm font-medium text-[#171638] dark:text-white leading-relaxed">
                      {item.text}
                    </p>

                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Inférence : {item.generationTimeMs} ms · Audio : {item.audioDurationSec} s ·{' '}
                      {item.sampleRate} Hz ({item.audioFormat.toUpperCase()}) ·{' '}
                      {formatParamsSummary(item.params)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedAudioId(isOpen ? null : item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] text-white text-xs font-medium"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{isOpen ? 'Masquer lecteur' : 'Écouter'}</span>
                    </button>

                    <a
                      href={`${item.audioUrl}${item.audioUrl.includes('?') ? '&' : '?'}download=1`}
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-medium text-[#171638] dark:text-white"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Télécharger</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => onReproduce(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-medium text-[#171638] dark:text-white"
                    >
                      <span>Reproduire</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditParams(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-medium text-[#171638] dark:text-white"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Modifier</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      aria-label={`Supprimer l'enregistrement ${item.id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <WaveformPlayer
                    audioUrl={item.audioUrl}
                    title={`${item.modelName} (${item.id})`}
                    durationHintSec={item.audioDurationSec}
                    compact
                  />
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
