#!/usr/bin/env python3
"""Fail-closed contract for canonical Scheduling V2 ownership."""
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
schedule=(ROOT/"scheduling-v2.js").read_text(encoding="utf-8")
api=(ROOT/"api/_admin-appointments.js").read_text(encoding="utf-8")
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
 "doctor schedule rows are server-scoped": "doctor_id=${doctorScope}::uuid" in api,
 "doctor waiting list is server-scoped": "preferred_doctor_id=${doctorScope}::uuid" in api and "any(alternative_doctor_ids)" in api,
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
}
for n,ok in checks.items(): print(("PASS" if ok else "FAIL")+": "+n)
bad=[n for n,ok in checks.items() if not ok]
if bad: raise SystemExit("Scheduling contract gate failed: "+", ".join(bad))
print(f"Scheduling contract gate passed: {len(checks)}/{len(checks)}")
