/* SCADD Workspace — who works with which child (v0.11).
   Each child (SCADD-C code only) has one supervisor per track and one or more therapists or teachers.
   A therapist can therefore work under several supervisors, one per child. The Program Director (or GM) links them.
   Mirrors the session system's client.supervisor_code; goals and session data stay in the session system. */

const CASE_SUP_ROLES = ['BA', 'QS', 'SL', 'OT', 'IH', 'IS', 'PD'];
const CASE_TH_ROLES = ['BT', 'ST', 'TT', 'TE', 'SH', 'BA', 'QS', 'SL', 'OT'];
const trackName = (t) => t === 'inclusion' ? T('الدمج', 'Inclusion') : T('المركز', 'Centre');
const nm = (x) => x ? esc(T(x.ar, x.en || x.ar)) : '';

async function loadCases(force) {
  if (S.cases && !force) return S.cases;
  S.cases = await rpc('my_cases', has('GM', 'PD', 'AD', 'OP') ? { p_all: true } : {});
  return S.cases;
}

/* Summary for a person's home screen: children grouped by supervisor (therapist) or with their therapists (supervisor). */
function casesCard(cases, sid, go) {
  const mine = cases.filter((c) => c.my_role);
  if (!mine.length) return `<p class="muted" style="margin:0">${L('لا أطفال مربوطون بك بعد. تربطهم مديرة البرامج من «الحالات».', 'No children are linked to you yet. The Program Director links them under "Cases".')}</p>`;
  const sup = mine.filter((c) => c.my_role === 'supervisor'), th = mine.filter((c) => c.my_role === 'therapist');
  let h = '';
  if (sup.length) h += `<h3 style="margin:0 0 6px">${L(`طلابي (${sup.length})`, `My students (${sup.length})`)}</h3><div class="needs">${sup.map((c) => `<a ${go('#/cases/' + c.client_id)}><span class="dot"></span>
      <span><b>${cname(c)}</b> <span class="muted">· ${trackName(c.track)} · ${c.therapists.length ? c.therapists.map(nm).join('، ') : L('بلا معالج', 'no therapist')}</span></span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`).join('')}</div>`;
  if (th.length) {
    const by = {}; th.forEach((c) => { const k = c.supervisor?.id || '-'; (by[k] = by[k] || { s: c.supervisor, list: [] }).list.push(c); });
    const n = Object.keys(by).filter((k) => k !== '-').length;
    h += `<h3 style="margin:${sup.length ? 14 : 0}px 0 6px">${n > 1 ? L(`تعمل مع ${th.length} أطفال تحت ${n} مشرفين`, `You work with ${th.length} children under ${n} supervisors`) : L(`أطفالي (${th.length})`, `My children (${th.length})`)}</h3>
      <div class="needs">${Object.values(by).map((g) => `<a ${go('#/cases')}><span class="dot ${g.s ? '' : 'soon'}"></span><span>${g.s ? nm(g.s) : L('بلا مشرف بعد', 'No supervisor yet')}
        <span class="muted">· ${g.list.map((c) => `${cname(c)}`).join('، ')}</span></span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`).join('')}</div>`;
  }
  return h;
}

