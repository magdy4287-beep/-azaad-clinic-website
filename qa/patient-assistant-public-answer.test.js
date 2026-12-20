import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicAnswer, extractAvailabilityRequest } from '../server/ai/patient-assistant-public-answer.js';

const context = {
  settings: {
    clinic_name: 'AZAAD Clinic',
    phone: '+20 57 1234567',
    email: 'info@azaad.example',
    address: 'Damietta, Egypt',
    whatsapp: '+20 100 1234567',
  },
  services: [
    { id: 'service-1', name: 'كشف باطنة', name_en: 'Internal Medicine', description: 'كشف ومتابعة', description_en: 'Consultation and follow-up', duration_minutes: 30, price: 300 },
    { id: 'service-2', name: 'تحاليل', name_en: 'Laboratory Tests', description: 'تحاليل معملية', description_en: 'Laboratory testing', duration_minutes: 15, price: 100 },
  ],
  doctors: [
    { id: 'doctor-1', name: 'د. أحمد علي', name_en: 'Dr Ahmed Ali', title: 'استشاري باطنة', title_en: 'Internal Medicine Consultant' },
  ],
  workingHours: [
    { weekday: 0, enabled: true, start_time: '09:00:00', end_time: '17:00:00' },
    { weekday: 1, enabled: true, start_time: '09:00:00', end_time: '17:00:00' },
  ],
};

test('answers clinic service questions using only active public services', () => {
  const result = buildPublicAnswer({ message: 'ما هي الخدمات؟', locale: 'ar', context });
  assert.equal(result.category, 'services');
  assert.match(result.message, /كشف باطنة/);
  assert.match(result.message, /تحاليل/);
});

test('answers working-hours questions from published clinic hours', () => {
  const result = buildPublicAnswer({ message: 'What are the working hours?', locale: 'en', context });
  assert.equal(result.category, 'hours');
  assert.match(result.message, /09:00/);
  assert.match(result.message, /17:00/);
});

test('answers contact questions without returning private patient data', () => {
  const result = buildPublicAnswer({ message: 'رقم التواصل والعنوان', locale: 'ar', context });
  assert.equal(result.category, 'contact');
  assert.match(result.message, /\+20 57 1234567/);
  assert.match(result.message, /Damietta/);
  assert.equal('patient' in result, false);
});

test('asks for doctor, service and ISO date instead of guessing appointment availability', () => {
  const result = buildPublicAnswer({ message: 'هل توجد مواعيد متاحة؟', locale: 'ar', context });
  assert.equal(result.category, 'availability');
  assert.match(result.message, /اسم الطبيب/);
  assert.match(result.message, /الخدمة/);
  assert.match(result.message, /YYYY-MM-DD/);
});

test('formats only returned public availability slots', () => {
  const result = buildPublicAnswer({
    message: 'available appointment',
    locale: 'en',
    context,
    availability: { date: '2026-12-22', doctorName: 'Dr Ahmed Ali', serviceName: 'Internal Medicine', slots: ['09:00:00', '09:30:00'] },
  });
  assert.equal(result.category, 'availability');
  assert.match(result.message, /09:00/);
  assert.match(result.message, /09:30/);
  assert.doesNotMatch(result.message, /invoice|medical record/i);
});

test('extracts availability only when doctor, service and explicit date all match public records', () => {
  const result = extractAvailabilityRequest('مواعيد د. أحمد علي كشف باطنة يوم 2026-12-22', context);
  assert.deepEqual(result, { doctorId: 'doctor-1', serviceId: 'service-1', date: '2026-12-22', mode: 'clinic' });
});

test('does not guess missing availability parameters', () => {
  assert.equal(extractAvailabilityRequest('مواعيد متاحة غدا', context), null);
});

test('Arabic working-hours wording is not mistaken for appointment availability', () => {
  const result = buildPublicAnswer({ message: 'ما هي مواعيد العمل؟', locale: 'ar', context });
  assert.equal(result.category, 'hours');
  assert.match(result.message, /الأحد/);
});

test('does not query slots when a doctor and service are mentioned without an appointment request', () => {
  const result = extractAvailabilityRequest('معلومات عن د. أحمد علي كشف باطنة يوم 2026-12-22', context);
  assert.equal(result, null);
});

test('asks for a date when a doctor appointment is requested without one', () => {
  const result = buildPublicAnswer({ message: 'مواعيد د. أحمد علي', locale: 'ar', context });
  assert.equal(result.category, 'availability');
  assert.match(result.message, /YYYY-MM-DD/);
});

test('does not guess between public doctors with the same matching name', () => {
  const ambiguous = {
    ...context,
    doctors: [
      ...context.doctors,
      { id: 'doctor-2', name: 'د. أحمد علي', name_en: 'Dr Ahmed Ali' },
    ],
  };
  const result = extractAvailabilityRequest('مواعيد دكتور أحمد علي كشف باطنة يوم 2026-12-22', ambiguous);
  assert.equal(result, null);
});
