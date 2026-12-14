import crypto from 'node:crypto';
import {
  MODEL_DEFINITIONS,
  type ComparisonItemResult,
  type GenerationParams,
  type ModelId,
} from '../../src/shared/models.ts';
import { normalizeKabyleText } from '../../src/shared/kabyle.ts';
import { generateKabyleSpeech } from './ttsService.ts';

export interface CompareInput {
  text: string;
  language?: string;
  modelIds: ModelId[];
  commonParams?: GenerationParams;
  perModelParams?: Partial<Record<ModelId, GenerationParams>>;
}

export interface CompareResponse {
  comparisonGroupId: string;
  text: string;
  language: 'kab';
  results: ComparisonItemResult[];
  createdAt: string;
}

export async function compareKabyleModels(input: CompareInput): Promise<CompareResponse> {
  if (input.language && input.language !== 'kab') {
    throw new Error('Langue non autorisée : la comparaison TTS est fixée au kabyle (kab).');
  }

  const normalizedText = normalizeKabyleText(input.text);
  if (!normalizedText) {
    throw new Error('Veuillez saisir un texte kabyle unique pour lancer la comparaison.');
  }

  const uniqueModels = Array.from(new Set(input.modelIds)).filter((id): id is ModelId =>
    Boolean(MODEL_DEFINITIONS[id]),
  );
  if (uniqueModels.length === 0) {
    throw new Error('Sélectionnez au moins un modèle TTS pour la comparaison.');
  }

  const comparisonGroupId = `cmp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  const settled = await Promise.all(
    uniqueModels.map(async (modelId): Promise<ComparisonItemResult> => {
      const def = MODEL_DEFINITIONS[modelId];
      try {
        const mergedParams: GenerationParams = {
          ...(input.commonParams ?? {}),
          ...(input.perModelParams?.[modelId] ?? {}),
        };
        const record = await generateKabyleSpeech({
          text: normalizedText,
          language: 'kab',
          modelId,
          params: mergedParams,
          comparisonGroupId,
        });
        return {
          modelId,
          modelName: def.name,
          modelVersion: def.version,
          status: 'disponible',
          record,
        };
      } catch (err) {
        return {
          modelId,
          modelName: def.name,
          modelVersion: def.version,
          status: 'erreur',
          error: err instanceof Error ? err.message : 'Erreur de génération.',
        };
      }
    }),
  );

  return {
    comparisonGroupId,
    text: normalizedText,
    language: 'kab',
    results: settled,
    createdAt: new Date().toISOString(),
  };
}