async function viewCases(v, clientId) {
  const all = has('GM', 'PD', 'AD', 'OP');
  const cases = await rpc('my_cases', all ? { p_all: true } : {}); S.cases = cases;
  const canEdit = has('GM', 'PD');
  if (clientId) return viewCase(v, cases.find((c) => c.client_id === clientId), canEdit);
  const noSup = cases.filter((c) => !c.supervisor), noTh = cases.filter((c) => !c.therapists.length);
  const thSup = {}; cases.forEach((c) => c.supervisor && c.therapists.forEach((t) => { (thSup[t.id] = thSup[t.id] || { t, s: new Set() }).s.add(c.supervisor.id); }));
  const multi = Object.values(thSup).filter((x) => x.s.size > 1);
  const bySup = {}; cases.forEach((c) => { const k = c.supervisor?.id || '-'; (bySup[k] = bySup[k] || { s: c.supervisor, list: [] }).list.push(c); });
  v.innerHTML = `<div class="page-head"><div><h1>${all ? L('الحالات والإشراف', 'Cases and supervision') : L('أطفالي', 'My children')}</h1>
      <p class="muted" style="margin:2px 0 0">${L('لكل طفل مشرف واحد لكل مسار، ومعالج أو أكثر. الأطفال بالرموز فقط.', 'Each child has one supervisor per track and one or more therapists. Children are shown by code only.')}</p></div>
      <div class="row"><a class="btn" href="#/forms/CS-REQ">${LI('طلب أو ملاحظة لمشرف الطالب', 'Request or note to a supervisor')}</a></div></div>
    ${all ? `<div class="card"><h2 style="margin-top:0">${L('ما يحتاج ربطًا', 'What needs linking')}</h2>
      ${noSup.length || noTh.length ? `<div class="needs">
        ${noSup.length ? `<a href="javascript:void 0" data-f="nosup"><span class="dot act"></span><span>${L(`${noSup.length} طفل بلا مشرف`, `${noSup.length} children have no supervisor`)}</span></a>` : ''}
        ${noTh.length ? `<a href="javascript:void 0" data-f="noth"><span class="dot soon"></span><span>${L(`${noTh.length} طفل بلا معالج`, `${noTh.length} children have no therapist`)}</span></a>` : ''}</div>`
        : `<div class="allclear">${L('كل طفل له مشرف ومعالج.', 'Every child has a supervisor and a therapist.')}</div>`}
      ${multi.length ? `<p class="muted" style="margin:10px 0 0">${L(`${multi.length} معالجين يعملون تحت أكثر من مشرف؛ تقييماتهم تأتي من أكثر من مصدر.`, `${multi.length} therapists work under more than one supervisor, so their ratings come from more than one source.`)}</p>` : ''}</div>` : ''}
    <div class="row" style="margin:16px 0 8px"><nav class="seg"><a href="javascript:void 0" class="on" data-view="sup">${L('حسب المشرف', 'By supervisor')}</a><a href="javascript:void 0" data-view="list">${L('كل الأطفال', 'All children')}</a></nav></div>
    <div id="cv"></div>`;
  let filt = null, view = 'sup';
  const row = (c) => `<a href="#/cases/${c.client_id}"><span class="dot ${!c.supervisor ? 'act' : !c.therapists.length ? 'soon' : ''}"></span><span><b>${cname(c)}</b>
      <span class="muted">· ${trackName(c.track)} · ${c.supervisor ? L('المشرف: ', 'Supervisor: ') + nm(c.supervisor) : L('بلا مشرف', 'no supervisor')} · ${c.therapists.length ? c.therapists.map(nm).join('، ') : L('بلا معالج', 'no therapist')}</span></span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`;
  const draw = () => {
    const list = filt === 'nosup' ? noSup : filt === 'noth' ? noTh : cases;
    if (!list.length) { $('#cv').innerHTML = `<div class="card allclear">${L('لا أطفال هنا.', 'No children here.')}</div>`; return; }
    $('#cv').innerHTML = view === 'list' || filt ? `<div class="card"><div class="needs">${list.map(row).join('')}</div></div>`
      : `<div class="grid g2">${Object.values(bySup).map((g) => `<div class="card"><h2 style="margin-top:0">${g.s ? nm(g.s) : L('بلا مشرف', 'No supervisor')} <span class="muted" style="font-weight:400">· ${g.list.length}</span></h2><div class="needs">${g.list.map(row).join('')}</div></div>`).join('')}</div>`;
  };
  v.querySelectorAll('[data-f]').forEach((a) => a.onclick = () => { filt = filt === a.dataset.f ? null : a.dataset.f; draw(); });
  v.querySelectorAll('[data-view]').forEach((a) => a.onclick = () => { view = a.dataset.view; filt = null; v.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x === a)); draw(); });
  draw();
}

