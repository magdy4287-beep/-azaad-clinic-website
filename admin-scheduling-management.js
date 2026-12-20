/* AZAAD — audited clinic scheduling administration
 * Owns weekly doctor schedules, dated overrides, clinic holidays,
 * clinic-wide opening hours and safe clinic configuration fields.
 * Every write is server-authorized and committed with a clinic_audit_events row.
 */
(() => {
  'use strict';
  const API='/api/admin-appointments?resource=scheduling';
  const state={doctors:[],schedules:[],overrides:[],holidays:[],hours:[],settings:null,active:''};
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const role=()=>String(window.AZAAD?.state?.currentRole||window.AZAAD?.state?.role||document.body.dataset.role||'').toUpperCase();
  const canManage=()=>['OWNER','ADMIN','MANAGER'].includes(role());
  const canManageClinicConfig=()=>['OWNER','ADMIN'].includes(role());
  const ar=()=>!String(document.documentElement.lang||'').toLowerCase().startsWith('en');
  const days=()=>ar()?['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const localDate=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  const addDays=(date,n)=>{const d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
  const msg=(text)=>{let node=$('azaadScheduleNotice');if(!node){node=document.createElement('div');node.id='azaadScheduleNotice';node.className='muted';const host=document.querySelector('.admin-content')||document.body;host.prepend(node);}node.textContent=text;};
  async function request(table,params={}){const q=new URLSearchParams({table,...params});const r=await fetch(API+'&'+q.toString(),{credentials:'include',cache:'no-store',headers:{Accept:'application/json'}});const b=await r.json().catch(()=>({}));if(!r.ok)throw new Error(b.error||('HTTP '+r.status));return b;}
  async function mutate(action,body){if(!canManage())throw new Error('forbidden');const r=await fetch(API,{method:'POST',credentials:'include',cache:'no-store',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({action,...body})});const b=await r.json().catch(()=>({}));if(!r.ok)throw new Error(b.error||('HTTP '+r.status));return b;}
  async function loadDoctors(){const b=await request('doctors');state.doctors=Array.isArray(b.rows)?b.rows:[];return state.doctors;}
  async function loadSchedules(){await loadDoctors();const from=localDate(),to=addDays(from,120);const [b,o]=await Promise.all([request('schedules'),request('overrides',{from,to})]);state.schedules=Array.isArray(b.rows)?b.rows:[];state.overrides=Array.isArray(o.rows)?o.rows:[];renderSchedules();}
  function renderSchedules(){
    const select=$('scheduleDoctor'),root=$('scheduleEditor');if(!select||!root)return;
    const previous=select.value;select.innerHTML='<option value="">'+(ar()?'اختر الطبيب':'Choose doctor')+'</option>'+state.doctors.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join('');
    if(state.doctors.some(d=>String(d.id)===previous))select.value=previous;else if(state.doctors.length===1)select.value=state.doctors[0].id;
    if(!select.value){root.innerHTML='<div class="empty">'+(ar()?'اختر الطبيب لعرض جدوله الأسبوعي.':'Choose a doctor to view the weekly schedule.')+'</div>';return;}
    const doctorId=select.value,rows=state.schedules.filter(x=>String(x.doctor_id)===doctorId);
    const dayNames=days();
    const weekly='<div class="card"><h3>'+(ar()?'الجدول الأسبوعي':'Weekly schedule')+'</h3><p class="muted">'+(ar()?'يتم حفظ كل يوم بشكل مستقل مع تسجيل التغيير في سجل التدقيق.':'Each weekday is saved independently and audited.')+'</p><div class="items">'+dayNames.map((day,i)=>{const x=rows.find(r=>Number(r.weekday)===i)||{};return '<div class="list-row" data-weekday="'+i+'"><strong>'+day+'</strong><label><input type="checkbox" data-field="enabled" '+(x.enabled===false?'':'checked')+'> '+(ar()?'مفتوح':'Open')+'</label><label>'+(ar()?'من':'From')+' <input type="time" data-field="start_time" value="'+esc(String(x.start_time||'13:00').slice(0,5))+'"></label><label>'+(ar()?'إلى':'To')+' <input type="time" data-field="end_time" value="'+esc(String(x.end_time||'22:00').slice(0,5))+'"></label><label>'+(ar()?'بداية البريك':'Break start')+' <input type="time" data-field="break_start" value="'+esc(String(x.break_start||'').slice(0,5))+'"></label><label>'+(ar()?'نهاية البريك':'Break end')+' <input type="time" data-field="break_end" value="'+esc(String(x.break_end||'').slice(0,5))+'"></label><label>'+(ar()?'مدة الموعد':'Slot min')+' <input type="number" min="5" max="240" step="5" data-field="slot_minutes" value="'+esc(x.slot_minutes??60)+'"></label><label>'+(ar()?'فاصل':'Buffer')+' <input type="number" min="0" max="120" data-field="buffer_minutes" value="'+esc(x.buffer_minutes??0)+'"></label><label>'+(ar()?'الحد اليومي':'Daily max')+' <input type="number" min="1" data-field="max_daily_bookings" value="'+esc(x.max_daily_bookings??'')+'"></label><label>'+(ar()?'النمط':'Mode')+' <select data-field="mode"><option value="both" '+(x.mode==='online'||x.mode==='clinic'?'':'selected')+'>Both</option><option value="clinic" '+(x.mode==='clinic'?'selected':'')+'>Clinic</option><option value="online" '+(x.mode==='online'?'selected':'')+'>Online</option></select></label><button type="button" class="btn btn-primary" data-save-week="'+i+'" '+(canManage()?'':'disabled')+'>'+(ar()?'حفظ اليوم':'Save day')+'</button></div>';}).join('')+'</div></div>';
    const overrides=state.overrides.filter(x=>String(x.doctor_id)===doctorId);
    const exception='<div class="card"><div class="panel-head"><h3>'+(ar()?'استثناءات الأيام':'Date exceptions')+'</h3><button type="button" class="btn btn-secondary" id="addScheduleOverride" '+(canManage()?'':'hidden')+'>'+(ar()?'إضافة استثناء':'Add exception')+'</button></div><div id="scheduleOverrideForm"></div><div class="items">'+overrides.map(x=>'<div class="list-row"><strong>'+esc(x.override_date)+'</strong><span>'+esc(x.type==='closed'?(ar()?'إغلاق':'Closed'):(String(x.start_time||'').slice(0,5)+' – '+String(x.end_time||'').slice(0,5)))+'</span><span>'+esc(x.reason||'')+'</span></div>').join('')+'</div></div>';
    root.innerHTML=weekly+exception;
    root.querySelectorAll('[data-save-week]').forEach(button=>button.addEventListener('click',async()=>{const row=button.closest('[data-weekday]'),get=k=>row.querySelector('[data-field="'+k+'"]');const body={doctor_id:doctorId,weekday:Number(button.dataset.saveWeek),enabled:get('enabled').checked,start_time:get('start_time').value,end_time:get('end_time').value,break_start:get('break_start').value,break_end:get('break_end').value,slot_minutes:Number(get('slot_minutes').value),buffer_minutes:Number(get('buffer_minutes').value),max_daily_bookings:get('max_daily_bookings').value,mode:get('mode').value};button.disabled=true;try{await mutate('SAVE_SCHEDULE',body);msg(ar()?'تم حفظ الجدول الأسبوعي وتسجيله في سجل التدقيق.':'Weekly schedule saved and audited.');await loadSchedules();}catch(e){msg(e.message);}finally{button.disabled=false;}}));
    $('addScheduleOverride')?.addEventListener('click',()=>renderOverrideForm(doctorId));
  }
  function renderOverrideForm(doctorId){
    const root=$('scheduleOverrideForm');if(!root)return;
    root.innerHTML='<div class="card"><label>'+(ar()?'التاريخ':'Date')+' <input type="date" id="overrideDate" min="'+localDate()+'" value="'+localDate()+'"></label><label>'+(ar()?'النوع':'Type')+' <select id="overrideType"><option value="closed">'+(ar()?'إغلاق اليوم':'Closed')+'</option><option value="custom">'+(ar()?'ساعات مخصصة':'Custom hours')+'</option></select></label><div id="overrideTimes" hidden><label>From <input type="time" id="overrideStart" value="13:00"></label><label>To <input type="time" id="overrideEnd" value="22:00"></label><label>Break <input type="time" id="overrideBreakStart"></label><label>Break end <input type="time" id="overrideBreakEnd"></label></div><label>'+(ar()?'السبب':'Reason')+' <input id="overrideReason" maxlength="1000"></label><button class="btn btn-primary" id="saveOverride" type="button">'+(ar()?'حفظ الاستثناء':'Save exception')+'</button></div>';
    $('overrideType').addEventListener('change',()=>{$('overrideTimes').hidden=$('overrideType').value!=='custom';});
    $('saveOverride').addEventListener('click',async()=>{const b=$('saveOverride');b.disabled=true;try{await mutate('SAVE_OVERRIDE',{doctor_id:doctorId,override_date:$('overrideDate').value,type:$('overrideType').value,start_time:$('overrideStart')?.value,end_time:$('overrideEnd')?.value,break_start:$('overrideBreakStart')?.value,break_end:$('overrideBreakEnd')?.value,reason:$('overrideReason').value});msg(ar()?'تم حفظ الاستثناء.':'Exception saved.');await loadSchedules();}catch(e){msg(e.message);b.disabled=false;}});
  }
  async function loadHolidays(){await loadDoctors();const b=await request('holidays');state.holidays=Array.isArray(b.rows)?b.rows:[];renderHolidays();}
  function renderHolidays(){
    const root=$('holidayList');if(!root)return;
    root.innerHTML=state.holidays.map(h=>'<div class="list-row"><div><strong>'+esc(h.name)+'</strong><div class="muted">'+esc(h.start_date)+' → '+esc(h.end_date)+' · '+esc(h.applies_to==='clinic'?(ar()?'العيادة بالكامل':'Whole clinic'):(state.doctors.find(d=>d.id===h.doctor_id)?.name||'Doctor'))+'</div></div><span>'+ (h.closed? (ar()?'مفعّل':'Active'):(ar()?'ملغى':'Cancelled'))+'</span>'+(canManage()&&h.closed&&(role()!=='MANAGER'||h.applies_to==='doctor')?'<button type="button" class="btn btn-secondary" data-cancel-holiday="'+esc(h.id)+'">'+(ar()?'إلغاء الإغلاق':'Cancel closure')+'</button>':'')+'</div>').join('')||'<div class="empty">'+(ar()?'لا توجد عطلات مسجلة.':'No holidays recorded.')+'</div>';
    $('addHoliday')?.toggleAttribute('hidden',!canManage());
    if($('addHoliday'))$('addHoliday').onclick=openHolidayForm;
    root.querySelectorAll('[data-cancel-holiday]').forEach(b=>b.addEventListener('click',async()=>{if(!confirm(ar()?'سيتم إلغاء الإغلاق مع الاحتفاظ بسجله. متابعة؟':'Cancel this closure but retain its audit history?'))return;b.disabled=true;try{await mutate('CANCEL_HOLIDAY',{id:b.dataset.cancelHoliday});msg(ar()?'تم إلغاء الإغلاق.':'Closure cancelled.');await loadHolidays();}catch(e){msg(e.message);b.disabled=false;}}));
  }
  function openHolidayForm(){
    const root=$('holidayList');if(!root)return;
    const form=document.createElement('div');form.className='card';form.id='holidayEditor';
    form.innerHTML='<h3>'+(ar()?'إضافة عطلة أو إغلاق':'Add holiday or closure')+'</h3><label>'+(ar()?'الاسم':'Name')+' <input id="holidayName" maxlength="200" required></label><label>'+(ar()?'الاسم بالإنجليزية':'English name')+' <input id="holidayNameEn" maxlength="200"></label><label>'+(ar()?'من تاريخ':'Start date')+' <input type="date" id="holidayStart" value="'+localDate()+'" required></label><label>'+(ar()?'إلى تاريخ':'End date')+' <input type="date" id="holidayEnd" value="'+localDate()+'" required></label><label>'+(ar()?'النطاق':'Applies to')+' <select id="holidayScope"><option value="doctor">'+(ar()?'طبيب محدد':'Specific doctor')+'</option>'+(role()==='MANAGER'?'':'<option value="clinic">'+(ar()?'العيادة بالكامل':'Whole clinic')+'</option>')+'</select></label><label id="holidayDoctorWrap" hidden>'+(ar()?'الطبيب':'Doctor')+' <select id="holidayDoctor">'+state.doctors.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name)+'</option>').join('')+'</select></label><label>'+(ar()?'ملاحظات':'Notes')+' <textarea id="holidayNotes" maxlength="2000"></textarea></label><div class="top-actions"><button type="button" class="btn btn-primary" id="saveHoliday">'+(ar()?'حفظ العطلة':'Save holiday')+'</button><button type="button" class="btn btn-secondary" id="cancelHolidayForm">'+(ar()?'إلغاء':'Close')+'</button></div>';
    root.prepend(form);$('holidayScope').addEventListener('change',()=>{$('holidayDoctorWrap').hidden=$('holidayScope').value!=='doctor';});
    $('cancelHolidayForm').addEventListener('click',()=>form.remove());
    $('saveHoliday').addEventListener('click',async()=>{const b=$('saveHoliday');b.disabled=true;const scope=$('holidayScope').value;try{await mutate('SAVE_HOLIDAY',{name:$('holidayName').value,name_en:$('holidayNameEn').value,start_date:$('holidayStart').value,end_date:$('holidayEnd').value,applies_to:scope,doctor_id:scope==='doctor'?$('holidayDoctor').value:null,notes:$('holidayNotes').value,closed:true});msg(ar()?'تم حفظ العطلة.':'Holiday saved.');await loadHolidays();}catch(e){msg(e.message);b.disabled=false;}});
  }
  async function loadHours(){const b=await request('hours');state.hours=Array.isArray(b.rows)?b.rows:[];renderHours();}
  function renderHours(){
    const root=$('hoursList');if(!root)return;const dayNames=days();
    root.innerHTML='<div class="items">'+dayNames.map((day,i)=>{const h=state.hours.find(x=>Number(x.weekday)===i)||{};return '<div class="list-row" data-hours-day="'+i+'"><strong>'+day+'</strong><label><input type="checkbox" data-field="enabled" '+(h.enabled===false?'':'checked')+'> '+(ar()?'مفتوح':'Open')+'</label><label>From <input type="time" data-field="start_time" value="'+esc(String(h.start_time||'10:00').slice(0,5))+'"></label><label>To <input type="time" data-field="end_time" value="'+esc(String(h.end_time||'22:00').slice(0,5))+'"></label><label>Break <input type="time" data-field="break_start" value="'+esc(String(h.break_start||'').slice(0,5))+'"></label><label>Break end <input type="time" data-field="break_end" value="'+esc(String(h.break_end||'').slice(0,5))+'"></label></div>';}).join('')+'</div>';
    $('saveHours')?.toggleAttribute('disabled',!canManageClinicConfig());
    if($('saveHours'))$('saveHours').onclick=async()=>{const button=$('saveHours');button.disabled=true;try{for(const row of root.querySelectorAll('[data-hours-day]')){const get=k=>row.querySelector('[data-field="'+k+'"]');await mutate('SAVE_HOURS',{weekday:Number(row.dataset.hoursDay),enabled:get('enabled').checked,start_time:get('start_time').value,end_time:get('end_time').value,break_start:get('break_start').value,break_end:get('break_end').value});}msg(ar()?'تم حفظ ساعات العمل لكل أيام الأسبوع.':'Clinic hours saved for all weekdays.');await loadHours();}catch(e){msg(e.message);}finally{button.disabled=!canManageClinicConfig();}};
  }
  const settingsFields=[['clinic_name','اسم العيادة'],['tagline','الوصف المختصر'],['tagline_en','Tagline (English)'],['phone','الهاتف'],['landline','الأرضي'],['email','البريد الإلكتروني'],['management_email','Management email'],['finance_email','Finance email'],['address','العنوان'],['whatsapp','WhatsApp'],['facebook_url','Facebook URL'],['linkedin_url','LinkedIn URL'],['instagram_url','Instagram URL'],['tiktok_url','TikTok URL'],['logo_url','Logo URL'],['hero_image_url','Hero image URL'],['slot_minutes','المدة الافتراضية للموعد (دقيقة)'],['booking_notice','تعليمات الحجز'],['booking_notice_en','Booking notice (English)'],['payment_instructions_ar','تعليمات الدفع بالعربية'],['payment_instructions_en','Payment instructions (English)']];
  async function loadSettings(){const b=await request('settings');state.settings=b.settings||{};renderSettings();}
  function renderSettings(){
    const root=$('settingsForm');if(!root)return;const s=state.settings||{};
    root.innerHTML='<div class="grid">'+settingsFields.map(([key,label])=>'<label>'+esc(label)+(key.includes('notice')||key.includes('instructions')||key==='address'||key==='tagline'?'<textarea data-setting="'+key+'" rows="3">'+esc(s[key]||'')+'</textarea>':'<input data-setting="'+key+'" '+(key==='slot_minutes'?'type="number" min="5" max="240"':'type="text"')+' value="'+esc(s[key]??(key==='slot_minutes'?60:''))+'">')+'</label>').join('')+'</div>';
    $('saveSettings')?.toggleAttribute('disabled',!canManageClinicConfig());
    if($('saveSettings'))$('saveSettings').onclick=async()=>{const button=$('saveSettings');button.disabled=true;const settings={};root.querySelectorAll('[data-setting]').forEach(el=>settings[el.dataset.setting]=el.dataset.setting==='slot_minutes'?Number(el.value):el.value);try{await mutate('SAVE_SETTINGS',{settings});msg(ar()?'تم حفظ إعدادات العيادة وتسجيل التغيير.':'Clinic settings saved and audited.');await loadSettings();}catch(e){msg(e.message);}finally{button.disabled=!canManage();}};
  }
  async function activate(panel){
    state.active=panel;
    try{
      if(panel==='schedules'){await loadSchedules();const select=$('scheduleDoctor');if(select)select.onchange=renderSchedules;}
      if(panel==='holidays')await loadHolidays();
      if(panel==='hours')await loadHours();
      if(panel==='settings'){if(!canManageClinicConfig()){const root=$('settingsForm');if(root)root.textContent='forbidden';return;}await loadSettings();}
    }catch(e){msg(e.message);}
  }
  window.addEventListener('azaad:admin-panel-activated',event=>{const panel=event.detail?.panel;if(['schedules','holidays','hours','settings'].includes(panel))void activate(panel);});
  window.addEventListener('azaad:admin-authenticated',()=>{const p=state.active;if(p)void activate(p);});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{const p=document.querySelector('.tab.active')?.dataset.panel;if(p&&['schedules','holidays','hours','settings'].includes(p))void activate(p);},{once:true});
  else {const p=document.querySelector('.tab.active')?.dataset.panel;if(p&&['schedules','holidays','hours','settings'].includes(p))void activate(p);}
  window.AZAAD_SCHEDULING_ADMIN={activate,refresh:()=>activate(state.active)};
})();
