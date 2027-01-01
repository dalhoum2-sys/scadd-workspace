/* SCADD Workspace — Program Director board (v0.14, rebuilt v0.58 on board.js: students and goals first, then therapists, supervisors and the schedule).
   The PD sees every child, every session today and who supervises whom. A session moved or given to
   another person after it was scheduled waits for one tap from the child's supervisor (the PD decides
   when the child has no supervisor yet). v0.20: student progress box (clinical_flag),
   supervisors' supervision sessions from the calendar, absences, and sessions without data (waits for the clinical link). */

const hmT = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayT = (iso) => new Date(iso).toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO', { weekday: 'short', day: 'numeric', month: 'short' });
const namesT = (arr) => (arr || []).map((x) => esc(T(x.ar, x.en || x.ar))).join(L('، ', ', '));

/* Pending schedule changes: one row each, approve with one tap, reject with a reason. */
function changesHtml(list, showSup) {
  if (!list.length) return '';
  return `<div class="needs">${list.map((c) => {
    const f = c.from || {}; const moved = f.start_at && +new Date(f.start_at) !== +new Date(c.start_at);
    /* v0.36: outside what the Program Director approved (team, service, weekly plan) only she decides */
    const why = { team: ['المعالج ليس في الفريق المعتمد', 'The therapist is not in the approved team'], service: ['خدمة مختلفة', 'A different service'], plan: ['جلسة تزيد على الخطة الأسبوعية', 'More than the weekly plan'] }[c.needs];
    const was = `${dayT(f.start_at || c.start_at)} ${hmT(f.start_at || c.start_at)}${c.staff_before ? ' · ' + namesT(c.staff_before) : ''}`;
    const now = `${dayT(c.start_at)} ${hmT(c.start_at)}${c.staff ? ' · ' + namesT(c.staff) : ''}`;
    return `<div class="chg" data-id="${c.id}" style="display:flex;gap:14px;align-items:center;padding:12px 16px">
      <span class="dot act" style="width:10px;height:10px;border-radius:50%;background:var(--bad);flex:none"></span>
      <span style="flex:1"><b><bdi>${esc(c.client_name || '')}</bdi> <span class="muted ltr">${esc(c.client_no || '')}</span></b> · ${why ? L(...why) : moved ? L('تغيّر الوقت', 'Time changed') : L('تغيّر المعالج', 'Therapist changed')}<br>
        ${f.new ? '' : `<span class="muted">${L('كان', 'Was')}: ${was}</span><br>`}<span>${f.new ? L('جلسة جديدة', 'New session') : L('أصبح', 'Now')}: ${now}</span><br>
        <span class="muted">${L('غيّره', 'Changed by')} ${esc(T(c.by_ar, c.by_en) || '')}${showSup ? ' · ' + L('يوافق عليه', 'Approves') + ' ' + (c.sup_ar && !why ? esc(T(c.sup_ar, c.sup_en)) : L('مديرة البرامج', 'Program Director')) : ''}</span></span>
      ${c.can_decide ? `<span class="row" style="gap:6px"><button class="btn ok" data-ok="${c.id}">${c.needs === 'team' ? LI('موافق لهذه الجلسة', 'Approve this session') : LI('موافق', 'Approve')}</button>${c.needs === 'team' && has('GM', 'PD') ? `<button class="btn" data-team="${c.id}">${LI('أضفه لفريق الطفل', 'Add to the child\'s team')}</button>` : ''}<button class="btn" data-no="${c.id}">${LI('رفض', 'Reject')}</button></span>` : ''}</div>`;
  }).join('')}</div>`;
}
function changesWire(el, after) {
  const bad = (e) => toast(/STAFF_DOUBLE_BOOKED|ROOM_DOUBLE_BOOKED/.test(e.message || '') ? L('الموعد الأصلي حُجز لجلسة أخرى. انقل الجلسة من «الجداول» أولًا.', 'The original time is now taken by another session. Move it from Schedule first.') : errMsg(e), true);
  el.querySelectorAll('[data-team]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { const n = await rpc('sched_add_to_team', { p_id: b.dataset.team }); S.cases = null; toast(L(`أُضيف للفريق ووُوفق على ${n} من جلساته`, `Added to the team; ${n} of the waiting sessions approved`)); after(); } catch (e) { b.disabled = false; bad(e); }
  });
  el.querySelectorAll('[data-ok]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await rpc('appointment_decide', { p_id: b.dataset.ok, p_ok: true }); toast(L('تمت الموافقة', 'Approved')); after(); } catch (e) { b.disabled = false; bad(e); }
  });
  el.querySelectorAll('[data-no]').forEach((b) => b.onclick = () => {
    modal(`<h2>${L('رفض التغيير', 'Reject the change')}</h2><p class="muted">${L('يعود الموعد إلى وقته ومعالجه الأصليين، وتُلغى الجلسة إن كانت جديدة.', 'The session goes back to its original time and therapist; a new session is cancelled.')}</p>
      <div class="field"><label class="lbl">${L('السبب', 'Reason')} *</label><textarea id="chgWhy" rows="3"></textarea></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="chgGo">${LI('رفض', 'Reject')}</button><button class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#chgGo').onclick = async () => {
      const why = $('#chgWhy').value.trim(); if (!why) { toast(L('اكتب السبب', 'Write the reason')); return; }
      $('#chgGo').disabled = true;
      try { await rpc('appointment_decide', { p_id: b.dataset.no, p_ok: false, p_note: why }); closeModal(); toast(L('رُفض وأُعيد الموعد', 'Rejected and restored')); after(); } catch (e) { $('#chgGo').disabled = false; bad(e); }
    };
  });
}
/* Card for a supervisor's home page. */
async function changesCard(el) {
  try {
    const list = (await rpc('change_requests', {})).filter((c) => c.can_decide); // only what waits for this person
    if (!list.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card"><h2 style="margin-top:0">${esc(T(`${list.length === 1 ? 'تغيير في جلسة ينتظر موافقتك' : `${list.length} تغييرات في الجلسات تنتظر موافقتك`}`, `${list.length} session ${list.length === 1 ? 'change waits' : 'changes wait'} for your approval`))}</h2>${changesHtml(list, false)}</div>`;
    changesWire(el, () => changesCard(el));
  } catch (_) { el.innerHTML = ''; }
}

const PD_FLAG = { 'S-09': ['فقدان مهارة متقنة', 'Lost a mastered skill'], 'S-10': ['توقف التقدم في هدف', 'Progress stalled on a goal'], 'S-11': ['إتقان أسرع من المتوقع', 'Mastery faster than expected'], 'S-16': ['زيادة في سلوك مستهدف', 'Increase in a target behaviour'], 'S-17': ['عدم استجابة للتدخل', 'No response to the intervention'], 'S-19': ['حادثة بدرجة 4–5', 'Incident of severity 4–5'] };
const PD_REASON = { 'Child illness': ['مرض الطفل', 'Child illness'], 'Family reason': ['ظرف عائلي', 'Family reason'], Transport: ['مواصلات', 'Transport'], 'No-show': ['لم يحضر', 'No-show'] };
const pdName = (x) => `<bdi>${esc(LANG === 'en' ? (x.client_name_en || x.client_name || '') : (x.client_name || x.client_name_en || ''))}</bdi> <span class="muted ltr">${esc(x.client_no || '')}</span>`;
function pdFlag(f, after) {
  const canAct = has('GM', 'PD'); const t = PD_FLAG[f.code] || ['', ''];
  modal(`<h2 style="display:flex;gap:8px;align-items:center"><span class="dot act" style="width:10px;height:10px;border-radius:50%;background:var(--bad)"></span>${pdName(f)}</h2>
    <div class="kvr"><span>${L('المشكلة', 'Problem')}</span><b>${L(...t)} <span class="muted">(${esc(f.code)})</span></b></div>
    ${f.detail ? `<div class="kvr"><span>${L('التفاصيل', 'Details')}</span><b style="font-weight:500">${esc(f.detail)}</b></div>` : ''}
    ${f.goal_ref ? `<div class="kvr"><span>${L('الهدف', 'Goal')}</span><b class="ltr">${esc(f.goal_ref)}</b></div>` : ''}
    <div class="kvr"><span>${L('منذ', 'Since')}</span><b>${fmtDate(f.raised_on)}</b></div>
    <div class="kvr"><span>${L('المشرف', 'Supervisor')}</span><b>${f.sup ? esc(T(f.sup.ar, f.sup.en || f.sup.ar)) : L('بلا مشرف بعد', 'No supervisor yet')}</b></div>
    <div class="kvr"><span>${L('المصدر', 'Source')}</span><b class="ltr" style="font-weight:500">${esc(f.source_ref || '')}</b></div>
    ${canAct ? `<div class="field" style="margin-top:10px"><label class="lbl">${L('ملاحظتك والإجراء', 'Your note and action')}</label><textarea id="pfN" rows="3">${esc(f.pd_note || '')}</textarea></div>` : f.pd_note ? `<p class="muted">${esc(f.pd_note)}</p>` : ''}
    <div class="row" style="margin-top:12px"><a class="btn" href="#/cases/${f.client_id}">${LI('ملف الطالب', 'Student file')}</a>
      ${canAct ? `<button class="btn primary" data-st="in_review">${LI('قيد المتابعة', 'Following up')}</button><button class="btn ok" data-st="closed">${LI('أُغلقت', 'Resolved')}</button>` : ''}<button class="btn" data-close>${LI('إغلاق', 'Close')}</button></div>`);
  document.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => {
    const { error } = await sb.from('clinical_flag').update({ status: b.dataset.st, pd_note: $('#pfN').value.trim() || null, reviewed_by: S.ctx.staff.id, reviewed_at: new Date().toISOString() }).eq('id', f.id);
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('حُفظ', 'Saved')); after();
  });
}
const PD_GAP = { NO_DATA: ['لا يوجد سجل جلسة', 'No session record'], EMPTY: ['سجل الجلسة فارغ', 'Session record is empty'], DRAFT: ['سجل الجلسة مسودة لم تُرسل', 'Session record is a draft, not submitted'] };
/* Sessions marked done in the calendar without a data record (RPC clinical_gaps, fed by the
   clinical project; matched by appointment id, not by student code). An empty list counts only when a list arrived in the last 24 hours. */
