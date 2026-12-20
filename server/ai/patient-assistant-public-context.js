function captureResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    json(value) { this.body = value; return value; },
    end(value) {
      if (typeof value === 'string') {
        try { this.body = JSON.parse(value); } catch { this.body = value; }
      } else this.body = value;
      return value;
    },
  };
}

export async function getPublicClinicContext() {
  const databaseUrl = String(process.env.DATABASE_URL || '').trim();
  if (!databaseUrl) throw new Error('public_clinic_database_unavailable');
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(databaseUrl);
  const [settings, doctors, services, workingHours] = await Promise.all([
    sql`SELECT clinic_name, phone, landline, email, address, whatsapp FROM public.clinic_settings ORDER BY id LIMIT 1`,
    sql`SELECT id, name, name_en, title, title_en FROM public.clinic_doctors WHERE active = true ORDER BY sort_order, name`,
    sql`SELECT id, name, name_en, description, description_en, duration_minutes FROM public.clinic_services WHERE active = true ORDER BY sort_order, name`,
    sql`SELECT weekday, enabled, start_time, end_time FROM public.clinic_working_hours ORDER BY weekday`,
  ]);
  return { settings: settings[0] || {}, doctors, services, workingHours };
}

export async function getPublicAvailability(params) {
  const module = await import('../../api/_public-scheduling.js');
  const handler = module.default;
  const res = captureResponse();
  await handler({
    method: 'GET',
    query: {
      doctor_id: params.doctorId,
      service_id: params.serviceId,
      date: params.date,
      mode: params.mode || 'clinic',
    },
  }, res);
  if (res.statusCode !== 200 || !res.body || typeof res.body !== 'object') {
    throw new Error('public_scheduling_unavailable');
  }
  return res.body;
}
