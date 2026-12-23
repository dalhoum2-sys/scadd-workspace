/* SCADD Workspace — hours, attendance and cancellations (v0.30, item T12 of the split approved by the GM on 23 Dec 2026).
   Reads the calendar only: sessions done, missed and cancelled, by staff member, by child and by reason.
   A group session is one session for the staff member and one attendance for each child in it.
   A past appointment nobody closed is "not recorded": it is never counted as done or as missed.
   Staff fingerprint attendance and leave stay in "This month"; clinical session data stays in the session system. */
const HOURS_PERIODS = { week: ['هذا الأسبوع', 'This week'], month: ['هذا الشهر', 'This month'], last30: ['آخر 30 يومًا', 'Last 30 days'] };
/* Who a cancellation reason belongs to, by the English value the calendar saves. Anything else is listed under "Other". */
const HOURS_SIDE = {
  'Child illness': 'child', 'Family reason': 'child', Transport: 'child',
  'Staff illness': 'staff', 'Staff leave': 'staff', 'No qualified substitute': 'staff',
  'Closure or holiday': 'centre', 'Scheduling error': 'centre',
};
const HOURS_SIDES = { child: ['الطفل أو الأسرة', 'Child or family'], staff: ['الموظف', 'Staff'], centre: ['المركز', 'Centre'], other: ['أخرى', 'Other'] };
/* Future bookings removed because the child finished at SCADD are not cancelled sessions. The import wrote this reason. */
const HOURS_LEFT = /^انتهى الطالب/;

function hoursRange(period) {
  const now = new Date(); const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'month') return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
  if (period === 'last30') return [dAdd(day, -30), now];
  const from = dAdd(day, -day.getDay()); // the same week the calendar shows
  return [from, dAdd(from, 7)];
}

/* done, no_show, cancelled, open (ended, nobody closed it) or ahead (not ended yet) */
function hoursState(a, now) {
  if (['done', 'no_show', 'cancelled'].includes(a.status)) return a.status;
  return new Date(a.end_at) < now ? 'open' : 'ahead';
}

/* A group session has one row per child. For the staff member it was held if any child attended. */
function hoursSessions(rows, now) {
  const by = new Map();
  rows.forEach((a) => { const k = a.source_ref || a.id; if (!by.has(k)) by.set(k, []); by.get(k).push(a); });
  return [...by.values()].map((g) => {
    const has1 = (s) => g.some((a) => hoursState(a, now) === s);
    return { ...g[0], staff_ids: [...new Set(g.flatMap((a) => a.staff_ids || []))], state: ['done', 'open', 'ahead', 'no_show', 'cancelled'].find(has1),
      hours: (new Date(g[0].end_at) - new Date(g[0].start_at)) / 36e5 };
  });
}

const hoursZero = () => ({ done: 0, no_show: 0, cancelled: 0, open: 0, ahead: 0, hours: 0, sup: 0 });

function hoursTotals(rows, now) {
  const staff = {}, child = {}, reason = {}; const all = hoursZero();
  hoursSessions(rows.filter((a) => a.kind === 'session' || a.kind === 'supervision'), now).forEach((s) => s.staff_ids.forEach((id) => {
    const t = (staff[id] = staff[id] || hoursZero());
    if (s.kind === 'supervision') { if (s.state === 'done') t.sup += s.hours; return; }
    t[s.state]++; if (s.state === 'done') t.hours += s.hours;
  }));
  rows.filter((a) => a.kind === 'session').forEach((a) => {
    const st = hoursState(a, now); all[st]++;
    if (a.client_id) (child[a.client_id] = child[a.client_id] || hoursZero())[st]++;
    if (st === 'cancelled') { const k = a.cancel_reason || ''; reason[k] = (reason[k] || 0) + 1; }
  });
  return { staff, child, reason, all };
}

