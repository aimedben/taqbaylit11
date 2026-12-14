import React, { useState } from 'react';
import { ChevronDown, Dices, Info, Sliders, Upload, User } from 'lucide-react';
import {
  MODEL_DEFINITIONS,
  type AudioFormat,
  type GenerationParams,
  type ModelId,
  type RangeSpec,
  type SpeakerGender,
} from '../shared/models';

interface ModelParamsFormProps {
  modelId: ModelId;
  params: GenerationParams;
  onChange: (next: GenerationParams) => void;
  showAdvanced?: boolean;
  collapsibleAdvanced?: boolean;
  compact?: boolean;
}

const RangeControl: React.FC<{
  id: string;
  label: string;
  hintLeft?: string;
  hintRight?: string;
  value: number;
  spec: RangeSpec;
  onChange: (v: number) => void;
}> = ({ id, label, hintLeft, hintRight, value, spec, onChange }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className="text-xs font-semibold text-[#171638] dark:text-slate-200">
        {label}
      </label>
      <span className="text-xs font-mono tabular-nums font-semibold text-[#5425CE] dark:text-[#A58CFF] bg-[#5425CE]/8 dark:bg-[#5425CE]/20 px-1.5 py-0.5 rounded">
        {value}
        {spec.unit ? ` ${spec.unit}` : ''}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={spec.min}
      max={spec.max}
      step={spec.step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#5425CE] cursor-pointer"
    />
    {(hintLeft || hintRight) && (
      <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500">
        <span>{hintLeft}</span>
        <span>{hintRight}</span>
      </div>
    )}
  </div>
);

export const ModelParamsForm: React.FC<ModelParamsFormProps> = ({
  modelId,
  params,
  onChange,
  showAdvanced = true,
  collapsibleAdvanced = false,
  compact = false,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(!collapsibleAdvanced);
  const def = MODEL_DEFINITIONS[modelId];
  const caps = def.capabilities;

  const update = (patch: Partial<GenerationParams>) => {
    onChange({ ...params, ...patch });
  };

  const handleGenderChange = (gender: SpeakerGender) => {
    const matchingVoice = caps.availableVoices.find((v) => v.gender === gender);
    update({
      gender,
      ...(matchingVoice ? { voiceId: matchingVoice.id } : {}),
    });
  };

  const filteredVoices = caps.availableVoices.filter(
    (v) =>
      !caps.supportsGender ||
      !params.gender ||
      v.gender === params.gender ||
      v.gender === 'unspecified',
  );

  const selectedVoice =
    filteredVoices.find((v) => v.id === params.voiceId) ??
    filteredVoices[0] ??
    caps.availableVoices[0];

  const activeFormat = params.audioFormat ?? caps.defaultFormat;
  const activeSampleRate = params.sampleRate ?? caps.defaultSampleRate;

  return (
    <div className="space-y-5">
      {/* 1. Voix & Genre du locuteur (mise en avant façon ElevenLabs) */}
      <section aria-labelledby={`${modelId}-speaker-heading`} className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3
            id={`${modelId}-speaker-heading`}
            className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
          >
            Locuteur & Voix
          </h3>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">{def.name}</span>
        </div>

        {/* Genre du locuteur */}
        <div>
          <span className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5">
            Genre du locuteur
          </span>
          {caps.supportsGender ? (
            <div
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] p-1 bg-[#F7F6FD] dark:bg-[#141133]"
              role="group"
              aria-label="Choix du genre du locuteur"
            >
              {caps.supportedGenders.map((g) => {
                const active = (params.gender ?? caps.supportedGenders[0]) === g;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => handleGenderChange(g)}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                      active
                        ? 'bg-[#5425CE] text-white shadow-sm'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-white/10'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>{g === 'female' ? 'Féminin' : 'Masculin'}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE] dark:bg-[#141133] px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              <Info className="w-4 h-4 text-[#5425CE] dark:text-[#8059F5] shrink-0 mt-0.5" />
              <span>{caps.genderNote}</span>
            </div>
          )}
        </div>

        {/* Voix disponible */}
        <div>
          <label
            htmlFor={`${modelId}-voice`}
            className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
          >
            Voix
          </label>
          {caps.supportsVoiceSelection ? (
            <select
              id={`${modelId}-voice`}
              value={params.voiceId ?? filteredVoices[0]?.id ?? ''}
              onChange={(e) => update({ voiceId: e.target.value })}
              className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2.5 text-sm font-medium text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
            >
              {filteredVoices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          ) : (
            <div className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-[#FAF9FE] dark:bg-[#141133] px-3 py-2.5 text-xs font-medium text-[#171638] dark:text-slate-200">
              {caps.availableVoices[0]?.label ?? 'Voix unique intégrée'}
            </div>
          )}
          {selectedVoice?.description && (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {selectedVoice.description}
            </p>
          )}
        </div>

        {/* Style & Émotion regroupés proprement */}
        {(caps.supportsSpeakingStyle || caps.supportsEmotion) && (
          <div
            className={`grid gap-3 ${
              caps.supportsSpeakingStyle && caps.supportsEmotion ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {caps.supportsSpeakingStyle && (
              <div>
                <label
                  htmlFor={`${modelId}-style`}
                  className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                >
                  Style vocal
                </label>
                <select
                  id={`${modelId}-style`}
                  value={params.speakingStyle ?? caps.availableStyles[0]}
                  onChange={(e) => update({ speakingStyle: e.target.value })}
                  className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-xs font-medium text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                >
                  {caps.availableStyles.map((s) => (
                    <option key={s} value={s}>
                      {s.charAt(0).toUpperCase() + s.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {caps.supportsEmotion && (
              <div>
                <label
                  htmlFor={`${modelId}-emotion`}
                  className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                >
                  Émotion
                </label>
                <select
                  id={`${modelId}-emotion`}
                  value={params.emotion ?? caps.availableEmotions[0]}
                  onChange={(e) => update({ emotion: e.target.value })}
                  className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-xs font-medium text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                >
                  {caps.availableEmotions.map((emo) => (
                    <option key={emo} value={emo}>
                      {emo.charAt(0).toUpperCase() + emo.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Clonage vocal (Zero-Shot) uniquement si pris en charge */}
        {caps.supportsReferenceAudio && caps.supportsVoiceCloning && (
          <div>
            <span className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5">
              Audio de référence (Clonage Zero-Shot)
            </span>
            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#C9C1EB] dark:border-[#3C3578] bg-[#FAF9FE] dark:bg-[#141133] px-3 py-2">
              <label
                htmlFor={`${modelId}-ref-audio`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#5425CE] hover:bg-[#451DB0] px-2.5 py-1.5 text-xs font-medium text-white cursor-pointer transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Importer audio</span>
              </label>
              <input
                id={`${modelId}-ref-audio`}
                type="file"
                accept="audio/wav,audio/mpeg,audio/ogg"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  update({ referenceAudioName: file ? file.name : undefined });
                }}
                className="sr-only"
              />
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                {params.referenceAudioName
                  ? params.referenceAudioName
                  : 'Optionnel (.wav, .mp3)'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 2. Réglages vocaux essentiels (sliders épurés façon ElevenLabs) */}
      <section
        aria-labelledby={`${modelId}-vocal-heading`}
        className="pt-4 border-t border-[#EFEFFB] dark:border-[#272258] space-y-4"
      >
        <h3
          id={`${modelId}-vocal-heading`}
          className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
        >
          Réglages vocaux
        </h3>

        <div className={`grid gap-4 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
          {caps.supportsSpeechSpeed && caps.speechSpeedRange && (
            <RangeControl
              id={`${modelId}-speed`}
              label="Vitesse de parole"
              hintLeft="Plus lent"
              hintRight="Plus rapide"
              value={params.speechSpeed ?? caps.speechSpeedRange.default}
              spec={caps.speechSpeedRange}
              onChange={(v) => update({ speechSpeed: v })}
            />
          )}

          {caps.supportsPitch && caps.pitchRange && (
            <RangeControl
              id={`${modelId}-pitch`}
              label="Hauteur tonale (Pitch)"
              hintLeft="Plus grave"
              hintRight="Plus aigu"
              value={params.pitch ?? caps.pitchRange.default}
              spec={caps.pitchRange}
              onChange={(v) => update({ pitch: v })}
            />
          )}

          {caps.supportsStability && caps.stabilityRange && (
            <RangeControl
              id={`${modelId}-stability`}
              label={
                modelId === 'mms' ? 'Stabilité rythmique (Duration)' : 'Stabilité'
              }
              hintLeft="Plus variable"
              hintRight="Plus stable"
              value={params.stability ?? caps.stabilityRange.default}
              spec={caps.stabilityRange}
              onChange={(v) => update({ stability: v })}
            />
          )}

          {caps.supportsSimilarity && caps.similarityRange && (
            <RangeControl
              id={`${modelId}-similarity`}
              label="Similarité locuteur"
              hintLeft="Libre"
              hintRight="Fidèle"
              value={params.similarity ?? caps.similarityRange.default}
              spec={caps.similarityRange}
              onChange={(v) => update({ similarity: v })}
            />
          )}

          {caps.supportsExpressiveness && caps.expressivenessRange && (
            <RangeControl
              id={`${modelId}-expressiveness`}
              label={
                modelId === 'mms' ? 'Expressivité (noise_scale)' : 'Expressivité'
              }
              hintLeft="Sobre"
              hintRight="Expressif"
              value={params.expressiveness ?? caps.expressivenessRange.default}
              spec={caps.expressivenessRange}
              onChange={(v) => update({ expressiveness: v })}
            />
          )}

          {caps.supportsVolume && caps.volumeRange && (
            <RangeControl
              id={`${modelId}-volume`}
              label="Volume de sortie"
              value={params.volume ?? caps.volumeRange.default}
              spec={caps.volumeRange}
              onChange={(v) => update({ volume: v })}
            />
          )}

          {caps.supportsSentencePause && caps.sentencePauseRange && (
            <RangeControl
              id={`${modelId}-pause`}
              label="Pause entre phrases"
              value={params.sentencePause ?? caps.sentencePauseRange.default}
              spec={caps.sentencePauseRange}
              onChange={(v) => update({ sentencePause: v })}
            />
          )}
        </div>
      </section>

      {/* 3. Paramètres techniques (repliables façon ElevenLabs pour rester simple) */}
      {showAdvanced && (
        <section
          aria-labelledby={`${modelId}-tech-heading`}
          className="pt-4 border-t border-[#EFEFFB] dark:border-[#272258]"
        >
          {collapsibleAdvanced ? (
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              aria-expanded={advancedOpen}
              className="w-full flex items-center justify-between gap-2 text-left py-1 group"
            >
              <span className="inline-flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-[#5425CE] dark:text-[#8059F5]" />
                <span
                  id={`${modelId}-tech-heading`}
                  className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 group-hover:text-[#5425CE] dark:group-hover:text-[#A58CFF]"
                >
                  Paramètres techniques avancés
                </span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="text-[11px] font-mono text-slate-400">
                  {activeFormat.toUpperCase()} · {activeSampleRate / 1000} kHz
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    advancedOpen ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>
          ) : (
            <h3
              id={`${modelId}-tech-heading`}
              className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3"
            >
              Paramètres techniques
            </h3>
          )}

          {advancedOpen && (
            <div
              className={`grid gap-4 pt-3 ${
                compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
              }`}
            >
              {caps.supportsSpeakerId && (
                <div>
                  <label
                    htmlFor={`${modelId}-speaker-id`}
                    className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                  >
                    Speaker ID
                  </label>
                  <input
                    id={`${modelId}-speaker-id`}
                    type="text"
                    value={params.speakerId ?? ''}
                    onChange={(e) => update({ speakerId: e.target.value })}
                    placeholder="ex: omni-kab-01"
                    className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-xs font-mono text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor={`${modelId}-sample-rate`}
                    className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                  >
                    Sample Rate
                  </label>
                  <select
                    id={`${modelId}-sample-rate`}
                    value={activeSampleRate}
                    onChange={(e) => update({ sampleRate: Number(e.target.value) })}
                    className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-2.5 py-2 text-xs font-mono tabular-nums text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                  >
                    {caps.supportedSampleRates.map((sr) => (
                      <option key={sr} value={sr}>
                        {sr} Hz
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor={`${modelId}-format`}
                    className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                  >
                    Format audio
                  </label>
                  <select
                    id={`${modelId}-format`}
                    value={activeFormat}
                    onChange={(e) => update({ audioFormat: e.target.value as AudioFormat })}
                    className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-2.5 py-2 text-xs font-mono uppercase text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                  >
                    {caps.supportedFormats.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {caps.supportsBitrate && activeFormat !== 'wav' && (
                <div>
                  <label
                    htmlFor={`${modelId}-bitrate`}
                    className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                  >
                    Bitrate
                  </label>
                  <select
                    id={`${modelId}-bitrate`}
                    value={params.bitrate ?? caps.supportedBitrates[0]}
                    onChange={(e) => update({ bitrate: Number(e.target.value) })}
                    className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-xs font-mono text-[#171638] dark:text-white"
                  >
                    {caps.supportedBitrates.map((br) => (
                      <option key={br} value={br}>
                        {br} kbps
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {caps.supportsInferenceSteps && caps.inferenceStepsRange && (
                <RangeControl
                  id={`${modelId}-steps`}
                  label="Étapes d'inférence (Steps)"
                  value={params.inferenceSteps ?? caps.inferenceStepsRange.default}
                  spec={caps.inferenceStepsRange}
                  onChange={(v) => update({ inferenceSteps: v })}
                />
              )}

              {caps.supportsTemperature && caps.temperatureRange && (
                <RangeControl
                  id={`${modelId}-temperature`}
                  label="Température"
                  value={params.temperature ?? caps.temperatureRange.default}
                  spec={caps.temperatureRange}
                  onChange={(v) => update({ temperature: v })}
                />
              )}

              {caps.supportsChunkSize && caps.chunkSizeRange && (
                <RangeControl
                  id={`${modelId}-chunk`}
                  label="Découpage texte (Chunk)"
                  value={params.chunkSize ?? caps.chunkSizeRange.default}
                  spec={caps.chunkSizeRange}
                  onChange={(v) => update({ chunkSize: v })}
                />
              )}

              {caps.supportsBatchSize && caps.batchSizeRange && (
                <RangeControl
                  id={`${modelId}-batch`}
                  label="Batch Size"
                  value={params.batchSize ?? caps.batchSizeRange.default}
                  spec={caps.batchSizeRange}
                  onChange={(v) => update({ batchSize: v })}
                />
              )}

              {caps.supportsSeed && (
                <div>
                  <label
                    htmlFor={`${modelId}-seed`}
                    className="block text-xs font-semibold text-[#171638] dark:text-slate-200 mb-1.5"
                  >
                    Seed (reproductibilité)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id={`${modelId}-seed`}
                      type="number"
                      min={0}
                      value={params.seed ?? ''}
                      onChange={(e) =>
                        update({
                          seed: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                        })
                      }
                      placeholder="Aléatoire"
                      className="w-full rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] bg-white dark:bg-[#141133] px-3 py-2 text-xs font-mono tabular-nums text-[#171638] dark:text-white focus:outline-2 focus:outline-[#5425CE]"
                    />
                    <button
                      type="button"
                      onClick={() => update({ seed: Math.floor(Math.random() * 99999) + 1 })}
                      aria-label="Générer une graine aléatoire"
                      className="p-2 rounded-xl border border-[#DCD7F0] dark:border-[#342F6E] hover:bg-[#F7F6FD] dark:hover:bg-white/10 transition-colors"
                    >
                      <Dices className="w-4 h-4 text-[#5425CE] dark:text-[#8059F5]" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
