const WEEKDAYS = {
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLocaleLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function includesAny(value, terms) { return terms.some((term) => value.includes(term)); }
function localeName(item, locale) { return locale === 'en' ? (item.name_en || item.name || '') : (item.name || item.name_en || ''); }

function categoryFor(message) {
  const value = normalize(message);
  if (includesAny(value, ['مواعيد العمل', 'ساعات العمل', 'مفتوح', 'تفتح', 'تغلق', 'working hours', 'opening hours', 'business hours', 'when are you open'])) return 'hours';
  const hasDate = /\b20\d{2}-\d{2}-\d{2}\b/.test(String(message || ''));
  if (includesAny(value, ['مواعيد متاحه', 'موعد متاح', 'مواعيد', 'موعد', 'حجز', 'availability', 'appointment', 'appointments', 'available slot', 'appointment slot']) || (hasDate && includesAny(value, ['مواعيد', 'موعد', 'appointment', 'slot']))) return 'availability';
  if (includesAny(value, ['رقم التواصل', 'التواصل', 'رقم الهاتف', 'رقم التليفون', 'العنوان', 'واتساب', 'البريد الالكتروني', 'contact', 'phone', 'address', 'whatsapp', 'email'])) return 'contact';
  if (includesAny(value, ['الاطباء', 'الطبيب', 'الدكتور', 'دكتور', 'طبيب', 'doctors', 'doctor', 'physician'])) return 'doctors';
  if (includesAny(value, ['الخدمات', 'الخدمه', 'الخدمات الطبيه', 'تخصصات', 'services', 'service', 'treatments', 'specialties'])) return 'services';
  return 'overview';
}
function formatHours(rows, locale) {
  const active = (rows || []).filter((row) => row.enabled === true);
  if (!active.length) return locale === 'en' ? 'Clinic working hours are not currently published. Please contact the clinic directly.' : 'مواعيد العمل غير منشورة حاليًا. يرجى التواصل مع العيادة مباشرة.';
  return active.map((row) => {
    const day = WEEKDAYS[locale][Number(row.weekday)] || String(row.weekday);
    return day + ': ' + String(row.start_time || '').slice(0, 5) + '–' + String(row.end_time || '').slice(0, 5);
  }).join('\n');
}

export function extractAvailabilityRequest(message, context) {
  const value = normalize(message);
  if (!includesAny(value, ['مواعيد', 'موعد', 'حجز', 'appointment', 'availability', 'slot'])) return null;
  const date = String(message || '').match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (!date) return null;
  const dateValue = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(dateValue.getTime()) || dateValue.toISOString().slice(0, 10) !== date) return null;
  const matchPublicEntity = (items) => {
    const matches = (items || []).flatMap((item) => [item.name, item.name_en]
      .map((name) => normalize(name).replace(/^(?:dr|doctor|دكتور|الدكتور|د)\\s+/, ''))
      .filter((name) => name && value.includes(name))
      .map((name) => ({ item, length: name.length })));
    if (!matches.length) return null;
    const longest = Math.max(...matches.map((match) => match.length));
    const best = new Set(matches.filter((match) => match.length === longest).map((match) => match.item));
    return best.size === 1 ? [...best][0] : null;
  };
  const doctor = matchPublicEntity(context?.doctors);
  const service = matchPublicEntity(context?.services);
  if (!doctor || !service) return null;
  return { doctorId: doctor.id, serviceId: service.id, date, mode: 'clinic' };
}

