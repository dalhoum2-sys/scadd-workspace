/* SCADD Workspace — session attendance in one place (v0.62, GM approval 1 Jan 2027).
   Why: after the launch almost no session was recorded. The buttons sat only on today's one-child sessions, yesterday's had to be
   looked for in the calendar, a group was opened child by child, and the page loaded again after every press.
   Now: one list of what still has to be recorded, on the home screen and at #/att. Mark who was absent, then one press for the rest.
   Nothing is ever marked by itself: a session nobody recorded stays "not recorded". Who may mark what is decided by the database (appt_mark). */
const ATT_KINDS = ['session', 'consultation', 'assessment', 'parent_meeting', 'supervision'];
const ATT = { rows: [], cmap: {}, q: '', open: new Set() };
/* The later database rules (Thursday's sessions until the end of Saturday, supervision any time, recording past sessions) came with this setting. */
const attNew = () => S.ctx?.settings?.mark_catchup_until !== undefined;
const attCatchup = () => { const d = S.ctx?.settings?.mark_catchup_until || ''; return d >= dIso(new Date()) ? d : ''; };
function attTill(a) { const d = new Date(a.start_at); const n = attNew() && d.getDay() === 4 ? 3 : 2; d.setHours(0, 0, 0, 0); return dAdd(d, n); }
const attOpen = (a) => a.status === 'booked' || a.status === 'confirmed';
const attEnded = (a) => new Date(a.end_at) <= new Date();
const attDay = (a) => dIso(new Date(a.start_at));
const attMine = (a) => (a.staff_ids || []).includes(S.ctx.staff.id);
const attWide = () => calOffice() || has(...CAL_SUP);
/* Bookings taken out of the schedule are not attendance; a session cancelled with a listed reason is. */
const attKeep = (a) => ATT_KINDS.includes(a.kind) && new Date(a.start_at) <= new Date() && (a.status !== 'cancelled' || CAL_CANCEL.some(([, en]) => en === a.cancel_reason && en !== 'Scheduling error'));
const attDayName = (k) => { const t = dIso(new Date()); const d = new Date(k + 'T12:00:00'); const s = d.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' });
  return k === t ? `${T('اليوم', 'Today')}، ${s}` : k === dIso(dAdd(new Date(), -1)) ? `${T('أمس', 'Yesterday')}، ${s}` : s; };
const attN = (n) => T(n === 1 ? 'جلسة واحدة' : n === 2 ? 'جلستان' : n <= 10 ? `${n} جلسات` : `${n} جلسة`, `${n} session${n === 1 ? '' : 's'}`);

async function attLoad(from, to) {
  const [rows, cases] = await Promise.all([calFetch(from, to), S.calCases ? S.calCases : rpc('my_cases', calAll() ? { p_all: true } : {}).catch(() => [])]);
  S.calCases = cases || [];
  ATT.cmap = Object.fromEntries(S.calCases.map((c) => [c.client_id, cname(c, true)]));
  ATT.rows = rows.filter(attKeep);
}

/* Saves one by one under the same rules as a single press; what could not be saved stays open and is said so. */
async function attSave(ids, status, why) {
  const bad = []; let n = 0; const left = [...ids];
  const one = async () => { while (left.length) { const id = left.shift();
    try { await rpc('appt_mark', { p_id: id, p_status: status, p_reason: why || null }); n++; const r = ATT.rows.find((x) => x.id === id); if (r) { r.status = status; r.cancel_reason = status === 'cancelled' ? why : null; } }
    catch (e) { bad.push(e); } } };
  await Promise.all([one(), one(), one(), one()]);
  if (bad.length) { const m = (bad[0].message || '') + '';
    const text = m.includes('MARK_WINDOW') ? L('انتهت مدة تسجيل هذه الجلسة. يسجلها مشرف الطفل.', 'The time to record this session is over. The child\'s supervisor records it.') : m.includes('NOT_STARTED') ? L('لم تبدأ هذه الجلسة بعد', 'This session has not started yet') : errMsg(bad[0]);
    toast(n ? `${L(`حُفظ ${n}، ولم يُحفظ ${bad.length}`, `${n} saved, ${bad.length} not saved`)}: ${text}` : text, true);
  } else toast(status === 'booked' ? L('أُلغي التسجيل', 'Undone') : n > 1 ? L(`سُجّلت ${attN(n)}`, `${attN(n)} recorded`) : L('حُفظ', 'Saved'));
}

