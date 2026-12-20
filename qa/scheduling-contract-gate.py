#!/usr/bin/env python3
"""Fail-closed contract for canonical Scheduling V2 ownership."""
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
schedule=(ROOT/"scheduling-v2.js").read_text(encoding="utf-8")
api=(ROOT/"api/_admin-appointments.js").read_text(encoding="utf-8")
management=(ROOT/"admin-scheduling-management.js").read_text(encoding="utf-8")
public_api=(ROOT/"api/_public-scheduling.js").read_text(encoding="utf-8")
lazy=(ROOT/"qa/lazy-admin-modules.py").read_text(encoding="utf-8")
checks={
 "canonical scheduling source": "AZAAD_SCHEDULING_V2" in schedule and "Appwrite session" in schedule,
 "canonical scheduling API": "/api/admin-appointments?resource=scheduling" in schedule,
 "HttpOnly session boundary": "credentials:'include'" in schedule and "cache:'no-store'" in schedule,
 "Neon backend": "provider:'appwrite-neon'" in api,
 "appointment date/time": "appointment_date" in api and "appointment_time" in api,
 "waiting list boundary": "ADD_WAITING" in schedule and "ASSIGN_WAITING" in schedule,
 "scheduling is lazy-owned": '"schedules":' in lazy and "scheduling-v2.js" in lazy,
 "no legacy transform required": "TRANSFORM_STEPS=[]" in (ROOT/"qa/vercel-build.py").read_text(encoding="utf-8"),
 "UI sends explicit table contracts": all(f"&table={name}" in schedule for name in ("doctors","services","bookings","waiting")),
 "UI requests separate scheduling resources": "Promise.all([api(" in schedule and "bookings.rows||[]" in schedule,
 "doctor identity is resolved from authenticated staff row": "identity.staff.doctor_id" in api and "doctor_binding_required" in api,
 "doctor booking rows are server-scoped": "b.doctor_id=${doctorScope}::uuid" in api,
 "doctor schedule rows are server-scoped": "doctor_id=${schedulingDoctorScope}::uuid" in api,
 "doctor waiting list is server-scoped": "preferred_doctor_id=${schedulingDoctorScope}::uuid" in api and "${schedulingDoctorScope}::uuid=any(alternative_doctor_ids)" in api,
 "doctor patient search is denied server-side": "if(identity.role==='DOCTOR')return json(res,{error:'forbidden'},403)" in api,
 "doctor patient 360 API access is denied without row-level contract": "if(api==='patients' || api==='patient'){if(identity.role==='DOCTOR')return json(res,{error:'forbidden'},403)" in api,
 "doctor mutation controls are hidden in scheduling UI": "const canMutate=['OWNER','ADMIN','MANAGER','SECRETARY','RECEPTION']" in schedule and "${canMutate?" in schedule,
 "doctor write actions remain denied": "['OWNER','ADMIN','MANAGER','SECRETARY','RECEPTION'].includes(identity.role)" in api,
 "waiting list reads use real database statuses": "status in ('pending','contacted')" in api,
 "waiting list creation uses allowed status and source": "'pending',${Number(pos[0].position)},'manual',now()" in api,
 "booking creation uses allowed status": "appointment_time},'pending','unpaid'" in api,
 "no invalid scheduled booking status remains": "'scheduled'" not in api,
 "waiting conversion uses allowed booking status": "appointment_time},'pending','unpaid',now(),now())" in api,
 "waiting conversion uses allowed status and booking link": "status='converted',converted_booking_id=${b[0].id}" in api,
 "waiting assignment UI supplies doctor date and time": "data-wdate=" in schedule and "data-wtime=" in schedule and "data-wdoctor=" in schedule,
 "doctor filter change updates rendered bookings": "S.doctorFilter=$('sv2Doctor').value" in schedule and "onchange=" in schedule,
 "rendered bookings honor selected doctor": "S.bookings.filter(b=>!S.doctorFilter||String(b.doctor_id||'')===S.doctorFilter)" in schedule,
 "manager scope is server-derived from department and branch": "department,branch_id from public.clinic_staff" in api and "managerDepartment" in api and "managerBranchId" in api,
 "unassigned managers fail closed": "manager_scope_required" in api,
 "manager doctor scope filters active doctor staff by both dimensions": "s.branch_id=${managerBranchId}::uuid" in api and "lower(btrim(s.department))=lower(btrim(${managerDepartment}))" in api,
 "manager booking reads stay within branch and department": "b.doctor_id in (select s.doctor_id" in api and "managerDepartment" in api and "managerBranchId" in api,
 "manager waiting list reads stay within branch and department": "alternative_doctor_ids && array(select s.doctor_id" in api,
 "manager cannot create clinic-wide holidays": "manager_cannot_create_clinic_wide_holiday" in api,
 "global clinic hours and settings are owner/admin only": "SAVE_HOURS" in api and "SAVE_SETTINGS" in api and "OWNER','ADMIN" in api,
 "management runtime is lazily registered": "admin-scheduling-management.js" in lazy,
 "weekly schedule writes have privileged server role gate": "SAVE_SCHEDULE" in api and "OWNER" in api and "DOCTOR_WEEKLY_SCHEDULE_SAVED" in api,
 "dated exceptions support audited upsert": "SAVE_OVERRIDE" in api and "DOCTOR_SCHEDULE_OVERRIDE_SAVED" in api and "clinic_audit_events" in api,
 "existing dated exceptions can be edited from the management UI": "data-edit-override" in management and "renderOverrideForm(doctorId,existing)" in management,
 "exception editor restores saved values and keeps the original date key": "current.override_date||localDate()" in management and "current.reason||''" in management and "current.start_time||'13:00'" in management and "override_date:current.override_date||$('overrideDate').value" in management,
 "editing an exception does not silently move its date": "const dateControl=current.id?'disabled'" in management,
 "date validator uses a real digit pattern": r"/^\d{4}-\d{2}-\d{2}$/" in api,
 "time validator uses a real digit pattern": r"/^(\d{2}):(\d{2})(?::\d{2})?$/" in api,
 "clinic holidays support scoped read and audited create/update": "if(table==='holidays')" in api and "SAVE_HOLIDAY" in api and "CLINIC_HOLIDAY_CREATED" in api,
 "holiday cancellation retains row rather than hard delete": "CANCEL_HOLIDAY" in api and "closed=false" in api and "delete from public.clinic_holidays" not in api.lower(),
 "clinic hours support audited weekday upsert": "SAVE_HOURS" in api and "CLINIC_WORKING_HOURS_SAVED" in api,
 "clinic settings have privileged read and audited safe-field update": "if(table==='settings')" in api and "SAVE_SETTINGS" in api and "CLINIC_SETTINGS_UPDATED" in api,
 "appointment duration remains owned by doctor weekly schedules": "slot_minutes=coalesce(${fields.slot_minutes},slot_minutes)" in api and "Appointment duration is managed per doctor in Weekly Schedules." in management and "['slot_minutes'" not in management,
 "structured bank account fields are excluded from settings read and write": "bank_name" not in api[api.index("if(table==='settings')"):api.index("if(table==='waiting')")] and "bank_account_number" not in api[api.index("if(action==='SAVE_SETTINGS')"):api.index("if(action==='BOOK')" )],
 "payment instructions are redacted from settings audit snapshots": "to_jsonb(before)-'payment_instructions_ar'-'payment_instructions_en'" in api and "to_jsonb(saved)-'payment_instructions_ar'-'payment_instructions_en'" in api,
 "scheduling management uses same-origin Appwrite cookie API": "credentials:'include'" in management and "/api/admin-appointments?resource=scheduling" in management,
 "scheduling management resolves only top-level admin navigation state": "document.querySelector('.admin-tree .tab.active')" in management and "document.querySelector('.tab.active')" not in management,
 "holiday UI supports editing existing records": "data-edit-holiday" in management and "id:current.id" in management,
 "holiday edit form safely restores existing notes": "esc(current.notes||'')" in management and "esc(current.name||'')" in management,
 "scheduling management has no browser database provider": "supabase" not in management.lower() and ".from(" not in management,
 "schedule and holiday changes are server audited": "DOCTOR_WEEKLY_SCHEDULE_SAVED" in api and "CLINIC_HOLIDAY_UPDATED" in api,
 "public slot availability reads clinic opening hours": "clinic_working_hours" in public_api and "clinicHoursRows" in public_api,
 "public slots are intersected with clinic hours": "Math.max(doctorStart, clinicStart)" in public_api and "Math.min(doctorEnd, clinicEnd)" in public_api,
 "public slots exclude both clinic and doctor breaks": "breaks.some(([breakStart, breakEnd])" in public_api,
}
for n,ok in checks.items(): print(("PASS" if ok else "FAIL")+": "+n)
bad=[n for n,ok in checks.items() if not ok]
if bad: raise SystemExit("Scheduling contract gate failed: "+", ".join(bad))
print(f"Scheduling contract gate passed: {len(checks)}/{len(checks)}")
