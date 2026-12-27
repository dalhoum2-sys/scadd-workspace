/* SCADD Workspace — Program Director board (v0.14).
   The PD sees every child, every session today and who supervises whom. A session moved or given to
   another person after it was scheduled waits for one tap from the child's supervisor (the PD decides
   when the child has no supervisor yet). v0.20: student progress box (clinical_flag, fed by the clinical project; waits until linked),
   supervisors' supervision sessions from the calendar, absences, and sessions without data (waits for the clinical link). */

const hmT = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dayT = (iso) => new Date(iso).toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO', { weekday: 'short', day: 'numeric', month: 'short' });
const namesT = (arr) => (arr || []).map((x) => esc(T(x.ar, x.en || x.ar))).join('، ');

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
    const list = await rpc('change_requests', {});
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
/* Sessions marked done in the calendar that the ABA data system reports as having no data (RPC clinical_gaps, fed by the
   clinical project; matched by appointment id, not by student code). An empty list counts only when a list arrived in the last 24 hours. */
function pdGapsHtml(g, done14) {
  const go = LANG === 'en' ? '›' : '‹';
  if (!g || !g.synced_at) return `<p style="margin:0"><b>${L('لم تصل بعد قائمة الجلسات من نظام بيانات ABA.', 'No session list has arrived from the ABA data system yet.')}</b></p><p class="muted" style="margin:6px 0 0">${esc(T(`في التقويم ${done14 || 0} جلسة مسجلة «تمت» خلال 14 يومًا. عند وصول القائمة يظهر هنا كل طالب حضر ولم تُدخل بياناته.`, `The calendar has ${done14 || 0} sessions marked done in 14 days. Once the list arrives, every student who attended without data entered shows here.`))}</p>`;
  const stale = Date.now() - new Date(g.synced_at).getTime() > 24 * 3600e3;
  const when = `<p class="muted" style="margin:8px 0 0;font-size:13px">${L('آخر قائمة وصلت', 'Last list received')}: ${esc(new Date(g.synced_at).toLocaleString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn'))}${stale ? ' · <b style="color:var(--bad)">' + L('أقدم من 24 ساعة، فلا تعتمدي على خلو الخانة.', 'older than 24 hours, so an empty box is not reliable.') + '</b>' : ''}</p>`;
  const rows = g.rows || [];
  if (!rows.length) return (stale ? '' : `<div class="allclear">${L('كل جلسة «تمت» وصل عنها سجل في نظام بيانات ABA فيها بيانات.', 'Every session marked done that the ABA data system reported has data.')}</div>`) + when;
  return `<p class="muted" style="margin:0 0 8px">${L('جلسات سُجلت «تمت» في التقويم وليس لها بيانات في نظام بيانات ABA.', 'Sessions marked done in the calendar with no data in the ABA data system.')}</p>
    <div class="needs">${rows.map((x) => `<a href="#/cases/${x.client_id}"><span class="dot ${x.state === 'DRAFT' ? 'soon' : 'act'}"></span><span><b>${pdName(x)}</b> · ${L(...(PD_GAP[x.state] || [x.state, x.state]))}<br><span class="muted">${dayT(x.start_at)} <bdi>${hmT(x.start_at)}</bdi>${(x.staff || []).length ? ' · ' + namesT(x.staff) : ''}</span></span><span class="go">${go}</span></a>`).join('')}</div>${when}`;
}
function pdWatchHtml(w) {
  const go = LANG === 'en' ? '›' : '‹'; const flags = w.flags || []; const sup = w.supervision || []; const ab = w.absent || [];
  const dt = (x) => (x ? fmtDate(String(x).slice(0, 10)) : '—');
  /* Regression flags are clinical: the database withholds them from the Operations Manager, so the box is not drawn at all. */
  const prog = w.flags_hidden ? '' : `<h3 class="section" id="prog">${L('تطور الطلاب', 'Student progress')}</h3><div class="card">
    ${flags.length ? `<p class="muted" style="margin:0 0 8px">${L('طلاب يحتاجون انتباهك. اضغط على الطالب لترى المشكلة وتفتح ملفه.', 'Students who need you. Tap a student to see the problem and open their file.')}</p>
      <div class="needs">${flags.map((f) => `<a href="javascript:void 0" data-flag="${f.id}"><span class="dot ${['S-09', 'S-10', 'S-16', 'S-17', 'S-19'].includes(f.code) ? 'act' : 'soon'}"></span><span><b>${pdName(f)}</b> · ${L(...(PD_FLAG[f.code] || ['', '']))}<br><span class="muted">${L('منذ', 'since')} ${fmtDate(f.raised_on)}${f.status === 'in_review' ? ' · ' + L('قيد المتابعة', 'following up') : ''}</span></span><span class="go">${go}</span></a>`).join('')}</div>`
      : w.clinical_linked && !w.clinical_judged ? `<p style="margin:0"><b>${L('الربط يعمل، ولا توجد بيانات أهداف بعد.', 'The link works; there is no goal data yet.')}</b></p>
         <p class="muted" style="margin:6px 0 0">${L('يظهر الطلاب المتراجعون هنا بعد اعتماد الأهداف وإرسال جلساتها في نظام بيانات ABA.', 'Students showing regression appear here once goals are approved and their sessions are submitted in the ABA data system.')}</p>`
      : w.clinical_linked ? `<div class="allclear">${L('لا تراجع عند أي طالب الآن.', 'No student is regressing now.')}</div>`
      : `<p style="margin:0"><b>${L('بانتظار الربط مع النظام العيادي.', 'Waiting for the link with the clinical system.')}</b></p>
         <p class="muted" style="margin:6px 0 0">${L('لم تصل قائمة الطلاب المتراجعين من نظام بيانات ABA خلال آخر 24 ساعة، فلا تعتمدي على خلو هذه الخانة.', 'No regression list has arrived from the ABA data system in the last 24 hours, so an empty box here does not mean there is no regression.')}</p>`}</div>`;
  const supH = `<h3 class="section" id="supv">${L('التزام المشرفين بجلسات الإشراف (آخر 30 يومًا)', 'Supervisors and their supervision sessions (last 30 days)')}</h3><div class="card">
    <div class="tbl"><table><tr><th>${L('المشرف', 'Supervisor')}</th><th>${L('أطفال', 'Children')}</th><th>${L('فريق', 'Team')}</th><th>${L('مجدولة', 'Booked')}</th><th>${L('تمت', 'Done')}</th><th>${L('ساعات', 'Hours')}</th><th>${L('ملغاة أو لم تحدث', 'Cancelled or missed')}</th><th>${L('لم تُسجّل نتيجتها', 'Outcome not recorded')}</th><th>${L('آخر جلسة', 'Last')}</th><th>${L('القادمة', 'Next')}</th></tr>
    ${sup.map((x) => `<tr><td><a href="#/team/${x.id}"><b>${esc(T(x.ar, x.en || x.ar))}</b></a> <span class="muted">${roleName(x.role)}</span></td><td>${x.children}</td><td>${x.team}</td><td>${x.booked}</td><td><b>${x.done}</b></td><td>${x.hours_done}</td><td>${x.missed ? `<b style="color:var(--bad)">${x.missed}</b>` : 0}</td><td>${x.unrecorded ? `<b style="color:var(--bad)">${x.unrecorded}</b>` : 0}</td><td>${dt(x.last_done)}</td><td>${x.next ? dt(x.next) : `<span class="muted">${L('لا شيء', 'none')}</span>`}</td></tr>`).join('')}</table></div>
    <p class="muted" style="margin:8px 0 0;font-size:13px">${L('من مواعيد «إشراف» في التقويم. «تمت» تعني أن الموعد سُجّل «تم». لا يوجد بعد عدد معتمد لجلسات الإشراف المطلوبة لكل مشرف، لذلك لا يُحكم هنا بالنجاح أو التقصير.', 'From "Supervision" appointments in the calendar. "Done" means the appointment was marked done. There is no approved required number of supervision sessions per supervisor yet, so nothing here is judged as pass or fail.')}</p></div>`;
  const abH = `<h3 class="section" id="abs">${L('الغياب والجلسات دون بيانات (آخر 14 يومًا)', 'Absences and sessions without data (last 14 days)')}</h3><div class="grid g2">
    <div class="card"><h2 style="margin-top:0">${L('طلاب غابوا', 'Students who were absent')}</h2>
      ${ab.length ? `<div class="needs">${ab.map((x) => `<a href="#/cases/${x.client_id}"><span class="dot ${x.n >= 3 ? 'act' : 'soon'}"></span><span><b>${pdName(x)}</b><br><span class="muted">${esc(T(`${x.n} مرة`, `${x.n} time${x.n > 1 ? 's' : ''}`))} · ${(x.reasons || []).map((r) => L(...(PD_REASON[r] || [r, r]))).join('، ')} · ${L('آخرها', 'last')} ${dt(x.last)}</span></span><span class="go">${go}</span></a>`).join('')}</div>`
        : `<div class="allclear">${L('لا غياب مسجل في التقويم.', 'No absence recorded in the calendar.')}</div>`}
      ${w.unrecorded_sessions ? `<p style="margin:10px 0 0;color:var(--bad)">${esc(T(`${w.unrecorded_sessions} جلسة مضى وقتها ولم يُسجَّل حضورها أو غيابها.`, `${w.unrecorded_sessions} past sessions have no attendance recorded.`))} <a href="#/cal">${L('التقويم', 'Calendar')}</a></p>` : ''}</div>
    <div class="card"><h2 style="margin-top:0">${L('حاضرون دون بيانات جلسة', 'Present but no session data')}</h2>${pdGapsHtml(w.gaps, w.done_sessions_14)}</div></div>`;
  return { prog, supH, abH, nGaps: ((w.gaps || {}).rows || []).filter((x) => x.state !== 'DRAFT').length, nFlags: flags.filter((f) => f.status === 'open').length, nUnrec: sup.reduce((a, x) => a + (+x.unrecorded || 0), 0), nAbs: ab.filter((x) => x.n >= 3).length };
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

/* v0.25: child handover checks (form CH-INT, from the old system) that need attention: an injury, symptoms,
   a temperature of 37.5 or more, or a child who looked distressed or unwell. Last 48 hours, as far as the person may see. */
async function handoverAlerts() {
  const since = new Date(Date.now() - 48 * 3600e3).toISOString();
  const { data } = await sb.from('submissions').select('id,data,created_at').eq('form_code', 'CH-INT').gte('created_at', since);
  return (data || []).filter((x) => { const d = x.data || {}; return d.injuries === true || (d.symptoms || []).length || +d.temperature >= 37.5 || ['distressed', 'unwell'].includes(d.mood); });
}

async function viewPD(v) {
  const [d, w, gaps, pg, hov, cc, plw] = await Promise.all([rpc('pd_board'), rpc('pd_watch').catch(() => ({})), rpc('clinical_gaps', { p_days: 14 }).catch(() => null), rpc('pd_plan_gaps').catch(() => null), handoverAlerts().catch(() => []), rpc('child_clashes', { p_days: 14 }).catch(() => []), planWaitCount()]);
  if (w) w.gaps = gaps;
  const W = pdWatchHtml(w || {});
  const st = d.students || {}; const up = d.upcoming || {}; const wk = d.week || {}; const rq = d.requests || {};
  const go = LANG === 'en' ? '›' : '‹';
  const changes = d.changes || []; const todayL = d.today || [];
  const need = [];
  const add = (lvl, n, ar, en, href) => +n && need.push(`<a href="${href}"><span class="dot ${lvl}"></span><span><b>${n}</b> ${esc(T(ar, en))}</span><span class="go">${go}</span></a>`);
  const PG = pdPlanHtml(pg);
  const CC = clashHtml(cc || []);
  add('act', plw, 'خطط طلاب تنتظر اعتمادك', 'student plans wait for your approval', '#/plan');
  add('soon', CC.n, 'طفل محجوز في موعدين بالوقت نفسه (تنبيه فقط)', 'children booked twice at the same time (warning only)', '#/pd#clash');
  const dtc = await dataTaskCount();
  add('act', dtc.urgent, 'معلومة طالب ناقصة عاجلة مطلوبة منك', 'urgent pieces of student information needed from you', '#/tasks');
  add('soon', dtc.other, 'معلومة طالب ناقصة مطلوبة منك', 'pieces of student information needed from you', '#/tasks');
  add('act', PG.nNoSup, 'طفل له جلسات أو خطة وليس له مشرف', 'children with sessions or a plan but no supervisor', '#/pd#plan');
  add('act', PG.nGap, `طفل يختلف المحجوز له عن خطته الأسبوعية بـ${(pg || {}).min || 5} جلسات أو أكثر`, `children whose bookings differ from their weekly plan by ${(pg || {}).min || 5} or more sessions`, '#/pd#plan');
  add('act', hov.length, 'استلام طفل فيه إصابة أو أعراض خلال يومين', 'child handovers with an injury or symptoms in two days', '#/records/CH-INT');
  add('act', W.nFlags, 'طالب عنده تراجع يحتاج انتباهك', 'students showing regression', '#/pd#prog');
  add('act', changes.length, 'تغيير في الجدول ينتظر الموافقة', 'schedule changes wait for approval', '#/pd#chg');
  add('act', rq.grievances, 'تظلم مفتوح (تراه أنت والمدير العام فقط)', 'open grievance (only you and the GM see it)', '#/inbox');
  add('act', rq.incidents, 'بلاغ حادثة مفتوح', 'open incident report', '#/inbox');
  add('soon', rq.case_notes, 'طلب أو ملاحظة من معالج لمشرف طفل', 'request or note from a therapist to a child\'s supervisor', '#/records');
  add('act', W.nGaps, 'جلسة حضرها طالب ولم تُدخل بياناتها', 'attended sessions with no data entered', '#/pd#abs');
  add('soon', W.nUnrec, 'جلسة إشراف مضت ولم تُسجّل نتيجتها', 'past supervision sessions with no outcome recorded', '#/pd#supv');
  add('soon', W.nAbs, 'طالب غاب 3 مرات أو أكثر خلال أسبوعين', 'students absent 3 or more times in two weeks', '#/pd#abs');
  if (!PG.ok) add('soon', st.no_supervisor, 'طفل دون مشرف', 'children without a supervisor', '#/cases');
  add('soon', st.no_therapist, 'طفل دون معالج', 'children without a therapist', '#/cases');
  const tr = st.by_track || {};
  const byPerson = {};
  todayL.forEach((a) => (a.staff || [{ ar: '—', en: '—' }]).forEach((p) => { const k = T(p.ar, p.en || p.ar); (byPerson[k] = byPerson[k] || []).push(a); }));
  const kind = (k) => esc(T(...(CAL_KINDS[k] || CAL_KINDS.other).slice(0, 2)));

  v.innerHTML = `<div class="page-head"><div><h1>${L('البرامج', 'Programs')}</h1>
      <div class="muted">${esc(T(`${st.total || 0} طفلًا · ${todayL.length} موعدًا اليوم`, `${st.total || 0} children · ${todayL.length} appointments today`))}</div>
      <div class="sub">${L('أي جلسة يتغير وقتها أو معالجها بعد جدولتها تنتظر موافقة مشرف الطفل بضغطة واحدة؛ إن لم يكن للطفل مشرف فالقرار لمديرة البرامج.', 'A session whose time or therapist changes after it was scheduled waits for one tap from the child\'s supervisor; if the child has no supervisor, the Program Director decides.')}</div></div>
      <div class="row"><a class="btn primary" href="#/cal">${L('التقويم', 'Calendar')}</a><a class="btn" href="#/cases">${L('الحالات', 'Cases')}</a><a class="btn" href="#/evals">${L('نتائج التقييمات', 'Evaluation results')}</a></div></div>
    <div class="card"><h2 style="margin-top:0">${L('ما يحتاج قرارك', 'What needs you')}</h2>
      ${need.length ? `<div class="needs">${need.join('')}</div>` : `<div class="allclear">${L('لا شيء ينتظرك الآن.', 'Nothing waits for you now.')}</div>`}</div>
    <div class="vital">
      <a href="#/cases"><b>${st.total || 0}</b><span>${esc(T(`طفلًا · المركز ${tr.center || 0} · الدمج ${tr.inclusion || 0}`, `children · centre ${tr.center || 0} · inclusion ${tr.inclusion || 0}`))}</span></a>
      <a href="#/cal"><b>${+up.consultation || 0}</b><span>${L('استشارات خلال 14 يومًا', 'consultations in 14 days')}</span></a>
      <a href="#/cal"><b>${+up.assessment || 0}</b><span>${L('تقييمات خلال 14 يومًا', 'assessments in 14 days')}</span></a>
      <a href="#/cal"><b>${+wk.sessions || 0}</b><span>${esc(T(`جلسة هذا الأسبوع · ملغاة ${wk.cancelled || 0} · لم يحضر ${wk.no_show || 0}`, `sessions this week · ${wk.cancelled || 0} cancelled · ${wk.no_show || 0} no-show`))}</span></a>
    </div>
    ${PG.html}${CC.html}${W.prog}${W.abH}
    ${changes.length ? `<h3 class="section" id="chg">${L('تغييرات تنتظر الموافقة', 'Changes waiting for approval')}</h3><div class="card" id="chgl">${changesHtml(changes, true)}</div>` : ''}
    <h3 class="section">${L('جلسات اليوم: من مع أي طفل', 'Today: who is with which child')}</h3>
    <div class="card">${Object.keys(byPerson).length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('المواعيد', 'Appointments')}</th></tr>
      ${Object.entries(byPerson).sort().map(([n, list]) => `<tr><td><b>${esc(n)}</b></td><td>${list.map((a) => `<div style="margin:3px 0"><b><bdi>${hmT(a.start_at)}</bdi></b> ${kind(a.kind)}${a.client_no ? ` <bdi>${esc(a.client_name || a.client_no)}</bdi>` : ''}${a.sup ? ` <span class="muted">· ${L('المشرف', 'supervisor')}: <bdi>${esc(T(a.sup.ar, a.sup.en))}</bdi></span>` : ''}${a.change_status === 'pending' ? ` <b style="color:var(--bad)">· ${L('بانتظار الموافقة', 'awaiting approval')}</b>` : ''}</div>`).join('')}</td></tr>`).join('')}</table></div>`
      : `<div class="allclear">${L('لا مواعيد اليوم في التقويم.', 'No appointments in the calendar today.')}</div>`}</div>
    <h3 class="section">${L('من يشرف على من', 'Who supervises whom')}</h3>
    <div class="card">${(d.supervision || []).length ? `<div class="tbl"><table><tr><th>${L('المشرف', 'Supervisor')}</th><th>${L('الأطفال', 'Children')}</th><th>${L('المعالجون تحت إشرافه', 'Therapists under them')}</th></tr>
      ${d.supervision.map((s) => `<tr><td><b>${esc(T(s.ar, s.en))}</b> <span class="muted">${roleName(s.role)}</span></td><td>${s.children}</td><td>${namesT(s.therapists) || '—'}</td></tr>`).join('')}</table></div>`
      : `<div class="allclear">${L('لم يُحدَّد مشرف لأي طفل بعد. ابدئي من صفحة الحالات.', 'No child has a supervisor yet. Start from the Cases page.')}</div>`}</div>
    ${W.supH}`;
  const el = $('#chgl'); if (el) changesWire(el, () => viewPD(v));
  v.querySelectorAll('[data-flag]').forEach((a) => a.onclick = () => pdFlag((w.flags || []).find((f) => f.id === a.dataset.flag), () => viewPD(v)));
  v.querySelectorAll('a[href^="#/pd#"]').forEach((a) => a.onclick = (e) => { e.preventDefault(); document.getElementById(a.getAttribute('href').split('#')[2])?.scrollIntoView({ behavior: 'smooth' }); });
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
