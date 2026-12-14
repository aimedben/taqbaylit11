import React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { DjurdjuraRidgeSvg, YazEmblem } from './AmazighMotifs';

export const AboutView: React.FC = () => {
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-[#2D2763] bg-[#17143B] text-white p-8">
        <DjurdjuraRidgeSvg className="absolute bottom-0 left-0 right-0 w-full h-28 text-[#8059F5] pointer-events-none" />
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#35C5A4]">
            <YazEmblem className="w-4 h-4" />
            <span>À propos de Taqbaylit AI</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-balance">
            Votre langue, votre voix, votre intelligence.
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Taqbaylit AI est une plateforme d’ingénierie vocale dédiée exclusivement à la langue
            kabyle (Taqbaylit). Elle réunit quatre architectures TTS indépendantes — OmniVoice,
            Matoub, MMS et Phonnex — afin de permettre une comparaison rigoureuse, honnête et
            reproductible des synthèses vocales en kabyle.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#5425CE] dark:text-[#8059F5]">
            <Lock className="w-4 h-4" />
            <h2 className="text-base font-semibold text-[#171638] dark:text-white">
              Engagement linguistique & graphèmes kabyles
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            La langue de génération est verrouillée sur le kabyle (ISO 639-3 :{' '}
            <code className="font-mono">kab</code>). Tous les textes sont normalisés en Unicode NFC
            afin de préserver fidèlement les consonnes emphatiques et pharyngales :{' '}
            <span className="font-mono font-semibold text-[#171638] dark:text-white">
              ɛ, ɣ, ḥ, ḍ, ṣ, ṭ, ẓ, ṛ
            </span>
            .
          </p>
        </article>

        <article className="rounded-xl border border-[#E5E2F3] dark:border-[#2C275E] bg-white dark:bg-[#17143B] p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#35C5A4]">
            <ShieldCheck className="w-4 h-4" />
            <h2 className="text-base font-semibold text-[#171638] dark:text-white">
              Transparence des adapters & données
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Aucun paramètre incompatible n’est simulé : la sélection du genre et le clonage vocal ne
            sont exposés que lorsque le modèle les prend réellement en charge. Les métriques de
            démonstration restent strictement séparées des résultats d’endpoints connectés.
          </p>
        </article>
      </div>
    </div>
  );
};
