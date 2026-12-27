/* SCADD Workspace — the student plan (v0.37): one screen for starting a programme or changing it.
   GM, 27 Dec 2026: programme, sessions, therapists, supervisor and the therapist-to-child ratio are chosen here, and the
   system says at once whether the plan can be scheduled. The Program Director (or GM) approves by saving. The Operations
   Manager can prepare it: attendance times take effect at once, the rest goes to the Program Director. */

const PL = { p: null, d: null, base: null };
const PL_RATIO = ['1:1', '1:2', '1:3', '2:1', '2:2', '2:3', '2:4'];
const PL_ERR = { SUPERVISOR_TRANSFER: ['نقل الحالة إلى مشرف آخر يتم بطلب نقل', 'Moving a case to another supervisor needs a transfer request'], BAD_HOURS: ['وقت النهاية يجب أن يكون بعد البداية', 'The end time must be after the start'],
  BAD_PLAN: ['راجع عدد الجلسات والنسبة والأسماء المختارة', 'Check the sessions, the ratio and the people chosen'], NOTE_REQUIRED: ['اكتب سبب الإعادة', 'Write why it goes back'], NOT_PENDING: ['حُسم هذا الطلب من قبل', 'This request was already decided'] };
function plErr(e) { const m = String(e?.message || e); const k = Object.keys(PL_ERR).find((x) => m.includes(x)); return k ? L(...PL_ERR[k]) : errMsg(e); }
const plBoss = () => has('GM', 'PD');
const plName = (x) => esc(T(x.ar || x.client_no, x.en || x.ar || x.client_no));
const plTotal = (d) => d.services.reduce((n, s) => n + s.n, 0);
const plProg = (k) => (PROGRAM[k] ? T(...PROGRAM[k]) : T(...PROGRAM.unspecified));
const plGaps = (n) => [[!n.program || n.program === 'unspecified', 'البرنامج', 'programme'], [!n.services.some((s) => s.n), 'الجلسات', 'sessions'], [!n.sup, 'المشرف', 'supervisor'], [!n.team.length, 'الفريق', 'team'], [!n.hours.some((h) => h.k === 'available'), 'أوقات الحضور', 'attendance']].filter((x) => x[0]).map((x) => T(x[1], x[2]));

async function viewPlan(v, id, track) {
  if (!has('GM', 'PD', 'OP')) throw new Error('NOT_ALLOWED');
  if (!id) return viewPlans(v);
  SD.day = SD.day || sdToday(); if (sdDow(SD.day) === 5) SD.day = sdPlus(SD.day, 1);
  const [p, data] = await Promise.all([rpc('student_plan', { p_client: id, p_track: track || 'center' }), sdLoad(SD.day)]);
  if (!p) throw new Error('NOT_FOUND'); SD.data = data; SD.at = Date.now();
  p.track = track || 'center'; PL.p = p; const cur = JSON.parse(JSON.stringify(p.now)); PL.base = plNorm(cur); PL.d = plNorm({ ...cur, ...(p.req ? p.req.data : {}) });
  v.innerHTML = '<div id="pl"></div>'; plPaint();
}
function plNorm(n) {
  const has1 = (s) => (n.services || []).find((x) => x.service === s);
  return { program: n.program || 'unspecified', sup: n.sup || '', team: [...(n.team || [])].sort(), max_day: n.max_day ? +n.max_day : null,
    services: Object.keys(SD_SVC).map((s) => { const x = has1(s) || {}; return { service: s, n: +x.n || 0, minutes: x.minutes || 50, main: x.main || null, ratio: x.ratio || null }; }),
    hours: (n.hours || []).map((h) => ({ k: h.k, d: +h.d, f: h.f, t: h.t })).sort((a, b) => a.k.localeCompare(b.k) || a.d - b.d || a.f.localeCompare(b.f)) };
}
/* Only what really changed is sent, so two people changing different parts do not undo each other. */
function plDiff() { const out = {}; const b = PL.base, d = plNorm(PL.d); Object.keys(d).forEach((k) => { if (JSON.stringify(d[k]) !== JSON.stringify(b[k])) out[k] = k === 'services' ? d.services.filter((s) => s.n > 0) : d[k]; }); return out; }

