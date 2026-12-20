/*
 * AZAAD Admin Calendar Center
 * Single UI over the canonical booking state owned by admin.js.
 * No second auth owner, booking query, or writable booking surface.
 */
(() => {
  'use strict';
  if (window.__AZAAD_ADMIN_CALENDAR_CENTER__) return;
  window.__AZAAD_ADMIN_CALENDAR_CENTER__ = true;

  const $ = id => document.getElementById(id);
  const TIME_ZONE = 'Africa/Cairo';
  const state = { view: 'month', selectedDate: null, doctor: 'all', status: 'all', search: '' };
  const escapeHTML = value => String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#039;");
  const isEnglish = () => document.documentElement.lang.toLowerCase().startsWith('en') || document.documentElement.dir === 'ltr';
  const t = (ar,en) => isEnglish() ? en : ar;
  const dateParts = date => Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
  const todayISO = () => { const p=dateParts(new Date()); return p.year+'-'+p.month+'-'+p.day; };
  const dateObject = value => { const p=String(value).slice(0,10).split('-').map(Number); return new Date(Date.UTC(p[0],p[1]-1,p[2],12)); };
  const iso = date => date.toISOString().slice(0,10);
  const shiftDate = (value,days) => { const d=dateObject(value); d.setUTCDate(d.getUTCDate()+days); return iso(d); };
  const startOfWeek = value => { const d=dateObject(value); const offset=(d.getUTCDay()-6+7)%7; d.setUTCDate(d.getUTCDate()-offset); return iso(d); };
  const daysInMonth = value => { const d=dateObject(value); return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(); };
  const monthStart = value => { const d=dateObject(value); return iso(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1,12))); };
  const dateLabel = (value,options={}) => new Intl.DateTimeFormat(isEnglish()?'en-GB':'ar-EG',{timeZone:TIME_ZONE,...options}).format(dateObject(value));
  const displayTime = value => {
    const match=String(value||'').slice(0,5).match(/^(\d{1,2}):(\d{2})$/);
    if(!match)return escapeHTML(value||'—');
    const hour=Number(match[1]),minute=match[2];
    if(isEnglish())return String(hour%12||12).padStart(2,'0')+':'+minute+' '+(hour<12?'AM':'PM');
    return String(hour%12||12)+':'+minute+' '+(hour<12?'ص':'م');
  };
  const bookingDate = booking => String(booking?.appointment_date||'').slice(0,10);
  const bookings = () => Array.isArray(window.AZAAD?.state?.bookings)?window.AZAAD.state.bookings:[];
  const normalizedStatus = value => String(value||'').trim().toLowerCase().replaceAll('-','_').replaceAll(' ','_');
  const statusLabel = value => {
    const key=normalizedStatus(value);
    const labels={
      pending:[t('قيد المراجعة','Pending'),'pending'],
      confirmed:[t('مؤكد','Confirmed'),'confirmed'],
      cancelled:[t('ملغي','Cancelled'),'cancelled'],
      completed:[t('مكتمل','Completed'),'completed'],
      done:[t('مكتمل','Completed'),'completed'],
      no_show:[t('لم يحضر','No-show'),'no_show'],
      in_progress:[t('جارٍ','In progress'),'in_progress']
    };
    return labels[key]||[escapeHTML(value||t('غير محدد','Unspecified')),'other'];
  };
  const panelVisible = () => { const p=$('calendar'); if(!p)return false; const s=getComputedStyle(p); return !p.hidden&&s.display!=='none'&&s.visibility!=='hidden'; };
  const ensureBody = () => {
    const panel=$('calendar'); if(!panel)return null;
    let body=$('calendarBody');
    if(!body){body=document.createElement('div');body.id='calendarBody';panel.querySelector('.card')?.appendChild(body);}
    return body;
  };
  const filteredBookings = () => {
    const query=state.search.trim().toLocaleLowerCase();
    return bookings().filter(b=>{
      if(state.doctor!=='all'&&String(b.doctor_id||'')!==state.doctor)return false;
      if(state.status!=='all'&&normalizedStatus(b.status)!==state.status)return false;
      if(query){
        const haystack=[b.patient_name,b.booking_code,b.doctor_name,b.doctor_name_en,b.service_name,b.service_name_en].join(' ').toLocaleLowerCase();
        if(!haystack.includes(query))return false;
      }
      return true;
    }).sort((a,b)=>bookingDate(a).localeCompare(bookingDate(b))||String(a.appointment_time||'').localeCompare(String(b.appointment_time||'')));
  };
  const doctors = () => {
    const map=new Map();
    bookings().forEach(b=>{if(b.doctor_id)map.set(String(b.doctor_id),b.doctor_name||b.doctor_name_en||t('طبيب','Doctor'));});
    return [...map.entries()].sort((a,b)=>a[1].localeCompare(b[1]));
  };
  const bookingCard = booking => {
    const status=statusLabel(booking.status);
    const doctor=booking.doctor_name||booking.doctor_name_en||t('لم يحدد الطبيب','Doctor not assigned');
    const service=booking.service_name||booking.service_name_en||'';
    return '<article class="azaad-cal-booking"><div class="azaad-cal-booking-top"><strong>'+escapeHTML(booking.patient_name||t('مريض','Patient'))+'</strong><span class="azaad-cal-status '+status[1]+'">'+status[0]+'</span></div><div class="azaad-cal-booking-meta"><span>'+escapeHTML(displayTime(booking.appointment_time))+'</span><span>'+escapeHTML(doctor)+'</span>'+(service?'<span>'+escapeHTML(service)+'</span>':'')+'<span>'+escapeHTML(booking.booking_code||'')+'</span></div></article>';
  };
  const addStyles = () => {
    if($('azaadCalendarStyles'))return;
    const style=document.createElement('style');style.id='azaadCalendarStyles';
    style.textContent='.azaad-cal-toolbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:14px 0}.azaad-cal-toolbar-group,.azaad-cal-views{display:flex;gap:7px;align-items:center;flex-wrap:wrap}.azaad-cal-views button[aria-pressed=true]{background:#17214f;color:#fff}.azaad-cal-filters{display:grid;grid-template-columns:minmax(180px,1fr) minmax(150px,220px) minmax(150px,200px);gap:10px;margin:12px 0}.azaad-cal-filters input,.azaad-cal-filters select{margin:0}.azaad-cal-summary{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:12px 0;color:#59647c;font-size:13px}.azaad-cal-month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.azaad-cal-weekday{text-align:center;padding:9px 3px;font-weight:800;color:#59647c}.azaad-cal-cell{min-height:112px;border:1px solid #e1e6ef;border-radius:10px;padding:7px;background:#fff;min-width:0}.azaad-cal-cell.is-outside{background:#f7f8fb;color:#9299a8}.azaad-cal-cell.is-today{border:2px solid #b38a42}.azaad-cal-cell-head{display:flex;justify-content:space-between;gap:4px;align-items:center;margin-bottom:6px}.azaad-cal-cell-head button{border:0;background:transparent;font-weight:800;color:inherit;padding:3px}.azaad-cal-count{font-size:11px;color:#6c758c}.azaad-cal-cell-events{display:grid;gap:4px}.azaad-cal-event{display:block;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:start;border:0;border-radius:6px;padding:4px 5px;background:#eef2fb;color:#24345f;font-size:11px}.azaad-cal-event.cancelled{background:#fff0f2;color:#a32939}.azaad-cal-event.completed{background:#e7f7ed;color:#167345}.azaad-cal-event.pending{background:#fff4cc;color:#755c00}.azaad-cal-event.confirmed{background:#e8edf8;color:#273a70}.azaad-cal-day-list{display:grid;gap:8px}.azaad-cal-day-heading{font-weight:800;margin:10px 0}.azaad-cal-booking{border:1px solid #e1e6ef;border-radius:11px;padding:12px;background:#fff}.azaad-cal-booking-top{display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap}.azaad-cal-booking-meta{display:flex;gap:12px;flex-wrap:wrap;margin-top:7px;color:#68728a;font-size:12px}.azaad-cal-status{font-size:11px;border-radius:20px;padding:4px 8px;background:#eef1f6}.azaad-cal-status.pending{background:#fff4cc;color:#755c00}.azaad-cal-status.confirmed,.azaad-cal-status.completed{background:#e7f7ed;color:#167345}.azaad-cal-status.cancelled,.azaad-cal-status.no_show{background:#fff0f2;color:#a32939}.azaad-cal-empty{padding:25px;text-align:center;color:#7a8294;border:1px dashed #d9deea;border-radius:10px}.azaad-cal-week-layout{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px}.azaad-cal-week-day{min-width:0;border:1px solid #e1e6ef;border-radius:10px;padding:7px;background:#fafbfe}.azaad-cal-week-day.is-today{border:2px solid #b38a42}.azaad-cal-week-day h4{font-size:12px;margin:4px 0 8px}.azaad-cal-week-day .azaad-cal-booking{padding:8px;margin-bottom:6px}.azaad-cal-week-day .azaad-cal-booking-meta span:nth-child(n+2){display:none}@media(max-width:850px){.azaad-cal-week-layout{grid-template-columns:repeat(2,minmax(0,1fr))}.azaad-cal-cell{min-height:90px}}@media(max-width:600px){.azaad-cal-filters{grid-template-columns:1fr}.azaad-cal-month{gap:3px}.azaad-cal-cell{min-height:72px;padding:3px;border-radius:7px}.azaad-cal-cell-head{font-size:11px}.azaad-cal-cell-events{gap:2px}.azaad-cal-event{font-size:9px;padding:3px}.azaad-cal-count{font-size:9px}.azaad-cal-week-layout{grid-template-columns:1fr}.azaad-cal-week-day .azaad-cal-booking-meta span:nth-child(n+2){display:inline}}';
    document.head.appendChild(style);
  };
  const header = (items,label) => '<div class="azaad-cal-toolbar"><div class="azaad-cal-toolbar-group"><button type="button" class="btn btn-secondary" data-calendar-nav="-1">'+t('السابق','Previous')+'</button><button type="button" class="btn btn-secondary" data-calendar-today>'+t('اليوم','Today')+'</button><button type="button" class="btn btn-secondary" data-calendar-nav="1">'+t('التالي','Next')+'</button><strong>'+escapeHTML(label)+'</strong></div><div class="azaad-cal-views"><button type="button" class="btn btn-secondary" data-calendar-view="day" aria-pressed="'+(state.view==='day')+'">'+t('يوم','Day')+'</button><button type="button" class="btn btn-secondary" data-calendar-view="week" aria-pressed="'+(state.view==='week')+'">'+t('أسبوع','Week')+'</button><button type="button" class="btn btn-secondary" data-calendar-view="month" aria-pressed="'+(state.view==='month')+'">'+t('شهر','Month')+'</button></div></div>';
  const filters = () => {
    const doctorOptions=doctors().map(([id,name])=>'<option value="'+escapeHTML(id)+'" '+(state.doctor===id?'selected':'')+'>'+escapeHTML(name)+'</option>').join('');
    const statuses=[['pending',t('قيد المراجعة','Pending')],['confirmed',t('مؤكد','Confirmed')],['cancelled',t('ملغي','Cancelled')],['completed',t('مكتمل','Completed')],['no_show',t('لم يحضر','No-show')]];
    return '<div class="azaad-cal-filters"><input id="calendarSearchFilter" type="search" placeholder="'+t('ابحث باسم المريض أو رقم الحجز أو الطبيب','Search patient, booking code or doctor')+'" value="'+escapeHTML(state.search)+'" aria-label="'+t('بحث في الحجوزات','Search bookings')+'"><select id="calendarDoctorFilter" aria-label="'+t('تصفية حسب الطبيب','Filter by doctor')+'"><option value="all">'+t('كل الأطباء','All doctors')+'</option>'+doctorOptions+'</select><select id="calendarStatusFilter" aria-label="'+t('تصفية حسب الحالة','Filter by status')+'"><option value="all">'+t('كل الحالات','All statuses')+'</option>'+statuses.map(x=>'<option value="'+x[0]+'" '+(state.status===x[0]?'selected':'')+'>'+x[1]+'</option>').join('')+'</select></div>';
  };
  const renderMonth = rows => {
    const first=monthStart(state.selectedDate),firstDay=dateObject(first);
    const offset=(firstDay.getUTCDay()-6+7)%7;
    const gridStart=shiftDate(first,-offset);
    const weekdays=Array.from({length:7},(_,i)=>'<div class="azaad-cal-weekday">'+escapeHTML(dateLabel(shiftDate(gridStart,i),{weekday:'short'}))+'</div>').join('');
    const cells=Array.from({length:42},(_,i)=>{
      const day=shiftDate(gridStart,i),dayRows=rows.filter(b=>bookingDate(b)===day),outside=day.slice(0,7)!==state.selectedDate.slice(0,7);
      const events=dayRows.slice(0,3).map(b=>'<button type="button" class="azaad-cal-event '+escapeHTML(normalizedStatus(b.status))+'" data-calendar-open-date="'+day+'">'+escapeHTML((b.appointment_time||'').slice(0,5)+' '+(b.patient_name||t('مريض','Patient')) )+'</button>').join('');
      return '<div class="azaad-cal-cell '+(outside?'is-outside ':'')+(day===todayISO()?'is-today':'')+'"><div class="azaad-cal-cell-head"><button type="button" data-calendar-open-date="'+day+'">'+escapeHTML(dateLabel(day,{day:'numeric'}))+'</button><span class="azaad-cal-count">'+(dayRows.length||'')+'</span></div><div class="azaad-cal-cell-events">'+events+(dayRows.length>3?'<span class="azaad-cal-count">+'+(dayRows.length-3)+' '+t('مواعيد','more')+'</span>':'')+'</div></div>';
    }).join('');
    return '<div class="azaad-cal-month" role="grid" aria-label="'+t('التقويم الشهري','Monthly calendar')+'">'+weekdays+cells+'</div>';
  };
  const renderWeek = rows => {
    const start=startOfWeek(state.selectedDate);
    const days=Array.from({length:7},(_,i)=>{
      const day=shiftDate(start,i),dayRows=rows.filter(b=>bookingDate(b)===day);
      return '<section class="azaad-cal-week-day '+(day===todayISO()?'is-today':'')+'"><h4><button type="button" class="btn btn-secondary" data-calendar-open-date="'+day+'">'+escapeHTML(dateLabel(day,{weekday:'long',day:'numeric',month:'short'}))+'</button></h4>'+(dayRows.length?dayRows.map(bookingCard).join(''):'<div class="azaad-cal-count">'+t('لا توجد مواعيد','No appointments')+'</div>')+'</section>';
    }).join('');
    return '<div class="azaad-cal-week-layout">'+days+'</div>';
  };
  const renderDay = rows => {
    const dayRows=rows.filter(b=>bookingDate(b)===state.selectedDate);
    return '<div class="azaad-cal-day-heading">'+escapeHTML(dateLabel(state.selectedDate,{weekday:'long',year:'numeric',month:'long',day:'numeric'}))+' · '+dayRows.length+' '+t('موعد','appointments')+'</div>'+(dayRows.length?'<div class="azaad-cal-day-list">'+dayRows.map(bookingCard).join('')+'</div>':'<div class="azaad-cal-empty">📭 '+t('لا توجد حجوزات في هذا اليوم.','No bookings for this day.')+'</div>');
  };
  const render = () => {
    const body=ensureBody();if(!body)return;
    if(!state.selectedDate)state.selectedDate=todayISO();
    addStyles();
    const all=filteredBookings();
    let label='';
    if(state.view==='month')label=dateLabel(monthStart(state.selectedDate),{year:'numeric',month:'long'});
    else if(state.view==='week')label=dateLabel(startOfWeek(state.selectedDate),{day:'numeric',month:'short'})+' – '+dateLabel(shiftDate(startOfWeek(state.selectedDate),6),{day:'numeric',month:'long',year:'numeric'});
    else label=dateLabel(state.selectedDate,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    const periodRows=all.filter(b=>{
      const d=bookingDate(b);
      if(state.view==='month')return d.slice(0,7)===state.selectedDate.slice(0,7);
      if(state.view==='week'){const start=startOfWeek(state.selectedDate);return d>=start&&d<=shiftDate(start,6);}
      return d===state.selectedDate;
    });
    const bodyView=state.view==='month'?renderMonth(all):state.view==='week'?renderWeek(all):renderDay(all);
    const loaded=bookings().length;
    body.classList.remove('empty');
    body.innerHTML=header(all,label)+filters()+'<div class="azaad-cal-summary"><span>'+t('المواعيد المعروضة: ','Appointments shown: ')+periodRows.length+'</span><span>'+t('إجمالي السجلات المحملة: ','Loaded records: ')+loaded+'</span></div>'+bodyView;
    body.querySelectorAll('[data-calendar-view]').forEach(button=>button.addEventListener('click',()=>{state.view=button.dataset.calendarView;render();}));
    body.querySelectorAll('[data-calendar-nav]').forEach(button=>button.addEventListener('click',()=>{
      const step=Number(button.dataset.calendarNav);
      state.selectedDate=state.view==='month'?iso(new Date(Date.UTC(dateObject(state.selectedDate).getUTCFullYear(),dateObject(state.selectedDate).getUTCMonth()+step,1,12))):shiftDate(state.selectedDate,step*(state.view==='week'?7:1));
      render();
    }));
    body.querySelector('[data-calendar-today]')?.addEventListener('click',()=>{state.selectedDate=todayISO();render();});
    body.querySelectorAll('[data-calendar-open-date]').forEach(button=>button.addEventListener('click',()=>{state.selectedDate=button.dataset.calendarOpenDate;state.view='day';render();}));
    body.querySelector('#calendarDoctorFilter')?.addEventListener('change',event=>{state.doctor=event.target.value;render();});
    body.querySelector('#calendarStatusFilter')?.addEventListener('change',event=>{state.status=event.target.value;render();});
    body.querySelector('#calendarSearchFilter')?.addEventListener('input',event=>{const position=event.target.selectionStart;state.search=event.target.value;render();const input=body.querySelector('#calendarSearchFilter');input?.focus();input?.setSelectionRange(position,position);});
  };
  let timer=null,started=0,refreshQueued=false;
  const queue=()=>{if(!panelVisible()||refreshQueued)return;refreshQueued=true;requestAnimationFrame(()=>{refreshQueued=false;render();});};
  const poll=()=>{
    if(!panelVisible()){if(timer)clearTimeout(timer);timer=null;return;}
    const s=window.AZAAD?.state;
    if(!s?.loadingBookings){if(timer)clearTimeout(timer);timer=null;render();return;}
    if(!started)started=performance.now();
    if(performance.now()-started>=15000){if(timer)clearTimeout(timer);timer=null;render();return;}
    timer=setTimeout(poll,100);
  };
  window.addEventListener('azaad:admin-panel-activated',event=>{
    if(event?.detail?.panel!=='calendar')return;
    requestAnimationFrame(()=>{render();started=performance.now();poll();});
  });
  window.addEventListener('azaad:admin-panel-ready',event=>{if(event?.detail?.panel==='calendar')render();});
  window.addEventListener('azaad:admin-bookings-updated',()=>{if(timer)clearTimeout(timer);timer=null;render();});
  const observer=new MutationObserver(()=>{const body=ensureBody();if(!body||!panelVisible())return;if(body.classList.contains('empty')||/جاري تجهيز التقويم/.test(body.textContent||''))queue();});
  observer.observe(document.body,{childList:true,subtree:true});
  window.AZAAD_ADMIN_CALENDAR=Object.freeze({render,refresh:render});
  render();started=performance.now();poll();
})();
