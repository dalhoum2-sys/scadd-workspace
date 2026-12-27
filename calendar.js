/* SCADD Workspace — calendar and booking (v0.13).
   Layout follows the macOS Calendar screens the GM chose: toolbar with Day | Week | Month, a large date title with
   ‹ Today ›, a side panel with a mini month and coloured calendars, and an hour grid. Light, right-to-left in Arabic.
   Day view shows one column per person, so the Program Director sees who is with which child and where.
   Children appear by name and code (GM decision 21 Dec 2026); names never go into invitation emails. Nobody can be double-booked, and no room twice at the same time. */

const CAL_KINDS = {
  session: ['جلسة', 'Session', '#0a84ff'], consultation: ['استشارة', 'Consultation', '#30b0c7'], assessment: ['تقييم', 'Assessment', '#af52de'],
  parent_meeting: ['لقاء أسرة', 'Family meeting', '#ff9f0a'], supervision: ['إشراف', 'Supervision', '#34c759'], training: ['تدريب', 'Training', '#5e5ce6'],
  internal: ['داخلي', 'Internal', '#8e8e93'], other: ['أخرى', 'Other', '#a2845e'],
};
const CAL_ST = { booked: ['محجوز', 'Booked'], confirmed: ['مؤكد', 'Confirmed'], done: ['تم', 'Done'], cancelled: ['ملغى', 'Cancelled'], no_show: ['لم يحضر', 'No-show'] };
const CAL_CANCEL = [['مرض الطفل', 'Child illness'], ['ظرف عائلي', 'Family reason'], ['مواصلات', 'Transport'], ['مرض الموظف', 'Staff illness'], ['إجازة الموظف', 'Staff leave'], ['لا بديل مؤهل', 'No qualified substitute'], ['إغلاق أو عطلة', 'Closure or holiday'], ['خطأ في الجدولة', 'Scheduling error'], ['أخرى', 'Other']];
const CAL_H0 = 8, CAL_H1 = 18, CAL_PX = 56;
/* v0.25: supervisors book too (GM 22 Dec): sessions of the children they supervise and meetings they take part in.
   The database enforces it (policy appt_sup_write); the office roles can book anything. */
const CAL_SUP = ['BA', 'QS', 'IS', 'IH', 'SL', 'OT'];
const calCanWrite = () => has('GM', 'PD', 'AD', 'OP', ...CAL_SUP);
const calOffice = () => has('GM', 'PD', 'AD', 'OP');
/* v0.27: which calendars a job sees (GM 23 Dec: technicians and teachers do not need consultations or assessments).
   The database applies the same rule (policy appt_kind_read), so a hidden calendar is also unreadable. */
const CAL_CLIN = ['BA', 'QS', 'IS', 'IH', 'SL', 'OT', 'ST'];
const CAL_KIND_ROLES = { consultation: CAL_CLIN, assessment: CAL_CLIN, parent_meeting: [...CAL_CLIN, 'TE'] };
const calKindOk = (k) => calOffice() || !CAL_KIND_ROLES[k] || has(...CAL_KIND_ROLES[k]);
const calAll = () => has('GM', 'PD', 'AD', 'OP');
const CAL = { view: localStorage.getItem('scadd_calview') || 'week', date: null, off: new Set(JSON.parse(localStorage.getItem('scadd_caloff') || '[]')), who: '' };

const dIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dAdd = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const LOC = () => (LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn');

async function viewCal(v, arg) {
  if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) CAL.date = new Date(arg + 'T12:00:00');
  if (!CAL.date) CAL.date = new Date();
  const d = CAL.date; let from, to;
  if (CAL.view === 'day') { from = new Date(d); to = dAdd(d, 1); }
  else if (CAL.view === 'week') { from = dAdd(d, -d.getDay()); to = dAdd(from, 7); }
  else { const f = new Date(d.getFullYear(), d.getMonth(), 1); from = dAdd(f, -f.getDay()); to = dAdd(from, 42); }
  from.setHours(0, 0, 0, 0); to.setHours(0, 0, 0, 0);
  const [ap, cases] = await Promise.all([
    calFetch(from, to),
    S.calCases ? Promise.resolve(S.calCases) : rpc('my_cases', calAll() ? { p_all: true } : {}).catch(() => []),
  ]);
  S.calCases = cases || [];
  const cmap = Object.fromEntries(S.calCases.map((c) => [c.client_id, cname(c, true)]));
  const me = S.ctx.staff.id;
  let list = (ap || []).filter((a) => !CAL.off.has(a.kind));
  if (CAL.who === 'me' || !calAll()) list = list.filter((a) => (a.staff_ids || []).includes(me) || a.supervisor_id === me || !calAll());
  else if (CAL.who) list = list.filter((a) => (a.staff_ids || []).includes(CAL.who) || a.supervisor_id === CAL.who);
  list = calGroup(list);
  const title = CAL.view === 'month' ? d.toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })
    : CAL.view === 'week' ? `${from.toLocaleDateString(LOC(), { day: 'numeric', month: 'long' })} – ${dAdd(to, -1).toLocaleDateString(LOC(), { day: 'numeric', month: 'long', year: 'numeric' })}`
    : d.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const staffOpts = (S.staff || []).filter((s) => s.status !== 'left');
  v.innerHTML = `<div class="cal">
    <div class="cal-bar"><nav class="seg">${[['day', 'يوم', 'Day'], ['week', 'أسبوع', 'Week'], ['month', 'شهر', 'Month']].map(([k, a, e]) => `<a href="javascript:void 0" data-cv="${k}" class="${CAL.view === k ? 'on' : ''}">${L(a, e)}</a>`).join('')}</nav>
      <span class="spacer"></span>${calOffice() && CAL.view === 'week' ? `<button class="btn" id="calRep">${LI('تكرار هذا الأسبوع', 'Repeat this week')}</button>` : ''}${calCanWrite() ? `<button class="btn primary" id="calNew">${LI('موعد جديد', 'New appointment')}</button>` : ''}</div>
    <div class="cal-head"><h1>${esc(title)}</h1><div class="row"><button class="btn small" data-step="-1">${LANG === 'en' ? '‹' : '›'}</button><button class="btn small" data-step="0">${L('اليوم', 'Today')}</button><button class="btn small" data-step="1">${LANG === 'en' ? '›' : '‹'}</button></div></div>
    <div class="cal-body"><aside class="cal-side">${calMini(d)}
      <h4>${L('التقاويم', 'Calendars')}</h4>${Object.entries(CAL_KINDS).filter(([k]) => calKindOk(k)).map(([k, t]) => `<label class="cal-k"><input type="checkbox" data-k="${k}" ${CAL.off.has(k) ? '' : 'checked'} style="accent-color:${t[2]}"><span>${L(t[0], t[1])}</span></label>`).join('')}
      ${calAll() ? `<h4>${L('الأشخاص', 'People')}</h4><select id="calWho"><option value="">${L('الجميع', 'Everyone')}</option><option value="me" ${CAL.who === 'me' ? 'selected' : ''}>${L('أنا فقط', 'Only me')}</option>${staffOpts.map((s) => `<option value="${s.id}" ${CAL.who === s.id ? 'selected' : ''}>${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))}</option>`).join('')}</select>` : ''}
    </aside><section class="cal-main" id="calMain"></section></div></div>`;
  const main = $('#calMain');
  if (CAL.view === 'month') main.innerHTML = calMonth(from, d, list, cmap);
  else main.innerHTML = calGrid(CAL.view === 'day' ? [from] : [...Array(7)].map((_, i) => dAdd(from, i)), list, cmap, CAL.view === 'day' && calAll() && !CAL.who);
  v.querySelectorAll('[data-cv]').forEach((a) => a.onclick = () => { CAL.view = a.dataset.cv; localStorage.setItem('scadd_calview', CAL.view); route(); });
  v.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => { const n = +b.dataset.step; CAL.date = n === 0 ? new Date() : CAL.view === 'month' ? new Date(d.getFullYear(), d.getMonth() + n, 1) : dAdd(d, n * (CAL.view === 'week' ? 7 : 1)); route(); });
  v.querySelectorAll('[data-k]').forEach((c) => c.onchange = () => { c.checked ? CAL.off.delete(c.dataset.k) : CAL.off.add(c.dataset.k); localStorage.setItem('scadd_caloff', JSON.stringify([...CAL.off])); route(); });
  v.querySelectorAll('[data-day]').forEach((a) => a.onclick = (e) => { e.stopPropagation(); CAL.date = new Date(a.dataset.day + 'T12:00:00'); if (a.dataset.go) { CAL.view = 'day'; localStorage.setItem('scadd_calview', 'day'); } route(); });
  if ($('#calWho')) $('#calWho').onchange = (e) => { CAL.who = e.target.value; route(); };
  if ($('#calNew')) $('#calNew').onclick = () => calEdit(null, dIso(d));
  if ($('#calRep')) $('#calRep').onclick = () => calRepeat(from);
  v.querySelectorAll('[data-ap]').forEach((a) => a.onclick = (e) => { e.stopPropagation(); calShow(list.find((x) => x.id === a.dataset.ap) || ap.find((x) => x.id === a.dataset.ap), cmap); });
  if (calCanWrite()) v.querySelectorAll('[data-slot]').forEach((c) => c.onclick = (e) => {
    const r = c.getBoundingClientRect(); const h = CAL_H0 + Math.floor((e.clientY - r.top) / CAL_PX * 2) / 2;
    calEdit(null, c.dataset.slot, `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`, c.dataset.person || null);
  });
}

