/* SCADD Workspace — scheduling desk (v0.36), for the Operations Manager (GM and PD can use it too).
   GM, 25 Dec 2026: the Operations Manager coordinates the therapy schedule within what the Program Director approved
   for each child: programme (weekly plan), supervisor and therapy team.
   How it works: pick a session and the board answers before you decide. Green = free and inside the approved team,
   orange = possible but goes to the Program Director, grey = not possible (and why). One tap or a drag applies it;
   every change can be undone. The database (sched_apply and the appointment triggers) checks everything again. */

const SD = { day: null, view: 'staff', child: null, sel: null, scope: 'once', data: null, panel: null, draft: null, cover: null, q: '', at: 0, warn: null };
const SD_TZ = 'Asia/Amman';
const SD_SVC = { behaviour: ['سلوكي', 'Behaviour', '#0a84ff'], speech: ['نطق ولغة', 'Speech', '#af52de'], ot: ['وظيفي', 'OT', '#0f8f7e'] };
const SD_WHY = {
  CHILD_DOUBLE_BOOKED: ['الطفل لديه جلسة أخرى في هذا الوقت', 'The child has another session at this time'],
  STAFF_DOUBLE_BOOKED: ['المعالج لديه موعد آخر في هذا الوقت', 'The therapist has another appointment at this time'],
  ROOM_DOUBLE_BOOKED: ['الغرفة محجوزة في هذا الوقت', 'The room is booked at this time'],
  CHANGED_ELSEWHERE: ['غيّر شخص آخر هذه الجلسة قبل قليل. حُدّث الجدول، أعد المحاولة', 'Someone else just changed this session. The schedule is refreshed, try again'],
  UNDO_EXPIRED: ['انتهت مهلة التراجع', 'It is too late to undo'], PAST: ['لا يمكن تعديل يوم مضى', 'A past day cannot be changed'],
  REASON_REQUIRED: ['اختر سبب الإلغاء', 'Choose a cancellation reason'], NOT_FOUND: ['لم تعد الجلسة موجودة', 'The session no longer exists'],
};
const sdWhy = (m) => { const k = Object.keys(SD_WHY).find((x) => String(m || '').includes(x)); return k ? L(...SD_WHY[k]) : errMsg(m); };
/* Arabic counting: 1, 2, 3–10, 11+ */
const sdN = (n, one, two, few, many, en1, enN) => (LANG === 'en' ? `${n} ${n === 1 ? en1 : enN}` : n === 1 ? one : n === 2 ? two : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${few}` : `${n} ${many}`);
const sdSess = (n) => sdN(n, 'جلسة واحدة', 'جلستان', 'جلسات', 'جلسة', 'session', 'sessions');

/* ---------- time (always Amman, whatever the computer's clock says) ---------- */
const sdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: SD_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function sdLocal(iso) { const p = Object.fromEntries(sdFmt.formatToParts(new Date(iso)).map((x) => [x.type, x.value])); return { d: `${p.year}-${p.month}-${p.day}`, m: +p.hour * 60 + +p.minute }; }
const sdToday = () => sdLocal(Date.now()).d;
const sdPlus = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const sdDow = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
const sdWeek = (d) => sdPlus(d, -sdDow(d));
const sdHM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const sdMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const sdDayName = (d, o = { weekday: 'long' }) => new Date(d + 'T12:00:00Z').toLocaleDateString(LOC(), { timeZone: 'UTC', ...o });
const sdClose = (d) => (sdDow(d) === 6 ? 14 * 60 : 17 * 60); // Saturday 9–14, Sunday to Thursday 9–17
const sdDays = () => [0, 1, 2, 3, 4, 6].map((i) => sdPlus(sdWeek(SD.day), i));

/* ---------- data ---------- */
async function sdLoad(day) {
  const raw = await rpc('sched_board', { p_from: sdWeek(day) });
  const D = { ...raw, wk: sdWeek(day), S: {}, C: {} };
  (raw.staff || []).forEach((s) => (D.S[s.id] = s));
  (raw.cases || []).forEach((c) => { const k = `${c.client_id}|${c.track}`; D.C[k] = c; c.key = k; });
  D.byClient = {}; (raw.cases || []).forEach((c) => (D.byClient[c.client_id] = D.byClient[c.client_id] || c));
  const by = new Map();
  D.appts = (raw.appts || []).map((a) => { const s = sdLocal(a.start), e = sdLocal(a.end); return { ...a, d: s.d, m0: s.m, m1: s.m + Math.round((new Date(a.end) - new Date(a.start)) / 60000), live: a.status !== 'no_show' }; });
  D.appts.forEach((a) => { const k = `${a.g}|${a.d}`; const g = by.get(k); if (g) g.rows.push(a); else by.set(k, { ...a, key: k, rows: [a] }); });
  D.groups = [...by.values()];
  D.groups.forEach((g) => { g.pending = g.rows.some((r) => r.chg === 'pending'); g.kids = g.rows.map((r) => r.client).filter(Boolean); });
  return D;
}
const sdCase = (cl, tr) => SD.data.C[`${cl}|${tr || 'center'}`] || SD.data.byClient[cl];
const sdKid = (cl, tr) => { const c = sdCase(cl, tr); return c ? esc(T(c.name_ar || c.client_no, c.name_en || c.name_ar || c.client_no)) : '—'; };
const sdStaff = (id) => { const s = SD.data.S[id] || (S.staff || []).find((x) => x.id === id); if (!s) return '—'; const n = T(s.ar || s.full_name_ar, s.en || s.full_name_en || s.ar || s.full_name_ar) || ''; const w = n.split(' '); return esc(w.length > 2 ? `${w[0]} ${w[w.length - 1]}` : n); };
const sdOff = (id, d) => { const o = (SD.data.S[id]?.off || []).filter((x) => x.f <= d && x.t >= d); return o.find((x) => x.ok) || o[0] || null; };
const sdBusy = (id, d, m0, m1, skip) => SD.data.appts.find((a) => a.live && a.d === d && a.m0 < m1 && a.m1 > m0 && (a.staff || []).includes(id) && !skip.has(a.id));
const sdKidBusy = (cl, d, m0, m1, skip) => SD.data.appts.find((a) => a.live && a.d === d && a.m0 < m1 && a.m1 > m0 && a.client === cl && !skip.has(a.id));
/* the service of a session: its room says it, otherwise the therapist's own service */
function sdSvcOf(a) {
  const r = / (ABA|SLP|OT)( |$)/.exec(a.room || ''); if (r) return [{ ABA: 'behaviour', SLP: 'speech', OT: 'ot' }[r[1]]];
  return [...new Set((a.staff || []).flatMap((id) => SD.data.S[id]?.svc || []))];
}
const sdGives = (c, id, svc) => (SD.data.S[id]?.svc || []).some((x) => svc.includes(x)) || (c?.plan || []).some((p) => p.main === id && svc.includes(p.service));
const sdPlan = (c) => (c.plan || []).reduce((n, p) => n + p.n, 0);
const sdBooked = (c) => SD.data.appts.filter((a) => a.kind === 'session' && a.client === c.client_id && (a.track || 'center') === c.track).length;

/* ---------- the answer for one slot ----------
   what = { ids:Set, rows:[{client,track}], svc:[..], from:{d,m0,staff}|null (null = new session), len } */
function sdAsk(what, staff, d, m0, extra) {
  const D = SD.data; const m1 = m0 + what.len; const skip = what.ids; const warn = []; let pd = null;
  const no = (ar, en) => ({ s: 'no', why: L(ar, en) });
  if (d < sdToday()) return no('يوم مضى', 'Past day');
  if (sdDow(d) === 5 || m1 > sdClose(d)) return no('خارج الدوام', 'Outside working hours');
  const off = sdOff(staff, d); if (off && off.ok) return no('في إجازة أو غائب', 'On leave or absent');
  if (extra?.absent?.has(staff)) return no('غائب', 'Absent');
  if (sdBusy(staff, d, m0, m1, skip) || extra?.busy?.has(`${staff}|${d}|${m0}`)) return no('المعالج مشغول', 'Therapist is busy');
  const moved = !what.from || what.from.d !== d || what.from.m0 !== m0;
  for (const r of what.rows) {
    const c = sdCase(r.client, r.track); if (!c) return no('الطفل غير مسجل', 'Child not registered');
    if (moved && (sdKidBusy(r.client, d, m0, m1, skip) || extra?.kid?.has(`${r.client}|${d}|${m0}`))) return no('الطفل لديه جلسة أخرى', 'The child has another session');
    if (moved) {
      const wd = sdDow(d); const av = (c.hours || []).filter((h) => h.k === 'available');
      if (av.length && !av.some((h) => h.d === wd && sdMin(h.f) <= m0 && sdMin(h.t) >= m1)) warn.push(T('خارج الأوقات المسجلة للطفل', 'outside the child\'s recorded hours'));
      if ((c.hours || []).some((h) => h.k === 'school' && h.d === wd && sdMin(h.f) < m1 && sdMin(h.t) > m0)) warn.push(T('وقت المدرسة أو الروضة', 'school or kindergarten time'));
      if (c.max_day && (!what.from || what.from.d !== d)) {
        const n = D.appts.filter((a) => a.kind === 'session' && a.client === r.client && a.d === d && !skip.has(a.id)).length + (extra?.count?.[`${r.client}|${d}`] || 0);
        if (n >= c.max_day) warn.push(T(`يتجاوز حد الطفل (${c.max_day} في اليوم)`, `over the child's limit (${c.max_day} a day)`));
      }
    }
    if (!what.from || !what.from.staff.includes(staff)) {
      if (!(c.team || []).includes(staff)) pd = pd || T('ليس في الفريق المعتمد للطفل', 'not in the child\'s approved team');
      else if (what.svc.length && !sdGives(c, staff, what.svc)) pd = pd || T('خدمة مختلفة عن الجلسة', 'a different service');
    }
    if (!c.sup) pd = pd || T('لا مشرف محدد للطفل', 'the child has no supervisor');
    if (!what.from && sdBooked(c) + (extra?.added?.[c.key] || 0) + 1 > sdPlan(c)) pd = pd || T('يزيد على الخطة الأسبوعية المعتمدة', 'more than the approved weekly plan');
  }
  if (off) warn.push(T('طلب إجازة لم يُعتمد بعد', 'leave requested, not approved yet'));
  return { s: pd ? 'pd' : 'go', pd, warn: [...new Set(warn)] };
}
function sdWhat() {
  const x = SD.sel; if (!x) return null;
  if (x.type === 'new') { const c = SD.data.C[x.child]; return c ? { ids: new Set(), rows: [{ client: c.client_id, track: c.track }], svc: x.svc ? [x.svc] : [], from: null, len: 50 } : null; }
  const rows = SD.data.appts.filter((a) => x.ids.includes(a.id)); if (!rows.length) return null;
  const a = rows[0]; return { ids: new Set(x.ids), rows, svc: sdSvcOf(a), from: { d: a.d, m0: a.m0, staff: a.staff || [] }, len: a.m1 - a.m0, a };
}
const sdHours = () => { let a = 9, b = 16; SD.data.appts.forEach((x) => { a = Math.min(a, Math.floor(x.m0 / 60)); b = Math.max(b, Math.floor(x.m0 / 60)); }); return [...Array(b - a + 1)].map((_, i) => (a + i) * 60); };
const sdTherapists = () => (SD.data.staff || []).filter((s) => SD.data.appts.some((a) => a.kind === 'session' && (a.staff || []).includes(s.id)) || SD.data.cases.some((c) => c.sup !== s.id && c.team.includes(s.id)));
const sdLoad1 = (id, d) => SD.data.appts.filter((a) => a.d === d && (a.staff || []).includes(id)).length;

