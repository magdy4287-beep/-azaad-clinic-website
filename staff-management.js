/* AZAAD canonical Staff Management runtime — Appwrite HttpOnly + Neon API only. */
(function () {
  'use strict';
  if (window.__AZAAD_STAFF_MANAGEMENT_RUNTIME__) return;
  window.__AZAAD_STAFF_MANAGEMENT_RUNTIME__ = true;
  const state = { staff: [], branches: [], profile: null, initialized: false, loading: false, role: '' };
  const ROLES = ['OWNER','ADMIN','MANAGER','SECRETARY','CASHIER','RECEPTION','DOCTOR','MARKETING'];
  const OPERATIONAL_ROLES = ['SECRETARY','CASHIER','RECEPTION','DOCTOR','NURSE','MARKETING'];
  const MANAGEMENT_ROLES = new Set(['OWNER','ADMIN','MANAGER']);
  const panel = () => document.getElementById('staff') || document.getElementById('staffPanel');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const role = () => {
    const staffRole = String(window.AZAAD?.state?.staff?.role || '').toUpperCase().trim();
    const currentRole = String(window.AZAAD?.state?.currentRole || '').toUpperCase().trim();
    if (staffRole && currentRole && staffRole !== currentRole) return '';
    return staffRole || currentRole || String(state.role || '').toUpperCase().trim();
  };

  async function session() {
    const response = await fetch('/api/admin-auth', { method:'GET', credentials:'include', cache:'no-store', headers:{Accept:'application/json'} });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.authenticated) throw new Error('authentication_required');
    const serverRole = String(data.staff?.role || '').toUpperCase().trim();
    const localRole = role();
    if (!MANAGEMENT_ROLES.has(serverRole) || (localRole && localRole !== serverRole)) throw new Error('staff_management_forbidden');
    state.role = serverRole;
    state.profile = data.staff || null;
    return data;
  }

  async function api(action, payload = {}) {
    if (!MANAGEMENT_ROLES.has(role())) throw new Error('staff_management_forbidden');
    await session();
    const response = await fetch('/api/staff-admin', {
      method:'POST', credentials:'include', cache:'no-store',
      headers:{Accept:'application/json','Content-Type':'application/json'},
      body:JSON.stringify({ action, ...payload })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || data.message || `staff_api_${response.status}`);
    return data;
  }

  function renderShell() {
    const target = panel();
    if (!target || document.getElementById('staffManagementCenter')) return Boolean(target);
    const box = document.createElement('div');
    box.id = 'staffManagementCenter'; box.className = 'card'; box.dir = 'rtl';
    box.innerHTML = `<div class="panel-head"><div><h2>👥 إدارة الموظفين</h2><div class="muted">Appwrite Identity + Neon Staff API · Department + Branch authorization</div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button id="staffRefreshButton" class="btn btn-secondary" type="button">↻ تحديث</button><button id="staffBranchAddButton" class="btn btn-secondary" type="button">🏢 إضافة فرع</button><button id="staffAddButton" class="btn btn-primary" type="button">➕ إضافة موظف</button></div></div><div id="staffManagementStats" class="stats" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin:15px 0"></div><div style="display:flex;gap:10px;flex-wrap:wrap;margin:15px 0"><input id="staffSearch" type="search" autocomplete="off" placeholder="🔎 الاسم / البريد / الهاتف" style="flex:1;min-width:240px"><select id="staffRoleFilter" style="min-width:180px"><option value="">كل الوظائف</option>${ROLES.map(r=>`<option value="${r}">${r}</option>`).join('')}</select></div><div class="table-wrap"><table style="min-width:980px"><thead><tr><th>الاسم</th><th>البريد</th><th>الوظيفة</th><th>القسم</th><th>الفرع</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody id="staffTableBody"></tbody></table></div><div id="staffMessage" class="muted" style="margin-top:12px"></div>`;
    target.appendChild(box);
    document.getElementById('staffRefreshButton').addEventListener('click', load);
    document.getElementById('staffAddButton').addEventListener('click', createStaff);
    document.getElementById('staffBranchAddButton').addEventListener('click', createBranch);
    document.getElementById('staffSearch').addEventListener('input', renderRows);
    document.getElementById('staffRoleFilter').addEventListener('change', renderRows);
    return true;
  }

  function show(message) { const node=document.getElementById('staffMessage'); if(node) node.textContent=String(message||''); }
  function branchName(branchId) { return state.branches.find(b=>String(b.id)===String(branchId))?.name || 'غير محدد'; }
  function chooseBranch(defaultId = '') {
    if (state.role === 'MANAGER') return String(state.profile?.branch_id || '');
    if (!state.branches.length) return '';
    const options = state.branches.map((b,i)=>`${i+1}. ${b.name} (${b.branch_code})${String(b.id)===String(defaultId)?' [الحالي]':''}`).join('\n');
    const selected = window.prompt(`اختر رقم الفرع:\n${options}`, String(Math.max(1,state.branches.findIndex(b=>String(b.id)===String(defaultId))+1)));
    if (!selected) return '';
    const index = Number(selected)-1;
    return Number.isInteger(index) && state.branches[index] ? String(state.branches[index].id) : '';
  }
  function allowedCreateRoles() {
    if (state.role === 'OWNER') return ROLES;
    if (state.role === 'ADMIN') return ['MANAGER',...OPERATIONAL_ROLES];
    return OPERATIONAL_ROLES;
  }

  function renderRows() {
    const body = document.getElementById('staffTableBody'); if (!body) return;
    const q = String(document.getElementById('staffSearch')?.value || '').trim().toLowerCase();
    const filter = String(document.getElementById('staffRoleFilter')?.value || '');
    const rows = state.staff.filter(s => { const hay=[s.full_name,s.name,s.email,s.phone,s.username,s.role,s.department,s.branch_name].map(v=>String(v||'').toLowerCase()).join(' '); return (!q || hay.includes(q)) && (!filter || String(s.role||'').toUpperCase()===filter); });
    body.innerHTML = rows.length ? rows.map(s => {
      const active=s.active!==false; const id=esc(s.id||s.auth_user_id||''); const toggle=active?'disable':'reactivate';
      const security = state.role==='OWNER' ? `<button class="btn btn-secondary" data-staff-security="reset_password" data-staff-id="${id}">إعادة كلمة المرور</button><button class="btn btn-secondary" data-staff-security="revoke_sessions" data-staff-id="${id}">إنهاء الجلسات</button>` : '';
      return `<tr><td>${esc(s.full_name||s.name||'—')}</td><td>${esc(s.email||'—')}</td><td>${esc(s.role||'—')}</td><td>${esc(s.department||'—')}</td><td>${esc(s.branch_name||branchName(s.branch_id))}</td><td>${active?'🟢 نشط':'🔴 موقوف'}</td><td><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn btn-secondary" data-staff-edit="1" data-staff-id="${id}">تعديل</button><button class="btn btn-secondary" data-staff-action="${toggle}" data-staff-id="${id}">${active?'إيقاف':'إعادة تفعيل'}</button>${security}</div></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="empty">لا توجد بيانات موظفين ضمن نطاق الصلاحية.</td></tr>';
    body.querySelectorAll('[data-staff-action]').forEach(button => button.addEventListener('click', async () => {
      const reason = window.prompt('سبب تغيير حالة الحساب (اختياري)') || '';
      try { await api(button.dataset.staffAction,{staff_id:button.dataset.staffId,reason}); await load(); }
      catch(error) { show(error.message||'تعذر تنفيذ العملية'); }
    }));
    body.querySelectorAll('[data-staff-edit]').forEach(button => button.addEventListener('click', async () => {
      const staff = state.staff.find(s=>String(s.id)===String(button.dataset.staffId));
      if (staff) await editStaff(staff);
    }));
    body.querySelectorAll('[data-staff-security]').forEach(button => button.addEventListener('click', async () => {
      try {
        if (button.dataset.staffSecurity==='revoke_sessions') {
          if (!window.confirm('هل تريد إنهاء جميع جلسات هذا الموظف؟')) return;
          await api('revoke_sessions',{staff_id:button.dataset.staffId,reason:'owner_staff_admin'});
        } else {
          const password=window.prompt('أدخل كلمة المرور الجديدة (12 حرفًا على الأقل)');
          if (!password) return;
          await api('reset_password',{staff_id:button.dataset.staffId,password,reason:'owner_staff_admin'});
        }
        show('تم تنفيذ الإجراء الأمني بنجاح.');
      } catch(error) { show(error.message||'تعذر تنفيذ الإجراء الأمني'); }
    }));
  }

  async function load() {
    if (state.loading || !MANAGEMENT_ROLES.has(role())) return;
    state.loading=true;
    try {
      renderShell();
      const data=await api('list');
      state.staff=Array.isArray(data.staff)?data.staff:Array.isArray(data)?data:[];
      state.branches=Array.isArray(data.branches)?data.branches:[];
      if (data.scope && typeof data.scope==='object') state.profile={...(state.profile||{}),...data.scope};
      const active=state.staff.filter(s=>s.active!==false).length;
      const stats=document.getElementById('staffManagementStats');
      if(stats) stats.innerHTML=`<div class="stat"><div class="stat-number">${state.staff.length}</div><div class="muted">الموظفون ضمن النطاق</div></div><div class="stat"><div class="stat-number">${active}</div><div class="muted">حسابات نشطة</div></div><div class="stat"><div class="stat-number">${state.staff.length-active}</div><div class="muted">حسابات موقوفة</div></div><div class="stat"><div class="stat-number">${state.branches.length}</div><div class="muted">الفروع المتاحة</div></div>`;
      const addBranch=document.getElementById('staffBranchAddButton');
      if(addBranch) addBranch.hidden=!(state.role==='OWNER'||state.role==='ADMIN');
      renderRows();
    } catch(error) {
      renderShell();
      if (state.role==='MANAGER' && (!state.profile?.department || !state.profile?.branch_id)) show('لا يمكن إدارة الموظفين قبل تعيين القسم والفرع لحساب المدير بواسطة OWNER أو ADMIN.');
      else show(error.message||'تعذر تحميل الموظفين');
    } finally { state.loading=false; }
  }

  async function createBranch() {
    if (!['OWNER','ADMIN'].includes(state.role)) { show('غير مصرح بإضافة فرع.'); return; }
    const branch_code=window.prompt('كود الفرع (مثل cairo-east)'); if(!branch_code)return;
    const name=window.prompt('اسم الفرع'); if(!name)return;
    const name_en=window.prompt('اسم الفرع بالإنجليزية (اختياري)')||'';
    try { await api('create_branch',{branch_code,name,name_en}); await load(); show('تم إنشاء الفرع.'); }
    catch(error) { show(error.message||'تعذر إنشاء الفرع'); }
  }

  async function createStaff() {
    const choices=allowedCreateRoles();
    const full_name=window.prompt('اسم الموظف'); if(!full_name)return;
    const email=window.prompt('البريد الإلكتروني'); if(!email)return;
    const password=window.prompt('كلمة المرور المؤقتة (8 أحرف على الأقل)'); if(!password)return;
    const selected=window.prompt(`الوظيفة المسموحة: ${choices.join(', ')}`,'RECEPTION');
    const staffRole=String(selected||'').trim().toUpperCase();
    if(!choices.includes(staffRole)){show('الوظيفة غير مسموحة لهذا الدور.');return;}
    const payload={full_name,email,password,role:staffRole};
    if (state.role==='MANAGER') {
      payload.department=state.profile?.department;
      payload.branch_id=state.profile?.branch_id;
    } else if (!['OWNER','ADMIN'].includes(staffRole)) {
      payload.department=window.prompt('القسم'); if(!payload.department)return;
      payload.branch_id=chooseBranch(); if(!payload.branch_id){show('يجب إنشاء فرع واختياره أولًا.');return;}
    }
    if(staffRole==='DOCTOR') { payload.doctor_id=window.prompt('معرّف الطبيب الموجود في سجل الأطباء'); if(!payload.doctor_id)return; }
    try { await api('create',payload); await load(); show('تم إنشاء الموظف وربط حسابه بنجاح.'); }
    catch(error) { show(error.message||'تعذر إنشاء الموظف'); }
  }

  async function editStaff(staff) {
    const full_name=window.prompt('اسم الموظف',staff.full_name||''); if(full_name===null)return;
    const phone=window.prompt('رقم الهاتف',staff.phone||''); if(phone===null)return;
    const payload={staff_id:staff.id,full_name,phone};
    if(state.role==='OWNER'||state.role==='ADMIN') {
      const roleChoice=window.prompt(`الوظيفة: ${(state.role==='OWNER'?ROLES:['MANAGER',...OPERATIONAL_ROLES]).join(', ')}`,staff.role||'RECEPTION');
      if(roleChoice===null)return;
      const selectedRole=String(roleChoice).trim().toUpperCase();
      const allowed=state.role==='OWNER'?ROLES:['MANAGER',...OPERATIONAL_ROLES];
      if(!allowed.includes(selectedRole)){show('الوظيفة غير مسموحة لهذا الدور.');return;}
      payload.role=selectedRole;
      if(!['OWNER','ADMIN'].includes(selectedRole)) {
        const department=window.prompt('القسم',staff.department||''); if(department===null || !department.trim())return;
        const branch_id=chooseBranch(staff.branch_id); if(!branch_id){show('يجب اختيار فرع صالح.');return;}
        payload.department=department; payload.branch_id=branch_id;
      }
      if(selectedRole==='DOCTOR'){payload.doctor_id=window.prompt('معرّف الطبيب الموجود في سجل الأطباء',staff.doctor_id||'');if(!payload.doctor_id)return;}
    }
    try { await api('update',payload); await load(); show('تم تحديث بيانات الموظف.'); }
    catch(error) { show(error.message||'تعذر تحديث بيانات الموظف'); }
  }

  async function initialize() {
    if (!panel()) return;
    const currentRole = role();
    if (!currentRole) return;
    if (!MANAGEMENT_ROLES.has(currentRole)) return;
    if (state.initialized) { await load(); return; }
    state.initialized=true;
    await load();
  }

  window.AZAAD_STAFF_MANAGEMENT_CANONICAL=Object.freeze({provider:'appwrite-neon',initialize,load});
  window.addEventListener('azaad:admin-panel-activated',event=>{if(event.detail?.panel==='staff')void initialize();});
  window.addEventListener('azaad:admin-role-ready',()=>{if(panel() && document.getElementById('staffManagementCenter'))void initialize();});
})();