/* v0.25: since 22 Dec all children's sessions are booked here (about 450 a week, imported from the old scheduler).
   The API returns at most 1,000 rows per request, so read in pages. Rows that share source_ref are one group
   session with several children: they show once, with the children listed inside. */
/* v0.27: the guests column (outside emails, often a parent's) is not readable directly; appt_guests() serves it to
   GM, PD, Admissions and whoever created the appointment. Read only these columns. */
const APPT_COLS = 'id,kind,title,client_id,track,staff_ids,supervisor_id,room,start_at,end_at,status,cancel_reason,note,created_by,change_status,change_needs,change_from,change_by,change_note,invite_at,invite_by,source_ref,visitor_name';
async function calGuests(a) {
  if (!a || !a.id || !(has('GM', 'PD', 'AD') || a.created_by === S.ctx.staff.id)) return a;
  try { a.guests = (await rpc('appt_guests', { p_id: a.id })) || null; } catch (_) { /* no guests */ }
  return a;
}
async function calFetch(from, to) {
  const out = []; const N = 1000;
  for (let i = 0; i < 20; i++) {
    const { data, error } = await sb.from('appointment').select(APPT_COLS).gte('start_at', from.toISOString()).lt('start_at', to.toISOString())
      .order('start_at').order('id').range(i * N, i * N + N - 1);
    if (error) throw error;
    out.push(...(data || [])); if (!data || data.length < N) break;
  }
  return out;
}
function calGroup(list) {
  const by = new Map(); const out = [];
  for (const a of list) {
    if (!a.source_ref) { out.push(a); continue; }
    const g = by.get(a.source_ref);
    if (g) { g.members.push(a); continue; }
    const x = { ...a, members: [a] }; by.set(a.source_ref, x); out.push(x);
  }
  for (const x of out) if (x.members) {
    if (x.members.length < 2) { delete x.members; continue; }
    const live = x.members.filter((m) => m.status !== 'cancelled');
    x.status = live.length ? (live.every((m) => m.status === live[0].status) ? live[0].status : 'booked') : 'cancelled';
    x.staff_ids = [...new Set(x.members.flatMap((m) => m.staff_ids || []))];
  }
  return out;
}
const calKids = (a, cmap) => a.members ? L(`${a.members.length} أطفال`, `${a.members.length} children`) : (a.client_id ? cmap[a.client_id] || '' : a.visitor_name || '');

/* Copies this week's sessions, supervision and internal items to the following weeks (RPC repeat_week).
   Skips anything already there and anything that would double-book a person or room. */