export function buildPublicAnswer({ message, locale = 'ar', context = {}, availability = null }) {
  const lang = locale === 'en' ? 'en' : 'ar';
  const category = categoryFor(message);
  const settings = context.settings || {};
  const services = context.services || [];
  const doctors = context.doctors || [];

  if (category === 'services') {
    const lines = services.map((item) => {
      const name = localeName(item, lang);
      const description = lang === 'en' ? (item.description_en || item.description || '') : (item.description || item.description_en || '');
      return '• ' + name + (description ? ' — ' + description : '');
    });
    return { category, message: lines.length ? (lang === 'en' ? 'Available clinic services:\n' : 'الخدمات المتاحة في العيادة:\n') + lines.join('\n') : (lang === 'en' ? 'Clinic services are not currently published. Please contact the clinic.' : 'الخدمات غير منشورة حاليًا. يرجى التواصل مع العيادة.') };
  }
  if (category === 'hours') return { category, message: (lang === 'en' ? 'Published clinic working hours:\n' : 'مواعيد العمل المنشورة للعيادة:\n') + formatHours(context.workingHours, lang) };
  if (category === 'contact') {
    const fields = [
      [lang === 'en' ? 'Phone' : 'الهاتف', settings.phone || settings.landline],
      [lang === 'en' ? 'WhatsApp' : 'واتساب', settings.whatsapp],
      [lang === 'en' ? 'Email' : 'البريد الإلكتروني', settings.email],
      [lang === 'en' ? 'Address' : 'العنوان', settings.address],
    ].filter((entry) => entry[1]);
    return { category, message: fields.length ? (lang === 'en' ? 'Public clinic contact details:\n' : 'بيانات التواصل العامة للعيادة:\n') + fields.map((entry) => '• ' + entry[0] + ': ' + entry[1]).join('\n') : (lang === 'en' ? 'Public contact details are not currently available. Please check the clinic website.' : 'بيانات التواصل غير متاحة حاليًا. يرجى مراجعة موقع العيادة.') };
  }
  if (category === 'doctors') {
    const lines = doctors.map((item) => {
      const name = localeName(item, lang);
      const title = lang === 'en' ? (item.title_en || item.title || '') : (item.title || item.title_en || '');
      return '• ' + name + (title ? ' — ' + title : '');
    });
    return { category, message: lines.length ? (lang === 'en' ? 'Doctors listed by the clinic:\n' : 'الأطباء المعلن عنهم بالعيادة:\n') + lines.join('\n') : (lang === 'en' ? 'Doctor information is not currently published.' : 'بيانات الأطباء غير منشورة حاليًا.') };
  }
  if (category === 'availability') {
    if (!availability) return {
      category,
      message: lang === 'en'
        ? 'To check available appointments, send the doctor name, service name, and a date in YYYY-MM-DD format. I only check availability; I do not create, change, or cancel bookings.'
        : 'للتحقق من المواعيد المتاحة، أرسل اسم الطبيب واسم الخدمة وتاريخًا بصيغة YYYY-MM-DD. أستطيع التحقق من الإتاحة فقط ولا أنشئ أو أعدل أو ألغي الحجوزات.',
    };
    const slots = (availability.slots || []).slice(0, 12).map((slot) => String(slot).slice(0, 5));
    return { category, message: slots.length
      ? (lang === 'en' ? 'Available appointments on ' + availability.date + ' for ' + availability.doctorName + ' — ' + availability.serviceName + ': ' + slots.join(', ') + '. Availability can change until a booking is confirmed.' : 'المواعيد المتاحة يوم ' + availability.date + ' لدى ' + availability.doctorName + ' لخدمة ' + availability.serviceName + ': ' + slots.join('، ') + '. قد تتغير الإتاحة حتى تأكيد الحجز.')
      : (lang === 'en' ? 'No available appointments were returned for ' + availability.date + ' with ' + availability.doctorName + '. Try another date.' : 'لا توجد مواعيد متاحة حسب الجدول الحالي يوم ' + availability.date + ' لدى ' + availability.doctorName + '. يمكنك تجربة تاريخ آخر.') };
  }
  return { category: 'overview', message: lang === 'en'
    ? 'I can help with ' + (settings.clinic_name || 'the clinic') + ' services, doctors, working hours, contact details, and appointment availability. I cannot provide medical records or invoices; these can only be requested and received in person at the clinic after identity verification.'
    : 'يمكنني مساعدتك بمعلومات ' + (settings.clinic_name || 'العيادة') + ' والخدمات والأطباء ومواعيد العمل والتواصل والمواعيد المتاحة. لا أستطيع عرض السجلات الطبية أو الفواتير؛ يمكن طلبها واستلامها داخل العيادة فقط بعد التحقق من الهوية.' };
}
