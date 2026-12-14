import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Layers,
  Mic,
  RefreshCw,
  Settings2,
  Volume2,
} from 'lucide-react';
import type { ModelApiEntry } from '../lib/api';
import { computeDashboardStats } from '../shared/kabyle';
import type { GenerationRecord, ModelId } from '../shared/models';
import { DjurdjuraRidgeSvg, YazEmblem } from './AmazighMotifs';
import { StatusLabel } from './StatusLabel';

export type NavSection =
  | 'dashboard'
  | 'generator'
  | 'compare'
  | 'models'
  | 'history'
  | 'settings'
  | 'about';

interface DashboardViewProps {
  models: ModelApiEntry[];
  history: GenerationRecord[];
  onNavigate: (section: NavSection, modelFocus?: ModelId) => void;
  onTestModel: (modelId: ModelId) => Promise<void>;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  models,
  history,
  onNavigate,
  onTestModel,
}) => {
  const [testingId, setTestingId] = useState<ModelId | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const stats = computeDashboardStats(history);
  const recentActivity = history.slice(0, 5);

  const handleTest = async (id: ModelId) => {
    setTestingId(id);
    try {
      await onTestModel(id);
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#2D2763] bg-[#17143B] text-white">
        {!heroImgFailed && (
          <img
            src="/src/assets/images/kabylie_mountains_hero_1797024678172.jpg"
            alt="Montagnes du Djurdjura en Kabylie au crépuscule"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#17143B]/95 via-[#17143B]/80 to-[#5425CE]/55"
          aria-hidden="true"
        />
        <DjurdjuraRidgeSvg className="absolute bottom-0 left-0 right-0 w-full h-20 text-[#8059F5] pointer-events-none" />

        <div className="relative z-10 px-6 py-8 md:px-8 md:py-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#35C5A4]">
              <YazEmblem className="w-4 h-4" />
              <span>Taqbaylit AI</span>
              <span aria-hidden="true">·</span>
              <span>Synthèse vocale exclusivement kabyle (ISO kab)</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-balance">
              Votre langue, votre voix, votre intelligence.
            </h1>
            <p className="text-sm text-slate-200 max-w-xl leading-relaxed">
              Orchestrez, configurez et comparez OmniVoice, Matoub, MMS et Phonnex sur des textes
              kabyles authentiques en préservant chaque graphème (ɛ, ɣ, ḥ, ḍ, ṣ, ṭ, ẓ, ṛ).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#5425CE] hover:bg-[#6A3CE6] text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              <span>Ouvrir le générateur</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <span>Comparer les 4 modèles</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* KPI Metrics */}
      <section aria-labelledby="stats-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 id="stats-heading" className="text-lg font-semibold text-[#171638] dark:text-white">
            Statistiques de la plateforme
          </h2>
          {stats.demoGenerations > 0 && (
            <span className="text-xs text-[#B86314] dark:text-[#FFA34B] font-medium">
              Inclut {stats.demoGenerations} génération(s) de démonstration clairement identifiée(s)
              {stats.liveGenerations > 0 ? ` · ${stats.liveGenerations} réelle(s)` : ''}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Total des générations</span>
              <Activity className="w-4 h-4 text-[#5425CE] dark:text-[#8059F5]" />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#171638] dark:text-white">
              {stats.totalGenerations}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {stats.liveGenerations} réelles · {stats.demoGenerations} démo
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Modèle le plus utilisé</span>
              <Layers className="w-4 h-4 text-[#35C5A4]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#171638] dark:text-white">
              {stats.mostUsedModel
                ? models.find((m) => m.id === stats.mostUsedModel)?.name ?? stats.mostUsedModel
                : 'Aucune donnée'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {stats.mostUsedModel
                ? `${stats.byModel[stats.mostUsedModel].count} génération(s)`
                : 'Lancez une génération'}
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Durée audio cumulée</span>
              <Volume2 className="w-4 h-4 text-[#FFA34B]" />
            </div>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#171638] dark:text-white">
              {stats.totalAudioDurationSec.toFixed(1)} s
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Audio kabyle synthétisé
            </p>
          </div>

          <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>Langue TTS active</span>
              <Clock className="w-4 h-4 text-[#5425CE] dark:text-[#8059F5]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#171638] dark:text-white">Taqbaylit</p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Fixée exclusivement (ISO kab)
            </p>
          </div>
        </div>
      </section>

      {/* 4 Model Status Cards */}
      <section aria-labelledby="models-status-heading">
        <div className="flex items-center justify-between mb-4">
          <h2
            id="models-status-heading"
            className="text-lg font-semibold text-[#171638] dark:text-white"
          >
            État des quatre modèles TTS
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('models')}
            className="text-xs font-medium text-[#5425CE] dark:text-[#8059F5] hover:underline"
          >
            Voir les fiches techniques
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {models.map((model) => {
            const mStats = stats.byModel[model.id];
            const isTesting = testingId === model.id;
            return (
              <article
                key={model.id}
                className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-bold text-[#171638] dark:text-white">
                        {model.name}
                      </h3>
                      <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                        {model.version}
                      </span>
                    </div>
                    <StatusLabel
                      status={model.config.status}
                      demoPreviewAvailable={model.demoPreviewAvailable}
                      compact
                    />
                  </div>

                  <dl className="mt-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Disponibilité</dt>
                      <dd className="font-medium text-[#171638] dark:text-slate-200">
                        {model.config.enabled
                          ? model.config.status === 'disponible'
                            ? model.config.endpointUrl
                              ? 'Endpoint actif'
                              : 'ONNX local actif'
                            : model.demoPreviewAvailable
                              ? 'Aperçu démo'
                              : 'En attente'
                          : 'Désactivé'}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Temps moyen</dt>
                      <dd className="font-mono tabular-nums text-[#171638] dark:text-slate-200">
                        {mStats.avgGenTimeMs !== null ? `${mStats.avgGenTimeMs} ms` : 'Non mesuré'}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Générations</dt>
                      <dd className="font-mono tabular-nums text-[#171638] dark:text-slate-200">
                        {mStats.count}
                      </dd>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Genre locuteur</dt>
                      <dd className="text-[#171638] dark:text-slate-200">
                        {model.capabilities.supportsGender ? 'M / F' : 'Fixe'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-3 border-t border-[#E5E2F3] dark:border-[#2C275E] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleTest(model.id)}
                    disabled={isTesting}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-medium text-[#171638] dark:text-white transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                    <span>{isTesting ? 'Test...' : 'Tester le modèle'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('settings', model.id)}
                    aria-label={`Configurer ${model.name}`}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Configurer</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Distribution & Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5">
          <h2 className="text-base font-semibold text-[#171638] dark:text-white mb-4">
            Générations par modèle
          </h2>
          <div className="space-y-3.5">
            {models.map((m) => {
              const count = stats.byModel[m.id].count;
              const pct =
                stats.totalGenerations > 0
                  ? Math.round((count / stats.totalGenerations) * 100)
                  : 0;
              return (
                <div key={m.id}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-[#171638] dark:text-slate-200">{m.name}</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#EFEFFB] dark:bg-[#231F52] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#5425CE] dark:bg-[#8059F5] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-[#171638] dark:text-white">
              Dernières activités
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-[#5425CE] dark:text-[#8059F5] hover:underline"
            >
              Tout voir
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              Aucune activité récente enregistrée.
            </p>
          ) : (
            <ul className="divide-y divide-[#EFEFFB] dark:divide-[#272258]">
              {recentActivity.map((item) => (
                <li key={item.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#171638] dark:text-white truncate">
                      {item.text}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-[#5425CE] dark:text-[#8059F5]">
                        {item.modelName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.audioDurationSec} s</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.isDemo ? 'Démo' : 'Endpoint réel'}</span>
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                    {new Date(item.createdAt).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};
