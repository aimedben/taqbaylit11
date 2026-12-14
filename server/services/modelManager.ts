import type { ModelId } from '../../src/shared/models.ts';
import type { ModelAdapter } from '../adapters/base.ts';
import { MatoubAdapter } from '../adapters/matoubAdapter.ts';
import { MmsAdapter } from '../adapters/mmsAdapter.ts';
import { OmniVoiceAdapter } from '../adapters/omnivoiceAdapter.ts';
import { PhonnexAdapter } from '../adapters/phonnexAdapter.ts';

const adapters: Record<ModelId, ModelAdapter> = {
  omnivoice: new OmniVoiceAdapter(),
  matoub: new MatoubAdapter(),
  mms: new MmsAdapter(),
  phonnex: new PhonnexAdapter(),
};

export function getAdapter(modelId: ModelId): ModelAdapter {
  const adapter = adapters[modelId];
  if (!adapter) {
    throw new Error(`Modèle inconnu : ${modelId}`);
  }
  return adapter;
}

export function getAllAdapters(): ModelAdapter[] {
  return [adapters.omnivoice, adapters.matoub, adapters.mms, adapters.phonnex];
}
