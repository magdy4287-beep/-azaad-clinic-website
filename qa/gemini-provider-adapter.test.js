import test from 'node:test';
import assert from 'node:assert/strict';
import { generateAggregateNarrative } from '../server/ai/provider-adapter.js';

const metrics = {
  total: 12,
  byStatus: { pending: 2, confirmed: 4, completed: 3, cancelled: 2, no_show: 1, other: 0 },
};

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; },
  };
}

const enabledEnv = {
  GEMINI_API_KEY: 'test-secret-key',
  GEMINI_AI_ENABLED: 'true',
  GEMINI_FREE_TIER_CONFIRMED: 'true',
  GEMINI_BILLING_DISABLED: 'true',
};

test('Gemini is disabled by default and never calls the network without free-tier guards', async () => {
  let calls = 0;
  const result = await generateAggregateNarrative({
    metrics,
    locale: 'en',
    env: { GEMINI_API_KEY: 'test-secret-key' },
    fetchImpl: async () => { calls++; return response({}); },
  });
  assert.equal(result.provider, 'local-rules');
  assert.equal(result.reason, 'gemini_not_enabled_for_verified_free_tier');
  assert.equal(calls, 0);
});

test('rejects non-aggregate or unexpected metric fields before any provider call', async () => {
  let calls = 0;
  const result = await generateAggregateNarrative({
    metrics: { ...metrics, patientNames: ['Jane'] },
    locale: 'en',
    env: enabledEnv,
    fetchImpl: async () => { calls++; return response({}); },
  });
  assert.equal(result.provider, 'local-rules');
  assert.equal(result.reason, 'invalid_aggregate_metrics');
  assert.equal(calls, 0);
});

test('uses GenerateContent API with aggregate counts only and extracts validated summary', async () => {
  let captured;
  const result = await generateAggregateNarrative({
    metrics,
    locale: 'en',
    env: enabledEnv,
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return response({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'The aggregate shows a balanced mix of confirmed and completed appointments.' }) }] } }],
      });
    },
  });
  assert.equal(result.provider, 'gemini');
  assert.match(result.summary, /balanced mix/);
  assert.equal(captured.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
  assert.equal(captured.options.headers['x-goog-api-key'], 'test-secret-key');
  const payload = JSON.parse(captured.options.body);
  assert.equal('tools' in payload, false);
  assert.equal(payload.generationConfig.responseMimeType, 'application/json');
  const sentText = payload.contents[0].parts[0].text;
  assert.equal(sentText.includes('patientNames'), false);
  assert.equal(sentText.includes('Jane'), false);
  assert.equal(sentText.includes('test-secret-key'), false);
});

test('falls back locally on provider errors without retrying or exposing provider details', async () => {
  let calls = 0;
  const result = await generateAggregateNarrative({
    metrics,
    locale: 'ar',
    env: enabledEnv,
    fetchImpl: async () => { calls++; return response({ error: { message: 'billing account or key details' } }, 403); },
  });
  assert.equal(result.provider, 'local-rules');
  assert.equal(result.reason, 'provider_unavailable');
  assert.equal(calls, 1);
  assert.equal('error' in result, false);
});

test('rejects model output with unsupported numbers or medical/financial instructions', async () => {
  const unsupportedNumber = await generateAggregateNarrative({
    metrics,
    locale: 'en',
    env: enabledEnv,
    fetchImpl: async () => response({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'The aggregate shows 99 appointments.' }) }] } }] }),
  });
  const unsafe = await generateAggregateNarrative({
    metrics,
    locale: 'en',
    env: enabledEnv,
    fetchImpl: async () => response({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Contact patients and prescribe medication.' }) }] } }] }),
  });
  assert.equal(unsupportedNumber.provider, 'local-rules');
  assert.equal(unsafe.provider, 'local-rules');
});
