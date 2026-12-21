/* SCADD Workspace — Program Director board (v0.14).
   The PD sees every child, every session today and who supervises whom. A session moved or given to
   another person after it was scheduled waits for one tap from the child's supervisor (the PD decides
   when the child has no supervisor yet). Student progress and regression flags come from the clinical
   project and appear here once synced. */

const hmT = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayT = (iso) => new Date(iso).toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO', { weekday: 'short', day: 'numeric', month: 'short' });
const namesT = (arr) => (arr || []).map((x) => esc(T(x.ar, x.en || x.ar))).join('، ');

/* Pending schedule changes: one row each, approve with one tap, reject with a reason. */
function changesHtml(list, showSup) {
  if (!list.length) return '';
  return `<div class="needs">${list.map((c) => {
    const f = c.from || {}; const moved = f.start_at && f.start_at !== c.start_at;
    const was = `${dayT(f.start_at || c.start_at)} ${hmT(f.start_at || c.start_at)}${c.staff_before ? ' · ' + namesT(c.staff_before) : ''}`;
    const now = `${dayT(c.start_at)} ${hmT(c.start_at)}${c.staff ? ' · ' + namesT(c.staff) : ''}`;
    return `<div class="chg" data-id="${c.id}" style="display:flex;gap:14px;align-items:center;padding:12px 16px">
      <span class="dot act" style="width:10px;height:10px;border-radius:50%;background:var(--bad);flex:none"></span>
      <span style="flex:1"><b><bdi>${esc(c.client_name || '')}</bdi> <span class="muted ltr">${esc(c.client_no || '')}</span></b> · ${moved ? L('تغيّر الوقت', 'Time changed') : L('تغيّر المعالج', 'Therapist changed')}<br>
        <span class="muted">${L('كان', 'Was')}: ${was}</span><br><span>${L('أصبح', 'Now')}: ${now}</span><br>
        <span class="muted">${L('غيّره', 'Changed by')} ${esc(T(c.by_ar, c.by_en) || '')}${showSup ? ' · ' + L('يوافق عليه', 'Approves') + ' ' + (c.sup_ar ? esc(T(c.sup_ar, c.sup_en)) : L('مديرة البرامج', 'Program Director')) : ''}</span></span>
      ${c.can_decide ? `<span class="row" style="gap:6px"><button class="btn ok" data-ok="${c.id}">${LI('موافق', 'Approve')}</button><button class="btn" data-no="${c.id}">${LI('رفض', 'Reject')}</button></span>` : ''}</div>`;
  }).join('')}</div>`;
}
function changesWire(el, after) {
  el.querySelectorAll('[data-ok]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await rpc('appointment_decide', { p_id: b.dataset.ok, p_ok: true }); toast(L('تمت الموافقة', 'Approved')); after(); } catch (e) { b.disabled = false; toast(e.message); }
  });
  el.querySelectorAll('[data-no]').forEach((b) => b.onclick = () => {
    modal(`<h2>${L('رفض التغيير', 'Reject the change')}</h2><p class="muted">${L('يعود الموعد إلى وقته ومعالجه الأصليين.', 'The session goes back to its original time and therapist.')}</p>
      <div class="field"><label class="lbl">${L('السبب', 'Reason')} *</label><textarea id="chgWhy" rows="3"></textarea></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="chgGo">${LI('رفض', 'Reject')}</button><button class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#chgGo').onclick = async () => {
      const why = $('#chgWhy').value.trim(); if (!why) { toast(L('اكتب السبب', 'Write the reason')); return; }
      $('#chgGo').disabled = true;
      try { await rpc('appointment_decide', { p_id: b.dataset.no, p_ok: false, p_note: why }); closeModal(); toast(L('رُفض وأُعيد الموعد', 'Rejected and restored')); after(); } catch (e) { $('#chgGo').disabled = false; toast(e.message); }
    };
  });
}
/* Card for a supervisor's home page. */
async function changesCard(el) {
  try {
    const list = await rpc('change_requests', {});
    if (!list.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><h2 style="margin-top:0">${esc(T(`${list.length === 1 ? 'تغيير في جلسة ينتظر موافقتك' : `${list.length} تغييرات في الجلسات تنتظر موافقتك`}`, `${list.length} session ${list.length === 1 ? 'change waits' : 'changes wait'} for your approval`))}</h2>${changesHtml(list, false)}</div>`;
    changesWire(el, () => changesCard(el));
  } catch (_) { el.innerHTML = ''; }
}

async function viewPD(v) {
  const d = await rpc('pd_board');
  const st = d.students || {}; const up = d.upcoming || {}; const wk = d.week || {}; const rq = d.requests || {};
  const go = LANG === 'en' ? '›' : '‹';
  const changes = d.changes || []; const todayL = d.today || [];
  const need = [];
  const add = (lvl, n, ar, en, href) => +n && need.push(`<a href="${href}"><span class="dot ${lvl}"></span><span><b>${n}</b> ${esc(T(ar, en))}</span><span class="go">${go}</span></a>`);
  add('act', changes.length, 'تغيير في الجدول ينتظر موافقة المشرف', 'schedule changes wait for the supervisor', '#/pd#chg');
  add('act', rq.grievances, 'تظلم مفتوح (تراه أنت والمدير العام فقط)', 'open grievance (only you and the GM see it)', '#/inbox');
  add('act', rq.incidents, 'بلاغ حادثة مفتوح', 'open incident report', '#/inbox');
  add('soon', rq.case_notes, 'طلب أو ملاحظة من معالج لمشرف طفل', 'request or note from a therapist to a child\'s supervisor', '#/records');
  add('soon', st.no_supervisor, 'طفل دون مشرف', 'children without a supervisor', '#/cases');
  add('soon', st.no_therapist, 'طفل دون معالج', 'children without a therapist', '#/cases');
  const tr = st.by_track || {};
  const byPerson = {};
  todayL.forEach((a) => (a.staff || [{ ar: '—', en: '—' }]).forEach((p) => { const k = T(p.ar, p.en || p.ar); (byPerson[k] = byPerson[k] || []).push(a); }));
  const kind = (k) => esc(T(...(CAL_KINDS[k] || CAL_KINDS.other).slice(0, 2)));

  v.innerHTML = `<div class="page-head"><div><h1>${L('البرامج', 'Programs')}</h1>
      <div class="muted">${esc(T(`${st.total || 0} طفلًا · ${todayL.length} موعدًا اليوم`, `${st.total || 0} children · ${todayL.length} appointments today`))}</div>
      <div class="sub">${L('أي جلسة يتغير وقتها أو معالجها بعد جدولتها تنتظر موافقة مشرف الطفل بضغطة واحدة؛ إن لم يكن للطفل مشرف فالقرار لمديرة البرامج.', 'A session whose time or therapist changes after it was scheduled waits for one tap from the child\'s supervisor; if the child has no supervisor, the Program Director decides.')}</div></div>
      <div class="row"><a class="btn primary" href="#/cal">${L('التقويم', 'Calendar')}</a><a class="btn" href="#/cases">${L('الحالات', 'Cases')}</a></div></div>
    <div class="card"><h2 style="margin-top:0">${L('ما يحتاج قرارك', 'What needs you')}</h2>
      ${need.length ? `<div class="needs">${need.join('')}</div>` : `<div class="allclear">${L('لا شيء ينتظرك الآن.', 'Nothing waits for you now.')}</div>`}</div>
    <div class="vital">
      <a href="#/cases"><b>${st.total || 0}</b><span>${esc(T(`طفلًا · المركز ${tr.center || 0} · الدمج ${tr.inclusion || 0}`, `children · centre ${tr.center || 0} · inclusion ${tr.inclusion || 0}`))}</span></a>
      <a href="#/cal"><b>${+up.consultation || 0}</b><span>${L('استشارات خلال 14 يومًا', 'consultations in 14 days')}</span></a>
      <a href="#/cal"><b>${+up.assessment || 0}</b><span>${L('تقييمات خلال 14 يومًا', 'assessments in 14 days')}</span></a>
      <a href="#/cal"><b>${+wk.sessions || 0}</b><span>${esc(T(`جلسة هذا الأسبوع · ملغاة ${wk.cancelled || 0} · لم يحضر ${wk.no_show || 0}`, `sessions this week · ${wk.cancelled || 0} cancelled · ${wk.no_show || 0} no-show`))}</span></a>
    </div>
    ${changes.length ? `<h3 class="section" id="chg">${L('تغييرات تنتظر الموافقة', 'Changes waiting for approval')}</h3><div class="card" id="chgl">${changesHtml(changes, true)}</div>` : ''}
    <h3 class="section">${L('جلسات اليوم: من مع أي طفل', 'Today: who is with which child')}</h3>
    <div class="card">${Object.keys(byPerson).length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('المواعيد', 'Appointments')}</th></tr>
      ${Object.entries(byPerson).sort().map(([n, list]) => `<tr><td><b>${esc(n)}</b></td><td>${list.map((a) => `<div style="margin:3px 0"><b><bdi>${hmT(a.start_at)}</bdi></b> ${kind(a.kind)}${a.client_no ? ` <bdi>${esc(a.client_name || a.client_no)}</bdi>` : ''}${a.sup ? ` <span class="muted">· ${L('المشرف', 'supervisor')}: <bdi>${esc(T(a.sup.ar, a.sup.en))}</bdi></span>` : ''}${a.change_status === 'pending' ? ` <b style="color:var(--bad)">· ${L('بانتظار الموافقة', 'awaiting approval')}</b>` : ''}</div>`).join('')}</td></tr>`).join('')}</table></div>`
      : `<div class="allclear">${L('لا مواعيد اليوم في التقويم.', 'No appointments in the calendar today.')}</div>`}</div>
    <h3 class="section">${L('من يشرف على من', 'Who supervises whom')}</h3>
    <div class="card">${(d.supervision || []).length ? `<div class="tbl"><table><tr><th>${L('المشرف', 'Supervisor')}</th><th>${L('الأطفال', 'Children')}</th><th>${L('المعالجون تحت إشرافه', 'Therapists under them')}</th></tr>
      ${d.supervision.map((s) => `<tr><td><b>${esc(T(s.ar, s.en))}</b> <span class="muted">${roleName(s.role)}</span></td><td>${s.children}</td><td>${namesT(s.therapists) || '—'}</td></tr>`).join('')}</table></div>`
      : `<div class="allclear">${L('لم يُحدَّد مشرف لأي طفل بعد. ابدئي من صفحة الحالات.', 'No child has a supervisor yet. Start from the Cases page.')}</div>`}</div>
    <div class="card" style="margin-top:14px"><b>${L('تطور الطلاب والعلم الأحمر للمتراجعين', 'Student progress and red flags for regression')}</b>
      <div class="muted">${L('تملكه وتحدده منظومة الخدمات العيادية (نظام بيانات ABA)، وينتظر المزامنة. سيظهر هنا عند اعتماد قواعد التراجع (S-10، S-16، S-17).', 'Owned by the clinical project; pending sync. It appears here once the regression rules (S-10, S-16, S-17) are approved.')}</div></div>`;
  const el = $('#chgl'); if (el) changesWire(el, () => viewPD(v));
  v.querySelectorAll('a[href^="#/pd#"]').forEach((a) => a.onclick = (e) => { e.preventDefault(); document.getElementById(a.getAttribute('href').split('#')[2])?.scrollIntoView({ behavior: 'smooth' }); });
}
