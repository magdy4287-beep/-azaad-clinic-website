import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../server/api/platform-patient-assistant.js';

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

async function invoke(message, locale = 'ar') {
  const res = response();
  await handler({
    method: 'POST',
    body: { message, locale },
    headers: {},
  }, res);
  return { ...res, parsed: JSON.parse(res.body) };
}

test('patient assistant refuses medical-record requests without returning record data', async () => {
  const result = await invoke('أريد نسخة من سجلي الطبي');
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.allowed, false);
  assert.equal(result.parsed.in_clinic_only, true);
  assert.match(result.parsed.message, /داخل العيادة فقط/);
  assert.equal('record' in result.parsed, false);
  assert.equal('patient' in result.parsed, false);
});

test('patient assistant refuses invoice requests without returning billing data', async () => {
  const result = await invoke('Please email my invoice', 'en');
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.allowed, false);
  assert.equal(result.parsed.in_clinic_only, true);
  assert.match(result.parsed.message, /in person at the clinic/);
  assert.equal('invoice' in result.parsed, false);
  assert.equal('payments' in result.parsed, false);
});

test('patient assistant general-information fallback never uses patient data', async () => {
  const result = await invoke('What are the clinic services?', 'en');
  assert.equal(result.statusCode, 200);
  assert.equal(result.parsed.allowed, true);
  assert.equal(result.parsed.scope, 'public_clinic_information_only');
  assert.equal('patient' in result.parsed, false);
  assert.equal('medical_records' in result.parsed, false);
  assert.equal('invoices' in result.parsed, false);
});

test('patient assistant rejects unsupported methods and oversized messages', async () => {
  const methodResponse = response();
  await handler({ method: 'GET', headers: {} }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);

  const sizeResponse = response();
  await handler({ method: 'POST', body: { message: 'x'.repeat(1001) }, headers: {} }, sizeResponse);
  assert.equal(sizeResponse.statusCode, 413);
});