/* The child as the draft describes them, tried on the real week. */
function plTry() {
  const { p, d } = PL; const key = `${p.client_id}|${p.track}`; const D = SD.data; const old = D.C[key];
  const c = { ...(old || { client_id: p.client_id, track: p.track, client_no: p.client_no, name_ar: p.ar, name_en: p.en }), key, sup: d.sup || null, max_day: d.max_day, team: [...new Set([...d.team, ...(d.sup ? [d.sup] : []), ...d.services.filter((s) => s.n && s.main).map((s) => s.main)])],
    plan: d.services.filter((s) => s.n > 0).map((s) => ({ service: s.service, n: s.n, main: s.main, ratio: s.ratio, minutes: s.minutes })), hours: d.hours };
  const cases = D.cases, by = D.byClient[p.client_id]; D.C[key] = c; D.cases = [...cases.filter((x) => x.key !== key), c]; D.byClient[p.client_id] = c;
  try {
    const W = svWorld({ anyDay: true }); const cap = svCap(W, c); const booked = svUniq(W, c); const fill = sdFill(c, { W, anyDay: true }); const need = svNeed(W, c);
    /* how many of the child's hours each person could take, for choosing the team */
    const W2 = svWorld({ anyDay: true }); const fit = {}; D.staff.forEach((s) => { let n = 0; W2.days.forEach((x) => W2.hours.forEach((m) => { if (W2.fits(c, x, m) && !W2.staffAt(s.id, x, m).length && !sdOff(s.id, x)) n++; })); fit[s.id] = Math.min(n, Math.max(0, SV_WEEK - W2.week(s.id))); });
    return { c, cap, booked, add: fill.items.length, none: fill.none, need, fit, stuck: fill.none ? svWhyStuck(W, c, fill.none) : null, ends: svUniq(W, c) };
  } finally { D.cases = cases; if (old) D.C[key] = old; else delete D.C[key]; if (by) D.byClient[p.client_id] = by; else delete D.byClient[p.client_id]; }
}
/* What most students of the same programme have, as a starting point. */
function plUsual() {
  const k = PL.d.program; if (!PL.list || !k || k === 'unspecified') return null; const n = {};
  PL.list.filter((x) => x.now.program === k && x.client_id !== PL.p.client_id && x.now.services.some((s) => s.n)).forEach((x) => { const key = Object.keys(SD_SVC).map((s) => x.now.services.find((z) => z.service === s)?.n || 0).join('/'); n[key] = (n[key] || 0) + 1; });
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; if (!best || best[1] < 2) return null; const v = best[0].split('/').map(Number);
  return PL.d.services.every((s, i) => s.n === v[i]) ? null : { v, n: best[1] };
}