function pdGapsHtml(g, done14) {
  const go = LANG === 'en' ? '›' : '‹';
  if (!g || !g.synced_at) return `<p style="margin:0"><b>${L('لم تصل بعد قائمة سجلات الجلسات.', 'The list of session records has not arrived yet.')}</b></p><p class="muted" style="margin:6px 0 0">${esc(T(`في التقويم ${done14 || 0} جلسة مسجلة «تمت» خلال 14 يومًا. عند وصول القائمة يظهر هنا كل طالب حضر ولم تُدخل بياناته.`, `The calendar has ${done14 || 0} sessions marked done in 14 days. Once the list arrives, every student who attended without data entered shows here.`))}</p>`;
  const stale = Date.now() - new Date(g.synced_at).getTime() > 24 * 3600e3;
  const when = `<p class="muted" style="margin:8px 0 0;font-size:13px">${L('آخر قائمة وصلت', 'Last list received')}: ${esc(new Date(g.synced_at).toLocaleString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn'))}${stale ? ' · <b style="color:var(--bad)">' + L('أقدم من 24 ساعة، فلا تعتمدي على خلو الخانة.', 'older than 24 hours, so an empty box is not reliable.') + '</b>' : ''}</p>`;
  const rows = g.rows || [];
  if (!rows.length && !done14) return `<p style="margin:0"><b>${L('لم تُسجَّل أي جلسة «تمّت» خلال 14 يومًا، فلا يمكن المقارنة.', 'No session was marked done in 14 days, so there is nothing to compare.')}</b></p>` + when;
  if (!rows.length) return (stale ? '' : `<div class="allclear">${L('كل جلسة سُجلت «تمّت» لها سجل بيانات.', 'Every session marked done has a data record.')}</div>`) + when;
  return `<p class="muted" style="margin:0 0 8px">${L('جلسات سُجلت «تمت» في التقويم وليس لها سجل بيانات.', 'Sessions marked done in the calendar with no data record.')}</p>
    <div class="needs">${rows.map((x) => `<a href="#/cases/${x.client_id}"><span class="dot ${x.state === 'DRAFT' ? 'soon' : 'act'}"></span><span><b>${pdName(x)}</b> · ${L(...(PD_GAP[x.state] || [x.state, x.state]))}<br><span class="muted">${dayT(x.start_at)} <bdi>${hmT(x.start_at)}</bdi>${(x.staff || []).length ? ' · ' + namesT(x.staff) : ''}</span></span><span class="go">${go}</span></a>`).join('')}</div>${when}`;
}
function pdWatchHtml(w) {
  const go = LANG === 'en' ? '›' : '‹'; const flags = w.flags || []; const ab = w.absent || [];
  const dt = (x) => (x ? fmtDate(String(x).slice(0, 10)) : '—');
  /* Regression flags are clinical: the database withholds them from the Operations Manager, so the box is not drawn at all. */
  const prog = w.flags_hidden ? '' : `<h3 class="section" id="prog">${L('تطور الطلاب', 'Student progress')}</h3><div class="card">
    ${flags.length ? `<p class="muted" style="margin:0 0 8px">${L('طلاب يحتاجون انتباهك. اضغط على الطالب لترى المشكلة وتفتح ملفه.', 'Students who need you. Tap a student to see the problem and open their file.')}</p>
      <div class="needs">${flags.map((f) => `<a href="javascript:void 0" data-flag="${f.id}"><span class="dot ${['S-09', 'S-10', 'S-16', 'S-17', 'S-19'].includes(f.code) ? 'act' : 'soon'}"></span><span><b>${pdName(f)}</b> · ${L(...(PD_FLAG[f.code] || ['', '']))}<br><span class="muted">${L('منذ', 'since')} ${fmtDate(f.raised_on)}${f.status === 'in_review' ? ' · ' + L('قيد المتابعة', 'following up') : ''}</span></span><span class="go">${go}</span></a>`).join('')}</div>`
      : w.clinical_linked && !w.clinical_judged ? `<p style="margin:0"><b>${L('لا توجد بيانات أهداف بعد، فلا يمكن كشف أي تراجع.', 'There is no goal data yet, so no decline can be detected.')}</b></p>
         <p class="muted" style="margin:6px 0 0">${L('يظهر الطلاب المتراجعون هنا بعد اعتماد الأهداف وإرسال جلساتها.', 'Students who decline appear here once goals are approved and their sessions are sent.')}</p>`
      : w.clinical_linked ? `<div class="allclear">${L('لا تراجع في أي هدف له بيانات كافية.', 'No decline in any goal that has enough data.')}</div>`
      : `<p style="margin:0"><b>${L('قائمة التراجع لم تُحدَّث.', 'The list of declines is not up to date.')}</b></p>
         <p class="muted" style="margin:6px 0 0">${L('لم تصل قائمة الطلاب المتراجعين خلال آخر 24 ساعة، فلا تعتمدي على خلو هذه الخانة.', 'No list has arrived in the last 24 hours, so an empty box here does not mean there is no regression.')}</p>`}</div>`;
  const abH = `<h3 class="section" id="abs">${L('الغياب والجلسات دون بيانات (آخر 14 يومًا)', 'Absences and sessions without data (last 14 days)')}</h3><div class="grid g2">
    <div class="card"><h2 style="margin-top:0">${L('طلاب غابوا', 'Students who were absent')}</h2>
      ${ab.length ? `<div class="needs">${ab.map((x) => `<a href="#/cases/${x.client_id}"><span class="dot ${x.n >= 3 ? 'act' : 'soon'}"></span><span><b>${pdName(x)}</b><br><span class="muted">${esc(T(`${x.n} مرة`, `${x.n} time${x.n > 1 ? 's' : ''}`))} · ${(x.reasons || []).map((r) => L(...(PD_REASON[r] || [r, r]))).join(L('، ', ', '))} · ${L('آخرها', 'last')} ${dt(x.last)}</span></span><span class="go">${go}</span></a>`).join('')}</div>`
        : w.unrecorded_sessions ? '' : `<div class="allclear">${L('لا غياب مسجل في التقويم.', 'No absence recorded in the calendar.')}</div>`}
      ${w.unrecorded_sessions ? `<p style="margin:10px 0 0;color:var(--bad)">${esc(T(`${w.unrecorded_sessions} جلسة مضى وقتها ولم يُسجَّل حضورها أو غيابها.`, `${w.unrecorded_sessions} past sessions have no attendance recorded.`))} <a href="#/cal">${L('التقويم', 'Calendar')}</a></p>` : ''}</div>
    <div class="card"><h2 style="margin-top:0">${L('حاضرون دون بيانات جلسة', 'Present but no session data')}</h2>${pdGapsHtml(w.gaps, w.done_sessions_14)}</div></div>`;
  return { prog, abH };
}

