import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KABYLE_LANGUAGE_CODE,
  computeDashboardStats,
  countKabyleSpecialChars,
  isModelSelectableForGeneration,
  normalizeKabyleText,
  sanitizeParamsForModel,
  validateGenerationRequest,
} from './kabyle';
import { kabyleTextToIpa, kabyleWordToIpa } from './kabyleG2p';
import { encodeMatoubTokenIds, matoubPhonemize } from './matoubG2p';
import { DEFAULT_PLATFORM_SETTINGS, DEMO_HISTORY_SEED } from './models';

test('normalizeKabyleText preserves Kabyle Unicode characters in NFC', () => {
  const input = '  Azul fell-awen, ɛzizen ɣef ḥedd ḍefreɣ ṣṣwab ṭṭef ẓẓer ṛebbi.  ';
  const out = normalizeKabyleText(input);
  assert.equal(out.includes('ɛ'), true);
  assert.equal(out.includes('ɣ'), true);
  assert.equal(out.includes('ḥ'), true);
  assert.equal(out.includes('ḍ'), true);
  assert.equal(out.includes('ṣ'), true);
  assert.equal(out.includes('ṭ'), true);
  assert.equal(out.includes('ẓ'), true);
  assert.equal(out.includes('ṛ'), true);
  assert.equal(countKabyleSpecialChars(out), 12);
});

test('sanitizeParamsForModel strips unsupported params and blocks gender on MMS/Matoub', () => {
  const mmsClean = sanitizeParamsForModel('mms', {
    gender: 'female',
    emotion: 'chaleureux',
    pitch: 4,
    inferenceSteps: 40,
    speechSpeed: 1.3,
    sampleRate: 44100, // unsupported on MMS (16000 only)
  });
  assert.equal(mmsClean.gender, 'unspecified');
  assert.equal(mmsClean.emotion, undefined);
  assert.equal(mmsClean.pitch, undefined);
  assert.equal(mmsClean.inferenceSteps, undefined);
  assert.equal(mmsClean.speechSpeed, 1.3);
  assert.equal(mmsClean.sampleRate, 16000);

  const matoubClean = sanitizeParamsForModel('matoub', {
    gender: 'female', // Matoub is single-speaker male
    batchSize: 4,
  });
  assert.equal(matoubClean.gender, 'male');
  assert.equal(matoubClean.batchSize, undefined);

  const omniClean = sanitizeParamsForModel('omnivoice', {
    gender: 'female',
    emotion: 'calme',
    inferenceSteps: 48,
    speechSpeed: 5.0, // clamped to 2.0
  });
  assert.equal(omniClean.gender, 'female');
  assert.equal(omniClean.emotion, 'calme');
  assert.equal(omniClean.inferenceSteps, 48);
  assert.equal(omniClean.speechSpeed, 2.0);
});

test('validateGenerationRequest enforces Kabyle-only language and model availability', () => {
  const config = { ...DEFAULT_PLATFORM_SETTINGS.modelConfigs.omnivoice };

  const disconnectedConfig = { ...DEFAULT_PLATFORM_SETTINGS.modelConfigs.matoub, status: 'non_connecte' as const, endpointUrl: '' };

  const wrongLang = validateGenerationRequest('Azul', 1500, config, true, 'fr');
  assert.equal(wrongLang.valid, false);

  const emptyText = validateGenerationRequest('   ', 1500, config, true, KABYLE_LANGUAGE_CODE);
  assert.equal(emptyText.valid, false);

  const disconnectedNoDemo = validateGenerationRequest('Azul', 1500, disconnectedConfig, false, KABYLE_LANGUAGE_CODE);
  assert.equal(disconnectedNoDemo.valid, false);

  const disconnectedWithDemo = validateGenerationRequest('Azul', 1500, disconnectedConfig, true, KABYLE_LANGUAGE_CODE);
  assert.equal(disconnectedWithDemo.valid, true);

  const disabledConfig = { ...config, enabled: false };
  assert.equal(isModelSelectableForGeneration(disabledConfig, true), false);
});

test('computeDashboardStats separates demo vs live generations accurately', () => {
  const stats = computeDashboardStats(DEMO_HISTORY_SEED);
  assert.equal(stats.totalGenerations, 4);
  assert.equal(stats.demoGenerations, 4);
  assert.equal(stats.liveGenerations, 0);
  assert.equal(stats.byModel.omnivoice.count, 1);
  assert.equal(stats.byModel.mms.avgGenTimeMs, 390);
});

test('kabyleTextToIpa reproduces Kabyle spirantization, gemination, and pharyngeal/uvular rules', () => {
  assert.equal(kabyleTextToIpa('Azul fell-awen.'), 'æzul fəlː æwən.');
  assert.equal(kabyleTextToIpa('Amek i telliḍ?'), 'æməç i θəlːiðˤ?');
  assert.equal(kabyleTextToIpa('Argaz-nni yeṛuḥ ɣer wexxam.'), 'ærɡæz nːi jərˤuħ ʁər wəχːɑm.');
  assert.equal(kabyleWordToIpa('tamellalt'), 'θæməlːælt');
});

test('matoubPhonemize and encodeMatoubTokenIds match Matoub-82M vocab and affricate folding', () => {
  assert.equal(matoubPhonemize('Azul fell-awen, ɛzizen.'), 'æzul fəlː æwən ʕzizən');
  assert.equal(matoubPhonemize('Deg yidurar n Ǧerǧer'), 'ðəʝ jiðurær n ʤərʤər');
  const encoded = encodeMatoubTokenIds('Azul');
  assert.equal(encoded.ids[0], 0);
  assert.equal(encoded.ids[encoded.ids.length - 1], 0);
  assert.equal(encoded.ids.length, 6);
});