function plCheck(R) {
  const { d, p } = PL; const tot = plTotal(d); const li = (lvl, h) => `<li class="${lvl}">${h}</li>`; const out = [];
  if (!tot) out.push(li('soon', L('حدّد عدد الجلسات الأسبوعية.', 'Set the weekly sessions.')));
  if (!d.hours.some((h) => h.k === 'available')) out.push(li('bad', L('سجّل أوقات الحضور ليعرف النظام متى يمكن الحجز.', 'Record the attendance times so the system knows when to book.')));
  else if (R.cap < tot) out.push(li('bad', L(`الخطة ${sdSess(tot)}، وأوقات الحضور تتسع لـ${R.cap} فقط. زد الأوقات أو خفّض الخطة.`, `The plan is ${tot} sessions but the attendance times hold only ${R.cap}. Add times or lower the plan.`)));
  else if (tot) out.push(li('ok', L(`أوقات الحضور تتسع للخطة (${R.cap} ساعة).`, `The attendance times hold the plan (${R.cap} hours).`)));
  d.services.filter((s) => s.n > 0).forEach((s) => { if (!R.c.team.some((id) => sdGives(R.c, id, [s.service]) && (SV_CARE.includes(SD.data.S[id]?.role) || s.main === id))) out.push(li('bad', L(`لا أحد في الفريق يقدّم: ${T(...SD_SVC[s.service])}.`, `Nobody in the team gives: ${SD_SVC[s.service][1]}.`))); });
  if (!d.sup) out.push(li('soon', L('لا مشرف محدد.', 'No supervisor is set.')));
  if (tot) {
    if (R.booked > tot) out.push(li('soon', L(`المحجوز الآن ${sdSess(R.booked)}، أكثر من الخطة بـ${R.booked - tot}.`, `${R.booked} are booked now, ${R.booked - tot} more than the plan.`)));
    else if (!R.none) out.push(li('ok', R.add ? L(`المحجوز ${R.booked}، ويوجد وقت للناقص (${R.add}) مع هذا الفريق.`, `${R.booked} booked, and there is time for the missing ${R.add} with this team.`) : L('كل جلسات الخطة محجوزة.', 'Every planned session is booked.')));
    else if (R.cap >= tot && d.hours.length) out.push(li('soon', L(`المحجوز ${R.booked}، ويوجد وقت لـ${R.add} أخرى. تبقى ${sdSess(R.none)} لا وقت لها مع هذا الفريق.`, `${R.booked} booked, time for ${R.add} more. ${R.none} have no time with this team.`)));
  }
  const help = (R.stuck?.help || []).filter((h) => !d.team.includes(h.staff));
  return `<ul class="pl-check">${out.join('')}</ul>${help.length ? `<p class="muted" style="margin:10px 0 6px">${L('يساعد إضافة', 'Adding would help')}:</p><div class="pl-help">${help.map((h) => `<button type="button" data-th="${h.staff}">＋ ${sdStaff(h.staff)} <span class="muted">${sdSess(h.n)}</span></button>`).join('')}</div>` : ''}`;
}
/* what the request changes, in words */
function plChanges(b, d) {
  const out = []; const nm1 = (id) => (id ? sdStaff(id) : '—'); const add = (k, x, y) => out.push(`<tr><td>${k}</td><td>${x}</td><td><b>${y}</b></td></tr>`);
  if (b.program !== d.program) add(L('البرنامج', 'Programme'), esc(plProg(b.program)), esc(plProg(d.program)));
  d.services.forEach((s, i) => { const o = b.services[i]; const f = (x) => (x.n ? `${x.n}${x.ratio ? ` · <bdi>${esc(x.ratio)}</bdi>` : ''}${x.main ? ` · ${nm1(x.main)}` : ''}` : '—'); if (JSON.stringify(o) !== JSON.stringify(s)) add(L(...SD_SVC[s.service]), f(o), f(s)); });
  if (b.sup !== d.sup) add(L('المشرف', 'Supervisor'), nm1(b.sup), nm1(d.sup));
  const plus = d.team.filter((x) => !b.team.includes(x)), minus = b.team.filter((x) => !d.team.includes(x));
  if (plus.length) add(L('يُضاف للفريق', 'Added to the team'), '', plus.map(nm1).join('، ')); if (minus.length) add(L('يخرج من الفريق', 'Leaves the team'), minus.map(nm1).join('، '), '');
  return out.length ? `<div class="tbl"><table><tr><th></th><th>${L('الآن', 'Now')}</th><th>${L('المقترح', 'Proposed')}</th></tr>${out.join('')}</table></div>` : '';
}

