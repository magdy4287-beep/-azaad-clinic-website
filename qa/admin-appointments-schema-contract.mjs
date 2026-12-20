import { neon } from '@neondatabase/serverless';
import { readFile } from 'node:fs/promises';

const calendarSource = await readFile(new URL('../admin-calendar-center.js', import.meta.url), 'utf8');
const adminSource = await readFile(new URL('../admin.js', import.meta.url), 'utf8');
for (const [label, source, needle] of [
  ['calendar month view', calendarSource, 'data-calendar-view="month"'],
  ['calendar week view', calendarSource, 'data-calendar-view="week"'],
  ['calendar day view', calendarSource, 'data-calendar-view="day"'],
  ['calendar doctor filter', calendarSource, 'calendarDoctorFilter'],
  ['calendar status filter', calendarSource, 'calendarStatusFilter'],
  ['calendar search filter', calendarSource, 'calendarSearchFilter'],
  ['calendar bilingual labels', calendarSource, "document.documentElement.lang"],
  ['calendar booking click-through-free privacy-safe rendering', calendarSource, 'patient_name'],
  ['admin booking pagination', adminSource, 'has_more'],
  ['admin booking page offset', adminSource, 'offset=']
]) {
  if (!source.includes(needle)) throw new Error(`FAIL-CLOSED: missing Calendar contract: ${label}`);
}

const apiSource = await readFile(new URL('../api/_admin-appointments.js', import.meta.url), 'utf8');
for (const [label, needle] of [
  ['admin appointments offset pagination', 'requestedOffset'],
  ['admin appointments has-more metadata', 'has_more:hasMore'],
  ['stable pagination tie-breaker', 'b.id asc']
]) {
  if (!apiSource.includes(needle)) throw new Error(`FAIL-CLOSED: missing Admin API pagination contract: ${label}`);
}


for (const [label, needle] of [
  ['active staff account boundary', "and account_status='active'"],
  ['required waiting-list date validation', 'if(!patientId||!body.service_id||!body.requested_date)'],
  ['daily reconciliation partial unique index target', 'on conflict(report_date,staff_id) where staff_id is not null do update']
]) {
  if (!apiSource.includes(needle)) throw new Error(`FAIL-CLOSED: missing Admin API contract: ${label}`);
}

const databaseUrl = String(process.env.DATABASE_URL || '').trim();
if (!databaseUrl) throw new Error('FAIL-CLOSED: DATABASE_URL is required for Admin schema certification.');

const sql = neon(databaseUrl);
const checks = [
  ['service catalogue read', () => sql`select id,name,name_en,description,description_en,price,duration_minutes,category,active,sort_order,created_at,updated_at from public.clinic_services limit 0`],
  ['service catalogue create', () => sql`explain insert into public.clinic_services(name,name_en,description,description_en,price,duration_minutes,category,active,sort_order,created_at,updated_at) values('Contract service','Contract service','', '',0,60,'',true,0,now(),now())`],
  ['service catalogue update', () => sql`explain update public.clinic_services set name='Contract service',name_en='Contract service',description='',description_en='',price=0,duration_minutes=60,category='',active=true,sort_order=0,updated_at=now() where id='00000000-0000-0000-0000-000000000000'::uuid`],
  ['doctor service override read', () => sql`select s.id as service_id,s.name,s.name_en,s.duration_minutes,s.active,coalesce(o.enabled,true) as enabled from public.clinic_services s left join public.clinic_doctor_service_overrides o on o.service_id=s.id and o.doctor_id='00000000-0000-0000-0000-000000000000'::uuid limit 0`],
  ['doctor service override disable', () => sql`explain insert into public.clinic_doctor_service_overrides(doctor_id,service_id,enabled,updated_at) values('00000000-0000-0000-0000-000000000000'::uuid,'00000000-0000-0000-0000-000000000000'::uuid,false,now()) on conflict(doctor_id,service_id) do update set enabled=false,updated_at=now()`],
  ['patient demographics read', () => sql`select p.id,p.mrn,p.patient_name,p.patient_phone,p.patient_phone_normalized,p.patient_email,p.date_of_birth,p.gender,p.notes,p.marital_status,p.residence,p.active,p.created_at,p.updated_at,mp.height_cm,mp.weight_kg from public.clinic_patients p left join public.clinic_patient_medical_profiles mp on mp.patient_id=p.id limit 0`],
  ['patient demographics update', () => sql`explain update public.clinic_patients set patient_name='Contract Patient',patient_phone='+10000000000',patient_phone_normalized='+10000000000',patient_email=null,date_of_birth=null,gender=null,marital_status=null,residence=null,updated_at=now() where id='00000000-0000-0000-0000-000000000000'::uuid`],
  ['patient medical profile upsert', () => sql`explain insert into public.clinic_patient_medical_profiles(patient_id,height_cm,weight_kg,updated_by,updated_at) values('00000000-0000-0000-0000-000000000000'::uuid,null,null,'00000000-0000-0000-0000-000000000000'::uuid,now()) on conflict(patient_id) do update set height_cm=excluded.height_cm,weight_kg=excluded.weight_kg,updated_by=excluded.updated_by,updated_at=now()`],
  ['patient audit write', () => sql`explain insert into public.clinic_audit_log(actor_staff_id,action,entity_type,entity_id,before_data,after_data) values('00000000-0000-0000-0000-000000000000'::uuid,'PATIENT_DEMOGRAPHICS_UPDATED','clinic_patient','00000000-0000-0000-0000-000000000000','{}'::jsonb,'{}'::jsonb)`],
  ['daily reconciliation upsert', () => sql`explain insert into public.clinic_daily_reconciliations(report_date,staff_id,employee_name,job_title,closed_at,appointment_count,cancelled_count,completed_count,no_show_count,invoice_count,invoiced_total,collected_total,outstanding_total,expense_total,ai_summary) values('2026-12-20','00000000-0000-0000-0000-000000000000'::uuid,'Contract','ADMIN',now(),0,0,0,0,0,0,0,0,0,'') on conflict(report_date,staff_id) where staff_id is not null do update set closed_at=excluded.closed_at,appointment_count=excluded.appointment_count,cancelled_count=excluded.cancelled_count,completed_count=excluded.completed_count,no_show_count=excluded.no_show_count,invoice_count=excluded.invoice_count,invoiced_total=excluded.invoiced_total,collected_total=excluded.collected_total,outstanding_total=excluded.outstanding_total,expense_total=excluded.expense_total,ai_summary=excluded.ai_summary`],
  ['waiting-list insert with required date', () => sql`explain insert into public.clinic_waiting_list(patient_id,preferred_doctor_id,service_id,requested_date,priority,reason,patient_phone_snapshot,status,position,source,created_at) values('00000000-0000-0000-0000-000000000000'::uuid,null,'00000000-0000-0000-0000-000000000000'::uuid,'2026-12-20','normal',null,'+10000000000','waiting',1,'admin',now())`],
  ['platform audit event insert', () => sql`explain insert into public.clinic_audit_events(actor_user_id,actor_staff_id,actor_role,action,entity_type,entity_id,details) values('00000000-0000-0000-0000-000000000000'::uuid,'00000000-0000-0000-0000-000000000000'::uuid,'ADMIN','CONTRACT','contract',null,'{}'::jsonb)`]
];

for (const [name, run] of checks) {
  await run();
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`Admin appointment schema contract: PASS (${checks.length} checks)\n`);
