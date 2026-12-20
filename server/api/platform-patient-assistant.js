import { classifyPatientAssistantRequest } from '../ai/patient-assistant-policy.js';
import { buildPublicAnswer, extractAvailabilityRequest } from '../ai/patient-assistant-public-answer.js';
import { getPublicAvailability, getPublicClinicContext } from '../ai/patient-assistant-public-context.js';

function json(res, body, status = 200) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  return res.end(JSON.stringify(body));
}

function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = String(req.body || '');
  if (!raw) return {};
  return JSON.parse(raw);
}

function clinicToday() {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());\n  const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));\n  return values.year + '-' + values.month + '-' + values.day;
}

function clinicTime() {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
}

export function createPatientAssistantHandler({
  loadPublicContext = getPublicClinicContext,
  loadAvailability = getPublicAvailability,
  getToday = clinicToday,
  getTime = clinicTime,
} = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') return json(res, { error: 'method_not_allowed' }, 405);

    try {
      const body = parseBody(req);
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const locale = body.locale === 'en' ? 'en' : 'ar';
      if (!message) return json(res, { error: 'message_required' }, 400);
      if (message.length > 1000) return json(res, { error: 'message_too_long' }, 413);

      const policy = classifyPatientAssistantRequest(message);
      if (!policy.allowed && policy.message) {
        return json(res, {
          provider: 'local-safety-policy',
          allowed: false,
          reason: policy.reason,
          in_clinic_only: policy.in_clinic_only === true,
          message: policy.message[locale],
        });
      }
      if (!policy.allowed) return json(res, { error: 'request_not_supported' }, 400);

      const context = await loadPublicContext();
      const availabilityRequest = extractAvailabilityRequest(message, context);
      if (!availabilityRequest) {
        const answer = buildPublicAnswer({ message, locale, context });
        return json(res, { provider: 'local-public-context', allowed: true, scope: 'public_clinic_information_only', ...answer });
      }

      if (availabilityRequest.date < getToday()) {
        const answer = buildPublicAnswer({ message: 'appointment availability', locale, context });
        return json(res, { provider: 'local-public-context', allowed: true, scope: 'public_clinic_information_only', category: 'availability', message: locale === 'en' ? 'Please provide a future date in YYYY-MM-DD format.' : 'يرجى إدخال تاريخ مستقبلي بصيغة YYYY-MM-DD.' });
      }

      const result = await loadAvailability(availabilityRequest);
      let slots = Array.isArray(result.slots) ? result.slots : [];
      if (availabilityRequest.date === getToday()) {
        const now = getTime();
        slots = slots.filter((slot) => String(slot).slice(0, 5) > now);
      }
      const doctor = context.doctors.find((item) => item.id === availabilityRequest.doctorId);
      const service = context.services.find((item) => item.id === availabilityRequest.serviceId);
      const availability = {
        date: availabilityRequest.date,
        doctorName: locale === 'en' ? (doctor.name_en || doctor.name) : (doctor.name || doctor.name_en),
        serviceName: locale === 'en' ? (service.name_en || service.name) : (service.name || service.name_en),
        slots,
      };
      const answer = buildPublicAnswer({ message, locale, context, availability });
      return json(res, { provider: 'local-public-scheduling', allowed: true, scope: 'public_clinic_information_only', ...answer });
    } catch {
      return json(res, { error: 'patient_assistant_unavailable' }, 503);
    }
  };
}

export default createPatientAssistantHandler();
