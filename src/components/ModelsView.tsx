import React, { useState } from 'react';
import { ExternalLink, RefreshCw, Settings2 } from 'lucide-react';
import type { ModelApiEntry } from '../lib/api';
import type { ModelId } from '../shared/models';
import { StatusLabel } from './StatusLabel';

interface ModelsViewProps {
  models: ModelApiEntry[];
  onTestModel: (modelId: ModelId) => Promise<void>;
  onConfigureModel: (modelId: ModelId) => void;
}

export const ModelsView: React.FC<ModelsViewProps> = ({
  models,
  onTestModel,
  onConfigureModel,
}) => {
  const [testingId, setTestingId] = useState<ModelId | null>(null);

  const handleTest = async (id: ModelId) => {
    setTestingId(id);
    try {
      await onTestModel(id);
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#171638] dark:text-white">
          Modèles IA & Adapters TTS Kabyle
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Chaque modèle dispose de son propre adapter indépendant respectant strictement ses capacités
          vocales et techniques réelles.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {models.map((model) => {
          const caps = model.capabilities;
          const supportedBadges = [
            caps.supportsGender ? 'Genre (M/F)' : null,
            caps.supportsVoiceCloning ? 'Clonage Zero-Shot' : null,
            caps.supportsSpeakingStyle ? 'Styles vocaux' : null,
            caps.supportsEmotion ? 'Émotions' : null,
            caps.supportsSpeechSpeed ? 'Vitesse' : null,
            caps.supportsPitch ? 'Pitch' : null,
            caps.supportsStability ? 'Stabilité' : null,
            caps.supportsInferenceSteps ? 'Inference Steps' : null,
            caps.supportsTemperature ? 'Température' : null,
            caps.supportsBatchSize ? 'Batch Size' : null,
            caps.supportsSeed ? 'Seed' : null,
          ].filter(Boolean) as string[];

          return (
            <article
              key={model.id}
              className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-lg font-bold text-[#171638] dark:text-white">
                      {model.name}
                    </h2>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {model.version}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {model.summary}
                  </p>
                </div>

                <StatusLabel
                  status={model.config.status}
                  demoPreviewAvailable={model.demoPreviewAvailable}
                />
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-y border-[#EFEFFB] dark:border-[#272258] py-4">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Architecture</dt>
                  <dd className="font-medium text-[#171638] dark:text-slate-100 mt-0.5">
                    {model.architecture}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Dépôt Hugging Face</dt>
                  <dd className="mt-0.5">
                    <a
                      href={`https://huggingface.co/${model.huggingFaceRepo}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[#5425CE] dark:text-[#8059F5] hover:underline"
                    >
                      <span>{model.huggingFaceRepo}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Chemin local</dt>
                  <dd className="font-mono text-[#171638] dark:text-slate-200 mt-0.5">
                    {model.config.localPath || model.defaultLocalPath}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Endpoint API</dt>
                  <dd className="font-mono text-[#171638] dark:text-slate-200 mt-0.5 truncate">
                    {model.config.endpointUrl ||
                      (model.config.status === 'disponible'
                        ? 'Moteur ONNX intégré (local)'
                        : 'Non configuré')}
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Poids / Taille</dt>
                  <dd className="font-mono text-[#171638] dark:text-slate-200 mt-0.5">
                    {model.sizeLabel} · {caps.supportedSampleRates.join(' / ')} Hz
                  </dd>
                </div>

                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Dernière mise à jour</dt>
                  <dd className="font-mono tabular-nums text-[#171638] dark:text-slate-200 mt-0.5">
                    {model.lastUpdated}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[#171638] dark:text-slate-200">
                  Paramètres réellement pris en charge par l’adapter
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {supportedBadges.join(' · ')}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{caps.genderNote}</p>
              </div>

              {model.config.statusMessage && (
                <p className="text-xs text-slate-500 dark:text-slate-400 bg-[#FAF9FE] dark:bg-[#141133] rounded-lg px-3 py-2 border border-[#EFEFFB] dark:border-[#272258]">
                  {model.config.statusMessage}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleTest(model.id)}
                  disabled={testingId === model.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 text-xs font-medium text-[#171638] dark:text-white transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingId === model.id ? 'animate-spin' : ''}`} />
                  <span>Tester l’adapter</span>
                </button>

                <button
                  type="button"
                  onClick={() => onConfigureModel(model.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] text-white text-xs font-medium transition-colors"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Configurer le modèle</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
