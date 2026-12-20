import test from 'node:test';
import assert from 'node:assert/strict';
import { createPatientAssistantHandler } from '../server/api/platform-patient-assistant.js';

const publicContext = {
  settings: { clinic_name: 'AZAAD Clinic', phone: '+20 57 1234567', address: 'Damietta, Egypt' },
  services: [{ id: 'service-1', name: 'كشف باطنة', name_en: 'Internal Medicine' }],
  doctors: [{ id: 'doctor-1', name: 'د. أحمد علي', name_en: 'Dr Ahmed Ali' }],
  workingHours: [{ weekday: 0, enabled: true, start_time: '09:00:00', end_time: '17:00:00' }],
};

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = String(value ?? ''); },
    json(value) { this.body = JSON.stringify(value); },
    status(value) { this.statusCode = value; return this; },
  };
}

async function invoke(message, locale = 'ar', options = {}) {
  const res = response();
  const handler = createPatientAssistantHandler({
    loadPublicContext: options.loadPublicContext || (async () => publicContext),
    loadAvailability: options.loadAvailability || (async () => ({ slots: ['09:00:00', '09:30:00'] })),
    getToday: () => '2026-12-20',
    getTime: () => '08:00',
  });
  await handler({ method: 'POST', body: { message, locale }, headers: {} }, res);
  return { ...res, parsed: JSON.parse(res.body) };
}

test('patient assistant refuses medical-record requests without loading clinic data', async () => {
  let loads = 0;
  const result = await invoke('أريد نسخة من سجلي الطبي', 'ar', { loadPublicContext: async () => { loads++; return publicContext; } });
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.allowed, false);
  assert.equal(result.parsed.in_clinic_only, true);
  assert.match(result.parsed.message, /داخل العيادة فقط/);
  assert.equal(loads, 0);
  assert.equal('record' in result.parsed, false);
});

test('patient assistant refuses clinical advice without loading clinic data', async () => {
  let loads = 0;
  const result = await invoke('ما تشخيص حالتي؟', 'ar', { loadPublicContext: async () => { loads++; return publicContext; } });
  assert.equal(result.parsed.allowed, false);
  assert.equal(result.parsed.reason, 'clinical_advice');
  assert.equal(loads, 0);
  assert.match(result.parsed.message, /لا يقدم مساعد العيادة تشخيصًا/);
});

test('patient assistant refuses invoice requests without loading clinic data', async () => {
  let loads = 0;
  const result = await invoke('Please email my invoice', 'en', { loadPublicContext: async () => { loads++; return publicContext; } });
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.allowed, false);
  assert.equal(result.parsed.in_clinic_only, true);
  assert.match(result.parsed.message, /in person at the clinic/);
  assert.equal(loads, 0);
  assert.equal('invoice' in result.parsed, false);
});

test('patient assistant answers general service questions from public clinic data', async () => {
  const result = await invoke('ما هي الخدمات؟');
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.allowed, true);
  assert.equal(result.parsed.category, 'services');
  assert.match(result.parsed.message, /كشف باطنة/);
  assert.equal(result.parsed.scope, 'public_clinic_information_only');
});

test('patient assistant returns appointment slots only for a named public doctor, service and date', async () => {
  let availabilityCalls = 0;
  const result = await invoke('مواعيد د. أحمد علي كشف باطنة يوم 2026-12-22', 'ar', {
    loadAvailability: async (params) => {
      availabilityCalls++;
      assert.deepEqual(params, { doctorId: 'doctor-1', serviceId: 'service-1', date: '2026-12-22', mode: 'clinic' });
      return { slots: ['09:00:00', '09:30:00'] };
    },
  });
  assert.equal(result.parsed.category, 'availability');
  assert.match(result.parsed.message, /09:00/);
  assert.equal(availabilityCalls, 1);
});

test('patient assistant never guesses appointment availability from an incomplete question', async () => {
  let availabilityCalls = 0;
  const result = await invoke('هل توجد مواعيد متاحة؟', 'ar', {
    loadAvailability: async () => { availabilityCalls++; return { slots: [] }; },
  });
  assert.equal(result.parsed.category, 'availability');
  assert.match(result.parsed.message, /اسم الطبيب/);
  assert.equal(availabilityCalls, 0);
});

test('patient assistant rejects unsupported methods and oversized messages', async () => {
  const handler = createPatientAssistantHandler({ loadPublicContext: async () => publicContext });
  const methodResponse = response();
  await handler({ method: 'GET', headers: {} }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);

  const sizeResponse = response();
  await handler({ method: 'POST', body: { message: 'x'.repeat(1001) }, headers: {} }, sizeResponse);
  assert.equal(sizeResponse.statusCode, 413);
});

test('patient assistant falls back safely when public clinic data is unavailable', async () => {
  const result = await invoke('What are the clinic services?', 'en', {
    loadPublicContext: async () => { throw new Error('database unavailable'); },
  });
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.provider, 'local-safe-fallback');
  assert.equal(result.parsed.allowed, true);
  assert.match(result.parsed.message, /temporarily unavailable/i);
  assert.equal('patient' in result.parsed, false);
  assert.equal('invoices' in result.parsed, false);
});
