/**
 * Optional Gemini provider for aggregate-only admin insight summaries.
 * Never accepts patient prompts, names, records, invoices, or booking identifiers.
 * Disabled unless a free-tier project with billing disabled is explicitly attested.
 */
const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_MODEL = 'gemini-3.8-flash';
const ALLOWED_STATUSES = new Set(['pending', 'confirmed', 'completed', 'cancelled', 'no_show', 'unknown', 'other']);
const FORBIDDEN_OUTPUT = /\b(patient|patients|medical|diagnos(?:e|is)|prescrib|medicat|invoice|payment|refund|contact|call|email|phone|send|individual)\b|مريض|مرضى|تشخيص|دواء|فاتورة|مدفوعات|اتصل|تواصل/i;
const EMAIL_OR_PHONE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|(?<!\w)(?:\+?\d[\d\s().-]{7,}\d)(?!\w)/i;

function localFallback(reason) {
  return { provider: 'local-rules', summary: null, reason };
}

function validateMetrics(metrics) {
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) return null;
  if (Object.keys(metrics).some((key) => !['total', 'byStatus'].includes(key))) return null;
  if (!Number.isSafeInteger(metrics.total) || metrics.total < 0) return null;
  if (!metrics.byStatus || typeof metrics.byStatus !== 'object' || Array.isArray(metrics.byStatus)) return null;
  const entries = Object.entries(metrics.byStatus);
  if (entries.some(([status, count]) => !ALLOWED_STATUSES.has(status) || !Number.isSafeInteger(count) || count < 0)) return null;
  const sum = entries.reduce((total, [, count]) => total + count, 0);
  if (sum !== metrics.total) return null;
  return { total: metrics.total, byStatus: Object.fromEntries(entries) };
}

function outputText(response) {
  if (typeof response?.output_text === 'string') return response.output_text;
  const steps = Array.isArray(response?.steps) ? response.steps : [];
  const texts = steps
    .filter((step) => step?.type === 'model_output')
    .flatMap((step) => Array.isArray(step.content) ? step.content : [])
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text);
  return texts.at(-1) || '';
}

function validateSummary(text, metrics) {
  if (typeof text !== 'string' || text.length < 20 || text.length > 420) return null;
  if (FORBIDDEN_OUTPUT.test(text) || EMAIL_OR_PHONE.test(text)) return null;
  const allowedNumbers = new Set([metrics.total, ...Object.values(metrics.byStatus)].map(String));
  const numbers = text.match(/\b\d+(?:\.\d+)?\b/g) || [];
  if (numbers.some((number) => !allowedNumbers.has(number))) return null;
  return text.trim();
}

export async function generateAggregateNarrative({
  metrics,
  locale = 'ar',
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  const safeMetrics = validateMetrics(metrics);
  if (!safeMetrics) return localFallback('invalid_aggregate_metrics');

  if (
    env.GEMINI_AI_ENABLED !== 'true'
    || env.GEMINI_FREE_TIER_CONFIRMED !== 'true'
    || env.GEMINI_BILLING_DISABLED !== 'true'
    || !String(env.GEMINI_API_KEY || '').trim()
  ) {
    return localFallback('gemini_not_enabled_for_verified_free_tier');
  }

  if (typeof fetchImpl !== 'function') return localFallback('provider_unavailable');

  const language = locale === 'en' ? 'English' : 'Arabic';
  const input = [
    'You are a read-only assistant summarizing aggregate clinic booking counts.',
    'Do not infer or mention individual people, patient details, diagnoses, treatments, prescriptions, invoices, payments, or outreach.',
    'Do not recommend contacting or messaging anyone and do not trigger actions.',
    'Use only the provided aggregate counts. Do not invent numbers, trends, causes, or facts.',
    'Return only a JSON object with one string field named summary. The summary must be concise and written in ' + language + '.',
    'Aggregate metrics: ' + JSON.stringify(safeMetrics),
  ].join('\n');

  try {
    const response = await fetchImpl(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': String(env.GEMINI_API_KEY).trim(),
      },
      body: JSON.stringify({ model: GEMINI_MODEL, input }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response?.ok) return localFallback('provider_unavailable');
    const payload = await response.json();
    const text = outputText(payload);
    let parsed;
    try { parsed = JSON.parse(text); } catch { return localFallback('invalid_provider_output'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some((key) => key !== 'summary')) {
      return localFallback('invalid_provider_output');
    }
    const summary = validateSummary(parsed.summary, safeMetrics);
    if (!summary) return localFallback('invalid_provider_output');
    return { provider: 'gemini', summary, reason: null };
  } catch {
    return localFallback('provider_unavailable');
  }
}