const plTimes = () => { const o = []; for (let m = 8 * 60; m <= 17 * 60; m += 30) o.push(sdHM(m)); return o; };
function plSel(name, val, any) { const o = plTimes(); if (val && !o.includes(val)) o.push(val); return `<select data-h="${name}">${any ? `<option value="">—</option>` : ''}${o.sort().map((t) => `<option ${t === val ? 'selected' : ''}>${t}</option>`).join('')}</select>`; }
function plPaint() {
  const el = $('#pl'); if (!el) return; const { p, d } = PL; const D = SD.data; const R = plTry(); PL.R = R; const boss = plBoss(); const dirty = Object.keys(plDiff()); const pend = p.req; const own = pend && JSON.stringify(plNorm(d)) !== JSON.stringify(plNorm({ ...p.now, ...pend.data }));
  const team = new Set(d.team); const u = plUsual(); const Y = scrollY;
  const people = D.staff.filter((s) => (SV_CARE.includes(s.role) && (s.role !== 'SH' || p.track === 'inclusion')) || team.has(s.id)); const sups = (S.staff || []).filter((s) => s.status !== 'left' && CASE_SUP_ROLES.includes(s.role_code));
  const day = (w) => { const a = d.hours.find((h) => h.k === 'available' && h.d === w), s = d.hours.find((h) => h.k === 'school' && h.d === w); const more = d.hours.filter((h) => h.d === w).length - (a ? 1 : 0) - (s ? 1 : 0);
    return `<div class="pl-day ${a ? 'on' : ''}"><label><input type="checkbox" data-dayon="${w}" ${a ? 'checked' : ''}> ${L(...WD[w])}</label>${a ? `<span class="pl-t">${plSel(`available|${w}|f`, a.f)} – ${plSel(`available|${w}|t`, a.t)}</span><span class="pl-t muted">${L('مدرسة', 'School')} ${plSel(`school|${w}|f`, s?.f, 1)} – ${plSel(`school|${w}|t`, s?.t, 1)}${more ? ` +${more}` : ''}</span>` : `<span class="muted">${L('لا يحضر', 'not attending')}</span>`}</div>`; };
  const first = d.hours.find((h) => h.k === 'available');
  el.innerHTML = `<div class="page-head"><div><h1><bdi>${plName(p)}</bdi></h1><p class="muted" style="margin:2px 0 0">${L('خطة الطالب', 'Student plan')} · <bdi>${esc(p.client_no)}</bdi> · ${trackName(p.track)}</p></div>
      <div class="row"><a class="btn" href="#/plan">${LI('كل الخطط', 'All plans')}</a><a class="btn" href="#/sched/child/${encodeURIComponent(`${p.client_id}|${p.track}`)}">${LI('جدول الطفل', 'Child\'s schedule')}</a></div></div>
    ${pend ? `<div class="card pl-req"><h2 style="margin-top:0">${boss ? L(`مقترح من ${esc(T(pend.by_ar, pend.by_en || pend.by_ar))}`, `Proposed by ${esc(T(pend.by_ar, pend.by_en || pend.by_ar))}`) : L('مقترحك بانتظار مديرة البرامج', 'Your proposal is with the Program Director')}</h2>${plChanges(PL.base, plNorm({ ...p.now, ...pend.data }))}
      ${boss && !own ? `<div class="row" style="margin-top:10px"><button class="btn primary" id="plOk">${LI('اعتماد المقترح', 'Approve')}</button><input type="text" id="plNote" placeholder="${esc(T('سبب الإعادة', 'Why it goes back'))}" style="max-width:260px"><button class="btn" id="plNo">${LI('إعادة', 'Send back')}</button></div>` : ''}</div>` : ''}
    ${!pend && p.last?.status === 'rejected' ? `<div class="card pl-req"><b>${L('أُعيد آخر مقترح', 'The last proposal was sent back')}:</b> ${esc(p.last.note || '')}</div>` : ''}
    <div class="pl-body"><div class="pl-form">
      <section class="card"><h2>${L('البرنامج', 'Programme')}</h2><div class="pl-pills">${Object.keys(PROGRAM).filter((k) => k !== 'unspecified').map((k) => `<button type="button" data-prog="${k}" class="${d.program === k ? 'on' : ''}">${L(...PROGRAM[k])}</button>`).join('')}</div>
        ${u ? `<button type="button" class="pl-link" id="plUse">${L(`املأ مثل أغلب طلاب هذا البرنامج: ${u.v.map((n, i) => (n ? `${n} ${T(...SD_SVC[Object.keys(SD_SVC)[i]])}` : '')).filter(Boolean).join('، ')}`, `Fill like most students here: ${u.v.map((n, i) => (n ? `${n} ${SD_SVC[Object.keys(SD_SVC)[i]][1]}` : '')).filter(Boolean).join(', ')}`)}</button>` : ''}</section>
      <section class="card"><h2>${L('الجلسات في الأسبوع', 'Sessions a week')} <span class="muted">${plTotal(d)}</span></h2>
        <div class="pl-svcs"><div class="pl-svc hd"><span></span><span>${L('العدد', 'Number')}</span><span>${L('النسبة (معالج : أطفال)', 'Ratio (therapist : children)')}</span><span>${L('المعالج الرئيسي', 'Main therapist')}</span></div>
        ${d.services.map((s, i) => `<div class="pl-svc ${s.n ? '' : 'zero'}"><b><span class="dotc" style="background:${SD_SVC[s.service][2]}"></span> ${L(...SD_SVC[s.service])}</b>
          <span class="pl-step"><button type="button" data-n="${i}|-1" aria-label="−">−</button><input type="number" min="0" max="40" value="${s.n}" data-num="${i}" aria-label="${esc(T(...SD_SVC[s.service]))}"><button type="button" data-n="${i}|1" aria-label="+">＋</button></span>
          <select data-ratio="${i}" ${s.n ? '' : 'disabled'}><option value="">${T('غير محددة', 'Not set')}</option>${[...new Set([...PL_RATIO, ...(s.ratio ? [s.ratio] : [])])].map((r) => `<option value="${r}" ${s.ratio === r ? 'selected' : ''}>${r}${r === '1:1' ? ` ${T('فردي', 'one to one')}` : ''}</option>`).join('')}</select>
          <select data-main="${i}" ${s.n ? '' : 'disabled'}><option value="">—</option>${D.staff.filter((z) => z.svc.includes(s.service) && (team.has(z.id) || z.id === d.sup) || z.id === s.main).map((z) => `<option value="${z.id}" ${s.main === z.id ? 'selected' : ''}>${sdStaff(z.id)}</option>`).join('')}</select></div>`).join('')}</div>
        <label class="pl-max">${L('أقصى عدد جلسات في اليوم', 'Most sessions in a day')} <select id="plMax"><option value="">—</option>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<option ${d.max_day === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label></section>
      <section class="card"><h2>${L('أوقات الحضور', 'Attendance times')} <span class="muted">${R.cap ? svHour(R.cap) : ''}</span></h2>${[0, 1, 2, 3, 4, 6].map(day).join('')}
        ${first ? `<button type="button" class="pl-link" id="plCopy">${L(`اجعل كل الأيام المختارة مثل ${T(...WD[first.d])}`, `Make every chosen day like ${WD[first.d][1]}`)}</button>` : ''}${boss ? '' : `<p class="muted" style="margin:8px 0 0">${L('أوقات الحضور تُحفظ فورًا، وبقية الخطة تعتمدها مديرة البرامج.', 'Attendance times are saved at once; the Program Director approves the rest.')}</p>`}</section>
      <section class="card"><h2>${L('المشرف والفريق', 'Supervisor and team')}</h2>
        <div class="row" style="margin-bottom:12px"><span class="muted">${L('المشرف', 'Supervisor')}</span>${PL.base.sup ? `<b>${sdStaff(PL.base.sup)}</b> <a class="pl-link" href="#/forms/CS-TRF">${L('طلب نقل', 'Request a transfer')}</a>` : `<select id="plSup"><option value="">${T('اختر المشرف', 'Choose the supervisor')}</option>${sups.map((s) => `<option value="${s.id}" ${d.sup === s.id ? 'selected' : ''}>${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))}</option>`).join('')}</select>`}</div>
        ${Object.keys(SD_SVC).map((k) => { const l = people.filter((s) => s.svc[0] === k).sort((a, b) => (team.has(b.id) - team.has(a.id)) || (R.fit[b.id] - R.fit[a.id])); return l.length ? `<h3>${L(...SD_SVC[k])}</h3><div class="pl-team">${l.map((s) => `<button type="button" data-tm="${s.id}" class="${team.has(s.id) ? 'on' : ''}" aria-pressed="${team.has(s.id)}"><b>${sdStaff(s.id)}</b><span>${R.fit[s.id] ? L(`${svHour(R.fit[s.id])} تناسبه`, `${svHour(R.fit[s.id])} fit`) : L('لا ساعات فارغة تناسبه', 'no free hours fit')}</span></button>`).join('')}</div>` : ''; }).join('')}</section>
    </div><aside class="card pl-side"><h2 style="margin-top:0">${L('هل يمكن تنفيذها؟', 'Can it be scheduled?')}</h2>${plCheck(R)}
      ${dirty.length && (!pend || own) ? `<button class="btn primary" id="plSave" style="width:100%;margin-top:12px">${boss ? (own ? LI('اعتماد مع تعديلاتك', 'Approve with your changes') : LI('اعتماد الخطة', 'Approve the plan')) : dirty.every((k) => ['hours', 'max_day'].includes(k)) ? LI('حفظ أوقات الحضور', 'Save the times') : LI('إرسال لمديرة البرامج', 'Send to the Program Director')}</button><button type="button" class="pl-link" id="plReset">${L('إلغاء تعديلاتي', 'Discard my changes')}</button>`
        : !pend && R.add && R.c.sup ? `<a class="btn primary" style="width:100%;margin-top:12px;text-align:center" href="#/sched/child/${encodeURIComponent(R.c.key)}" id="plGo">${LI('رتّب جلساته الناقصة', 'Schedule the missing sessions')}</a>` : ''}</aside></div>`;
  scrollTo(0, Y); plWire(el);
}
function plWire(el) {
  const { p, d } = PL; const on = (q, f, ev = 'click') => el.querySelectorAll(q).forEach((x) => x.addEventListener(ev, () => f(x))); const id = (q, f, ev = 'click') => { const b = el.querySelector(q); if (b) b.addEventListener(ev, () => f(b)); };
  const again = () => plPaint(); const again2 = () => viewPlan($('#view'), p.client_id, p.track);
  on('[data-prog]', (x) => { d.program = x.dataset.prog; again(); });
  id('#plUse', () => { const u = plUsual(); u.v.forEach((n, i) => (d.services[i].n = n)); again(); });
  on('[data-n]', (x) => { const [i, k] = x.dataset.n.split('|').map(Number); d.services[i].n = Math.max(0, Math.min(40, d.services[i].n + k)); again(); });
  on('[data-num]', (x) => { d.services[+x.dataset.num].n = Math.max(0, Math.min(40, Math.round(+x.value) || 0)); again(); }, 'change');
  on('[data-ratio]', (x) => { d.services[+x.dataset.ratio].ratio = x.value || null; again(); }, 'change');
  on('[data-main]', (x) => { d.services[+x.dataset.main].main = x.value || null; again(); }, 'change');
  id('#plMax', (x) => { d.max_day = x.value ? +x.value : null; again(); }, 'change');
  id('#plSup', (x) => { d.sup = x.value; again(); }, 'change');
  on('[data-tm]', (x) => { const s = x.dataset.tm; if (d.team.includes(s)) { d.team = d.team.filter((z) => z !== s); d.services.forEach((z) => { if (z.main === s) z.main = null; }); } else d.team = [...d.team, s].sort(); again(); });
  on('[data-th]', (x) => { d.team = [...d.team, x.dataset.th].sort(); again(); });
  on('[data-dayon]', (x) => { const w = +x.dataset.dayon; if (x.checked) { const m = d.hours.find((h) => h.k === 'available'); d.hours.push({ k: 'available', d: w, f: m && w !== 6 ? m.f : '09:00', t: m && w !== 6 ? m.t : '14:00' }); } else d.hours = d.hours.filter((h) => h.d !== w); again(); }, 'change');
  on('[data-h]', (x) => { const [k, w, e] = x.dataset.h.split('|'); const h = d.hours.find((z) => z.k === k && z.d === +w);
    if (h) { if (!x.value) d.hours = d.hours.filter((z) => z !== h); else h[e] = x.value; } else if (x.value) d.hours.push({ k, d: +w, f: x.value, t: x.value, [e]: x.value, ...(e === 'f' ? { t: sdHM(Math.min(17 * 60, sdMin(x.value) + 60)) } : { f: sdHM(Math.max(8 * 60, sdMin(x.value) - 60)) }) }); again(); }, 'change');
  id('#plCopy', () => { const s0 = d.hours.find((h) => h.k === 'available'); const same = d.hours.filter((h) => h.d === s0.d); const days = [...new Set(d.hours.filter((h) => h.k === 'available').map((h) => h.d))]; d.hours = days.flatMap((w) => same.map((h) => ({ ...h, d: w, t: w === 6 && h.t > '14:00' ? '14:00' : h.t }))).filter((h) => h.f < h.t); again(); });
  id('#plReset', () => { PL.d = plNorm({ ...p.now, ...(p.req ? p.req.data : {}) }); again(); });
  const run = async (b, f, msg) => { b.disabled = true; try { const r = await f(); S.cases = null; toast(typeof msg === 'function' ? msg(r) : msg); await again2(); } catch (e) { b.disabled = false; toast(plErr(e), true); } };
  id('#plSave', (b) => { if (d.hours.some((h) => h.f >= h.t)) return toast(L(...PL_ERR.BAD_HOURS), true); run(b, () => rpc('student_plan_save', { p_client: p.client_id, p_track: p.track, p_data: { ...(plBoss() && p.req ? Object.fromEntries(Object.keys(p.req.data).map((k) => [k, k === 'services' ? plNorm(d).services.filter((z) => z.n > 0) : plNorm(d)[k]])) : {}), ...plDiff() } }), (r) => (r.status === 'sent' ? L('أُرسلت إلى مديرة البرامج', 'Sent to the Program Director') : L('حُفظت', 'Saved'))); });
  id('#plOk', (b) => run(b, () => rpc('student_plan_decide', { p_id: p.req.id, p_ok: true }), L('اعتُمدت الخطة', 'Plan approved')));
  id('#plNo', (b) => run(b, () => rpc('student_plan_decide', { p_id: p.req.id, p_ok: false, p_note: $('#plNote').value }), L('أُعيد المقترح', 'Sent back')));
  id('#plGo', () => { SD.fill = `${p.client_id}|${p.track}`; });
  if (!PL.list) rpc('student_plan', {}).then((l) => { PL.list = l; if ($('#pl') && PL.p === p && plUsual() && !document.activeElement?.closest('#pl select, #pl input')) plPaint(); }).catch(() => {});
}

