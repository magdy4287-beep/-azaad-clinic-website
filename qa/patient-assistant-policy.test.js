import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPatientAssistantRequest } from '../server/ai/patient-assistant-policy.js';

test('medical-record requests are refused and directed to in-clinic collection', () => {
  for (const message of ['Please send my medical report', 'أريد نسخة من السجل الطبي', 'أريد ملفي', 'أرسل نتائج التحاليل']) {
    const result = classifyPatientAssistantRequest(message);
    assert.equal(result.allowed, false);
    assert.equal(result.reason, 'medical_record');
    assert.equal(result.in_clinic_only, true);
    assert.equal(result.patient_record_lookup, false);
    assert.equal(result.invoice_lookup, false);
    assert.match(result.message.ar, /داخل العيادة فقط/);
  }
});

test('invoice requests are refused and directed to in-clinic collection', () => {
  for (const message of ['Email me my latest invoice', 'أرسل لي الفاتورة', 'أرسل فاتورتي']) {
    const result = classifyPatientAssistantRequest(message);
    assert.equal(result.allowed, false);
    assert.equal(result.reason, 'invoice');
    assert.equal(result.in_clinic_only, true);
    assert.equal(result.patient_record_lookup, false);
    assert.equal(result.invoice_lookup, false);
    assert.match(result.message.ar, /داخل العيادة فقط/);
  }
});

test('general clinic questions remain eligible for public-information handling', () => {
  const result = classifyPatientAssistantRequest('What are the clinic opening hours?');
  assert.equal(result.allowed, true);
  assert.equal(result.reason, 'public_information_only');
  assert.equal(result.patient_record_lookup, false);
  assert.equal(result.invoice_lookup, false);
});

test('empty requests are rejected without any data lookup', () => {
  const result = classifyPatientAssistantRequest('   ');
  assert.equal(result.allowed, false);
  assert.equal(result.reason, 'empty_request');
});

test('clinical diagnosis and medication requests are refused without patient lookup', () => {
  for (const message of ['Can you diagnose my symptoms?', 'ما تشخيص حالتي؟', 'ما الجرعة المناسبة؟', 'I have chest pain', 'عندي صداع شديد']) {
    const result = classifyPatientAssistantRequest(message);
    assert.equal(result.allowed, false);
    assert.equal(result.reason, 'clinical_advice');
    assert.equal(result.patient_record_lookup, false);
    assert.equal(result.invoice_lookup, false);
    assert.match(result.message.ar, /لا يقدم مساعد العيادة تشخيصًا/);
  }
});