function viewCase(v, c, canEdit) {
  if (!c) { v.innerHTML = `<div class="card">${L('لا يمكنك رؤية هذا الطفل.', 'You cannot see this child.')}</div>`; return; }
  const fill = S.ctx.settings?.clinical_app_url && (c.my_role === 'supervisor' || has('GM', 'PD'));
  v.innerHTML = `<div class="page-head"><div><h1 style="text-align:start">${cname(c)}</h1><p class="muted" style="margin:2px 0 0">${trackName(c.track)}</p></div>
      <div class="row">${has('GM', 'PD', 'OP') ? `<a class="btn primary" href="#/plan/${c.client_id}/${c.track}">${LI('خطة الطالب', 'Student plan')}</a>` : ''}${canEdit ? `<button class="btn" id="ce">${LI('تعديل الفريق', 'Change the team')}</button>` : ''}<a class="btn" href="#/cases">${LI('رجوع', 'Back')}</a></div></div>
    <div class="grid g2"><div class="card"><h2 style="margin-top:0">${L('المشرف', 'Supervisor')}</h2><p style="margin:0;font-size:17px">${c.supervisor ? nm(c.supervisor) : `<span class="bad">${L('لم يُحدَّد', 'Not set')}</span>`}</p></div>
      <div class="card"><h2 style="margin-top:0">${L('المعالجون والمعلمون', 'Therapists and teachers')}</h2>${c.therapists.length ? c.therapists.map((t) => `<p style="margin:0 0 6px">${nm(t)} <span class="muted">· ${roleName(t.role)}</span></p>`).join('') : `<p class="muted" style="margin:0">${L('لا أحد بعد.', 'Nobody yet.')}</p>`}</div></div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('الأهداف والجلسات', 'Goals and sessions')}</h2><div id="cclin" data-c="${c.client_id}"></div>
      <p style="margin:0 0 10px">${fill ? L('أدخل معلومات الطفل وأهدافه وارفع وثائقه من هنا.', 'Enter this child\'s information and goals and upload the documents here.') : L('من هنا تطلب تعديل هدف أو ترسل فكرة أو تعليقًا إلى مشرف هذا الطفل.', 'From here you can ask to change a goal or send an idea or comment to this child\'s supervisor.')}</p>
      <div class="row">${fill ? `<a class="btn primary" id="cinfo" href="#/clinical/${c.client_id}">${LI('معلومات الطفل', 'Child information')}</a>` : ''}<a class="btn" href="#/forms/CS-REQ" id="creq">${LI('طلب أو ملاحظة للمشرف', 'Request or note to the supervisor')}</a></div></div>
    ${canEdit || c.my_role === 'supervisor' ? `<div class="card" style="margin-top:14px" id="cmed"><h2 style="margin:0">${L('المعلومات الطبية', 'Medical information')}</h2></div>` : ''}
    <div class="card" style="margin-top:14px" id="cplan"><h2 style="margin-top:0">${L('الخطة الأسبوعية والمحجوز', 'Weekly plan and bookings')}</h2><p class="muted" style="margin:0">${L('جارٍ التحميل…', 'Loading…')}</p></div>`;
  if (canEdit) $('#ce').onclick = () => caseEdit(c);
  if ($('#cmed')) medCase($('#cmed'), c.client_id);
  caseClin(c.client_id).catch(() => {}); // live.js
  casePlan(c).catch((e) => { $('#cplan').innerHTML += `<p class="bad">${esc(errMsg(e))}</p>`; });
}

/* v0.25: planned weekly sessions per service (table client_service_plan, imported 22 Dec from the old scheduler)
   next to what is booked in the calendar this week and next. Service is read from the booked person's role. */