async function viewHours(v, arg) {
  if (!calOffice()) { v.innerHTML = `<div class="card">${L('هذه الصفحة للإدارة فقط.', 'This page is for management only.')}</div>`; return; }
  const period = HOURS_PERIODS[arg] ? arg : 'week'; const [from, to] = hoursRange(period); const now = new Date();
  const [found, cases] = await Promise.all([calFetch(from, to), S.calCases ? Promise.resolve(S.calCases) : rpc('my_cases', { p_all: true })]);
  S.calCases = cases || [];
  const rows = found.filter((a) => !(a.status === 'cancelled' && HOURS_LEFT.test(a.cancel_reason || ''))); const left = found.length - rows.length;
  const d = hoursTotals(rows, now); const all = d.all;
  const kids = Object.fromEntries(S.calCases.map((c) => [c.client_id, cname(c, true)]));
  const person = (id) => { const s = (S.staff || []).find((x) => x.id === id); return s ? esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar)) : '—'; };
  const num = (n, color) => n ? `<b${color ? ` style="color:var(--${color})"` : ''}>${n}</b>` : '<span class="muted">·</span>';
  const hrs = (n) => n ? (Math.round(n * 10) / 10).toString() : '<span class="muted">·</span>';
  const pct = (t) => { const n = t.done + t.no_show + t.cancelled; return n ? Math.round((100 * t.done) / n) + '%' : '<span class="muted">—</span>'; };
  const missed = (t) => t.no_show + t.cancelled;
  const order = (o) => Object.entries(o).sort(([, a], [, b]) => missed(b) - missed(a) || b.open - a.open || b.done - a.done);
  const staffRows = order(d.staff); const childRows = order(d.child);
  const reasonText = (k) => { const c = CAL_CANCEL.find(([, en]) => en === k); return c ? esc(T(...c)) : k ? esc(k) : L('دون سبب مسجل', 'No reason recorded'); };
  const reasons = Object.entries(d.reason).sort((a, b) => b[1] - a[1]);
  const tile = (n, ar, en, color) => `<a href="#/cal"><b${color && n ? ` style="color:var(--${color})"` : ''}>${n}</b><span>${L(ar, en)}</span></a>`;
  const table = (head, body, empty) => body.length ? `<div class="card"><div class="tbl" style="max-height:520px"><table><thead><tr>${head.map(([a, e]) => `<th>${L(a, e)}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div></div>` : `<div class="card allclear">${empty}</div>`;
  const none = L('لا جلسات في هذه الفترة.', 'No sessions in this period.');

  v.innerHTML = `<div class="page-head"><div><h1>${L('الساعات والحضور', 'Hours and attendance')}</h1>
      <div class="muted">${esc(fmtDate(dIso(from)))} – ${esc(fmtDate(dIso(period === 'last30' ? to : dAdd(to, -1))))}</div>
      <div class="sub">${L('من التقويم مباشرة. الجلسة الجماعية جلسة واحدة للموظف، وحضور واحد لكل طفل فيها. «لم تُسجَّل» تعني أن الجلسة انتهت ولم يحدد أحد إن تمت، فلا تُحسب منفذة ولا فائتة.', 'Straight from the calendar. A group session is one session for the staff member and one attendance for each child in it. "Not recorded" means the session ended and nobody said whether it took place, so it counts as neither done nor missed.')}</div></div>
      <div class="row"><nav class="seg" style="margin:0">${Object.entries(HOURS_PERIODS).map(([k, t]) => `<a class="${k === period ? 'on' : ''}" href="#/hours/${k}">${L(...t)}</a>`).join('')}</nav>
      ${has('GM', 'PD', 'AD') ? `<a class="btn" href="#/hr/month">${L('دوام الموظفين والإجازات', 'Staff attendance and leave')}</a>` : ''}</div></div>
    <div class="vital">${tile(all.done, 'حضور مسجل', 'attended', 'ok')}${tile(all.no_show, 'لم يحضر', 'no-show', 'bad')}${tile(all.cancelled, 'ملغاة', 'cancelled', 'bad')}${tile(all.open, 'انتهت ولم تُسجَّل', 'ended, not recorded', 'warn')}</div>
    <h3 class="section">${L('أسباب الإلغاء', 'Why sessions were cancelled')}</h3>
    ${table([['السبب', 'Reason'], ['من جهة', 'On the side of'], ['العدد', 'Number']], reasons.map(([k, n]) => `<tr><td>${reasonText(k)}</td><td class="muted">${L(...HOURS_SIDES[HOURS_SIDE[k] || 'other'])}</td><td><b>${n}</b></td></tr>`), L('لا إلغاءات في هذه الفترة.', 'No cancellations in this period.'))}
    ${left ? `<p class="muted">${L(`حجوزات أُزيلت لأن الطفل أنهى خدمته ولا تُحسب هنا: ${left}`, `Bookings removed because the child finished, not counted here: ${left}`)}</p>` : ''}
    <h3 class="section">${L('حسب الموظف', 'By staff member')}</h3>
    ${table([['الموظف', 'Person'], ['ساعات الجلسات', 'Session hours'], ['ساعات الإشراف', 'Supervision hours'], ['تمت', 'Done'], ['لم يحضر الطفل', 'Child absent'], ['ملغاة', 'Cancelled'], ['لم تُسجَّل', 'Not recorded'], ['قادمة', 'Ahead']],
    staffRows.map(([id, t]) => `<tr><td><b>${person(id)}</b></td><td>${hrs(t.hours)}</td><td>${hrs(t.sup)}</td><td>${num(t.done)}</td><td>${num(t.no_show)}</td><td>${num(t.cancelled)}</td><td>${num(t.open, 'warn')}</td><td>${num(t.ahead)}</td></tr>`), none)}
    <h3 class="section">${L('حسب الطفل', 'By child')}</h3>
    ${table([['الطفل', 'Child'], ['نسبة الحضور', 'Attendance'], ['حضر', 'Attended'], ['لم يحضر', 'No-show'], ['ملغاة', 'Cancelled'], ['لم تُسجَّل', 'Not recorded'], ['قادمة', 'Ahead']],
    childRows.map(([id, t]) => `<tr><td><a href="#/cases/${id}"><b>${kids[id] || '—'}</b></a></td><td>${pct(t)}</td><td>${num(t.done)}</td><td>${num(t.no_show, t.no_show >= 3 ? 'bad' : '')}</td><td>${num(t.cancelled)}</td><td>${num(t.open, 'warn')}</td><td>${num(t.ahead)}</td></tr>`), none)}`;
}