/* Best places for a session, best first: inside the team before asking the PD, same time before another time,
   the child's usual people before others, and the least busy therapist. */
function sdBest(what, { days, sameTime, absent, limit = 6, extra } = {}) {
  const out = []; const f = what.from; const knows = {};
  SD.data.appts.forEach((a) => { if (what.rows.some((r) => r.client === a.client)) (a.staff || []).forEach((s) => (knows[s] = (knows[s] || 0) + 1)); });
  const hours = sameTime && f ? [f.m0] : sdHours();
  for (const d of days) for (const s of sdTherapists()) {
    if (what.svc.length && !f?.staff.includes(s.id) && !what.rows.every((r) => sdGives(sdCase(r.client, r.track), s.id, what.svc))) continue;
    for (const m0 of hours) {
      if (f && f.d === d && f.m0 === m0 && f.staff.includes(s.id)) continue;
      const r = sdAsk(what, s.id, d, m0, { ...extra, absent }); if (r.s === 'no') continue;
      const score = (r.s === 'pd' ? 1000 : 0) + r.warn.length * 200 + (f ? (d !== f.d ? 60 : 0) + Math.abs(m0 - f.m0) / 60 * 8 + (f.staff.includes(s.id) ? 0 : 5) : 0) - Math.min(knows[s.id] || 0, 6) + sdLoad1(s.id, d);
      out.push({ staff: s.id, d, m0, r, score });
    }
  }
  return out.sort((a, b) => a.score - b.score).slice(0, limit);
}

/* Fills the child's missing weekly sessions: only green slots, the main and familiar therapists first, spread over the week. */
function sdFill(c) {
  const have = {}; const mine = SD.data.appts.filter((a) => a.kind === 'session' && a.client === c.client_id && (a.track || 'center') === c.track);
  mine.forEach((a) => { const k = sdSvcOf(a)[0]; have[k] = (have[k] || 0) + 1; });
  let left = sdPlan(c) - mine.length; const draft = []; let none = 0;
  const extra = { busy: new Set(), kid: new Set(), added: { [c.key]: 0 }, count: {} };
  const days = sdDays().filter((d) => d >= sdToday());
  for (const p of c.plan || []) {
    let need = Math.min(p.n - (have[p.service] || 0), left);
    while (need > 0) {
      const what = { ids: new Set(), rows: [{ client: c.client_id, track: c.track }], svc: [p.service], from: null, len: 50 };
      let best = null;
      for (const s of sdTherapists()) {
        if (!sdGives(c, s.id, [p.service]) || !c.team.includes(s.id)) continue;
        const known = mine.filter((a) => (a.staff || []).includes(s.id)).length;
        for (const d of days) for (const m0 of sdHours()) {
          const r = sdAsk(what, s.id, d, m0, extra); if (r.s !== 'go' || r.warn.length) continue;
          const dayN = mine.filter((a) => a.d === d).length + draft.filter((x) => x.d === d).length;
          const sc = dayN * 10 + (s.id === p.main ? 0 : 6) - Math.min(known, 5) + sdLoad1(s.id, d) + m0 / 600;
          if (!best || sc < best.sc) best = { staff: s.id, d, m0, sc, svc: p.service };
        }
      }
      if (!best) { none += need; left -= need; break; }
      draft.push(best); need--; left--;
      extra.busy.add(`${best.staff}|${best.d}|${best.m0}`); extra.kid.add(`${c.client_id}|${best.d}|${best.m0}`); extra.added[c.key]++;
      const k = `${c.client_id}|${best.d}`; extra.count[k] = (extra.count[k] || 0) + 1;
    }
  }
  return { key: c.key, items: draft.sort((a, b) => (a.d + sdHM(a.m0)).localeCompare(b.d + sdHM(b.m0))), none };
}