/* v0.25 urgent work (GM 22 Dec): children whose booked sessions in the next 7 days differ from their weekly plan
   (client_service_plan) by 5 or more, and children with sessions or a plan but no supervisor. Computed live (RPC
   pd_plan_gaps), so an item leaves the list once the booking or the team is fixed. */
function pdPlanHtml(pg) {
  if (!pg) return { ok: false, html: '', nGap: 0, nNoSup: 0 };
  const go = LANG === 'en' ? '›' : '‹'; const g = pg.gaps || [], ns = pg.no_supervisor || [];
  if (!g.length && !ns.length) return { ok: true, html: '', nGap: 0, nNoSup: 0 };
  const html = `<h3 class="section" id="plan">${L('عمل طارئ: الخطة الأسبوعية والمحجوز', 'Urgent: weekly plan against bookings')}</h3><div class="card">
    ${ns.length ? `<h4 style="margin:0 0 6px">${L('بلا مشرف', 'No supervisor')}</h4><div class="needs">${ns.map((x) => `<a href="#/plan/${x.client_id}"><span class="dot act"></span><span><b>${pdName(x)}</b><br><span class="muted">${L('حدّدي المشرف من صفحة الطفل', 'Set the supervisor on the child\'s page')}</span></span><span class="go">${go}</span></a>`).join('')}</div>` : ''}
    ${g.length ? `<h4 style="margin:${ns.length ? 14 : 0}px 0 6px">${L('المحجوز خلال 7 أيام مقابل الخطة', 'Booked in the next 7 days against the plan')}</h4><div class="needs">${g.map((x) => `<a href="#/plan/${x.client_id}"><span class="dot act"></span><span><b>${pdName(x)}</b><br><span class="muted">${esc(T(`الخطة ${x.planned} جلسة أسبوعيًا · المحجوز ${x.booked} · الفرق ${x.booked - x.planned > 0 ? '+' : ''}${x.booked - x.planned}`, `plan ${x.planned} a week · booked ${x.booked} · difference ${x.booked - x.planned > 0 ? '+' : ''}${x.booked - x.planned}`))}</span></span><span class="go">${go}</span></a>`).join('')}</div>` : ''}
    <p class="muted" style="margin:8px 0 0">${L('تختفي كل حالة من القائمة تلقائيًا عند تصحيح الحجز أو تحديد المشرف.', 'Each item leaves the list by itself once the booking or the supervisor is fixed.')}</p></div>`;
  return { ok: true, html, nGap: g.length, nNoSup: ns.length };
}