const attKid = (a) => a.client_id ? ATT.cmap[a.client_id] || T('طفل خارج قائمتك', 'A child outside your list') : a.visitor_name || a.title || T(...(CAL_KINDS[a.kind] || CAL_KINDS.other).slice(0, 2));
function attRow(a, time) {
  const k = CAL_KINDS[a.kind] || CAL_KINDS.other; const can = apCanMark(a); const col = { done: 'ok', no_show: 'bad', cancelled: 'bad' }[a.status];
  const act = !can ? `<span class="muted">${attOpen(a) ? L('لم تُسجَّل', 'Not recorded') : L(...CAL_ST[a.status])}</span>`
    : attOpen(a) ? `<button class="btn small" data-att="done" data-id="${a.id}">${LI('تمّت', 'Done')}</button>${a.kind === 'supervision' ? '' : `<button class="btn small" data-att="no_show" data-id="${a.id}">${LI('غاب', 'Absent')}</button>`}
      <select class="att-why" data-id="${a.id}" aria-label="${esc(T('أُلغيت: اختر السبب', 'Cancelled: choose the reason'))}"><option value="">${esc(T('أُلغيت…', 'Cancelled…'))}</option>${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}">${esc(T(ar, en))}</option>`).join('')}</select>`
      : `<b style="color:var(--${col})">${a.status === 'no_show' ? L('غاب', 'Absent') : L(...CAL_ST[a.status])}</b><button class="btn small" data-att="booked" data-id="${a.id}">${LI('تراجع', 'Undo')}</button>`;
  return `<div class="att-row"><span class="att-t ltr">${time ? `${hm(new Date(a.start_at))}–${hm(new Date(a.end_at))}` : ''}</span>
    <span class="att-n"><bdi>${esc(attKid(a))}</bdi>${a.kind !== 'session' && (a.client_id || a.visitor_name) ? ` <span class="muted">· ${L(k[0], k[1])}</span>` : ''}</span><span class="att-a">${act}</span></div>`;
}
/* rows of one person on one day: by time, a group under one time, then one button for everything still open */
function attList(rows, bulk) {
  const s = [...rows].sort((a, b) => a.start_at.localeCompare(b.start_at) || (a.source_ref || a.id).localeCompare(b.source_ref || b.id));
  const left = s.filter((a) => attOpen(a) && attEnded(a) && apCanMark(a));
  return s.map((a, i) => attRow(a, !i || s[i - 1].start_at !== a.start_at || (s[i - 1].source_ref || s[i - 1].id) !== (a.source_ref || a.id))).join('')
    + (bulk && left.length > 1 ? `<div class="att-all"><button class="btn primary" data-attall="${left.map((a) => a.id).join(',')}">${LI(`الباقي تمّ كله: ${attN(left.length)}`, `All the rest took place: ${attN(left.length)}`)}</button></div>` : '');
}
function attWire(el, again) {
  const lock = () => el.querySelectorAll('[data-att],[data-attall],.att-why').forEach((b) => (b.disabled = true));
  const run = async (ids, st, why) => { lock(); await attSave(ids, st, why); again(); };
  el.querySelectorAll('[data-att]').forEach((b) => (b.onclick = () => run([b.dataset.id], b.dataset.att)));
  el.querySelectorAll('[data-attall]').forEach((b) => (b.onclick = () => run(b.dataset.attall.split(','), 'done')));
  el.querySelectorAll('.att-why').forEach((s) => (s.onchange = () => s.value && run([s.dataset.id], 'cancelled', s.value)));
}
const attFrom = () => { const c = attCatchup(); const d = new Date(); d.setHours(0, 0, 0, 0); return c ? new Date((S.ctx.settings.alert_start || dIso(d)) + 'T00:00:00') : dAdd(d, -2); };
function attDays(rows) { const by = {}; rows.forEach((a) => (by[attDay(a)] = by[attDay(a)] || []).push(a)); return Object.entries(by).sort(([a], [b]) => b.localeCompare(a)); }

/* Home and morning page: this person's own sessions, today and what is still within time. Nothing open, no card. */
async function attCard(el) {
  if (!el) return;
  try { await attLoad(attFrom(), dAdd(new Date(), 1)); } catch (_) { return; }
  const own = ATT.rows.filter((a) => attMine(a) && apCanMark(a));
  const keep = new Set(own.filter(attOpen).map(attDay)); const rows = own.filter((a) => keep.has(attDay(a)));
  if (!rows.length || !el.isConnected) return;
  const draw = () => { const n = rows.filter((a) => attOpen(a) && attEnded(a)).length; const go = rows.some(attOpen);
    el.innerHTML = `<div class="card att" style="margin-bottom:14px"><div class="row"><h2 style="margin:0">${go ? L('سجّل حضور جلساتك', 'Record your sessions') : L('سُجّلت كل جلساتك', 'All your sessions are recorded')}</h2><span class="spacer"></span>${n ? `<b class="bad">${L(`${attN(n)} لم تُسجَّل`, `${attN(n)} not recorded`)}</b>` : ''}</div>
      ${n > 1 ? `<p class="muted" style="margin:6px 0 0">${L('سجّل الغائب أولًا إن وُجد، ثم اضغط الزر الأزرق للباقي.', 'Mark anyone absent first, then press the blue button for the rest.')}</p>` : ''}
      ${attDays(rows).map(([d, l]) => `<h3 class="att-d">${esc(attDayName(d))}</h3>${attList(l, true)}`).join('')}</div>`;
    attWire(el, draw); };
  draw();
}

/* #/att and #/att/<day>: own sessions; supervisors also see their children's; the office sees everyone, by therapist. */
async function viewAtt(v, arg) {
  const wide = attWide(); const now = new Date(); const t = dIso(now);
  const day = wide && /^\d{4}-\d{2}-\d{2}$/.test(arg || '') && arg <= t ? arg : t;
  /* supervisors record the sessions since the launch (GM, 1 Jan 2027), so those days stay listed, up to a month back */
  const m0 = dAdd(new Date(t + 'T00:00:00'), -30); const a0 = new Date((S.ctx.settings?.alert_start || t) + 'T00:00:00');
  const back = wide ? (a0 > m0 ? a0 : m0) : attFrom(); const d0 = new Date(day + 'T00:00:00');
  await attLoad(d0 < back ? d0 : back, d0 < back ? dAdd(d0, 1) : dAdd(now, 1));
  const head = `<div class="page-head"><div><h1>${L('حضور الجلسات', 'Session attendance')}</h1><div class="sub">${L('يسجّل المعالج جلساته من بدايتها حتى نهاية اليوم التالي. بعدها يسجّلها مشرف الطفل أو الإدارة.', 'The therapist records a session from its start until the end of the next day. After that the child\'s supervisor or the office records it.')}</div></div></div>`;
  if (!wide) {
    const draw = () => { const rows = ATT.rows.filter((a) => attMine(a));
      v.innerHTML = head + (rows.length ? attDays(rows).map(([d, l]) => `<div class="card att" style="margin-bottom:14px"><h2 style="margin:0 0 6px">${esc(attDayName(d))}</h2>${attList(l, true)}</div>`).join('') : `<div class="card allclear">${L('لا جلسات للتسجيل الآن.', 'No sessions to record now.')}</div>`);
      attWire(v, draw); tidy(v); };
    return draw();
  }
  const fresh = day >= dIso(dAdd(now, -1)); const me = S.ctx.staff.id;   // older days are recorded one by one, never in one press
  const nm = (id) => { const s = (S.staff || []).find((x) => x.id === id); return s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—'; };
  v.innerHTML = `${head}<div class="row" style="margin-bottom:12px"><a class="btn small" href="#/att/${dIso(dAdd(d0, -1))}">${LANG === 'en' ? '‹' : '›'}</a><b>${esc(attDayName(day))}</b>${day < t ? `<a class="btn small" href="#/att/${dIso(dAdd(d0, 1))}">${LANG === 'en' ? '›' : '‹'}</a>` : ''}<span class="spacer"></span>
      <input type="search" id="attq" style="max-width:280px" placeholder="${esc(T('ابحث باسم الطفل أو المعالج', 'Find a child or therapist'))}" value="${esc(ATT.q)}"></div><div id="attw"></div><div id="attl"></div>`;
  const draw = () => { const box = $('#attl'); if (!box) return;
    const late = attDays(ATT.rows.filter((a) => attOpen(a) && attEnded(a) && attDay(a) !== day)).filter(([d]) => d >= dIso(back));
    $('#attw').innerHTML = late.length ? `<p class="muted" style="margin:0 4px 12px">${L('أيام أخرى فيها جلسات لم تُسجَّل', 'Other days with sessions not recorded')}: ${late.map(([d, l]) => `<a href="#/att/${d}" style="white-space:nowrap">${esc(new Date(d + 'T12:00:00').toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }))} <bdi>(${l.length})</bdi></a>`).join(T('، ', ', '))}</p>` : '';
    const q = ATT.q.trim().toLowerCase(); const by = {};
    ATT.rows.filter((a) => attDay(a) === day).forEach((a) => (a.staff_ids || []).forEach((id) => { if (!q || attKid(a).toLowerCase().includes(q) || nm(id).toLowerCase().includes(q)) (by[id] = by[id] || []).push(a); }));
    const ids = Object.keys(by).sort((a, b) => (b === me) - (a === me) || nm(a).localeCompare(nm(b), 'ar'));
    box.innerHTML = ids.map((id) => { const l = by[id]; const n = l.filter((a) => attOpen(a) && attEnded(a)).length;
      return `<details class="card att" data-p="${id}" style="margin-bottom:10px" ${q || id === me || ATT.open.has(id) ? 'open' : ''}><summary><b>${id === me ? L('جلساتي', 'My sessions') : `<bdi>${esc(nm(id))}</bdi>`}</b><span class="spacer"></span><span class="${n ? 'bad' : 'muted'}">${n ? L(`${n} لم تُسجَّل من ${l.length}`, `${n} of ${l.length} not recorded`) : L('لا شيء متبقٍ', 'Nothing left')}</span></summary>${attList(l, fresh && !q)}</details>`; }).join('')
      || `<div class="card allclear">${q ? L('لا نتيجة في هذا اليوم.', 'Nothing found on this day.') : L('لا جلسات بدأت في هذا اليوم.', 'No sessions have started on this day.')}</div>`;
    box.querySelectorAll('details').forEach((d) => (d.ontoggle = () => (d.open ? ATT.open.add(d.dataset.p) : ATT.open.delete(d.dataset.p))));
    attWire(box, draw); };
  $('#attq').oninput = (e) => { ATT.q = e.target.value; draw(); };
  draw();
}
