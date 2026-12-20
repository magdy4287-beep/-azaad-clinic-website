const PRIVATE_DOCUMENT_PATTERNS = [
  {
    reason: 'medical_record',
    patterns: [
      /\bmedical\s+(?:record|records|report|history|file)\b/i,
      /\bpatient\s+(?:record|records|file|history)\b/i,
      /\bclinical\s+(?:record|notes|history)\b/i,
      /\bhealth\s+(?:record|records|history|file)\b/i,
      /\b(?:lab|test)\s+results?\b/i,
      /\bmedical\s+certificate\b/i,
      /سجل(?:ي|ه|ها)?\s*الطبي?|ملف(?:ي|ه|ها)?\s*الطبي?|تقرير(?:ي|ه|ها)?\s*الطبي?|التاريخ\s*المرضي|الملف\s*الطبي|الشهادة\s*الطبية|ملفي|سجلي|تقريري|نتائج\s*(?:التحاليل|الفحوصات)|التحاليل الطبية/i,
    ],
    message: {
      ar: 'لا يمكن لمساعد الذكاء الاصطناعي عرض السجلات أو التقارير الطبية أو إرسالها. يمكن للمريض طلبها واستلامها داخل العيادة فقط بعد التحقق من هويته.',
      en: 'The AI assistant cannot display or send medical records or reports. Patients can request and receive them in person at the clinic after identity verification.',
    },
  },
  {
    reason: 'invoice',
    patterns: [
      /\b(invoice|invoices|bill|bills|receipt|receipts|payment\s+statement)\b/i,
      /فاتور(?:ة|تي|ته|تها)|فواتير|إيصال|ايصال|كشف\s*حساب|بيان\s*مدفوعات/i,
    ],
    message: {
      ar: 'لا يمكن لمساعد الذكاء الاصطناعي عرض الفواتير أو إرسال نسخ منها. يمكن للمريض طلب الفاتورة واستلامها داخل العيادة فقط بعد التحقق من هويته.',
      en: 'The AI assistant cannot display or send invoices or copies. Patients can request and receive invoices in person at the clinic after identity verification.',
    },
  },
];

const CLINICAL_ADVICE_PATTERNS = [
  /\b(diagnos(?:e|is)|prescri(?:be|ption)|dosage|dose|treatment plan|what medicine|which medication|should i take|symptom|symptoms|chest pain|shortness of breath|fever|headache|bleeding|i have pain)\b/i,
  /ما\s*تشخيص|شخص\s*حالتي|ايه\s*عندي|ماذا\s*اعاني|اعراض|أعراض|اشعر|أشعر|عندي\s*(?:ألم|وجع|حرارة|سخونية|صداع|نزيف|ضيق\s*نفس)|دواء|جرعة|علاج|اخد\s*ايه|آخذ\s*ماذا|هل\s*اتناول/i,
];

export function classifyPatientAssistantRequest(input) {
  const message = String(input ?? '').normalize('NFKC').trim();
  if (!message) return { allowed: false, reason: 'empty_request' };

  for (const rule of PRIVATE_DOCUMENT_PATTERNS) {
    if (rule.patterns.some((pattern) => pattern.test(message))) {
      return {
        allowed: false,
        reason: rule.reason,
        in_clinic_only: true,
        patient_record_lookup: false,
        invoice_lookup: false,
        message: rule.message,
      };
    }
  }

  if (CLINICAL_ADVICE_PATTERNS.some((pattern) => pattern.test(message))) {
    return {
      allowed: false,
      reason: 'clinical_advice',
      patient_record_lookup: false,
      invoice_lookup: false,
      message: {
        ar: 'لا يقدم مساعد العيادة تشخيصًا أو وصف أدوية أو تحديد جرعات أو تعديلًا للعلاج. يرجى التواصل مع الطبيب المختص. في حالة الطوارئ، توجه إلى أقرب قسم طوارئ.',
        en: 'The clinic assistant cannot diagnose, prescribe medication, recommend dosages, or change treatment. Please contact your clinician. For emergencies, go to the nearest emergency department.',
      },
    };
  }

  return {
    allowed: true,
    reason: 'public_information_only',
    patient_record_lookup: false,
    invoice_lookup: false,
  };
}