/* The page answers, in this order: who needs me now, how are the students doing and can I rely on the figures, what are their goals,
   how are the therapists and supervisors doing, and what is wrong in the schedule. One tab for each, so no tab is long.
   The Operations Manager gets the session and schedule tabs only; the database withholds everything clinical. */
const PDV = { tab: null, f: {} };
const PD_TABS = [['students', 'الطلاب', 'Students'], ['goals', 'الأهداف', 'Goals'], ['staff', 'المعالجون والمعلمون', 'Therapists and teachers'], ['supervisors', 'المشرفون', 'Supervisors'], ['schedule', 'الجدول والغياب', 'Schedule and absences']];
async function viewPD(v, arg, arg2) {
  const [d, w, gaps, pg, cc, mine, B] = await Promise.all([rpc('pd_board'), rpc('pd_watch').catch(() => ({})), rpc('clinical_gaps', { p_days: 14 }).catch(() => null), rpc('pd_plan_gaps').catch(() => null), rpc('child_clashes', { p_days: 14 }).catch(() => []), alertsLoad(), boardLoad()]);
  if (w) w.gaps = gaps;
  const tabs = PD_TABS.filter(([k]) => B.scope !== 'ops' || ['staff', 'schedule'].includes(k)); const ok = (k) => tabs.some((t) => t[0] === k) && k;
  PDV.tab = ok(arg) || (arg === undefined && $('#pdtab') && ok(PDV.tab)) || tabs[0][0]; if (arg === 'students') PDV.f.students = arg2 || ''; const at = location.hash;
  const W = pdWatchHtml(w || {}); const up = d.upcoming || {}, wk = d.week || {}; const changes = d.changes || [], todayL = d.today || [];
  const PG = pdPlanHtml(pg), CC = clashHtml(cc || []); const go = (h) => `href="${h}"`;
  /* only what this viewer has to act on; each line opens the tab that holds it */
  const PD_AT = { flag: ['students', 'prog'], no_sup: ['schedule', 'plan'], plan_high: ['schedule', 'plan'], chg: ['schedule', 'chg'], clash: ['schedule', 'clash'], sup: ['supervisors', 'supv'] };
  const need = mine && mine.filter((a) => ['children', 'schedule', 'sessions', 'requests'].includes(a.area)).map((a) => (PD_AT[a.code] && ['#/pd', '#/home'].includes(a.href) ? { ...a, href: '#/pd#' + PD_AT[a.code].join('#') } : a));
  const byPerson = {};
  todayL.forEach((a) => (a.staff || [{ ar: '—', en: '—' }]).forEach((p) => { const k = T(p.ar, p.en || p.ar); (byPerson[k] = byPerson[k] || []).push(a); }));
  const kind = (k) => esc(T(...(CAL_KINDS[k] || CAL_KINDS.other).slice(0, 2)));
  const TAB = {
    students: () => { const C = bdCount(B), pick = PDV.f.students || ''; const hr = (k) => `href="#/pd/students/${k}" data-pick="${k}"`;
      return `${bdVitals(B, hr)}
      <div class="grid g2" style="margin-top:14px"><div class="card"><h2 style="margin-top:0">${L('هل يمكن الاعتماد على هذه الأرقام؟', 'Can these figures be relied on?')}</h2>${bdTrust(B)}${bdWhen(B.at)}</div>
        <div class="card"><h2 style="margin-top:0">${L('أين تتوقف المعلومات', 'Where the information stops')}</h2>${C.all - C.judged ? `<p class="muted" style="margin:0 0 4px">${L(`${C.all - C.judged} من ${C.all} طلاب لا يمكن الحكم على تقدمهم. هذه أول خطوة ناقصة عند كل منهم.`, `${C.all - C.judged} of ${C.all} students cannot be judged. This is the first missing step for each.`)}</p>${bdStops(B, hr)}` : `<div class="allclear">${L('يمكن الحكم على تقدم كل الطلاب.', 'Progress can be judged for every student.')}</div>`}</div></div>
      ${W.prog}
      <h3 class="section" id="kids">${pick ? L(...(pick === 'unk' ? ['لا يمكن الحكم على تقدمهم بعد', 'Cannot be judged yet'] : BD_KID[pick] || ['كل الطلاب', 'All students'])) + ` <a href="#/pd/students" data-pick="" style="font-weight:500">· ${L('كل الطلاب', 'All students')}</a>` : L('كل الطلاب', 'All students')}</h3><div class="card">${bdKids(B, pick, go)}</div>`; },
    goals: () => bdGoals(B, PDV.f.goals, go),
    staff: () => `<div class="card">${bdStaff(B, B.people.filter((p) => ['BT', 'ST', 'TT', 'TE', 'SH'].includes(p.role) || (+p.kids && !+p.sup_kids) || B.scope === 'ops'), go)}${bdWhen(B.at)}</div>`,
    supervisors: () => `<div class="card" id="supv">${bdSupers(B, go)}</div>`,
    schedule: () => `<div class="vital" style="margin-top:0">
        <a href="#/cal"><b>${+wk.sessions || 0}</b><span>${esc(T(`جلسة هذا الأسبوع · ملغاة ${wk.cancelled || 0} · لم يحضر ${wk.no_show || 0}`, `sessions this week · ${wk.cancelled || 0} cancelled · ${wk.no_show || 0} no-show`))}</span></a>
        <a href="#/cal"><b>${+up.assessment || 0}</b><span>${L('تقييمات خلال 14 يومًا', 'assessments in 14 days')}</span></a>
        <a href="#/cal"><b>${+up.consultation || 0}</b><span>${L('استشارات خلال 14 يومًا', 'consultations in 14 days')}</span></a>
        <a href="#/cal"><b>${+up.parent_meeting || 0}</b><span>${L('اجتماعات أهل خلال 14 يومًا', 'parent meetings in 14 days')}</span></a></div>
      ${changes.length ? `<h3 class="section" id="chg">${L('تغييرات تنتظر الموافقة', 'Changes waiting for approval')}</h3><div class="card" id="chgl">${changesHtml(changes, true)}</div>` : ''}
      ${PG.html}${CC.html}${W.abH}
      <h3 class="section">${L('جلسات اليوم: من مع أي طفل', 'Today: who is with which child')}</h3>
      <div class="card">${Object.keys(byPerson).length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('المواعيد', 'Appointments')}</th></tr>
        ${Object.entries(byPerson).sort().map(([n, list]) => `<tr><td><b>${esc(n)}</b></td><td>${list.map((a) => `<div style="margin:3px 0"><b><bdi>${hmT(a.start_at)}</bdi></b> ${kind(a.kind)}${a.client_no ? ` <bdi>${esc(a.client_name || a.client_no)}</bdi>` : ''}${a.sup ? ` <span class="muted">· ${L('المشرف', 'supervisor')}: <bdi>${esc(T(a.sup.ar, a.sup.en))}</bdi></span>` : ''}${a.change_status === 'pending' ? ` <b style="color:var(--bad)">· ${L('بانتظار الموافقة', 'awaiting approval')}</b>` : ''}</div>`).join('')}</td></tr>`).join('')}</table></div>`
        : `<div class="allclear">${L('لا مواعيد اليوم في التقويم.', 'No appointments in the calendar today.')}</div>`}</div>`,
  };
  v.innerHTML = `<div class="page-head"><div><h1>${L('البرامج', 'Programs')}</h1>
      <div class="muted">${esc(T(`${B.kids.length} طفلًا · ${todayL.length} موعدًا اليوم`, `${B.kids.length} children · ${todayL.length} appointments today`))}</div></div>
      <div class="row"><a class="btn primary" href="#/cal">${L('التقويم', 'Calendar')}</a><a class="btn" href="#/cases">${L('الحالات', 'Cases')}</a><a class="btn" href="#/evals">${L('نتائج التقييمات', 'Evaluation results')}</a></div></div>
    ${alertCard(need)}<nav class="seg" style="margin:20px 0 14px" id="pdseg">${tabs.map(([k, ar, en]) => `<a href="#/pd/${k}" data-tab="${k}">${L(ar, en)}</a>`).join('')}</nav><div id="pdtab"></div>`;
  const show = (tab, anchor) => {
    PDV.tab = tab; const el = $('#pdtab'); el.innerHTML = TAB[tab](); tidy(el);
    document.querySelectorAll('#pdseg a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
    const ch = $('#chgl'); if (ch) changesWire(ch, () => viewPD(v));
    el.querySelectorAll('[data-flag]').forEach((a) => a.onclick = () => pdFlag((w.flags || []).find((f) => f.id === a.dataset.flag), () => viewPD(v)));
    el.querySelectorAll('[data-pick]').forEach((a) => a.onclick = (e) => { e.preventDefault(); PDV.f.students = a.dataset.pick; show('students', 'kids'); });
    const f = el.querySelector('[data-bdf]'); if (f) f.onchange = () => { PDV.f.goals = f.value; show('goals'); };
    if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
  };
  /* The address follows the tab, so Back from a student returns to the same tab. */
  const put = (tab) => { const h = '#/pd/' + tab; if (location.hash !== h) { history.replaceState(null, '', h); NAV[Math.max(NAV.length - 1, 0)] = h; } };
  v.querySelectorAll('[data-tab]').forEach((a) => a.onclick = (e) => { e.preventDefault(); if (a.dataset.tab === 'students') PDV.f.students = ''; put(a.dataset.tab); show(a.dataset.tab); });
  v.querySelectorAll('a[href^="#/pd#"]').forEach((a) => a.onclick = (e) => { e.preventDefault(); const [, , tab, anchor] = a.getAttribute('href').split('#'); if (!ok(tab)) return; put(tab); show(tab, anchor); });
  if (location.hash === at) show(PDV.tab, arg2 ? 'kids' : null);
}

/* v0.29.3: a child booked in two overlapping appointments (RPC child_clashes). A warning only: nothing is blocked.
   Pairs where both bookings hold exactly the same group of children look like one group led by two therapists and are shown apart. */
function clashHtml(list) {
  const real = list.filter((x) => !x.co_led), co = list.filter((x) => x.co_led);
  const kids = new Set(real.map((x) => x.client_id)).size;
  if (!list.length) return { n: 0, html: '' };
  const who = (x) => (x.staff || []).map((s) => esc(T(s.ar, s.en))).join(' · ');
  const row = (x) => `<a href="#/cal/${String(x.start_at).slice(0, 10)}"><span class="dot soon"></span><span><b>${esc(T(x.name_ar || x.client_no, x.name_en || x.name_ar || x.client_no))}</b> · ${fmtDT(x.start_at)}<br><span class="muted">${who(x)}</span></span></a>`;
  return { n: kids, html: `<h3 class="section" id="clash">${L('طفل محجوز مرتين في الوقت نفسه', 'Child booked twice at the same time')}</h3><div class="card">
    <div class="note">${L('تنبيه فقط، لا يمنع الحجز. راجع مع المشرف وألغِ أحد الموعدين إن لم يكن مقصودًا.', 'A warning only; nothing is blocked. Check with the supervisor and cancel one booking if it was not meant.')}</div>
    ${real.length ? `<div class="needs">${real.map(row).join('')}</div>` : `<div class="empty">${L('لا تعارض فعلي في الأسبوعين القادمين.', 'No real clash in the next two weeks.')}</div>`}
    ${co.length ? `<details style="margin-top:10px"><summary>${L(`${co.length} موعدًا يبدو جلسة جماعية بمعالجَين (المجموعة نفسها)`, `${co.length} bookings look like one group led by two therapists (same group)`)}</summary><div class="needs">${co.map(row).join('')}</div></details>` : ''}</div>` };
}
