/* AZAAD CLINIC — Doctors Center V2
   Canonical owner: Appwrite-authenticated /api/doctors -> Neon clinic_doctors.
   Staff-account bindings remain owned by /api/staff-admin.
   Doctor profiles are deactivated, never hard-deleted.
*/
(()=>{
  'use strict';
  const API='/api/doctors';
  const state={doctors:[],canManage:false,loading:false,language:'ar'};
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const en=()=>String(document.documentElement.lang||'').toLowerCase().startsWith('en')||localStorage.getItem('azaad_admin_lang')==='en';
  const tr=(ar,english)=>en()?english:ar;
  const role=()=>String(document.body.dataset.role||window.AZAAD?.state?.staff?.role||window.AZAAD?.state?.role||'').toUpperCase();
  const notify=message=>{let node=$('doctorsV2Message');if(!node){node=document.createElement('div');node.id='doctorsV2Message';node.className='muted';$('doctors')?.prepend(node)}node.textContent=message;};
  async function request(url,options={}){
    const response=await fetch(url,{...options,credentials:'include',cache:'no-store',headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...(options.headers||{})}});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(body?.error||body?.message||`HTTP ${response.status}`);
    return body;
  }
  function inject(){
    const panel=$('doctors');if(!panel)return;
    let host=$('doctorsV2Tools');
    if(!host){
      host=document.createElement('div');host.id='doctorsV2Tools';host.className='card';
      host.innerHTML=`<div class="panel-head"><div><h3>🧑‍⚕️ ${tr('إدارة الأطباء','Doctors Management')}</h3><div class="muted">${tr('ملفات الأطباء النشطة وسجلاتهم.','Doctor profiles and operational status.')}</div></div><div class="top-actions"><input id="doctorsV2Search" placeholder="${tr('بحث عن طبيب','Search doctors')}" style="max-width:220px"><select id="doctorsV2Status" style="max-width:150px"><option value="all">${tr('الكل','All')}</option><option value="active">${tr('نشط','Active')}</option><option value="inactive">${tr('غير نشط','Inactive')}</option></select><button id="doctorsV2Refresh" class="btn btn-secondary" type="button">${tr('تحديث','Refresh')}</button></div></div><div id="doctorsV2Summary" class="stats"></div><div id="doctorsV2Message" class="muted" role="status" aria-live="polite"></div>`;
      panel.insertBefore(host,panel.querySelector('.card'));
      $('doctorsV2Search').addEventListener('input',render);
      $('doctorsV2Status').addEventListener('change',render);
      $('doctorsV2Refresh').addEventListener('click',()=>load());
    }
    const add=$('addDoctor');
    if(add&&!add.dataset.doctorsV2Wired){add.dataset.doctorsV2Wired='1';add.addEventListener('click',()=>openEditor());}
  }
  function render(){
    const list=$('doctorList');if(!list)return;
    const query=String($('doctorsV2Search')?.value||'').toLowerCase().trim();
    const status=$('doctorsV2Status')?.value||'all';
    const rows=state.doctors.filter(d=>{
      const text=[d.name,d.name_en,d.title,d.title_en,d.bio,d.bio_en,...(Array.isArray(d.services)?d.services:[])].join(' ').toLowerCase();
      return (!query||text.includes(query))&&(status==='all'||(status==='active'&&d.active)||(status==='inactive'&&!d.active));
    });
    const active=state.doctors.filter(d=>d.active).length;
    const inactive=state.doctors.length-active;
    if($('doctorsV2Summary'))$('doctorsV2Summary').innerHTML=`<div class="stat"><div class="stat-number">${active}</div>🟢 ${tr('نشط','Active')}</div><div class="stat"><div class="stat-number">${inactive}</div>⚪ ${tr('غير نشط','Inactive')}</div><div class="stat"><div class="stat-number">${rows.length}</div>👥 ${tr('المعروض','Showing')}</div>`;
    if(!rows.length){list.innerHTML=`<div class="empty">${tr('لا توجد سجلات أطباء مطابقة.','No matching doctor records.')}</div>`;return;}
    list.innerHTML=rows.map(d=>`<div class="item" data-doctor-row="${esc(d.id)}"><div><strong>🧑‍⚕️ ${esc(d.name)}</strong><div class="muted">${esc(d.name_en||'')} · ${esc(d.title||'')}${d.title_en?' · '+esc(d.title_en):''}</div><div class="muted">${esc(d.bio||d.bio_en||'')}</div><div class="muted">${d.active?'🟢 '+tr('نشط','Active'):'⚪ '+tr('غير نشط','Inactive')} · ${tr('ترتيب العرض','Sort order')}: ${Number(d.sort_order||0)}</div></div><div class="item-actions">${state.canManage?`<button class="btn btn-secondary" type="button" data-edit-doctor="${esc(d.id)}">${tr('تعديل','Edit')}</button>${d.active?`<button class="btn btn-secondary" type="button" data-deactivate-doctor="${esc(d.id)}">${tr('إيقاف','Deactivate')}</button>`:''}`:''}</div></div>`).join('');
    list.querySelectorAll('[data-edit-doctor]').forEach(button=>button.addEventListener('click',()=>openEditor(state.doctors.find(d=>String(d.id)===button.dataset.editDoctor))));
    list.querySelectorAll('[data-deactivate-doctor]').forEach(button=>button.addEventListener('click',()=>deactivate(state.doctors.find(d=>String(d.id)===button.dataset.deactivateDoctor),button)));
  }
  async function load(){
    if(state.loading)return;state.loading=true;
    const list=$('doctorList');if(list)list.innerHTML=`<div class="empty">${tr('جاري تحميل الأطباء...','Loading doctors...')}</div>`;
    try{
      const result=await request(API);
      state.doctors=Array.isArray(result.doctors)?result.doctors:[];
      state.canManage=result.can_manage===true&&['OWNER','ADMIN','MANAGER'].includes(role());
      if($('addDoctor'))$('addDoctor').hidden=!state.canManage;
      render();
      if(!state.canManage)notify(tr('صلاحية القراءة فقط.','Read-only access.'));
    }catch(error){if(list)list.innerHTML=`<div class="error">${esc(error.message)}</div>`;}
    finally{state.loading=false;}
  }
  function openEditor(doctor=null){
    if(!state.canManage)return;
    const modal=document.createElement('div');modal.id='doctorsV2Modal';
    modal.style.cssText='position:fixed;inset:0;z-index:1000001;background:rgba(10,18,45,.68);display:flex;align-items:center;justify-content:center;padding:18px;overflow:auto';
    modal.innerHTML=`<form id="doctorsV2Form" class="card" style="width:min(720px,100%);max-height:92vh;overflow:auto;direction:${en()?'ltr':'rtl'}"><div class="panel-head"><h2>${doctor?tr('تعديل ملف الطبيب','Edit doctor profile'):tr('إضافة طبيب','Add doctor')}</h2><button id="doctorsV2Cancel" class="btn btn-secondary" type="button">${tr('إغلاق','Close')}</button></div><div class="grid"><label>${tr('الاسم بالعربية *','Name *')}<input name="name" required maxlength="200" value="${esc(doctor?.name||'')}"></label><label>${tr('الاسم بالإنجليزية','English name')}<input name="name_en" maxlength="200" value="${esc(doctor?.name_en||'')}"></label><label>${tr('المسمى الوظيفي','Title')}<input name="title" maxlength="200" value="${esc(doctor?.title||'أخصائي نفسي')}"></label><label>${tr('المسمى بالإنجليزية','English title')}<input name="title_en" maxlength="200" value="${esc(doctor?.title_en||'')}"></label><label>${tr('رابط الصورة (اختياري)','Image URL (optional)')}<input name="image_url" maxlength="2048" value="${esc(doctor?.image_url||'')}"></label><label>${tr('ترتيب العرض','Sort order')}<input name="sort_order" type="number" min="0" max="100000" step="1" value="${Number(doctor?.sort_order||0)}"></label><label>${tr('الخدمات (افصل بينها بفاصلة)','Services (comma separated)')}<input name="services" value="${esc(Array.isArray(doctor?.services)?doctor.services.join(', '):'')}"></label><label class="span-2">${tr('نبذة بالعربية','Arabic bio')}<textarea name="bio" maxlength="10000" rows="3">${esc(doctor?.bio||'')}</textarea></label><label class="span-2">${tr('نبذة بالإنجليزية','English bio')}<textarea name="bio_en" maxlength="10000" rows="3">${esc(doctor?.bio_en||'')}</textarea></label><label><input name="active" type="checkbox" ${doctor?.active===false?'':'checked'}> ${tr('ملف نشط','Active profile')}</label></div><div class="top-actions" style="justify-content:flex-end;margin-top:16px"><button id="doctorsV2Save" class="btn btn-primary" type="submit">${tr('حفظ','Save')}</button></div></form>`;
    document.body.appendChild(modal);
    $('doctorsV2Cancel').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',event=>{if(event.target===modal)modal.remove()});
    $('doctorsV2Form').addEventListener('submit',async event=>{
      event.preventDefault();const form=event.currentTarget;const button=$('doctorsV2Save');button.disabled=true;
      const data=new FormData(form);
      const payload={name:data.get('name'),name_en:data.get('name_en'),title:data.get('title'),title_en:data.get('title_en'),bio:data.get('bio'),bio_en:data.get('bio_en'),image_url:data.get('image_url'),sort_order:Number(data.get('sort_order')||0),services:String(data.get('services')||'').split(',').map(x=>x.trim()).filter(Boolean),active:form.elements.active.checked};
      try{await request(doctor?`${API}?id=${encodeURIComponent(doctor.id)}`:API,{method:doctor?'PATCH':'POST',body:JSON.stringify(payload)});modal.remove();notify(tr('تم حفظ ملف الطبيب.','Doctor profile saved.'));await load();}
      catch(error){notify(error.message);button.disabled=false;}
    });
  }
  async function deactivate(doctor,button){
    if(!doctor||!state.canManage)return;
    if(!window.confirm(tr('سيتم إيقاف الملف دون حذف السجل. لا يمكن الإيقاف مع وجود حساب طبيب نشط أو حجوزات مستقبلية. هل تريد المتابعة؟','This deactivates the profile without deleting it. Active doctor accounts or future bookings must be resolved first. Continue?')))return;
    button.disabled=true;
    try{await request(`${API}?id=${encodeURIComponent(doctor.id)}`,{method:'PATCH',body:JSON.stringify({...doctor,active:false})});notify(tr('تم إيقاف ملف الطبيب دون حذف السجل.','Doctor profile deactivated; record retained.'));await load();}
    catch(error){notify(error.message);button.disabled=false;}
  }
  function boot(){
    if(!$('doctorList'))return;
    inject();load();
    const languageObserver=new MutationObserver(()=>{if(state.doctors.length)render()});
    languageObserver.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  }
  const wait=setInterval(()=>{if(window.AZAAD?.state?.session||window.AZAAD?.state?.staff||document.body.dataset.role){clearInterval(wait);boot()}},250);
  setTimeout(()=>clearInterval(wait),15000);
  window.AZAAD_DOCTORS_CENTER={load,render};
})();