const CASE_SVC = { behaviour: ['سلوكي (ABA)', 'Behaviour (ABA)', ['BT', 'BA', 'QS', 'IH', 'TT']], speech: ['نطق ولغة', 'Speech and language', ['ST', 'SL']], ot: ['علاج وظيفي', 'Occupational therapy', ['OT']] };
async function casePlan(c) {
  const now = new Date(); const w0 = new Date(now); w0.setHours(0, 0, 0, 0); w0.setDate(w0.getDate() - w0.getDay()); const w2 = new Date(w0); w2.setDate(w2.getDate() + 14);
  const [{ data: plan, error: e1 }, { data: ap, error: e2 }] = await Promise.all([
    sb.from('client_service_plan').select('*').eq('client_id', c.client_id),
    sb.from('appointment').select('start_at,status,staff_ids').eq('client_id', c.client_id).eq('kind', 'session').gte('start_at', w0.toISOString()).lt('start_at', w2.toISOString()),
  ]);
  if (e1) throw e1; if (e2) throw e2;
  const role = (id) => (S.staff || []).find((x) => x.id === id)?.role_code;
  const svcOf = (a) => { const r = (a.staff_ids || []).map(role); return Object.keys(CASE_SVC).find((k) => r.some((x) => CASE_SVC[k][2].includes(x))) || 'other'; };
  const wk = (a) => new Date(a.start_at) < new Date(w0.getTime() + 7 * 864e5) ? 0 : 1;
  const cnt = {}; (ap || []).filter((a) => a.status !== 'cancelled').forEach((a) => { const k = svcOf(a); cnt[k] = cnt[k] || [0, 0]; cnt[k][wk(a)]++; });
  const keys = [...new Set([...(plan || []).map((p) => p.service), ...Object.keys(cnt)])];
  const box = $('#cplan'); if (!box) return;
  if (!keys.length) { box.innerHTML = `<h2 style="margin-top:0">${L('الخطة الأسبوعية والمحجوز', 'Weekly plan and bookings')}</h2><p class="muted" style="margin:0">${L('لا خطة أسبوعية ولا جلسات محجوزة لهذا الطفل.', 'No weekly plan and no booked sessions for this child.')}</p>`; return; }
  const nmOf = (id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : ''; };
  box.innerHTML = `<h2 style="margin-top:0">${L('الخطة الأسبوعية والمحجوز', 'Weekly plan and bookings')}</h2>
    <div class="tbl"><table><thead><tr><th>${L('الخدمة', 'Service')}</th><th>${L('المخطط أسبوعيًا', 'Planned a week')}</th><th>${L('محجوز هذا الأسبوع', 'Booked this week')}</th><th>${L('محجوز الأسبوع القادم', 'Booked next week')}</th><th>${L('المعالج الرئيسي', 'Main therapist')}</th></tr></thead><tbody>
    ${keys.map((k) => { const p = (plan || []).find((x) => x.service === k); const b = cnt[k] || [0, 0]; const gap = (n) => p && Math.abs(p.weekly_sessions - n) >= 2 ? ' class="bad"' : '';
      return `<tr><td>${CASE_SVC[k] ? L(CASE_SVC[k][0], CASE_SVC[k][1]) : esc(k === 'other' ? L('أخرى', 'Other') : k)}</td><td>${p ? `${p.weekly_sessions}${p.minutes ? ` × ${p.minutes} ${L('د', 'min')}` : ''}` : '—'}</td><td${gap(b[0])}>${b[0]}</td><td${gap(b[1])}>${b[1]}</td><td>${p ? nmOf(p.main_staff_id) : ''}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="muted" style="margin:8px 0 0">${L('الخطة منقولة من نظام الجدولة القديم', 'Plan imported from the old scheduler')}${(plan || [])[0]?.as_of ? ` · ${esc(plan[0].as_of)}` : ''}. ${L('الأحمر: فرق جلستين أو أكثر عن الخطة.', 'Red: two or more sessions away from the plan.')}</p>`;
}

function caseEdit(c) {
  const st = (S.staff || []).filter((s) => s.status !== 'left');
  const sups = st.filter((s) => CASE_SUP_ROLES.includes(s.role_code)), ths = st.filter((s) => CASE_TH_ROLES.includes(s.role_code));
  const cur = new Set(c.therapists.map((t) => t.id));
  modal(`<h2>${L('فريق الطفل', 'The child\'s team')} ${cname(c)}</h2><form id="cef" class="form">
    ${c.supervisor ? `<div class="field"><label class="lbl">${L('المشرف', 'Supervisor')}</label><p style="margin:4px 0"><b>${esc(T(c.supervisor.ar, c.supervisor.en || c.supervisor.ar))}</b></p>
      <p class="muted" style="margin:0">${L('نقل الحالة إلى مشرف آخر يتم بطلب نقل: توصية المشرف الحالي وتسليم موثق ثم اعتماد مديرة البرامج (WF-LOAD).', 'Moving the case to another supervisor needs a transfer request: the current supervisor\'s recommendation and a written handover, then the Program Director\'s approval (WF-LOAD).')}
      <a href="#/forms/CS-TRF" data-close>${L('طلب نقل الحالة', 'Request a transfer')}</a></p><input type="hidden" name="sup" value="${c.supervisor.id}"></div>`
    : `<div class="field"><label class="lbl">${L('المشرف', 'Supervisor')}</label><select name="sup"><option value="">—</option>${sups.map((s) => `<option value="${s.id}">${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))} · ${roleName(s.role_code)}</option>`).join('')}</select></div>`}
    <div class="field"><label class="lbl">${L('المعالجون والمعلمون', 'Therapists and teachers')}</label><div class="choice" style="max-height:260px;overflow:auto">${ths.map((s) => `<label class="${cur.has(s.id) ? 'on' : ''}"><input type="checkbox" name="th" value="${s.id}" ${cur.has(s.id) ? 'checked' : ''}> ${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))} <span class="muted">· ${roleName(s.role_code)}</span></label>`).join('')}</div></div>
    <div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  wireChoices($('#cef'));
  $('#cef').onsubmit = async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target); const sup = f.get('sup') || null; const th = new Set(f.getAll('th'));
    const end = { to_date: today() };
    const ops = [];
    if ((c.supervisor?.id || null) !== sup) {
      if (c.supervisor) ops.push(sb.from('case_team').update(end).eq('client_id', c.client_id).eq('track', c.track).eq('role', 'supervisor').is('to_date', null));
    }
    [...cur].filter((id) => !th.has(id)).forEach((id) => ops.push(sb.from('case_team').update(end).eq('client_id', c.client_id).eq('track', c.track).eq('role', 'therapist').eq('staff_id', id).is('to_date', null)));
    for (const r of await Promise.all(ops)) if (r.error) return toast(errMsg(r.error), true);
    const ins = [];
    if (sup && (c.supervisor?.id || null) !== sup) ins.push({ client_id: c.client_id, track: c.track, staff_id: sup, role: 'supervisor' });
    [...th].filter((id) => !cur.has(id)).forEach((id) => ins.push({ client_id: c.client_id, track: c.track, staff_id: id, role: 'therapist' }));
    if (ins.length) { const { error } = await sb.from('case_team').insert(ins); if (error) return toast(errMsg(error), true); }
    closeModal(); toast(L('حُفظ الفريق.', 'Team saved.')); S.cases = null; route();
  };
}
