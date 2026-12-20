import { classifyPatientAssistantRequest } from '../ai/patient-assistant-policy.js';

function json(res, body, status = 200) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  return res.end(JSON.stringify(body));
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = String(req.body || '');
  if (!raw) return {};
  return JSON.parse(raw);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, { error: 'method_not_allowed' }, 405);

  try {
    const body = parseBody(req);
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const locale = body.locale === 'en' ? 'en' : 'ar';

    if (!message) return json(res, { error: 'message_required' }, 400);
    if (message.length > 1000) return json(res, { error: 'message_too_long' }, 413);

    const policy = classifyPatientAssistantRequest(message);
    if (!policy.allowed && policy.in_clinic_only) {
      return json(res, {
        provider: 'local-safety-policy',
        allowed: false,
        reason: policy.reason,
        in_clinic_only: true,
        message: policy.message[locale],
      });
    }

    if (!policy.allowed) {
      return json(res, { error: 'request_not_supported' }, 400);
    }

    // This endpoint deliberately has no patient-session, medical-record, invoice,
    // payment, visit, insurance, or patient-identity data access.
    return json(res, {
      provider: 'local-safe-fallback',
      allowed: true,
      scope: 'public_clinic_information_only',
      message: locale === 'en'
        ? 'I can help with general clinic information only. Please ask about clinic services, working hours, contact details, or appointment availability.'
        : 'يمكنني المساعدة بالمعلومات العامة للعيادة فقط. يمكنك السؤال عن الخدمات أو مواعيد العمل أو وسائل التواصل أو المواعيد المتاحة.',
    });
  } catch {
    return json(res, { error: 'patient_assistant_unavailable' }, 503);
  }
}
