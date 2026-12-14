import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  MODEL_DEFINITIONS,
  MODEL_ORDER,
  type ModelId,
  type VoiceProfile,
} from './src/shared/models.ts';
import { getAdapter } from './server/services/modelManager.ts';
import {
  deleteVoiceProfile,
  getModelConfig,
  getSettings,
  getVoiceProfiles,
  resetModelConfig,
  saveVoiceProfile,
  updateModelConfig,
  updateSettings,
} from './server/services/settingsService.ts';
import { listAllSpeakers } from './server/services/speakerManager.ts';
import {
  deleteHistoryRecord,
  getHistoryRecordById,
  getHistoryRecords,
  getStoredAudio,
  storeAudioBuffer,
  updateHistoryRecordMeta,
} from './server/services/historyService.ts';
import { synthesizeKabyleSpeechPreview } from './server/geminiTts.ts';
import { generateKabyleSpeech } from './server/services/ttsService.ts';
import { compareKabyleModels } from './server/services/comparisonService.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

function parseModelId(raw: string): ModelId | null {
  return (MODEL_ORDER as string[]).includes(raw) ? (raw as ModelId) : null;
}

// Health check
app.get('/api/health', (_req, res) => {
  const settings = getSettings();
  res.json({
    status: 'ok',
    service: 'taqbaylit-ai-tts',
    ttsLanguage: 'kab',
    demoPreviewEnabled: settings.demoPreviewEnabled,
    timestamp: new Date().toISOString(),
  });
});

// List all models with definitions and runtime status
app.get('/api/models', (_req, res) => {
  const settings = getSettings();
  const models = MODEL_ORDER.map((id) => {
    const adapter = getAdapter(id);
    const definition = adapter.getDefinition();
    const config = settings.modelConfigs[id];
    const effectiveStatus = adapter.checkAvailability(config, settings.demoPreviewEnabled);
    return {
      ...definition,
      config: {
        ...config,
        status: effectiveStatus,
      },
      demoPreviewAvailable: settings.demoPreviewEnabled && config.enabled,
    };
  });
  res.json({ models });
});

// Single model details
app.get('/api/models/:modelId', (req, res) => {
  const modelId = parseModelId(req.params.modelId);
  if (!modelId) {
    res.status(404).json({ error: 'Modèle TTS introuvable.' });
    return;
  }
  const settings = getSettings();
  const adapter = getAdapter(modelId);
  const config = settings.modelConfigs[modelId];
  res.json({
    ...adapter.getDefinition(),
    config: {
      ...config,
      status: adapter.checkAvailability(config, settings.demoPreviewEnabled),
    },
    demoPreviewAvailable: settings.demoPreviewEnabled && config.enabled,
  });
});

// Capabilities for a specific model
app.get('/api/models/:modelId/capabilities', (req, res) => {
  const modelId = parseModelId(req.params.modelId);
  if (!modelId) {
    res.status(404).json({ error: 'Modèle TTS introuvable.' });
    return;
  }
  const adapter = getAdapter(modelId);
  res.json({
    modelId,
    name: MODEL_DEFINITIONS[modelId].name,
    capabilities: adapter.getCapabilities(),
  });
});

// Test model endpoint connectivity
app.post('/api/models/:modelId/test', async (req, res) => {
  const modelId = parseModelId(req.params.modelId);
  if (!modelId) {
    res.status(404).json({ error: 'Modèle TTS introuvable.' });
    return;
  }
  try {
    const config = getModelConfig(modelId);
    const overrideUrl = typeof req.body?.endpointUrl === 'string' ? req.body.endpointUrl : undefined;
    const testTarget = overrideUrl !== undefined ? { ...config, endpointUrl: overrideUrl } : config;

    const adapter = getAdapter(modelId);
    const result = await adapter.testConnection(testTarget);

    updateModelConfig(modelId, {
      endpointUrl: testTarget.endpointUrl,
      status: result.status,
      statusMessage: result.message,
      lastTestedAt: new Date().toISOString(),
      lastLatencyMs: result.latencyMs,
    });

    res.json({
      modelId,
      ...result,
      config: getModelConfig(modelId),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      status: 'erreur',
      message: err instanceof Error ? err.message : 'Erreur lors du test de connexion.',
    });
  }
});

// Single TTS generation (Kabyle only)
app.post('/api/tts/generate', async (req, res) => {
  try {
    const modelId = parseModelId(String(req.body?.modelId ?? ''));
    if (!modelId) {
      res.status(400).json({ error: 'Modèle TTS invalide ou manquant.' });
      return;
    }

    const record = await generateKabyleSpeech({
      text: String(req.body?.text ?? ''),
      language: typeof req.body?.language === 'string' ? req.body.language : 'kab',
      modelId,
      params: req.body?.params ?? {},
      saveToHistory: req.body?.saveToHistory,
    });

    res.json({ record });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Échec de la génération TTS kabyle.',
    });
  }
});