function calRepeat(from) {
  const f = dIso(from); const end = dIso(dAdd(from, 6));
  modal(`<h2>${L('تكرار هذا الأسبوع', 'Repeat this week')}</h2>
    <p>${L(`تُنسخ جلسات الأطفال والإشراف والمواعيد الداخلية من ${f} إلى ${end} إلى الأسابيع التالية. ما هو موجود أصلًا لا يتكرر، وما يتعارض مع موعد آخر يُترك.`, `Children's sessions, supervision and internal items from ${f} to ${end} are copied to the following weeks. Anything already there is not repeated, and anything that clashes with another appointment is left out.`)}</p>
    <form id="rpf" class="form"><div class="field"><label class="lbl">${L('عدد الأسابيع', 'Number of weeks')}</label><select name="w">${[1, 2, 3, 4, 6, 8, 12].map((n) => `<option ${n === 1 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="row" style="margin-top:10px"><button class="btn primary">${LI('تكرار', 'Repeat')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#rpf').onsubmit = async (ev) => {
    ev.preventDefault(); const btn = ev.target.querySelector('button.primary'); btn.disabled = true;
    try {
      const r = await rpc('repeat_week', { p_from: f, p_weeks: Number(new FormData(ev.target).get('w')) });
      closeModal(); toast(L(`أُضيف ${r.added} موعدًا · موجود مسبقًا ${r.already_there} · متعارض ${r.clash}`, `Added ${r.added} · already there ${r.already_there} · clashes ${r.clash}`)); route();
    } catch (e) { btn.disabled = false; toast(errMsg(e), true); }
  };
}

function calMini(d) {
  const f = new Date(d.getFullYear(), d.getMonth(), 1); const s = dAdd(f, -f.getDay()); const t = dIso(new Date());
  const wd = [...Array(7)].map((_, i) => dAdd(s, i).toLocaleDateString(LOC(), { weekday: 'narrow' }));
  return `<div class="mini"><b>${esc(d.toLocaleDateString(LOC(), { month: 'long', year: 'numeric' }))}</b><div class="mini-g">${wd.map((w) => `<span class="w">${esc(w)}</span>`).join('')}
    ${[...Array(42)].map((_, i) => { const x = dAdd(s, i); const k = dIso(x); return `<a href="javascript:void 0" data-day="${k}" class="${x.getMonth() !== d.getMonth() ? 'o' : ''} ${k === t ? 't' : ''} ${k === dIso(d) ? 's' : ''}">${x.getDate()}</a>`; }).join('')}</div></div>`;
}

function calCard(a, cmap, top, h) {
  const k = CAL_KINDS[a.kind] || CAL_KINDS.other; const s = new Date(a.start_at), e = new Date(a.end_at);
  const who = (a.staff_ids || []).map((id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? T(x.full_name_ar, x.full_name_en || x.full_name_ar).split(' ').slice(0, 2).join(' ') : ''; }).filter(Boolean).join('، ');
  return `<a href="javascript:void 0" class="ev ${a.status}" data-ap="${a.id}" style="--c:${k[2]};top:${top}px;height:${Math.max(h, 22)}px">
    <b>${hm(s)} ${esc(a.title || T(k[0], k[1]))}</b>${a.client_id || a.visitor_name ? ` <bdi>${esc(calKids(a, cmap))}</bdi>` : ''}
    ${h > 34 ? `<span>${esc(who)}${a.room ? ' · ' + esc(a.room) : ''}</span>` : ''}${a.status !== 'booked' && h > 50 ? `<i>${L(...CAL_ST[a.status])}</i>` : ''}</a>`;
}

function calGrid(days, list, cmap, byPerson) {
  const hours = [...Array(CAL_H1 - CAL_H0)].map((_, i) => CAL_H0 + i); const t = dIso(new Date());
  let cols = days.map((d) => ({ key: dIso(d), label: d.toLocaleDateString(LOC(), { weekday: 'short', day: 'numeric' }), today: dIso(d) === t, items: list.filter((a) => dIso(new Date(a.start_at)) === dIso(d)) }));
  if (byPerson) {
    const day = cols[0]; const ids = [...new Set(day.items.flatMap((a) => a.staff_ids || []))];
    cols = ids.length ? ids.map((id) => { const s = (S.staff || []).find((x) => x.id === id); return { key: day.key, person: id, label: s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—', items: day.items.filter((a) => (a.staff_ids || []).includes(id)) }; }) : [day];
  }
  const pos = (a) => { const s = new Date(a.start_at), e = new Date(a.end_at); const top = ((s.getHours() + s.getMinutes() / 60) - CAL_H0) * CAL_PX; return [top, ((e - s) / 3600000) * CAL_PX]; };
  return `<div class="grid-cal" style="--cols:${cols.length}"><div class="gc-head"><span></span>${cols.map((c) => `<a href="javascript:void 0" data-day="${c.key}" data-go="1" class="${c.today ? 'today' : ''}">${esc(c.label)}</a>`).join('')}</div>
    <div class="gc-body"><div class="gc-hours">${hours.map((h) => `<span style="height:${CAL_PX}px">${h}:00</span>`).join('')}</div>
    ${cols.map((c) => `<div class="gc-col" data-slot="${c.key}" ${c.person ? `data-person="${c.person}"` : ''} style="height:${hours.length * CAL_PX}px">${calLanes(c, cmap, pos, days.length === 1 ? 10 : 3)}</div>`).join('')}</div></div>
    ${!list.length ? `<p class="muted" style="text-align:center;margin-top:12px">${L('لا مواعيد في هذه الفترة.', 'No appointments in this period.')}</p>` : ''}`;
}

/* Overlapping appointments sit side by side (up to 3). A busier stretch shows one block with the count, which opens
   the day split by person, so a week with hundreds of sessions stays readable. */
function calLanes(c, cmap, pos, max) {
  const its = [...c.items].sort((a, b) => new Date(a.start_at) - new Date(b.start_at)); const html = [];
  let i = 0;
  while (i < its.length) {
    const cl = [its[i]]; let end = +new Date(its[i].end_at); let j = i + 1;
    while (j < its.length && +new Date(its[j].start_at) < end) { cl.push(its[j]); end = Math.max(end, +new Date(its[j].end_at)); j++; }
    const lanes = []; for (const a of cl) { let k = lanes.findIndex((t) => t <= +new Date(a.start_at)); if (k < 0) { k = lanes.length; lanes.push(0); } lanes[k] = +new Date(a.end_at); a._lane = k; }
    if (lanes.length <= max) cl.forEach((a) => { const [tp, h] = pos(a); html.push(calCard(a, cmap, tp, h).replace('style="', `style="inset-inline-start:calc(${a._lane} * 100% / ${lanes.length} + 2px);inset-inline-end:auto;width:calc(100% / ${lanes.length} - 4px);`)); });
    else {
      const [tp] = pos(cl[0]); const h = ((end - new Date(cl[0].start_at)) / 3600000) * CAL_PX;
      const kids = cl.reduce((n, a) => n + (a.members ? a.members.length : a.client_id ? 1 : 0), 0);
      html.push(`<a href="javascript:void 0" class="ev busy" data-day="${c.key}" data-go="1" style="--c:#0a84ff;top:${tp}px;height:${Math.max(h, 22)}px">
        <b>${hm(new Date(cl[0].start_at))}–${hm(new Date(end))}</b><span>${L(`${cl.length} موعدًا`, `${cl.length} appointments`)}${kids ? ' · ' + L(`${kids} أطفال`, `${kids} children`) : ''}</span><i>${L('افتح اليوم', 'Open the day')}</i></a>`);
    }
    i = j;
  }
  return html.join('');
}

function calMonth(from, d, list, cmap) {
  const t = dIso(new Date());
  return `<div class="month-cal">${[...Array(7)].map((_, i) => `<span class="mh">${esc(dAdd(from, i).toLocaleDateString(LOC(), { weekday: 'short' }))}</span>`).join('')}
    ${[...Array(42)].map((_, i) => { const x = dAdd(from, i); const k = dIso(x); const its = list.filter((a) => dIso(new Date(a.start_at)) === k);
      return `<div class="mc ${x.getMonth() !== d.getMonth() ? 'o' : ''}" data-day="${k}" data-go="1"><span class="n ${k === t ? 't' : ''}">${x.getDate()}</span>
        ${its.slice(0, 3).map((a) => { const kk = CAL_KINDS[a.kind] || CAL_KINDS.other; return `<a href="javascript:void 0" class="pill ${a.status}" data-ap="${a.id}" style="--c:${kk[2]}">${hm(new Date(a.start_at))} ${esc(a.title || T(kk[0], kk[1]))}${a.client_id || a.visitor_name ? ' ' + esc(calKids(a, cmap)) : ''}</a>`; }).join('')}
        ${its.length > 3 ? `<span class="more">${L(`و${its.length - 3} أخرى`, `+${its.length - 3} more`)}</span>` : ''}</div>`; }).join('')}</div>`;
}

async function calShow(a, cmap) {
  if (!a) return; if (!a.members) await calGuests(a); const k = CAL_KINDS[a.kind] || CAL_KINDS.other; const s = new Date(a.start_at), e = new Date(a.end_at);
  const names = (ids) => (ids || []).map((id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : ''; }).join('، ');
  modal(`<h2 style="display:flex;gap:8px;align-items:center"><span class="dotc" style="background:${k[2]}"></span>${esc(a.title || T(k[0], k[1]))}</h2>
    <div class="kvr"><span>${L('الوقت', 'Time')}</span><b>${esc(s.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }))} · ${hm(s)}–${hm(e)}</b></div>
    ${a.members ? `<div class="kvr"><span>${L('جلسة جماعية', 'Group session')}</span><b>${a.members.map((m) => `<a href="javascript:void 0" data-mem="${m.id}" class="${m.status}"><bdi>${esc(cmap[m.client_id] || '—')}</bdi></a> <span class="muted">${L(...CAL_ST[m.status])}</span>`).join('<br>')}</b></div>`
      : a.client_id ? `<div class="kvr"><span>${L('الطفل', 'Child')}</span><b><bdi>${esc(cmap[a.client_id] || '')}</bdi></b></div>` : a.visitor_name ? `<div class="kvr"><span>${L('الطفل (ليس من طلاب المركز)', 'Child (not a student here)')}</span><b><bdi>${esc(a.visitor_name)}</bdi></b></div>` : ''}
    <div class="kvr"><span>${L('مع', 'With')}</span><b>${names(a.staff_ids) || '—'}</b></div>
    ${a.supervisor_id ? `<div class="kvr"><span>${L('المشرف', 'Supervisor')}</span><b>${names([a.supervisor_id])}</b></div>` : ''}
    ${a.room ? `<div class="kvr"><span>${L('الغرفة', 'Room')}</span><b>${esc(a.room)}</b></div>` : ''}
    <div class="kvr"><span>${L('الحالة', 'Status')}</span><b>${L(...CAL_ST[a.status])}${a.cancel_reason ? ' · ' + esc(a.cancel_reason) : ''}</b></div>
    ${a.change_status === 'pending' ? `<p style="color:var(--bad);margin:8px 0 0">${['team', 'service', 'plan'].includes(a.change_needs) ? L('هذه الجلسة خارج ما اعتمدته مديرة البرامج للطفل، وهي بانتظار موافقتها.', 'This session is outside what the Program Director approved for the child; it waits for her approval.') : L('تغيّر وقت هذه الجلسة أو معالجها، وهي بانتظار موافقة مشرف الطفل.', 'This session\'s time or therapist changed; it waits for the child\'s supervisor to approve.')}</p>` : a.change_status === 'rejected' && a.change_note ? `<p class="muted">${L('رُفض آخر تغيير', 'Last change rejected')}: ${esc(a.change_note)}</p>` : ''}
    ${(a.guests || []).length ? `<div class="kvr"><span>${L('ضيوف', 'Guests')}</span><b dir="ltr">${esc(a.guests.join(', '))}</b></div>` : ''}
    ${a.invite_at ? `<div class="kvr"><span>${L('الدعوة', 'Invitation')}</span><b>${esc(new Date(a.invite_at).toLocaleString(LOC()))}</b></div>` : ''}
    ${a.note ? `<p class="muted">${esc(a.note)}</p>` : ''}
    ${apMarkHtml(a)}
    <div class="row" style="margin-top:12px">${calCanWrite() ? `<button class="btn primary" id="apEd">${LI('تعديل', 'Edit')}</button>${a.status !== 'cancelled' ? `<button class="btn" id="apInv">${LI('دعوة بالبريد', 'Email invitation')}</button>` : ''}` : ''}<button class="btn" data-close>${LI('إغلاق', 'Close')}</button></div>`);
  document.querySelectorAll('[data-mem]').forEach((x) => x.onclick = () => calShow(a.members.find((m) => m.id === x.dataset.mem), cmap));
  if (a.members && $('#apEd')) $('#apEd').remove();
  if (a.members && $('#apInv')) $('#apInv').remove();
  if ($('#apEd')) $('#apEd').onclick = () => calEdit(a);
  if ($('#apInv')) $('#apInv').onclick = () => calInvite(a);
  apMarkWire(a, () => { closeModal(); route(); });
}

/* v0.31 attendance. The person who runs a session marks it from its start until the end of the next day:
   done, child absent, or cancelled with a reason. Office (GM/PD/AD/OP) and the child's supervisor can mark any time.
   The database function appt_mark applies the same rules, so the buttons are only a convenience.
   A group session is marked child by child (open each child from the list). */
function apCanMark(a) {
  if (!a || a.members || a.kind === 'supervision') return false;
  const me = S.ctx?.staff?.id; if (!me) return false;
  if (calOffice() || a.supervisor_id === me) return true;
  if (a.client_id && (S.calCases || []).some((c) => c.client_id === a.client_id && c.supervisor?.id === me)) return true;
  if (!(a.staff_ids || []).includes(me)) return false;
  const s = new Date(a.start_at), end = new Date(s); end.setHours(0, 0, 0, 0); end.setDate(end.getDate() + 2);
  return Date.now() >= s.getTime() && Date.now() <= end.getTime();
}
function apMarkHtml(a) {
  if (!apCanMark(a)) return '';
  const b = (st, ar, en) => `<button class="btn small ${a.status === st ? 'primary' : ''}" data-mk="${st}">${LI(ar, en)}</button>`;
  return `<div class="card soft" style="margin-top:10px;padding:10px"><div class="lbl" style="margin-bottom:6px">${L('سجّل ما حدث في الجلسة', 'Record what happened')}</div>
    <div class="row" style="gap:6px;flex-wrap:wrap">${b('done', 'تمّت', 'Done')}${b('no_show', 'غاب الطفل', 'Child absent')}${b('cancelled', 'أُلغيت', 'Cancelled')}${a.status !== 'booked' && a.status !== 'confirmed' ? b('booked', 'تراجع', 'Undo') : ''}</div>
    <div class="row" id="mkWhy" style="display:none;margin-top:8px;gap:6px"><select id="mkR"><option value="">${L('سبب الإلغاء', 'Cancellation reason')}</option>${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}">${esc(T(ar, en))}</option>`).join('')}</select><button class="btn small primary" id="mkGo">${LI('حفظ', 'Save')}</button></div></div>`;
}
function apMarkWire(a, done, root = document) {
  const send = async (st, why) => {
    try { await rpc('appt_mark', { p_id: a.id, p_status: st, p_reason: why || null }); toast(L('حُفظ', 'Saved')); done(); }
    catch (e) { const m = (e.message || '') + '';
      toast(m.includes('MARK_WINDOW') ? L('يمكنك تسجيل الجلسة من بدايتها حتى نهاية اليوم التالي فقط', 'You can mark a session from its start until the end of the next day') : m.includes('REASON_REQUIRED') ? L('اختر سبب الإلغاء', 'Choose a cancellation reason') : errMsg(e), true); }
  };
  root.querySelectorAll(`[data-mk]${root === document ? '' : `[data-ap-id="${a.id}"]`}`).forEach((x) => x.onclick = (e) => {
    e.preventDefault(); e.stopPropagation();
    if (x.dataset.mk === 'cancelled') { const w = root === document ? $('#mkWhy') : root.querySelector(`[data-why="${a.id}"]`); if (w) { w.hidden = false; w.style.display = ''; } return; }
    send(x.dataset.mk);
  });
  const go = root === document ? $('#mkGo') : root.querySelector(`[data-why="${a.id}"] button`);
  if (go) go.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const r = (root === document ? $('#mkR') : root.querySelector(`[data-why="${a.id}"] select`)).value; if (!r) { toast(L('اختر سبب الإلغاء', 'Choose a cancellation reason'), true); return; } send('cancelled', r); };
}

/* v0.38 booking window (GM 27 Dec): it asks only what the chosen type needs, in the order a booking is made: what, for whom, when, with whom, where.
   - child: 'student' = a registered student, picked by typing; 'visitor' = not a student, so the name is typed in (consultation);
     'either' = the booker chooses (a first assessment is usually a new child); 'opt' = a student if relevant; 'no' = no child.
   - people: only those chosen, plus a few that fit (the child's own team). Everyone else is found by typing a name.
   - clashes, closed days and approvals show before saving. The database still enforces double booking and approvals.
   Consultation shows only the Program Director's list (her plus whoever she adds, table cal_pool).
   Invitation: after saving, Google Calendar opens with every guest filled in. Child names never go in the email. */
const CAL_CFG = {
  session: { dur: 60, child: 'student', roles: ['BT', 'TE', 'SH', 'ST', 'SL', 'OT', 'BA', 'QS', 'IS'], inv: false, hint: ['جلسة علاجية لطالب في المركز.', 'A therapy session for a registered student.'] },
  consultation: { dur: 60, child: 'visitor', roles: ['PD'], only: true, inv: true, guests: true, hint: ['لطفل ليس من طلاب المركز. اكتب اسمه، ويُحفظ في الأرشيف.', 'For a child who is not a student here. Type the name; it is kept in the archive.'] },
  assessment: { dur: 120, child: 'either', roles: ['PD', 'BA', 'QS', 'ST', 'SL', 'OT'], inv: true, guests: true, hint: ['تقييم لطفل جديد أو لطالب في المركز.', 'An assessment for a new child or a registered student.'] },
  parent_meeting: { dur: 45, child: 'student', roles: ['PD', 'BA', 'QS', 'IS', 'IH', 'ST', 'SL', 'OT', 'TE'], inv: true, guests: true, sup: true, hint: ['لقاء مع أسرة طالب في المركز. يُضاف مشرفه تلقائيًا.', "A meeting with a registered student's family. The supervisor is added for you."] },
  supervision: { dur: 60, child: 'opt', roles: ['PD', 'BA', 'QS', 'IS', 'IH', 'BT', 'TE', 'SH', 'ST', 'SL', 'OT'], inv: true, hint: ['إشراف مباشر على موظف، مع طالب أو دونه.', 'Direct supervision of a staff member, with or without a student.'] },
  training: { dur: 120, child: 'no', roles: null, inv: true, groups: true, topic: true, hint: ['تدريب للموظفين.', 'Staff training.'] },
  internal: { dur: 60, child: 'no', roles: null, inv: true, groups: true, topic: true, hint: ['اجتماع أو عمل داخلي.', 'An internal meeting or task.'] },
  other: { dur: 60, child: 'opt', roles: null, inv: true, groups: true, guests: true, topic: true, hint: ['أي موعد لا يندرج تحت الأنواع الأخرى.', 'Anything the other types do not cover.'] },
};
const CAL_DUR = [30, 45, 60, 90, 120];
const calT = (x) => esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar));
const calHM = (t, add) => { const [h, m] = t.split(':').map(Number); const z = Math.min(h * 60 + m + add, 23 * 60 + 59); return `${String(Math.floor(z / 60)).padStart(2, '0')}:${String(z % 60).padStart(2, '0')}`; };
const calMin = (a, b) => { const [h1, m1] = a.split(':').map(Number); const [h2, m2] = b.split(':').map(Number); return h2 * 60 + m2 - (h1 * 60 + m1); };
const calNorm = (s) => String(s || '').toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
const calLive = () => (S.staff || []).filter((y) => y.status !== 'left');
async function calExtra() {
  if (!S.calPool) { const { data } = await sb.from('cal_pool').select('kind,staff_id'); S.calPool = data || []; }
  /* rooms in use and each person's usual room, from recent sessions */
  if (!S.calRooms) {
    const { data } = await sb.from('appointment').select('room,staff_ids,kind').not('room', 'is', null).gte('start_at', dAdd(new Date(), -30).toISOString()).order('start_at', { ascending: false }).limit(1000);
    const names = new Set(), by = {};
    (data || []).forEach((r) => { names.add(r.room); if (r.kind === 'session') (r.staff_ids || []).forEach((id) => { const m = (by[id] ||= {}); m[r.room] = (m[r.room] || 0) + 1; }); });
    S.calRooms = { names: [...names].sort(), usual: Object.fromEntries(Object.entries(by).map(([id, m]) => [id, Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]])) };
  }
}
/* Work e-mails come only for the people on one booking, and only to roles that can book (RPC booking_emails). */
async function calMails(ids) {
  S.calMail ||= {}; const need = (ids || []).filter((id) => !(id in S.calMail)); if (!need.length) return S.calMail;
  const m = await rpc('booking_emails', { p_ids: need }); need.forEach((id) => { S.calMail[id] = m[id] || null; }); return S.calMail;
}
function calPeople(kind) {
  const c = CAL_CFG[kind] || CAL_CFG.other; const live = calLive();
  const pool = (S.calPool || []).filter((p) => p.kind === kind).map((p) => p.staff_id);
  if (pool.length) return live.filter((y) => pool.includes(y.id) || (c.only && y.role_code === 'PD'));
  if (!c.roles) return live;
  return live.filter((y) => c.roles.includes(y.role_code) || (y.extra_roles || []).some((r) => c.roles.includes(r)));
}
/* A search field that lists a few matches only while it is in use. items(q) returns [{ id, label, sub }]. */
function calFind(box, placeholder, items, pick) {
  box.innerHTML = `<input type="text" class="bk-q" autocomplete="off" role="combobox" aria-expanded="false" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"><div class="bk-list" role="listbox" hidden></div>`;
  const q = box.querySelector('input'), list = box.querySelector('.bk-list'); let rows = [], at = 0;
  const draw = () => {
    const all = items(calNorm(q.value)); rows = all.slice(0, 7); at = Math.min(at, Math.max(rows.length - 1, 0)); list.hidden = false; q.setAttribute('aria-expanded', 'true');
    list.innerHTML = rows.map((r, i) => `<button type="button" role="option" tabindex="-1" data-i="${i}" class="${i === at ? 'at' : ''}"><b>${r.label}</b>${r.sub ? `<span>${r.sub}</span>` : ''}</button>`).join('')
      + (all.length > rows.length ? `<p>${L(`و${all.length - rows.length} غيرهم. اكتب جزءًا من الاسم.`, `${all.length - rows.length} more. Type part of the name.`)}</p>` : '') + (rows.length ? '' : `<p>${L('لا نتائج.', 'No matches.')}</p>`);
  };
  const shut = () => { list.hidden = true; q.setAttribute('aria-expanded', 'false'); };
  q.onfocus = () => { at = 0; draw(); }; q.oninput = () => { at = 0; draw(); }; q.onblur = shut;
  q.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); draw(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (!list.hidden && rows[at]) pick(rows[at].id); }
    else if (e.key === 'Escape') shut();
  };
  list.onmousedown = (e) => { e.preventDefault(); const b = e.target.closest('[data-i]'); if (b) pick(rows[+b.dataset.i].id); };
}
const calKey = (c) => `${c.client_id}|${c.track}`;
/* a: appointment to edit, or null for a new one. draft: what was typed so far, when coming back from the people list. */
async function calEdit(a, day, time, person, draft) {
  await calExtra(); if (a) await calGuests(a);
  const cases = S.calCases || []; const office = has('GM', 'PD', 'AD');
  const s = a ? new Date(a.start_at) : null, e = a ? new Date(a.end_at) : null;
  const now = new Date(); const d0 = s ? dIso(s) : day || dIso(now);
  /* a new booking for today starts at the next half hour, not at 09:00 that has passed */
  const next = () => { const m = Math.max(540, Math.min(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30, 960)); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`; };
  const from0 = s ? hm(s) : time || (d0 === dIso(now) ? next() : '09:00');
  const kind0 = a ? a.kind : 'session';
  const cs0 = a && a.client_id ? cases.find((c) => c.client_id === a.client_id && c.track === a.track) || cases.find((c) => c.client_id === a.client_id) : null;
  const st = draft || { kind: kind0, sel: new Set(a ? a.staff_ids || [] : person ? [person] : []), auto: new Set(), child: cs0 ? calKey(cs0) : '', who: a && a.client_id ? 'student' : 'visitor',
    visitor: a ? a.visitor_name || '' : '', phone: '', day: d0, from: from0, to: e ? hm(e) : calHM(from0, CAL_CFG[kind0].dur), durSet: !!a, room: a ? a.room || '' : '', roomSet: !!a, roomOther: false,
    title: a ? a.title || '' : '', note: a ? a.note || '' : '', guests: a ? (a.guests || []).join(', ') : '', invite: !a };
  if (a && !draft && office && a.visitor_name) { const { data } = await sb.from('crm_contact').select('phone').eq('source_ref', `appt:${a.id}`).maybeSingle(); st.phone = data?.phone || ''; }
  const cfg = () => CAL_CFG[st.kind] || CAL_CFG.other;
  const mode = () => { const c = cfg().child; return c === 'either' ? st.who : c; };          // 'student' | 'visitor' | 'opt' | 'no'
  const kid = () => (['student', 'opt'].includes(mode()) && st.child ? cases.find((c) => calKey(c) === st.child) : null);
  const person1 = (id) => (S.staff || []).find((y) => y.id === id);
  const future = !a || s > now; const legacy = a && !a.client_id && !a.visitor_name;             // imported without a child: do not block the edit
  const stOpts = Object.entries(CAL_ST).filter(([k]) => !future || ['booked', 'confirmed', 'cancelled'].includes(k) || k === a?.status);
  let busyDay = null, rows = [];

  modal(`<h2>${a ? L('تعديل الموعد', 'Edit appointment') : L('موعد جديد', 'New appointment')}</h2><form id="apf" class="form bk" novalidate>
    <div class="calkinds">${Object.entries(CAL_KINDS).filter(([k]) => calKindOk(k) || k === kind0).map(([k, t]) => `<button type="button" data-kind="${k}" style="--c:${t[2]}"><span class="dotc" style="background:${t[2]}"></span>${esc(T(t[0], t[1]))}</button>`).join('')}</div>
    <p class="muted bk-hint" id="bkHint"></p>
    <div class="field" id="bkTopic"><label class="lbl" for="bkTi">${L('الموضوع', 'Topic')} *</label><input type="text" id="bkTi"></div>
    <div class="field" id="bkChild"><div class="row" style="justify-content:space-between;margin-bottom:6px"><label class="lbl" style="margin:0" id="bkCl"></label>
      <nav class="seg bk-seg" id="bkWho">${[['visitor', 'طفل جديد', 'New child'], ['student', 'طالب في المركز', 'Registered student']].map(([k, x, y]) => `<a href="javascript:void 0" data-who="${k}">${L(x, y)}</a>`).join('')}</nav></div>
      <div id="bkStu"></div>
      <div class="grid g2" id="bkVis"><input type="text" id="bkVn" maxlength="120" autocomplete="off" aria-label="${esc(T('اسم الطفل', "Child's name"))}" placeholder="${esc(T('اكتب اسم الطفل الكامل', "Type the child's full name"))}">${office ? `<input type="tel" id="bkPh" maxlength="40" dir="auto" autocomplete="off" aria-label="${esc(T('هاتف ولي الأمر', "Parent's phone"))}" placeholder="${esc(T('هاتف ولي الأمر (اختياري)', "Parent's phone (optional)"))}">` : ''}</div></div>
    <div class="bk-when"><div class="field"><label class="lbl" for="bkD">${L('اليوم', 'Day')}</label><input type="date" id="bkD"></div>
      <div class="field"><label class="lbl" for="bkF">${L('من', 'From')}</label><input type="time" id="bkF" step="900"></div><div class="field"><label class="lbl" for="bkT">${L('إلى', 'To')}</label><input type="time" id="bkT" step="900"></div></div>
    <div class="durs bk-durs">${CAL_DUR.map((m) => `<button type="button" data-dur="${m}">${esc(m < 60 ? T(`${m} دقيقة`, `${m} min`) : m === 60 ? T('ساعة', '1 hour') : m === 90 ? T('ساعة ونصف', '1.5 hours') : T('ساعتان', '2 hours'))}</button>`).join('')}</div>
    <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl">${L('مع من', 'With whom')} *</label>${has('GM', 'PD') ? `<a href="javascript:void 0" id="pPool" style="font-size:13px">${L('من يظهر هنا', 'Who appears here')}</a>` : ''}</div>
      <div class="bk-chips" id="bkSel"></div><div class="bk-sug" id="bkSug"></div><div class="bk-find" id="bkAdd"></div><select id="bkDept" class="bk-dept"></select></div>
    <div class="field"><label class="lbl" for="bkR">${L('الغرفة', 'Room')}</label><select id="bkR"></select><input type="text" id="bkRo" style="margin-top:6px" placeholder="${esc(T('اسم الغرفة أو المكان', 'Room or place'))}"></div>
    ${a ? `<div class="grid g2"><div class="field"><label class="lbl" for="bkS">${L('الحالة', 'Status')}</label><select id="bkS">${stOpts.map(([k, t]) => `<option value="${k}" ${a.status === k ? 'selected' : ''}>${esc(T(t[0], t[1]))}</option>`).join('')}</select></div>
      <div class="field" id="cr"><label class="lbl" for="bkC">${L('سبب الإلغاء', 'Cancellation reason')} *</label><select id="bkC"><option value="">—</option>${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}" ${a.cancel_reason === en ? 'selected' : ''}>${esc(T(ar, en))}</option>`).join('')}</select></div></div>` : ''}
    <div class="invbox" id="fInv"><label class="chk"><input type="checkbox" id="bkI"> <b>${L('أرسل دعوة بالبريد للمذكورين', 'Email an invitation to everyone listed')}</b></label>
      <div id="gWrap" style="margin-top:8px"><input type="text" id="bkG" dir="ltr" aria-label="${esc(T('بريد ولي الأمر أو ضيف', "Parent's or guest's email"))}" placeholder="${esc(T('بريد ولي الأمر أو ضيف (اختياري)', "Parent's or guest's email (optional)"))}"></div>
      ${a?.invite_at ? `<div class="sub">${L('أُرسلت دعوة سابقًا في', 'An invitation was sent on')} ${esc(new Date(a.invite_at).toLocaleString(LOC()))}</div>` : ''}</div>
    <details class="bk-more" ${st.note || (st.title && !cfg().topic) ? 'open' : ''}><summary>${L('عنوان أو ملاحظة', 'Title or note')}</summary>
      <div class="field" id="bkTw"><input type="text" id="bkTi2" aria-label="${esc(T('عنوان', 'Title'))}" placeholder="${esc(T('عنوان قصير، دون اسم الطفل', "Short title, without the child's name"))}"></div><div class="field"><input type="text" id="bkN" aria-label="${esc(T('ملاحظة', 'Note'))}" placeholder="${esc(T('ملاحظة، دون اسم الطفل', "Note, without the child's name"))}"></div></details>
    <div class="bk-msgs" id="bkMsg" aria-live="polite"></div>
    <div class="row" style="margin-top:12px"><button class="btn primary" id="bkGo">${a ? LI('حفظ التغيير', 'Save changes') : LI('احجز الموعد', 'Book')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  const F = $('#apf');
  const at = (t) => new Date(`${st.day}T${t}`);
  const overlap = () => { const f = at(st.from), t = at(st.to); if (!(t > f)) return []; return rows.filter((r) => r.id !== a?.id && !(a?.source_ref && r.source_ref === a.source_ref) && !['cancelled', 'no_show'].includes(r.status) && new Date(r.start_at) < t && new Date(r.end_at) > f); };
  const span = (r) => `<bdi>${hm(new Date(r.start_at))}–${hm(new Date(r.end_at))}</bdi>`;
  const busyOf = (id) => overlap().find((r) => (r.staff_ids || []).includes(id));
  const roomBusy = (n) => overlap().find((r) => r.room === n);
  const team = () => { const k = kid(); return k ? [...(k.therapists || []).map((x) => x.id), k.supervisor?.id].filter(Boolean) : []; };
  const add = (id, auto) => { if (!st.sel.has(id) && person1(id)) { st.sel.add(id); if (auto) st.auto.add(id); } };
  /* people added for the user follow the child and the type; people they added themselves stay */
  const autos = () => {
    st.auto.forEach((id) => st.sel.delete(id)); st.auto.clear(); const c = cfg(), k = kid();
    if (c.only) { const ok = calPeople(st.kind); [...st.sel].forEach((id) => { if (!ok.some((y) => y.id === id)) st.sel.delete(id); }); if (ok.length === 1) add(ok[0].id, true); }
    if (k && c.sup && k.supervisor?.id) add(k.supervisor.id, true);
    if (k && st.kind === 'session' && !st.sel.size && (k.therapists || []).length === 1) add(k.therapists[0].id, true);
  };
  const autoRoom = () => { if (st.roomSet) return; st.room = st.kind === 'session' ? [...st.sel].map((id) => S.calRooms.usual[id]).find((r) => r && !roomBusy(r)) || '' : ''; };
  const problems = () => {
    const c = cfg(), k = kid(), m = mode(), bad = [], warn = []; const f = at(st.from), t = at(st.to); const cancelled = a && $('#bkS').value === 'cancelled';
    if (c.topic && !a && !st.title.trim()) bad.push(L('اكتب موضوع الموعد.', 'Write the topic.'));
    if (!legacy && m === 'visitor' && st.visitor.trim().length < 3) bad.push(L('اكتب اسم الطفل.', "Type the child's name."));
    if (!legacy && m === 'student' && !k && !(a?.client_id && !cs0)) bad.push(L('اختر الطالب.', 'Choose the student.'));
    if (!st.day || !st.from || !st.to || isNaN(f) || isNaN(t)) bad.push(L('حدد اليوم والوقت.', 'Set the day and time.')); else if (t <= f) bad.push(L('وقت النهاية قبل البداية.', 'The end is before the start.'));
    if (!st.sel.size) bad.push(L('أضف شخصًا واحدًا على الأقل.', 'Add at least one person.'));
    if (cancelled) { if (!$('#bkC').value) bad.push(L('اختر سبب الإلغاء.', 'Choose a cancellation reason.')); return { bad, warn }; }
    if (['no_show', 'done'].includes(a?.status) && $('#bkS').value === a.status) return { bad, warn };
    [...st.sel].forEach((id) => { const b = busyOf(id); if (b) bad.push(`${calT(person1(id))}: ${L('لديه موعد آخر', 'has another appointment')} ${span(b)}`); });
    if (st.room) { const b = roomBusy(st.room); if (b) bad.push(`${L('الغرفة محجوزة', 'The room is booked')} ${span(b)}`); }
    if (t > f) {
      const wd = f.getDay(), mins = (x) => x.getHours() * 60 + x.getMinutes(), end = wd === 6 ? 840 : 1020;
      if (wd === 5) warn.push(L('الجمعة عطلة المركز.', 'The centre is closed on Friday.'));
      else if (mins(f) < 540 || mins(t) > end) warn.push(L(`خارج دوام المركز (9:00–${end / 60}:00).`, `Outside working hours (9:00–${end / 60}:00).`));
      if (!a && f < now) warn.push(L('هذا الوقت مضى.', 'This time has passed.'));
    }
    if (k) { const b = overlap().find((r) => r.client_id === k.client_id); if (b) warn.push(`${L('للطالب موعد آخر', 'The student has another appointment')} ${span(b)}`); }
    if (k && st.kind === 'session' && !has('GM', 'PD') && k.supervisor?.id !== S.ctx.staff.id) {
      const out = [...st.sel].filter((id) => !team().includes(id) && !(a?.staff_ids || []).includes(id));
      if (out.length) warn.push(`${out.map((id) => calT(person1(id))).join('، ')}: ${L('خارج فريق الطالب، فينتظر الموعد موافقة مديرة البرامج.', "not in the student's team, so the booking waits for the Program Director.")}`);
      else if (a && !has('OP') && (at(st.from) - s || at(st.to) - e || String([...st.sel].sort()) !== String([...(a.staff_ids || [])].sort()))) warn.push(L('تغيير الوقت أو المعالج ينتظر موافقة مشرف الطالب.', "A change of time or therapist waits for the student's supervisor."));
    }
    if (m === 'visitor' && st.visitor.trim()) { const n = calNorm(st.visitor); if (cases.some((x) => [x.name_ar, x.name_en].some((y) => y && calNorm(y) === n))) warn.push(L('هذا الاسم لطالب مسجل في المركز. لقاء أسرته يُحجز من «لقاء أسرة».', 'This is a registered student. Book the family under "Family meeting".')); }
    const names = [m === 'visitor' ? st.visitor : '', k?.name_ar, k?.name_en].map(calNorm).filter((x) => x.length > 2); const text = calNorm(`${st.title} ${st.note}`);
    if (names.some((x) => text.includes(x) || (x.split(' ').length > 1 && text.includes(x.split(' ').slice(0, 2).join(' '))))) bad.push(L('احذف اسم الطفل من العنوان أو الملاحظة، لأنهما يظهران في الدعوة.', "Remove the child's name from the title or note: they appear in the invitation."));
    return { bad, warn };
  };
  let tried = false;
  const msgs = () => {
    const p = problems(); /* missing fields are listed only after a first try; clashes show at once */
    const live = tried ? p.bad : p.bad.filter((x) => x.includes('<bdi>') || x === L('وقت النهاية قبل البداية.', 'The end is before the start.'));
    $('#bkMsg').innerHTML = live.map((x) => `<p class="bad">${x}</p>`).join('') + p.warn.map((x) => `<p class="warn">${x}</p>`).join('');
    return p;
  };
  const rooms = () => {
    const known = S.calRooms.names.includes(st.room); if (st.room && !known) st.roomOther = true;
    $('#bkR').innerHTML = `<option value="">${L('دون غرفة', 'No room')}</option>${S.calRooms.names.map((n) => `<option value="${esc(n)}" ${!st.roomOther && st.room === n ? 'selected' : ''}>${esc(n)}${roomBusy(n) ? ' — ' + T('محجوزة', 'booked') : ''}</option>`).join('')}<option value="__" ${st.roomOther ? 'selected' : ''}>${L('مكان آخر…', 'Another place…')}</option>`;
    $('#bkRo').hidden = !st.roomOther; if (st.roomOther && $('#bkRo').value !== st.room) $('#bkRo').value = st.room;
  };
  const people = () => {
    const c = cfg(), pool = calPeople(st.kind); const chip = (id, on) => { const y = person1(id); if (!y) return ''; const b = busyOf(id); return `<button type="button" class="${on ? 'on' : ''} ${b ? 'busy' : ''}" data-${on ? 'del' : 'add'}="${id}" ${on ? `aria-label="${esc(T('إزالة', 'Remove'))} ${calT(y)}"` : ''}>${on ? '' : '＋ '}${calT(y)}${b ? ` <span>${L('مشغول', 'busy')} ${span(b)}</span>` : ''}${on ? ' <i>×</i>' : ''}</button>`; };
    $('#bkSel').innerHTML = [...st.sel].map((id) => chip(id, true)).join('');
    const sug = (kid() ? team() : c.only || pool.length <= 4 ? pool.map((y) => y.id) : []).filter((id, i, z) => !st.sel.has(id) && z.indexOf(id) === i).slice(0, 5);
    $('#bkSug').innerHTML = sug.length ? `${kid() ? `<span class="muted">${L('فريق الطالب', "Student's team")}</span>` : ''}${sug.map((id) => chip(id)).join('')}` : '';
    F.querySelectorAll('[data-add]').forEach((b) => b.onclick = () => { add(b.dataset.add); autoRoom(); paint(); });
    F.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { st.sel.delete(b.dataset.del); st.auto.delete(b.dataset.del); autoRoom(); paint(); });
    $('#bkAdd').hidden = !!c.only; $('#bkDept').hidden = !c.groups;
  };
  const child = () => {
    const c = cfg(), m = mode(), k = kid(); $('#bkChild').hidden = m === 'no'; $('#bkWho').hidden = c.child !== 'either';
    F.querySelectorAll('[data-who]').forEach((x) => x.classList.toggle('on', x.dataset.who === st.who));
    $('#bkCl').textContent = m === 'visitor' ? T('اسم الطفل *', "Child's name *") : m === 'opt' ? T('الطالب (إن وُجد)', 'Student (if any)') : T('الطالب *', 'Student *');
    $('#bkVis').hidden = m !== 'visitor'; $('#bkStu').hidden = !['student', 'opt'].includes(m); if ($('#bkStu').hidden) return;
    if (k) {
      $('#bkStu').innerHTML = `<div class="bk-chips"><button type="button" class="on" id="bkKx"><bdi>${esc(cname(k, true))}</bdi>${k.track === 'inclusion' ? ' · ' + L('دمج', 'Inclusion') : ''} <i>×</i></button></div>`;
      $('#bkKx').onclick = () => { st.child = ''; autos(); autoRoom(); paint(); F.querySelector('#bkStu input')?.focus(); };
    } else if (!$('#bkStu .bk-q')) {
      const box = $('#bkStu'); box.innerHTML = '<div class="bk-find"></div>';
      calFind(box.firstChild, T('اكتب اسم الطالب أو رقمه', "Type the student's name or number"), (q) => cases.filter((x) => calNorm(`${x.name_ar || ''} ${x.name_en || ''} ${x.client_no}`).includes(q))
        .map((x) => ({ id: calKey(x), label: `<bdi>${esc(T(x.name_ar || '', x.name_en || x.name_ar || '') || x.client_no)}</bdi>`, sub: `<bdi>${esc(x.client_no)}</bdi>${x.track === 'inclusion' ? ' · ' + L('دمج', 'Inclusion') : ''}` })),
      (id) => { st.child = id; autos(); autoRoom(); paint(); });
    }
  };
  const paint = () => {
    const c = cfg(); F.querySelectorAll('.calkinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === st.kind));
    $('#bkHint').textContent = T(...c.hint); $('#bkTopic').hidden = !c.topic; $('#bkTw').hidden = !!c.topic; F.querySelector('.bk-more summary').textContent = c.topic ? T('ملاحظة', 'Note') : T('عنوان أو ملاحظة', 'Title or note');
    [['#bkD', st.day], ['#bkF', st.from], ['#bkT', st.to], ['#bkTi', st.title], ['#bkTi2', st.title], ['#bkVn', st.visitor], ['#bkPh', st.phone], ['#bkG', st.guests], ['#bkN', st.note]].forEach(([q, x]) => { const el = $(q); if (el && el.value !== x) el.value = x; });
    F.querySelectorAll('[data-dur]').forEach((b) => b.classList.toggle('on', st.from && st.to && calMin(st.from, st.to) === +b.dataset.dur));
    $('#fInv').hidden = !c.inv; $('#bkI').checked = st.invite; $('#gWrap').hidden = !c.guests || !st.invite; if (a) $('#cr').hidden = $('#bkS').value !== 'cancelled';
    child(); people(); rooms(); msgs();
  };
  const load = async () => {
    if (!st.day || busyDay === st.day) return; const want = st.day; busyDay = want; rows = [];
    const f = new Date(want + 'T00:00'); const got = await calFetch(f, dAdd(f, 1)).catch(() => []);
    if (st.day !== want || !F.isConnected) return; rows = got; autoRoom(); paint();
  };
  const bind = (q, k, f) => { const el = $(q); if (el) el.oninput = () => { st[k] = el.value; if (f) f(); else msgs(); }; };
  F.querySelectorAll('.calkinds button').forEach((b) => b.onclick = () => { st.kind = b.dataset.kind; tried = false; if (!st.durSet) st.to = calHM(st.from, cfg().dur); autos(); autoRoom(); paint(); });
  F.querySelectorAll('[data-who]').forEach((b) => b.onclick = () => { st.who = b.dataset.who; autos(); autoRoom(); paint(); });
  F.querySelectorAll('[data-dur]').forEach((b) => b.onclick = () => { if (!st.from) return; st.durSet = true; st.to = calHM(st.from, +b.dataset.dur); autoRoom(); paint(); });
  $('#bkD').onchange = (ev) => { st.day = ev.target.value; load(); paint(); };
  /* moving the start keeps the length */
  $('#bkF').onchange = (ev) => { const len = st.from && st.to ? calMin(st.from, st.to) : 0; st.from = ev.target.value; if (st.from) st.to = calHM(st.from, len > 0 ? len : cfg().dur); autoRoom(); paint(); };
  $('#bkT').onchange = (ev) => { st.to = ev.target.value; st.durSet = true; autoRoom(); paint(); };
  bind('#bkVn', 'visitor'); bind('#bkPh', 'phone'); bind('#bkTi', 'title'); bind('#bkTi2', 'title'); bind('#bkN', 'note'); bind('#bkG', 'guests');
  bind('#bkRo', 'room', () => { st.roomSet = true; msgs(); });
  $('#bkR').onchange = (ev) => { st.roomSet = true; st.roomOther = ev.target.value === '__'; st.room = st.roomOther ? '' : ev.target.value; paint(); if (st.roomOther) $('#bkRo').focus(); };
  $('#bkI').onchange = (ev) => { st.invite = ev.target.checked; paint(); };
  if (a) { $('#bkS').onchange = paint; $('#bkC').onchange = () => msgs(); }
  const depts = [...new Set(calLive().map((y) => y.dept_code).filter(Boolean))];
  $('#bkDept').innerHTML = `<option value="">${L('أضف قسمًا كاملًا…', 'Add a whole department…')}</option>${depts.map((d) => `<option value="${esc(d)}">${deptName(d)}</option>`).join('')}`;
  $('#bkDept').onchange = (ev) => { calLive().filter((y) => y.dept_code === ev.target.value).forEach((y) => add(y.id)); ev.target.value = ''; paint(); };
  calFind($('#bkAdd'), T('أضف شخصًا: اكتب اسمه', 'Add a person: type a name'), (q) => { const pool = calPeople(st.kind); const ok = (y) => !st.sel.has(y.id) && calNorm(`${y.full_name_ar} ${y.full_name_en || ''}`).includes(q);
    return [...pool.filter(ok), ...(q ? calLive().filter((y) => !pool.includes(y) && ok(y)) : [])].map((y) => { const b = busyOf(y.id); return { id: y.id, label: calT(y), sub: b ? `<em>${L('مشغول', 'busy')} ${span(b)}</em>` : roleName(y.role_code) }; }); },
  (id) => { add(id); const q = $('#bkAdd input'); q.value = ''; q.blur(); autoRoom(); paint(); });
  if ($('#pPool')) $('#pPool').onclick = () => calPoolEdit(st.kind, () => calEdit(a, day, time, person, st));
  if (!a && !draft) autos();
  paint(); load();

  F.onsubmit = async (ev) => {
    ev.preventDefault(); tried = true; const c = cfg(), k = kid(), m = mode(); const p = msgs();
    if (p.bad.length) { $('#bkMsg').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    const guests = c.guests ? st.guests.split(/[\s,;،]+/).map((g) => g.trim()).filter(Boolean) : [];
    const wrong = guests.filter((g) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g)); if (wrong.length) return toast(L('بريد غير صحيح', 'Invalid email') + ': ' + esc(wrong.join(', ')), true);
    const status = a ? $('#bkS').value : 'booked';
    const row = { kind: st.kind, title: st.title.trim() || null, room: st.room.trim() || null, staff_ids: [...st.sel], status, cancel_reason: status === 'cancelled' ? $('#bkC').value || null : null, note: st.note.trim() || null,
      guests: guests.length ? guests : null, start_at: at(st.from).toISOString(), end_at: at(st.to).toISOString(), visitor_name: m === 'visitor' ? st.visitor.trim().replace(/\s+/g, ' ') || null : null };
    /* keep the child of an appointment whose child is not in this person's list */
    if (!(a?.client_id && !cs0 && !k && m !== 'visitor' && m !== 'no')) Object.assign(row, { client_id: k ? k.client_id : null, track: k ? k.track : null, supervisor_id: k ? k.supervisor?.id || null : null });
    const go = $('#bkGo'); go.disabled = true;
    const { data: saved, error } = await (a ? sb.from('appointment').update(row).eq('id', a.id) : sb.from('appointment').insert(row)).select(APPT_COLS).single();
    if (error) {
      go.disabled = false; busyDay = null; load(); const x = String(error.message || '');
      return toast(x.includes('STAFF_DOUBLE_BOOKED') ? L('أحد الأشخاص لديه موعد آخر في هذا الوقت.', 'Someone already has another appointment at this time.')
        : x.includes('ROOM_DOUBLE_BOOKED') ? L('الغرفة محجوزة في هذا الوقت.', 'The room is booked at this time.')
        : x.includes('CANCEL_REASON_REQUIRED') ? L('اختر سبب الإلغاء.', 'Choose a cancellation reason.')
        : /row-level security|permission/i.test(x) ? L('يحجز المشرف لأطفاله فقط، وللاجتماعات التي هو فيها. لغير ذلك اطلب من مديرة البرامج أو القبول.', 'A supervisor books only for the children they supervise and meetings they attend. For anything else, ask the Program Director or Admissions.') : errMsg(error), true);
    }
    if (office && row.visitor_name && ['consultation', 'assessment'].includes(st.kind) && (a || st.phone.trim())) {
      const r = await sb.from('crm_contact').update({ phone: st.phone.trim() || null }).eq('source_ref', `appt:${saved.id}`);
      if (r.error) toast(L('حُفظ الموعد، لكن لم يُحفظ الهاتف.', 'The appointment was saved, but the phone was not.'), true);
    }
    S.calRooms = null;
    toast(saved.change_status === 'pending' ? (saved.change_needs === 'supervisor' ? L('حُفظ، وهو بانتظار موافقة مشرف الطالب.', "Saved. It waits for the student's supervisor.") : L('حُفظ، وهو بانتظار موافقة مديرة البرامج.', 'Saved. It waits for the Program Director.')) : a ? L('حُفظ التغيير.', 'Changes saved.') : L('حُجز الموعد.', 'Booked.'));
    if (c.inv && st.invite && status !== 'cancelled') return calInvite({ ...(a || {}), ...saved, guests: row.guests });
    closeModal(); route();
  };
}
async function calInvite(ap) {
  await calMails(ap.staff_ids).catch(() => { S.calMail ||= {}; });
  const k = CAL_KINDS[ap.kind] || CAL_KINDS.other; const s = new Date(ap.start_at), e = new Date(ap.end_at);
  const ppl = (ap.staff_ids || []).map((id) => (S.staff || []).find((y) => y.id === id)).filter(Boolean);
  const to = [...new Set([...ppl.map((y) => S.calMail[y.id]).filter(Boolean), ...(ap.guests || [])])];
  const no = ppl.filter((y) => !S.calMail[y.id]);
  const title = ap.title || `${T(k[0], k[1])} · SCADD`;
  modal(`<h2>${L('تأكيد دعوة الاجتماع', 'Confirm the meeting invitation')}</h2>
    <div class="kvr"><span>${L('الموضوع', 'Subject')}</span><b>${esc(title)}</b></div>
    <div class="kvr"><span>${L('الوقت', 'Time')}</span><b>${esc(s.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }))} · ${hm(s)}–${hm(e)}</b></div>
    ${ap.room ? `<div class="kvr"><span>${L('المكان', 'Where')}</span><b>${esc(ap.room)}</b></div>` : ''}
    <div class="kvr"><span>${L('إلى', 'To')} (${to.length})</span><b dir="ltr" style="font-weight:500;font-size:13px">${esc(to.join(', ')) || '—'}</b></div>
    ${no.length ? `<p class="muted">${L('لا بريد لهم، أبلغهم مباشرة', 'No email, tell them directly')}: ${no.map(calT).join('، ')}</p>` : ''}
    <p class="muted">${L('لا يُكتب اسم الطفل في الدعوة. عند التأكيد يفتح تقويم Google ببريدك في SCADD وكل الضيوف جاهزون؛ اضغط «حفظ» هناك فتصل الدعوة للجميع.', 'The child\'s name is not put in the invitation. Confirming opens Google Calendar in your SCADD mailbox with every guest filled in; press Save there and everyone gets the invitation.')}</p>
    <div class="row" style="margin-top:12px">${to.length ? `<button class="btn primary" id="invGo">${LI('أكّد وأرسل الدعوة', 'Confirm and send')}</button>` : ''}<button class="btn" id="invNo">${LI('لاحقًا', 'Later')}</button></div>`);
  $('#invNo').onclick = () => { closeModal(); route(); };
  if ($('#invGo')) $('#invGo').onclick = async () => {
    const z = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const u = new URL('https://calendar.google.com/calendar/render');
    u.searchParams.set('action', 'TEMPLATE'); u.searchParams.set('text', title); u.searchParams.set('dates', `${z(s)}/${z(e)}`);
    u.searchParams.set('details', `${T(k[0], k[1])}${ap.note ? '\n' + ap.note : ''}\n\nSCADD Workspace`); if (ap.room) u.searchParams.set('location', `SCADD · ${ap.room}`);
    u.searchParams.set('add', to.join(',')); u.searchParams.set('ctz', 'Asia/Amman');
    window.open(u.toString(), '_blank', 'noopener');
    if (ap.id) await sb.from('appointment').update({ invite_at: new Date().toISOString(), invite_by: S.ctx.staff.id }).eq('id', ap.id);
    closeModal(); toast(L('فُتح تقويم Google. اضغط «حفظ» هناك لإرسال الدعوة.', 'Google Calendar opened. Press Save there to send the invitation.')); route();
  };
}
async function calPoolEdit(kind, back) {
  const live = (S.staff || []).filter((y) => y.status !== 'left');
  const cur = new Set(calPeople(kind).map((y) => y.id));
  const k = CAL_KINDS[kind] || CAL_KINDS.other;
  modal(`<h2>${L('من يظهر عند حجز', 'Who appears when booking')}: ${esc(T(k[0], k[1]))}</h2>
    <p class="muted">${kind === 'consultation' ? L('في الاستشارات تظهر مديرة البرامج دائمًا، ومن تضيفه هنا فقط.', 'For consultations the Program Director always appears, plus only the people added here.') : L('هؤلاء يظهرون أولًا؛ ويمكن لمن يحجز إضافة أي موظف بكتابة اسمه.', 'These people come first; the booker can still add anyone by typing a name.')}</p>
    <input type="search" id="plQ" placeholder="${esc(T('بحث', 'Search'))}" style="margin-bottom:8px"><div class="choice" id="plL" style="max-height:320px;overflow:auto">${live.map((y) => `<label class="${cur.has(y.id) ? 'on' : ''}" data-n="${esc((y.full_name_ar + ' ' + (y.full_name_en || '')).toLowerCase())}"><input type="checkbox" value="${y.id}" ${cur.has(y.id) ? 'checked' : ''}> ${calT(y)}</label>`).join('')}</div>
    <div class="row" style="margin-top:12px"><button class="btn primary" id="plS">${LI('حفظ القائمة', 'Save list')}</button><button class="btn" id="plB">${LI('رجوع', 'Back')}</button></div>`);
  wireChoices($('#plL'));
  $('#plQ').oninput = (ev) => { const q = ev.target.value.toLowerCase(); $('#plL').querySelectorAll('label').forEach((l) => { l.hidden = q && !l.dataset.n.includes(q); }); };
  $('#plB').onclick = back;
  $('#plS').onclick = async () => {
    const ids = [...$('#plL').querySelectorAll('input:checked')].map((i) => i.value);
    const { error: e1 } = await sb.from('cal_pool').delete().eq('kind', kind); if (e1) return toast(errMsg(e1), true);
    if (ids.length) { const { error: e2 } = await sb.from('cal_pool').insert(ids.map((id) => ({ kind, staff_id: id, added_by: S.ctx.staff.id }))); if (e2) return toast(errMsg(e2), true); }
    S.calPool = null; await calExtra(); toast(L('حُفظت القائمة.', 'List saved.')); back();
  };
}