/* What needs the coordinator, from the data of the shown week. */
function sdIssues() {
  const D = SD.data; const t = sdToday(); const now = sdLocal(Date.now()).m;
  const cover = []; D.groups.forEach((g) => { if (g.kind !== 'session' || g.d < t || (g.d === t && g.m0 < now)) return; const who = (g.staff || []).find((id) => sdOff(id, g.d)?.ok); if (who) cover.push({ g, who }); });
  const twice = []; const seen = {};
  D.appts.forEach((a) => { if (a.kind !== 'session' || !a.live || a.d < t) return; const k = `${a.client}|${a.d}`; (seen[k] = seen[k] || []).forEach((b) => { if (b.m0 < a.m1 && a.m0 < b.m1) twice.push([b, a]); }); seen[k].push(a); });
  const short = [], over = [];
  D.cases.forEach((c) => { const p = sdPlan(c); if (!p) return; const n = sdBooked(c); if (n < p) short.push({ c, n, p }); else if (n > p) over.push({ c, n, p }); });
  short.sort((a, b) => (b.p - b.n) - (a.p - a.n));
  const wait = D.groups.filter((g) => g.pending && g.d >= t);
  return { cover, twice, short, over, wait };
}

/* ---------- screen ---------- */
async function viewSched(v, arg, arg2) {
  if (!has('GM', 'PD', 'OP')) throw new Error('NOT_ALLOWED');
  if (arg === 'child' && arg2) { SD.view = 'child'; SD.child = decodeURIComponent(arg2); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(arg || '')) SD.day = arg;
  if (!SD.day) { SD.day = sdToday(); if (sdDow(SD.day) === 5 || sdLocal(Date.now()).m >= sdClose(SD.day)) { do SD.day = sdPlus(SD.day, 1); while (sdDow(SD.day) === 5); } }
  SD.sel = null; SD.panel = null; SD.draft = null; SD.warn = null; SD.scope = 'once';
  v.innerHTML = '<div id="sd"></div>';
  SD.data = await sdLoad(SD.day); SD.at = Date.now();
  if (SD.open) { SD.panel = { k: SD.open }; SD.open = null; }
  sdPaint();
}
async function sdReload(keep) {
  const x = SD.sel; const p = SD.panel; SD.data = await sdLoad(SD.day); SD.at = Date.now(); SD.warn = null;
  if (!keep) { SD.sel = null; SD.draft = null; SD.cover = null; SD.panel = p && ['wait', 'short', 'twice', 'cover'].includes(p.k) ? p : null; } else SD.sel = x;
  sdPaint();
}
async function sdGo(day) { SD.day = day; SD.sel = SD.sel?.type === 'new' ? SD.sel : null; SD.draft = null; SD.panel = null; SD.warn = null; if (!SD.data || SD.data.wk !== sdWeek(day)) { $('#sd')?.classList.add('wait'); SD.data = await sdLoad(day); } sdPaint(); }

function sdPaint() {
  const el = $('#sd'); if (!el) return; el.classList.remove('wait');
  const D = SD.data; const I = sdIssues(); const days = sdDays(); const prev = LANG === 'en' ? '‹' : '›', next = LANG === 'en' ? '›' : '‹';
  const old = $('#sdGrid .sd-scroll'); const sx = old ? [old.scrollLeft, old.scrollTop] : null;
  const chip = (k, n, ar, en, lvl) => (n ? `<button type="button" class="sd-fix ${lvl} ${SD.panel?.k === k ? 'on' : ''}" data-fix="${k}"><b>${n}</b> ${L(ar, en)}</button>` : '');
  const fixes = chip('cover', I.cover.length, 'جلسات تحتاج تغطية', 'sessions need cover', 'act') + chip('wait', I.wait.length, 'بانتظار الموافقة', 'waiting for approval', 'soon')
    + chip('short', I.short.length, 'أطفال جلساتهم أقل من الخطة', 'children below their plan', 'soon') + chip('twice', I.twice.length, 'تعارض في موعد طفل', 'child booked twice', 'soon');
  el.innerHTML = `<div class="page-head" style="margin-bottom:12px"><div><h1>${L('تنسيق الجداول', 'Schedule desk')}</h1></div>
      <div class="row"><input type="search" id="sdQ" list="sdL" value="" placeholder="${esc(T('ابحث عن طفل أو معالج', 'Find a child or therapist'))}" autocomplete="off"><datalist id="sdL">${D.cases.map((c) => `<option value="${esc(T(c.name_ar || c.client_no, c.name_en || c.name_ar || c.client_no))}">`).join('')}${sdTherapists().map((s) => `<option value="${esc(T(s.ar, s.en || s.ar))}">`).join('')}</datalist>
        <button class="btn" id="sdRep">${LI('تكرار هذا الأسبوع', 'Repeat this week')}</button></div></div>
    <div class="sd-top"><nav class="seg" style="margin:0"><a href="javascript:void 0" data-v="staff" class="${SD.view === 'staff' ? 'on' : ''}">${L('المعالجون', 'Therapists')}</a><a href="javascript:void 0" data-v="child" class="${SD.view === 'child' ? 'on' : ''}">${L('جدول طفل', 'One child')}</a></nav>
      <div class="sd-days"><button type="button" class="sd-nav" data-wk="-7" aria-label="${esc(T('الأسبوع السابق', 'Previous week'))}">${prev}</button>${SD.view === 'staff' ? days.map((d) => `<button type="button" data-day="${d}" class="${d === SD.day ? 'on' : ''} ${d === sdToday() ? 'today' : ''}"><span>${esc(sdDayName(d, { weekday: LANG === 'en' ? 'short' : 'long' }))}</span><b>${+d.slice(8)}</b></button>`).join('')
        : `<span class="sd-wk">${esc(sdDayName(days[0], { day: 'numeric', month: 'long' }))} – ${esc(sdDayName(days[5], { day: 'numeric', month: 'long' }))}</span>`}<button type="button" class="sd-nav" data-wk="7" aria-label="${esc(T('الأسبوع التالي', 'Next week'))}">${next}</button></div></div>
    ${fixes ? `<div class="sd-fixes">${fixes}</div>` : ''}
    <div class="sd-body ${sdPanelOpen() ? 'open' : ''}"><section id="sdGrid">${SD.view === 'staff' ? sdStaffGrid() : sdChildGrid()}</section><aside id="sdSide" class="sd-side">${sdSide(I)}</aside></div>`;
  const nw = $('#sdGrid .sd-scroll'); if (sx && nw) { nw.scrollLeft = sx[0]; nw.scrollTop = sx[1]; }
  sdWire(el, I);
}
const sdPanelOpen = () => !!(SD.sel || SD.panel || SD.draft || SD.cover);