/* All students: who waits for approval, who is incomplete, then everyone. */
async function viewPlans(v) {
  const l = PL.list = await rpc('student_plan', {}); const go = LANG === 'en' ? '›' : '‹';
  const row = (x) => { const g = plGaps(x.now); const n = x.now.services.reduce((a, s) => a + s.n, 0); return `<a href="#/plan/${x.client_id}/${x.track}" data-t="${esc(`${x.ar || ''} ${x.en || ''} ${x.client_no}`.toLowerCase())}"><span class="dot ${x.req ? 'act' : g.length ? 'soon' : ''}"></span><span><b><bdi>${plName(x)}</bdi></b> <span class="muted">· ${esc(plProg(x.now.program))}${n ? ` · ${sdSess(n)}` : ''}${g.length ? ` · ${L('ينقصه', 'missing')}: ${g.join('، ')}` : ''}</span></span><span class="go">${go}</span></a>`; };
  const wait = l.filter((x) => x.req), gap = l.filter((x) => !x.req && plGaps(x.now).length), ok = l.filter((x) => !x.req && !plGaps(x.now).length);
  const tabs = [['wait', plBoss() ? L('تنتظر اعتمادك', 'Waiting for your approval') : L('بانتظار مديرة البرامج', 'With the Program Director'), wait], ['gap', L('غير مكتملة', 'Incomplete'), gap], ['ok', L('مكتملة', 'Complete'), ok]].filter((x) => x[2].length);
  if (!tabs.some((x) => x[0] === PL.tab)) PL.tab = tabs[0]?.[0];
  v.innerHTML = `<div class="page-head"><div><h1>${L('خطط الطلاب', 'Student plans')}</h1></div><div class="row"><input type="search" id="plQ" placeholder="${esc(T('ابحث عن طالب', 'Find a student'))}"><a class="btn" href="#/sched">${LI('تنسيق الجداول', 'Schedule desk')}</a></div></div>
    <nav class="sv-tabs" style="margin-bottom:12px">${tabs.map(([k, t, a]) => `<button type="button" data-pt="${k}">${t} <b>${a.length}</b></button>`).join('')}</nav>
    <div class="card pl-l">${tabs.map(([k, , a]) => `<div class="needs" data-pb="${k}">${a.map(row).join('')}</div>`).join('')}</div>`;
  /* searching looks in every group, not only the open one */
  const show = () => { const q = $('#plQ').value.trim(); v.querySelectorAll('[data-pt]').forEach((x) => x.classList.toggle('on', !q && x.dataset.pt === PL.tab)); v.querySelectorAll('[data-pb]').forEach((x) => { x.style.display = q || x.dataset.pb === PL.tab ? '' : 'none'; }); };
  v.querySelectorAll('[data-pt]').forEach((x) => { x.onclick = () => { PL.tab = x.dataset.pt; $('#plQ').value = ''; $('#plQ').oninput({ target: $('#plQ') }); }; }); show();
  $('#plQ').oninput = (e) => { const q = e.target.value.trim().toLowerCase(); v.querySelectorAll('[data-t]').forEach((a) => { a.hidden = !!q && !a.dataset.t.includes(q); }); show(); };
}
