import {
  DEMO_HISTORY_SEED,
  type GenerationRecord,
} from '../../src/shared/models.ts';

const MAX_AUDIO_CACHE = 120;
const audioStore = new Map<string, { buffer: Buffer; contentType: string; filename: string }>();
let historyRecords: GenerationRecord[] = structuredClone(DEMO_HISTORY_SEED);

export function storeAudioBuffer(
  id: string,
  buffer: Buffer,
  format: string,
  modelId: string,
): void {
  if (audioStore.size >= MAX_AUDIO_CACHE) {
    const oldestKey = audioStore.keys().next().value;
    if (oldestKey && !oldestKey.startsWith('demo_hist_')) {
      audioStore.delete(oldestKey);
    }
  }
  const contentType =
    format === 'mp3' ? 'audio/mpeg' : format === 'ogg' ? 'audio/ogg' : 'audio/wav';
  audioStore.set(id, {
    buffer,
    contentType,
    filename: `taqbaylit_${modelId}_${id}.${format}`,
  });
}

export function getStoredAudio(id: string) {
  return audioStore.get(id) ?? null;
}

export function addHistoryRecord(record: GenerationRecord, limit = 100): void {
  historyRecords.unshift(record);
  if (historyRecords.length > limit) {
    historyRecords = historyRecords.slice(0, limit);
  }
}

export function getHistoryRecords(): GenerationRecord[] {
  return structuredClone(historyRecords);
}

export function getHistoryRecordById(id: string): GenerationRecord | null {
  const rec = historyRecords.find((r) => r.id === id);
  return rec ? structuredClone(rec) : null;
}

export function updateHistoryRecordMeta(
  id: string,
  patch: Partial<Pick<GenerationRecord, 'audioDurationSec' | 'sampleRate' | 'audioFormat'>>,
): void {
  const rec = historyRecords.find((r) => r.id === id);
  if (rec) {
    Object.assign(rec, patch);
  }
}

export function deleteHistoryRecord(id: string): boolean {
  const before = historyRecords.length;
  historyRecords = historyRecords.filter((r) => r.id !== id);
  audioStore.delete(id);
  return historyRecords.length < before;
}