function sdCard(g, { who, drag = true } = {}) {
  const D = SD.data; const kind = CAL_KINDS[g.kind] || CAL_KINDS.other; const sess = g.kind === 'session';
  const svc = sess ? SD_SVC[sdSvcOf(g)[0]] : null; const col = sess ? (svc || SD_SVC.behaviour)[2] : kind[2];
  const on = SD.sel?.type === 'appt' && g.rows.some((r) => SD.sel.ids.includes(r.id));
  const names = sess ? (who ? g.staff.map(sdStaff).join('، ') : g.rows.map((r) => sdKid(r.client, r.track)).join('، ')) : L(kind[0], kind[1]);
  const st = g.rows[0].status; const canMove = sess && g.d >= sdToday() && !['done', 'no_show'].includes(st);
  return `<button type="button" class="sd-c ${on ? 'on' : ''} ${g.pending ? 'pend' : ''} ${canMove ? '' : 'fix'} ${st}" style="--c:${col}" ${canMove ? `data-g="${esc(g.key)}" ${drag ? 'draggable="true"' : ''}` : 'disabled'}>
    <b><bdi>${names}</bdi></b><span>${g.m0 % 60 ? `<bdi>${sdHM(g.m0)}</bdi> · ` : ''}${g.kids.length > 1 && !who ? L(`جماعية ${g.kids.length}`, `group of ${g.kids.length}`) : who && g.kids.length > 1 ? L('جماعية', 'group') : sess && svc ? L(svc[0], svc[1]) : ''}${g.rows[0].once ? ` · ${L('مرة واحدة', 'one time')}` : ''}${g.pending ? ` · ${L('بانتظار الموافقة', 'waiting')}` : ''}${st === 'done' ? ' ✓' : st === 'no_show' ? ` · ${L('غاب', 'absent')}` : ''}</span></button>`;
}
/* One target cell, coloured by the answer. */
function sdCell(what, staff, d, m0, inner) {
  if (!what) return `<div class="sd-cell">${inner}</div>`;
  if (what.from && what.from.d === d && what.from.m0 === m0 && what.from.staff.includes(staff)) return `<div class="sd-cell">${inner}</div>`;
  const r = sdAsk(what, staff, d, m0);
  if (r.s === 'no') return `<div class="sd-cell no" title="${r.why}">${inner}</div>`;
  const tip = [r.pd, ...r.warn].filter(Boolean).join('، ');
  return `<div class="sd-cell ${r.s} ${r.warn.length ? 'warn' : ''}" data-drop="${staff}|${d}|${m0}" title="${esc(tip)}">${inner}<button type="button" class="sd-hit" aria-label="${esc(`${sdHM(m0)} ${tip}`)}"><span>${r.s === 'pd' ? L('بموافقة', 'needs PD') : r.warn.length ? L('انتبه', 'check') : L('متاح', 'free')}</span></button></div>`;
}
function sdStaffGrid() {
  const D = SD.data; const hours = sdHours(); const d = SD.day; const what = sdWhat();
  let list = sdTherapists();
  if (what) { // people who can take it come first, so the answer is always on screen
    const rank = (s) => { let b = 9; for (const m of what.from && what.from.d === d ? [what.from.m0] : hours) { const r = sdAsk(what, s.id, d, m); b = Math.min(b, r.s === 'go' ? (r.warn.length ? 1 : 0) : r.s === 'pd' ? 2 : 9); } return what.from?.staff.includes(s.id) ? -1 : (what.svc.length && !s.svc.some((x) => what.svc.includes(x))) ? 8 : b; };
    list = list.map((s) => [rank(s), s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  } else list = [...list].sort((a, b) => (Object.keys(SD_SVC).indexOf(a.svc[0]) - Object.keys(SD_SVC).indexOf(b.svc[0])) || T(a.ar, a.en || a.ar).localeCompare(T(b.ar, b.en || b.ar), LANG));
  return `<div class="sd-scroll"><div class="sd-g" style="--n:${hours.length}"><div class="sd-h corner"></div>${hours.map((m) => `<div class="sd-h"><bdi>${sdHM(m)}</bdi></div>`).join('')}
    ${list.map((s) => { const off = sdOff(s.id, d); const n = D.groups.filter((g) => g.d === d && (g.staff || []).includes(s.id)).length;
      return `<button type="button" class="sd-n ${off?.ok ? 'off' : ''} ${SD.q === s.id ? 'hit' : ''}" data-staff="${s.id}"><b>${sdStaff(s.id)}</b><span>${off ? (off.ok ? L('غائب', 'away') : L('طلب إجازة', 'leave requested')) : n ? sdSess(n) : L('لا جلسات', 'no sessions')}</span></button>
        ${hours.map((m) => sdCell(what, s.id, d, m, D.groups.filter((g) => g.d === d && (g.staff || []).includes(s.id) && Math.floor(g.m0 / 60) * 60 === m).map((g) => sdCard(g)).join(''))).join('')}`; }).join('')}</div></div>`;
}
function sdChildGrid() {
  const D = SD.data; const c = D.C[SD.child];
  const pick = `<div class="sd-kids">${[...D.cases].sort((a, b) => T(a.name_ar || a.client_no, a.name_en || a.name_ar || a.client_no).localeCompare(T(b.name_ar || b.client_no, b.name_en || b.name_ar || b.client_no), LANG)).map((k) => { const n = sdBooked(k), p = sdPlan(k);
    return `<button type="button" data-kid="${esc(k.key)}" class="${k.key === SD.child ? 'on' : ''} ${n < p ? 'short' : ''}"><bdi>${sdKid(k.client_id, k.track)}</bdi><span><bdi>${n}/${p || '—'}</bdi></span></button>`; }).join('')}</div>`;
  if (!c) return `${pick}<div class="card allclear">${L('اختر طفلًا لترى أسبوعه وتبني جدوله.', 'Pick a child to see their week and build the schedule.')}</div>`;
  const hours = sdHours(); const days = sdDays(); const n = sdBooked(c), p = sdPlan(c); const what = sdWhat();
  const mine = D.groups.filter((g) => g.kids.includes(c.client_id)); const ghosts = SD.draft?.items || [];
  const svcs = (c.plan || []).map((x) => { const b = D.appts.filter((a) => a.kind === 'session' && a.client === c.client_id && sdSvcOf(a)[0] === x.service).length; return `<span class="chip"><span class="dotc" style="background:${(SD_SVC[x.service] || SD_SVC.behaviour)[2]};width:9px;height:9px"></span> ${L(...(SD_SVC[x.service] || SD_SVC.behaviour))} <bdi>${b}/${x.n}</bdi></span>`; }).join('');
  return `${pick}<div class="card sd-kid"><div class="row"><h2 style="margin:0"><bdi>${sdKid(c.client_id, c.track)}</bdi></h2><span class="muted ltr">${esc(c.client_no)}</span><span class="spacer"></span>
      ${n < p ? `<button class="btn primary" id="sdFill">${LI(`اقترح الناقص: ${sdSess(p - n)}`, `Suggest the missing ${p - n}`)}</button>` : ''}</div>
      <div class="sd-meter"><div style="width:${p ? Math.min(100, 100 * n / p) : 0}%"></div></div>
      <div class="row" style="font-size:13.5px"><span><b>${n}</b> ${p ? L(`من ${p} جلسة في الخطة`, `of ${p} planned sessions`) : L('جلسة، ولا خطة أسبوعية معتمدة', 'sessions, no approved weekly plan')}</span>${svcs}<span class="muted">${L('المشرف', 'Supervisor')}: ${c.sup ? sdStaff(c.sup) : L('غير محدد', 'not set')}</span></div></div>
    <div class="sd-scroll"><div class="sd-g kid" style="--n:${days.length}"><div class="sd-h corner"></div>${days.map((d) => `<div class="sd-h ${d === sdToday() ? 'today' : ''}">${esc(sdDayName(d, { weekday: 'long', day: 'numeric' }))}</div>`).join('')}
    ${hours.map((m) => `<div class="sd-n hr"><bdi>${sdHM(m)}</bdi></div>${days.map((d) => {
      const inner = mine.filter((g) => g.d === d && Math.floor(g.m0 / 60) * 60 === m).map((g) => sdCard(g, { who: true })).join('') + ghosts.filter((x) => x.d === d && x.m0 === m).map((x) => `<div class="sd-c ghost" style="--c:${SD_SVC[x.svc][2]}"><b>${sdStaff(x.staff)}</b><span>${L('مقترحة', 'suggested')}</span></div>`).join('');
      if (what && what.from) { const o = sdSlot(what, d, m); return o ? sdCell(what, o, d, m, inner) : `<div class="sd-cell ${what.from.d === d && what.from.m0 === m ? '' : 'no'}">${inner}</div>`; }
      if (inner || d < sdToday() || m + 50 > sdClose(d)) return `<div class="sd-cell ${inner ? '' : 'no'}">${inner}</div>`;
      const on = SD.sel?.type === 'new' && SD.sel.d === d && SD.sel.m0 === m;
      return `<div class="sd-cell add ${on ? 'on' : ''}"><button type="button" class="sd-hit" data-add="${d}|${m}" aria-label="${esc(T('إضافة جلسة', 'Add a session'))} ${sdHM(m)}">＋</button></div>`; }).join('')}`).join('')}</div></div>`;
}
/* In the child's week a cell means a time; the therapist stays the same if free, otherwise the best from the team. */
function sdSlot(what, d, m0) {
  const same = what.from.staff[0]; if (same && sdAsk(what, same, d, m0).s !== 'no') return same;
  const b = sdBest(what, { days: [d], limit: 40 }).find((x) => x.m0 === m0); return b ? b.staff : null;
}

/* ---------- side panel ---------- */
const sdTag = (r) => (r.s === 'pd' ? `<i class="pd">${esc(r.pd)} · ${L('يُرسل لمديرة البرامج', 'goes to the Program Director')}</i>` : r.warn.length ? `<i class="warn">${esc(r.warn.join('، '))}</i>` : `<i class="go">${SD.data.direct ? L('ضمن الفريق المعتمد', 'inside the approved team') : L('ضمن الفريق، بموافقة المشرف', 'inside the team, supervisor approves')}</i>`);
function sdSide(I) {
  const x = `<button type="button" class="sd-x" data-x aria-label="${esc(T('إغلاق', 'Close'))}">✕</button>`;
  if (SD.warn) { const w = SD.warn; return `${x}<h2>${L('تأكيد قبل الحجز', 'Check before booking')}</h2><p>${esc(w.r.warn.join('، '))}.</p><p class="muted">${sdStaff(w.staff)} · ${esc(sdDayName(w.d))} <bdi>${sdHM(w.m0)}</bdi></p><div class="row"><button class="btn primary" id="sdYes">${LI('احجز رغم ذلك', 'Book anyway')}</button><button class="btn" id="sdNo">${LI('رجوع', 'Back')}</button></div>`; }
  if (SD.cover) return x + sdCoverHtml();
  if (SD.draft) return x + sdDraftHtml();
  const what = sdWhat();
  if (SD.sel && what && what.from) {
    const a = what.a; const g = SD.data.groups.find((z) => z.rows.some((r) => r.id === a.id)); const others = g.rows.length > 1;
    const best = sdBest(what, { days: [...new Set([a.d, ...sdDays().filter((d) => d >= sdToday())])], limit: 2000 });
    const pick = [...best.filter((b) => b.d === a.d && b.m0 === a.m0).slice(0, 4), ...best.filter((b) => !(b.d === a.d && b.m0 === a.m0) && b.r.s === 'go').slice(0, 3)];
    return `${x}<h2><bdi>${what.rows.map((r) => sdKid(r.client, r.track)).join('، ')}</bdi></h2>
      <p class="muted" style="margin:-6px 0 10px">${esc(sdDayName(a.d))} <bdi>${sdHM(a.m0)}</bdi> · ${a.staff.map(sdStaff).join('، ')}${a.room ? ` · <bdi>${esc(a.room)}</bdi>` : ''}</p>
      ${g.pending ? `<p class="sd-note">${L('هذه الجلسة بانتظار الموافقة على آخر تغيير.', 'This session waits for approval of its last change.')}</p>` : ''}
      ${others ? `<div class="sd-who">${g.rows.map((r) => `<label class="${SD.sel.ids.includes(r.id) ? 'on' : ''}"><input type="checkbox" data-mem="${r.id}" ${SD.sel.ids.includes(r.id) ? 'checked' : ''}> <bdi>${sdKid(r.client, r.track)}</bdi></label>`).join('')}</div>` : ''}
      <nav class="seg sd-scope">${[['once', 'هذه المرة فقط', 'This time only'], ['series', 'كل أسبوع', 'Every week']].map(([k, ar, en]) => `<a href="javascript:void 0" data-scope="${k}" class="${SD.scope === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav>
      <h3>${L('أفضل البدائل', 'Best options')}</h3>
      ${pick.length ? `<div class="sd-opts">${pick.map((b) => `<button type="button" data-opt="${b.staff}|${b.d}|${b.m0}"><b>${sdStaff(b.staff)}</b><span>${b.d === a.d && b.m0 === a.m0 ? L('الوقت نفسه', 'same time') : `${esc(sdDayName(b.d))} <bdi>${sdHM(b.m0)}</bdi>`}</span>${sdTag(b.r)}</button>`).join('')}</div>` : `<p class="muted">${L('لا بديل متاح هذا الأسبوع.', 'No option is free this week.')}</p>`}
      <p class="muted sd-tip">${L('أو اضغط أي خانة ملوّنة في الجدول، أو اسحب الجلسة إليها.', 'Or tap any coloured slot on the board, or drag the session there.')}</p>
      <details class="sd-cancel"><summary>${L('إلغاء الجلسة', 'Cancel the session')}</summary><select id="sdWhy"><option value="">${L('السبب', 'Reason')}</option>${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}">${esc(T(ar, en))}</option>`).join('')}</select><button class="btn bad small" id="sdCancel">${LI('إلغاء الجلسة', 'Cancel it')}</button></details>`;
  }
  if (SD.sel?.type === 'new' && what) {
    const w = SD.sel; const list = sdBest(what, { days: [w.d], limit: 80 }).filter((b) => b.m0 === w.m0).slice(0, 8); const wks = sdWeeksLeft();
    return `${x}<h2>${L('جلسة جديدة', 'New session')}</h2><p class="muted" style="margin:-6px 0 10px"><bdi>${sdKid(what.rows[0].client, what.rows[0].track)}</bdi> · ${esc(sdDayName(w.d))} <bdi>${sdHM(w.m0)}</bdi></p>
      ${wks > 1 ? `<nav class="seg sd-scope">${[['once', 'هذا الأسبوع', 'This week'], ['series', 'كل أسبوع', 'Every week']].map(([k, ar, en]) => `<a href="javascript:void 0" data-scope="${k}" class="${SD.scope === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav>` : ''}
      <h3>${L('من المتاح', 'Who is free')}</h3>${list.length ? `<div class="sd-opts">${list.map((b) => `<button type="button" data-opt="${b.staff}|${b.d}|${b.m0}"><b>${sdStaff(b.staff)}</b><span>${L(...(SD_SVC[SD.data.S[b.staff].svc[0]]))}</span>${sdTag(b.r)}</button>`).join('')}</div>` : `<p class="muted">${L('لا أحد متاح في هذا الوقت.', 'Nobody is free at this time.')}</p>`}`;
  }
  const P = SD.panel; const go = LANG === 'en' ? '›' : '‹';
  if (P?.k === 'staff') {
    const n = SD.data.groups.filter((g) => g.d === SD.day && g.kind === 'session' && g.staff.includes(P.id)).length;
    return `${x}<h2>${sdStaff(P.id)}</h2><p class="muted" style="margin:-6px 0 12px">${esc(sdDayName(SD.day))} · ${n ? sdSess(n) : L('لا جلسات', 'no sessions')}</p>
      ${n && SD.day >= sdToday() ? `<button class="btn primary" id="sdAbs">${LI('غائب هذا اليوم: رتّب التغطية', 'Away this day: arrange cover')}</button><p class="muted sd-tip">${L('تُقترح تغطية لكل جلسة، ثم تطبّقها كلها بضغطة. يُسجَّل الغياب نفسه في الموارد البشرية.', 'You get a cover suggestion for every session and apply them together. The absence itself is recorded in HR.')}</p>` : ''}`;
  }
  if (P?.k === 'cover') { const by = {}; I.cover.forEach((z) => { const k = `${z.who}|${z.g.d}`; by[k] = (by[k] || 0) + 1; });
    return `${x}<h2>${L('تحتاج تغطية', 'Needs cover')}</h2><div class="sd-opts">${Object.entries(by).map(([k, n]) => { const [s, d] = k.split('|'); return `<button type="button" data-cover="${k}"><b>${sdStaff(s)}</b><span>${esc(sdDayName(d))} · ${sdSess(n)}</span></button>`; }).join('')}</div>`; }
  if (P?.k === 'short') return `${x}<h2>${L('أقل من الخطة هذا الأسبوع', 'Below the plan this week')}</h2><div class="sd-opts">${I.short.map((z) => `<button type="button" data-kid="${esc(z.c.key)}"><b><bdi>${sdKid(z.c.client_id, z.c.track)}</bdi></b><span>${L(`ينقصه ${sdSess(z.p - z.n)}`, `${z.p - z.n} missing`)} · <bdi>${z.n}/${z.p}</bdi></span></button>`).join('')}</div>`;
  if (P?.k === 'twice') return `${x}<h2>${L('طفل في موعدين معًا', 'Child booked twice')}</h2><p class="muted">${L('اختر أحد الموعدين لنقله. قد يكون بعضها مقصودًا بمعالجَين.', 'Pick one of the two to move it. Some may be meant, with two therapists.')}</p><div class="sd-opts">${I.twice.map(([a, b]) => `<div class="sd-pair"><b><bdi>${sdKid(a.client, a.track)}</bdi></b> <span class="muted">${esc(sdDayName(a.d))} <bdi>${sdHM(a.m0)}</bdi></span><div class="row">${[a, b].map((z) => `<button type="button" class="btn small" data-one="${z.id}">${z.staff.map(sdStaff).join('، ')}</button>`).join('')}</div></div>`).join('')}</div>`;
  if (P?.k === 'wait') return `${x}<h2>${L('بانتظار الموافقة', 'Waiting for approval')}</h2><div id="sdWait" class="sd-wait"><p class="muted">…</p></div>`;
  return `<div class="sd-empty"><b>${L('اختر جلسة', 'Pick a session')}</b><p>${L('يضيء الجدول بالأماكن المتاحة لها فورًا.', 'The board lights up with the places it can go.')}</p>
    <p><span class="k go"></span>${L('متاح ضمن الفريق المعتمد', 'free, inside the approved team')}</p><p><span class="k pd"></span>${L('ممكن بموافقة مديرة البرامج', 'possible with the Program Director\'s approval')}</p><p><span class="k no"></span>${L('غير ممكن', 'not possible')}</p>
    <p>${L('اضغط اسم المعالج لترتيب تغطية غيابه.', 'Tap a therapist\'s name to arrange cover for an absence.')}</p></div>`;
}
const sdWeeksLeft = () => { const l = SD.data.last; return l && l >= SD.data.wk ? Math.min(12, Math.floor((new Date(l) - new Date(SD.data.wk)) / 6048e5) + 1) : 1; };

/* Suggested sessions for one child */
function sdDraftHtml() {
  const f = SD.draft; const wks = sdWeeksLeft();
  return `<h2>${L('جلسات مقترحة', 'Suggested sessions')}</h2>
    ${f.items.length ? `<div class="sd-opts">${f.items.map((b, i) => `<div class="sd-pair row"><span><b>${sdStaff(b.staff)}</b> <span class="muted">${L(...SD_SVC[b.svc])}</span><br><span class="muted">${esc(sdDayName(b.d))} <bdi>${sdHM(b.m0)}</bdi></span></span><span class="spacer"></span><button type="button" class="btn small" data-rm="${i}" aria-label="${esc(T('حذف', 'Remove'))}">✕</button></div>`).join('')}</div>
      ${wks > 1 ? `<nav class="seg sd-scope">${[['once', 'هذا الأسبوع', 'This week'], ['series', 'كل أسبوع', 'Every week']].map(([k, ar, en]) => `<a href="javascript:void 0" data-scope="${k}" class="${SD.scope === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav>` : ''}
      <button class="btn primary" id="sdBook">${LI(`احجز الكل: ${sdSess(f.items.length)}`, `Book all ${f.items.length}`)}</button>` : ''}
    ${f.none ? `<p class="sd-note">${L(`لا وقت مناسب لـ${sdSess(f.none)} مع الفريق المعتمد ضمن أوقات الطفل. اضغط ＋ في الجدول لترى كل المتاحين.`, `No suitable time for ${f.none} with the approved team inside the child's hours. Tap ＋ on the board to see everyone who is free.`)}</p>` : ''}`;
}
/* Cover for one therapist's day */
function sdMakeCover(staff, d) {
  const now = d === sdToday() ? sdLocal(Date.now()).m : 0;
  const list = SD.data.groups.filter((g) => g.kind === 'session' && g.d === d && g.staff.includes(staff) && g.m0 >= now && !['done', 'no_show'].includes(g.status)).sort((a, b) => a.m0 - b.m0);
  const busy = new Set(); const absent = new Set([staff]);
  const rows = list.map((g) => { const what = { ids: new Set(g.rows.map((r) => r.id)), rows: g.rows, svc: sdSvcOf(g), from: { d, m0: g.m0, staff: g.staff }, len: g.m1 - g.m0 };
    const opts = sdBest(what, { days: [d], sameTime: true, absent, limit: 30 }); const pick = opts.find((o) => !busy.has(`${o.staff}|${g.m0}`)); if (pick) busy.add(`${pick.staff}|${g.m0}`);
    return { g, opts, to: pick ? pick.staff : 'cancel' }; });
  return { staff, d, rows };
}
function sdCoverHtml() {
  const c = SD.cover;
  return `<h2>${L('تغطية', 'Cover for')} ${sdStaff(c.staff)}</h2><p class="muted" style="margin:-6px 0 10px">${esc(sdDayName(c.d, { weekday: 'long', day: 'numeric', month: 'long' }))}</p>
    ${c.rows.length ? `<div class="sd-opts">${c.rows.map((r, i) => { const o = r.opts.find((z) => z.staff === r.to);
      return `<div class="sd-pair"><b><bdi>${sdHM(r.g.m0)}</bdi> <bdi>${r.g.rows.map((z) => sdKid(z.client, z.track)).join('، ')}</bdi></b><select data-ci="${i}">${r.opts.map((z) => `<option value="${z.staff}" ${z.staff === r.to ? 'selected' : ''}>${sdStaff(z.staff)}${z.r.s === 'pd' ? ` (${T('بموافقة', 'needs PD')})` : ''}</option>`).join('')}<option value="cancel" ${r.to === 'cancel' ? 'selected' : ''}>${L('إلغاء الجلسة، لا بديل', 'Cancel, no substitute')}</option><option value="skip" ${r.to === 'skip' ? 'selected' : ''}>${L('اتركها الآن', 'Leave it for now')}</option></select>${o ? sdTag(o.r) : ''}</div>`; }).join('')}</div>
      <button class="btn primary" id="sdCov">${LI('طبّق التغطية', 'Apply the cover')}</button>` : `<p>${L('لا جلسات متبقية في هذا اليوم.', 'No sessions left on this day.')}</p>`}`;
}

/* ---------- actions ---------- */
async function sdApply(ops) {
  const el = $('#sd'); if (el?.classList.contains('wait')) return; el?.classList.add('wait');
  try {
    const r = await rpc('sched_apply', { p_ops: ops }); await sdReload();
    const f = r.failed || []; const parts = [];
    if (r.done) parts.push(L(`تم: ${sdSess(r.done)}`, `Done: ${sdSess(r.done)}`));
    if (r.pending) parts.push(L(`${sdSess(r.pending)} بانتظار الموافقة`, `${r.pending} waiting for approval`));
    if (r.no_room) parts.push(L(`${sdSess(r.no_room)} دون غرفة، الغرفة المعتادة محجوزة`, `${r.no_room} without a room, the usual one is taken`));
    if (f.length) parts.push(`${L('لم يتم', 'Not done')}: ${[...new Set(f.map((z) => `${z.client ? sdKid(z.client) + ' ' : ''}${z.start ? `<bdi>${sdLocal(z.start).d.slice(5).split('-').reverse().join('/')}</bdi> ` : ''}${sdWhy(z.why)}`))].slice(0, 3).join('؛ ')}${f.length > 3 ? ` +${f.length - 3}` : ''}`);
    sdSnack(parts.join(' · '), r.batch, !r.done);
  } catch (e) { el?.classList.remove('wait'); sdSnack(sdWhy(e.message || e), null, true); if (/CHANGED_ELSEWHERE/.test(e.message || '')) sdReload(); }
}
function sdSnack(html, batch, err) {
  document.querySelectorAll('.sd-snack').forEach((x) => x.remove());
  const s = document.createElement('div'); s.className = `sd-snack ${err ? 'err' : ''}`; s.setAttribute('role', 'status');
  s.innerHTML = `<span>${html}</span>${batch ? `<button type="button">${L('تراجع', 'Undo')}</button>` : ''}`; document.body.appendChild(s);
  const t = setTimeout(() => s.remove(), err ? 9000 : 15000);
  if (batch) s.querySelector('button').onclick = async () => { clearTimeout(t); s.remove(); try { await rpc('sched_undo', { p_batch: batch }); await sdReload(); sdSnack(L('أُعيد الجدول كما كان', 'The schedule is back as it was')); } catch (e) { sdSnack(sdWhy(e.message || e), null, true); } };
}
function sdPlace(staff, d, m0, sure) {
  const what = sdWhat(); if (!what) return; const r = sdAsk(what, staff, d, m0); if (r.s === 'no') return sdSnack(r.why, null, true);
  if (r.warn.length && !sure) { SD.warn = { staff, d, m0, r }; return sdPaint(); }
  const start = `${d}T${sdHM(m0)}`;
  if (!what.from) return sdApply([{ op: 'add', client: what.rows[0].client, track: what.rows[0].track, staff, start, minutes: 50, weeks: SD.scope === 'series' ? sdWeeksLeft() : 1 }]);
  const same = what.from.staff.includes(staff);
  return sdApply([{ op: 'move', ids: [...what.ids], staff: same ? null : staff, start: d === what.from.d && m0 === what.from.m0 ? null : start, was_start: what.a.start, was_staff: what.from.staff[0], scope: SD.scope }]);
}
function sdPick(key) { const g = SD.data.groups.find((z) => z.key === key); if (!g) return; const same = SD.sel?.type === 'appt' && g.rows.some((r) => SD.sel.ids.includes(r.id)); SD.sel = same ? null : { type: 'appt', ids: g.rows.map((r) => r.id) }; SD.scope = 'once'; SD.panel = null; SD.draft = null; SD.cover = null; SD.warn = null; }
function sdKidOpen(key) { SD.view = 'child'; SD.child = key; SD.sel = null; SD.panel = null; SD.draft = null; SD.cover = null; SD.scope = 'once'; sdPaint(); }

function sdWire(el, I) {
  const on = (q, ev, f) => el.querySelectorAll(q).forEach((x) => x.addEventListener(ev, (e) => f(x, e)));
  on('[data-v]', 'click', (x) => { SD.view = x.dataset.v; SD.sel = null; SD.draft = null; SD.panel = null; SD.cover = null; sdPaint(); });
  on('[data-day]', 'click', (x) => sdGo(x.dataset.day));
  on('[data-wk]', 'click', (x) => sdGo(sdPlus(SD.day, +x.dataset.wk)));
  on('[data-fix]', 'click', (x) => { SD.panel = SD.panel?.k === x.dataset.fix ? null : { k: x.dataset.fix }; SD.sel = null; SD.draft = null; SD.cover = null; sdPaint(); });
  on('[data-g]', 'click', (x) => { sdPick(x.dataset.g); sdPaint(); });
  on('[data-staff]', 'click', (x) => { SD.panel = { k: 'staff', id: x.dataset.staff }; SD.sel = null; SD.cover = null; SD.draft = null; sdPaint(); });
  on('[data-kid]', 'click', (x) => sdKidOpen(x.dataset.kid));
  on('[data-scope]', 'click', (x) => { SD.scope = x.dataset.scope; sdPaint(); });
  on('[data-opt]', 'click', (x) => { const [s, d, m] = x.dataset.opt.split('|'); sdPlace(s, d, +m); });
  on('[data-add]', 'click', (x) => { const [d, m] = x.dataset.add.split('|'); SD.sel = { type: 'new', child: SD.child, d, m0: +m }; SD.scope = 'once'; SD.draft = null; SD.panel = null; SD.cover = null; SD.warn = null; sdPaint(); });
  on('[data-drop]', 'click', (x, e) => { if (e.target.closest('[data-g]')) return; const [s, d, m] = x.dataset.drop.split('|'); sdPlace(s, d, +m); });
  on('[data-x]', 'click', () => { SD.sel = null; SD.panel = null; SD.draft = null; SD.cover = null; SD.warn = null; sdPaint(); });
  on('[data-mem]', 'change', (x) => { const s = new Set(SD.sel.ids); x.checked ? s.add(x.dataset.mem) : s.delete(x.dataset.mem); if (s.size) SD.sel.ids = [...s]; sdPaint(); });
  on('[data-one]', 'click', (x) => { const a = SD.data.appts.find((z) => z.id === x.dataset.one); SD.day = a.d; SD.view = 'staff'; SD.panel = null; SD.sel = { type: 'appt', ids: [a.id] }; sdPaint(); });
  on('[data-cover]', 'click', (x) => { const [s, d] = x.dataset.cover.split('|'); SD.day = d; SD.view = 'staff'; SD.panel = null; SD.cover = sdMakeCover(s, d); sdPaint(); });
  on('[data-rm]', 'click', (x) => { SD.draft.items.splice(+x.dataset.rm, 1); if (!SD.draft.items.length && !SD.draft.none) SD.draft = null; sdPaint(); });
  on('[data-ci]', 'change', (x) => { SD.cover.rows[+x.dataset.ci].to = x.value; sdPaint(); });
  const id = (q, f) => { const b = el.querySelector(q); if (b) b.onclick = f; };
  id('#sdAbs', () => { SD.cover = sdMakeCover(SD.panel.id, SD.day); sdPaint(); });
  id('#sdFill', () => { SD.draft = sdFill(SD.data.C[SD.child]); SD.sel = null; SD.panel = null; SD.cover = null; SD.scope = sdWeeksLeft() > 1 ? 'series' : 'once'; sdPaint(); });
  id('#sdBook', () => { const c = SD.data.C[SD.draft.key]; const w = SD.scope === 'series' ? sdWeeksLeft() : 1; sdApply(SD.draft.items.map((b) => ({ op: 'add', client: c.client_id, track: c.track, staff: b.staff, start: `${b.d}T${sdHM(b.m0)}`, minutes: 50, weeks: w }))); });
  id('#sdCov', () => { const seen = new Set(); for (const r of SD.cover.rows) { const k = `${r.to}|${r.g.m0}`; if (!['cancel', 'skip'].includes(r.to) && seen.has(k)) return sdSnack(L('اخترت المعالج نفسه لجلستين في وقت واحد.', 'You chose the same therapist for two sessions at once.'), null, true); seen.add(k); }
    const ops = SD.cover.rows.filter((r) => r.to !== 'skip').map((r) => ({ ids: r.g.rows.map((z) => z.id), was_start: r.g.start, was_staff: r.g.staff[0], scope: 'once', ...(r.to === 'cancel' ? { op: 'cancel', reason: 'No qualified substitute' } : { op: 'move', staff: r.to }) })); if (ops.length) sdApply(ops); });
  id('#sdYes', () => { const w = SD.warn; SD.warn = null; sdPlace(w.staff, w.d, w.m0, true); });
  id('#sdNo', () => { SD.warn = null; sdPaint(); });
  id('#sdCancel', () => { const why = el.querySelector('#sdWhy').value; if (!why) return sdSnack(sdWhy('REASON_REQUIRED'), null, true); const w = sdWhat(); sdApply([{ op: 'cancel', ids: [...w.ids], reason: why, was_start: w.a.start, was_staff: w.from.staff[0], scope: SD.scope }]); });
  id('#sdRep', () => calRepeat(new Date(SD.data.wk + 'T12:00:00')));
  const q = el.querySelector('#sdQ');
  q.onchange = () => { const t = q.value.trim(); if (!t) return; const has1 = (a, b) => `${a || ''} ${b || ''}`.toLowerCase().includes(t.toLowerCase());
    const c = SD.data.cases.find((z) => has1(z.name_ar, z.name_en) || z.client_no.toLowerCase() === t.toLowerCase()); if (c) return sdKidOpen(c.key);
    const s = sdTherapists().find((z) => has1(z.ar, z.en)); if (!s) return sdSnack(L('لا نتيجة', 'No match'), null, true);
    SD.view = 'staff'; SD.q = s.id; SD.sel = null; SD.draft = null; SD.panel = { k: 'staff', id: s.id }; sdPaint(); document.querySelector('.sd-n.hit')?.scrollIntoView({ block: 'center' }); };
  /* drag and drop (mouse); on touch screens the same thing is two taps */
  on('[draggable]', 'dragstart', (x, e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', x.dataset.g); const g = x.dataset.g; setTimeout(() => { if (!(SD.sel?.type === 'appt' && SD.data.groups.find((z) => z.key === g)?.rows.some((r) => SD.sel.ids.includes(r.id)))) sdPick(g); sdDragPaint(); }, 0); });
  on('[draggable]', 'dragend', () => { if (SD.drag) { SD.drag = false; if (SD.sel && !el.classList.contains('wait') && !SD.warn) sdPaint(); } });
  if (SD.panel?.k === 'wait') sdWaiting();
}
/* While dragging, the dragged element must stay in the page, so only the cells are recoloured. */
function sdDragPaint() {
  SD.drag = true; const what = sdWhat(); if (!what) return; const hours = sdHours(); const rows = [...document.querySelectorAll('#sdGrid .sd-cell')];
  const cols = SD.view === 'staff' ? hours.length : 6; const names = [...document.querySelectorAll('#sdGrid .sd-n')]; const days = sdDays();
  rows.forEach((c, i) => {
    const r = Math.floor(i / cols), k = i % cols; const d = SD.view === 'staff' ? SD.day : days[k]; const m0 = SD.view === 'staff' ? hours[k] : hours[r];
    const st = SD.view === 'staff' ? names[r]?.dataset.staff : sdSlot(what, d, m0); if (what.from.d === d && what.from.m0 === m0 && what.from.staff.includes(st)) return;
    const a = st ? sdAsk(what, st, d, m0) : { s: 'no' }; c.classList.remove('add'); c.classList.add(a.s); if (a.warn?.length) c.classList.add('warn');
    if (a.s === 'no') return;
    c.ondragover = (e) => { e.preventDefault(); c.classList.add('over'); }; c.ondragleave = () => c.classList.remove('over');
    c.ondrop = (e) => { e.preventDefault(); SD.drag = false; sdPlace(st, d, m0); };
  });
}
async function sdWaiting() {
  try { const list = await rpc('change_requests', has('GM', 'PD') ? { p_all: true } : {}); const w = $('#sdWait'); if (!w) return; w.innerHTML = changesHtml(list, true) || `<p class="muted">${L('لا شيء ينتظر.', 'Nothing is waiting.')}</p>`; changesWire(w, () => sdReload()); } catch (e) { const w = $('#sdWait'); if (w) w.innerHTML = errMsg(e); }
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sd') && !$('#mbg') && sdPanelOpen()) { SD.sel = null; SD.panel = null; SD.draft = null; SD.cover = null; SD.warn = null; sdPaint(); } });
window.addEventListener('focus', () => { if ($('#sd') && SD.data && !sdPanelOpen() && Date.now() - SD.at > 60000) { SD.at = Date.now(); sdReload().catch(() => {}); } });

/* ---------- home cards ---------- */
/* Operations Manager: today's schedule at the top of the home page. */
async function schedHomeCard(el) {
  try {
    SD.day = null; const t = sdToday(); let d = t; if (sdDow(d) === 5 || sdLocal(Date.now()).m >= sdClose(d)) { do d = sdPlus(d, 1); while (sdDow(d) === 5); }
    SD.day = d; SD.data = await sdLoad(d); SD.at = Date.now(); const I = sdIssues(); const g = SD.data.groups.filter((x) => x.kind === 'session' && x.d === d); const go = LANG === 'en' ? '›' : '‹';
    const row = (k, n, lvl, ar, en) => (n ? `<a href="#/sched" data-sf="${k}"><span class="dot ${lvl}"></span><span><b>${n}</b> ${L(ar, en)}</span><span class="go">${go}</span></a>` : '');
    const rows = row('cover', I.cover.length, 'act', 'جلسات تحتاج تغطية', 'sessions need cover') + row('wait', I.wait.length, 'soon', 'جلسات بانتظار الموافقة', 'sessions waiting for approval')
      + row('short', I.short.length, 'soon', 'أطفال جلساتهم أقل من خطتهم هذا الأسبوع', 'children below their plan this week') + row('twice', I.twice.length, 'soon', 'تعارضات في مواعيد الأطفال هذا الأسبوع', 'children booked twice this week');
    el.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="row"><div><h2 style="margin:0">${d === t ? L('جدول اليوم', 'Today\'s schedule') : `${L('جدول', 'Schedule for')} ${esc(sdDayName(d))}`}</h2><p class="muted" style="margin:2px 0 0">${sdSess(g.length)} · ${sdN(new Set(g.flatMap((x) => x.kids)).size, 'طفل واحد', 'طفلان', 'أطفال', 'طفلًا', 'child', 'children')}</p></div><span class="spacer"></span><a class="btn primary" href="#/sched">${LI('افتح تنسيق الجداول', 'Open the schedule desk')}</a></div>${rows ? `<div class="needs" style="margin-top:8px">${rows}</div>` : ''}</div>`;
    el.querySelectorAll('[data-sf]').forEach((a) => a.onclick = () => { SD.open = a.dataset.sf; });
  } catch (_) { el.innerHTML = `<div class="card" style="margin-bottom:14px"><a class="btn primary" href="#/sched">${LI('افتح تنسيق الجداول', 'Open the schedule desk')}</a></div>`; }
}
/* Supervisor and therapists: sessions of mine that were changed in the last 7 days. */
async function schedNewsCard(el) {
  try {
    const l = await rpc('sched_news'); if (!l || !l.length) { el.innerHTML = ''; return; }
    const row = (x) => { const f = x.from || {}; const a = sdLocal(x.start_at), b = f.start_at ? sdLocal(f.start_at) : a; const at = (z) => `${esc(sdDayName(z.d, { weekday: 'long', day: 'numeric', month: 'numeric' }))} <bdi>${sdHM(z.m)}</bdi>`;
      return `<a href="#/cal/${a.d}"><span class="dot soon"></span><span><b><bdi>${esc(x.client_name || x.client_no)}</bdi></b> · ${at(a)} · ${namesT(x.staff)}${x.room ? ` · <bdi>${esc(x.room)}</bdi>` : ''}<br><span class="muted">${L('كان', 'Was')}: ${at(b)}${x.staff_before ? ' · ' + namesT(x.staff_before) : ''}</span></span></a>`; };
    el.innerHTML = `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${L('تغيّر في جدولك', 'Changed in your schedule')}</h2><div class="needs">${l.slice(0, 4).map(row).join('')}</div>${l.length > 4 ? `<details><summary>${L(`و${l.length - 4} أخرى`, `${l.length - 4} more`)}</summary><div class="needs">${l.slice(4).map(row).join('')}</div></details>` : ''}</div>`;
  } catch (_) { el.innerHTML = ''; }
}