// Multi-model comparison (identical Kabyle text across selected models)
app.post('/api/tts/compare', async (req, res) => {
  try {
    const modelIds = Array.isArray(req.body?.modelIds) ? req.body.modelIds : [];
    const comparison = await compareKabyleModels({
      text: String(req.body?.text ?? ''),
      language: typeof req.body?.language === 'string' ? req.body.language : 'kab',
      modelIds,
      commonParams: req.body?.commonParams ?? {},
      perModelParams: req.body?.perModelParams ?? {},
    });

    res.json(comparison);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Échec de la comparaison des modèles.',
    });
  }
});

// Global settings
app.get('/api/settings', (_req, res) => {
  res.json({ settings: getSettings() });
});

app.put('/api/settings', (req, res) => {
  try {
    const updated = updateSettings(req.body ?? {});
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Impossible de mettre à jour les paramètres.',
    });
  }
});

// Per-model settings
app.get('/api/settings/models/:modelId', (req, res) => {
  const modelId = parseModelId(req.params.modelId);
  if (!modelId) {
    res.status(404).json({ error: 'Modèle TTS introuvable.' });
    return;
  }
  res.json({ config: getModelConfig(modelId) });
});

app.put('/api/settings/models/:modelId', (req, res) => {
  const modelId = parseModelId(req.params.modelId);
  if (!modelId) {
    res.status(404).json({ error: 'Modèle TTS introuvable.' });
    return;
  }
  try {
    const config = updateModelConfig(modelId, req.body ?? {});
    res.json({ config });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Erreur de mise à jour du modèle.',
    });
  }
});

app.post('/api/settings/models/:modelId/reset', (req, res) => {
  const modelId = parseModelId(req.params.modelId);
  if (!modelId) {
    res.status(404).json({ error: 'Modèle TTS introuvable.' });
    return;
  }
  const config = resetModelConfig(modelId);
  res.json({ config });
});

// Voice profiles CRUD
app.get('/api/profiles', (_req, res) => {
  res.json({ profiles: getVoiceProfiles() });
});

app.post('/api/profiles', (req, res) => {
  const body = req.body as Partial<VoiceProfile>;
  if (!body?.name || !body?.modelId || !parseModelId(body.modelId)) {
    res.status(400).json({ error: 'Nom du profil et modèle valide requis.' });
    return;
  }
  const now = new Date().toISOString();
  const profile: VoiceProfile = {
    id: body.id || `prof_${Date.now()}`,
    name: String(body.name).trim().slice(0, 80),
    modelId: body.modelId,
    gender: body.gender ?? 'unspecified',
    voiceId: body.voiceId ?? '',
    vocalParams: body.vocalParams ?? {},
    technicalParams: body.technicalParams ?? {},
    isDefault: Boolean(body.isDefault),
    createdAt: body.createdAt || now,
    updatedAt: now,
  };
  const profiles = saveVoiceProfile(profile);
  res.json({ profiles });
});

app.delete('/api/profiles/:id', (req, res) => {
  const profiles = deleteVoiceProfile(req.params.id);
  res.json({ profiles });
});

// Speakers inventory
app.get('/api/speakers', (_req, res) => {
  res.json({ speakers: listAllSpeakers() });
});

// History
app.get('/api/history', (_req, res) => {
  res.json({ history: getHistoryRecords() });
});

app.delete('/api/history/:id', (req, res) => {
  const deleted = deleteHistoryRecord(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Élément introuvable dans l’historique.' });
    return;
  }
  res.json({ ok: true, id: req.params.id });
});

// Stream generated / demo WAV audio (lazy-synthesizing demo records on first play)
const pendingDemoSynth = new Map<string, Promise<void>>();

async function streamAudio(req: express.Request, res: express.Response) {
  const id = String(req.params.id ?? '');
  let audio = getStoredAudio(id);

  if (!audio) {
    const rec = getHistoryRecordById(id);
    if (rec) {
      try {
        let pending = pendingDemoSynth.get(id);
        if (!pending) {
          pending = (async () => {
            const synth = await synthesizeKabyleSpeechPreview(rec.text, rec.modelId, rec.params);
            storeAudioBuffer(id, synth.audioBuffer, synth.audioFormat, rec.modelId);
            updateHistoryRecordMeta(id, {
              audioDurationSec: synth.durationSec,
              sampleRate: synth.sampleRate,
              audioFormat: synth.audioFormat,
            });
          })().finally(() => {
            pendingDemoSynth.delete(id);
          });
          pendingDemoSynth.set(id, pending);
        }
        await pending;
        audio = getStoredAudio(id);
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Impossible de synthétiser cet extrait audio de démonstration.',
        });
        return;
      }
    }
  }

  if (!audio) {
    res.status(404).json({ error: 'Fichier audio expiré ou introuvable.' });
    return;
  }
  res.setHeader('Content-Type', audio.contentType);
  res.setHeader('Content-Length', audio.buffer.byteLength);
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${audio.filename}"`);
  } else {
    res.setHeader('Content-Disposition', `inline; filename="${audio.filename}"`);
  }
  res.send(audio.buffer);
}

app.get('/api/audio/:id', streamAudio);
app.get('/api/demo-audio/:id', streamAudio);

async function startServer() {
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Taqbaylit AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
