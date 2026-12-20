(() => {
  'use strict';

  if (document.getElementById('azaadPatientAssistant')) return;

  const english = () => String(document.documentElement.lang || '').toLowerCase().startsWith('en');
  const copy = () => english() ? {
    title: 'Clinic information assistant',
    intro: 'Ask about clinic services, working hours, contact details, or appointment availability.',
    placeholder: 'Write your general clinic question…',
    send: 'Send',
    busy: 'Please wait…',
    error: 'The assistant is temporarily unavailable. Please try again later.',
    restricted: 'Private medical records and invoices can only be requested and received in person at the clinic after identity verification.',
  } : {
    title: 'مساعد معلومات العيادة',
    intro: 'اسأل عن خدمات العيادة أو مواعيد العمل أو وسائل التواصل أو المواعيد المتاحة.',
    placeholder: 'اكتب سؤالك العام عن العيادة…',
    send: 'إرسال',
    busy: 'يرجى الانتظار…',
    error: 'المساعد غير متاح مؤقتًا. حاول مرة أخرى لاحقًا.',
    restricted: 'لا يمكن عرض السجلات الطبية أو الفواتير عبر المساعد. يمكن طلبها واستلامها داخل العيادة فقط بعد التحقق من الهوية.',
  };

  function mount() {
    const app = document.getElementById('app');
    if (!app || document.getElementById('azaadPatientAssistant')) return;

    const section = document.createElement('section');
    section.id = 'azaadPatientAssistant';
    section.className = 'card';
    section.innerHTML = '<h2></h2><p class="muted"></p><div class="notice" id="azaadAssistantReply" aria-live="polite" role="status"></div><form id="azaadAssistantForm"><label for="azaadAssistantMessage" class="muted"></label><textarea id="azaadAssistantMessage" maxlength="1000" required rows="3" style="display:block;width:100%;box-sizing:border-box;margin:8px 0 12px;font:inherit;padding:12px;border:1px solid #ccd3df;border-radius:10px"></textarea><button id="azaadAssistantSend" type="submit"></button></form>';
    const labels = copy();
    section.querySelector('h2').textContent = labels.title;
    section.querySelector('p').textContent = labels.intro;
    section.querySelector('label').textContent = labels.placeholder;
    section.querySelector('textarea').placeholder = labels.placeholder;
    section.querySelector('button').textContent = labels.send;
    section.querySelector('#azaadAssistantReply').textContent = labels.intro;
    app.insertBefore(section, app.children[1] || null);

    section.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const message = section.querySelector('textarea').value.trim();
      const button = section.querySelector('button');
      const reply = section.querySelector('#azaadAssistantReply');
      if (!message) return;
      button.disabled = true;
      button.textContent = copy().busy;
      reply.textContent = '';
      try {
        const response = await fetch('/api/patient-assistant', {
          method: 'POST',
          credentials: 'omit',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ locale: english() ? 'en' : 'ar', message }),
        });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error('assistant_unavailable');
        reply.textContent = body.message || copy().error;
        reply.className = 'notice';
      } catch (_) {
        reply.textContent = copy().error;
        reply.className = 'notice err';
      } finally {
        button.disabled = false;
        button.textContent = copy().send;
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();

  const observer = new MutationObserver(() => mount());
  observer.observe(document.body, { childList: true, subtree: true });
})();
