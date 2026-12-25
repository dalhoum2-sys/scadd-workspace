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
const APPT_COLS = 'id,kind,title,client_id,track,staff_ids,supervisor_id,room,start_at,end_at,status,cancel_reason,note,created_by,change_status,change_needs,change_from,change_by,change_note,invite_at,invite_by,source_ref';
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
const calKids = (a, cmap) => a.members ? L(`${a.members.length} أطفال`, `${a.members.length} children`) : (a.client_id ? cmap[a.client_id] || '' : '');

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
    <b>${hm(s)} ${esc(a.title || T(k[0], k[1]))}</b>${a.client_id ? ` <bdi>${esc(calKids(a, cmap))}</bdi>` : ''}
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
        ${its.slice(0, 3).map((a) => { const kk = CAL_KINDS[a.kind] || CAL_KINDS.other; return `<a href="javascript:void 0" class="pill ${a.status}" data-ap="${a.id}" style="--c:${kk[2]}">${hm(new Date(a.start_at))} ${esc(a.title || T(kk[0], kk[1]))}${a.client_id ? ' ' + esc(calKids(a, cmap)) : ''}</a>`; }).join('')}
        ${its.length > 3 ? `<span class="more">${L(`و${its.length - 3} أخرى`, `+${its.length - 3} more`)}</span>` : ''}</div>`; }).join('')}</div>`;
}

async function calShow(a, cmap) {
  if (!a) return; if (!a.members) await calGuests(a); const k = CAL_KINDS[a.kind] || CAL_KINDS.other; const s = new Date(a.start_at), e = new Date(a.end_at);
  const names = (ids) => (ids || []).map((id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : ''; }).join('، ');
  modal(`<h2 style="display:flex;gap:8px;align-items:center"><span class="dotc" style="background:${k[2]}"></span>${esc(a.title || T(k[0], k[1]))}</h2>
    <div class="kvr"><span>${L('الوقت', 'Time')}</span><b>${esc(s.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }))} · ${hm(s)}–${hm(e)}</b></div>
    ${a.members ? `<div class="kvr"><span>${L('جلسة جماعية', 'Group session')}</span><b>${a.members.map((m) => `<a href="javascript:void 0" data-mem="${m.id}" class="${m.status}"><bdi>${esc(cmap[m.client_id] || '—')}</bdi></a> <span class="muted">${L(...CAL_ST[m.status])}</span>`).join('<br>')}</b></div>`
      : a.client_id ? `<div class="kvr"><span>${L('الطفل', 'Child')}</span><b><bdi>${esc(cmap[a.client_id] || '')}</bdi></b></div>` : ''}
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
  if ($('#apInv')) $('#apInv').onclick = async () => { await calExtra(); calInvite(a); };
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

/* v0.19 booking window. Each type has its own people, length and fields, so a booking takes a few taps.
   Who appears per type: the list the Program Director keeps (table cal_pool) if any, otherwise the roles below.
   Consultation shows only the Program Director's list (her plus whoever she adds); there is no "everyone" for it.
   Invitation: after saving, the booker confirms and Google Calendar opens with every guest filled in; pressing
   Save there sends the invitation emails from the booker's own SCADD mailbox. Child names never go in the email. */
const CAL_CFG = {
  session: { dur: 60, child: 'req', roles: ['BT', 'TE', 'SH', 'ST', 'SL', 'OT', 'BA', 'QS', 'IS'], inv: false },
  consultation: { dur: 60, child: 'opt', roles: ['PD'], only: true, inv: true, guests: true },
  assessment: { dur: 120, child: 'opt', roles: ['PD', 'BA', 'QS', 'ST', 'SL', 'OT'], inv: true, guests: true },
  parent_meeting: { dur: 45, child: 'req', roles: ['PD', 'BA', 'QS', 'IS', 'IH', 'ST', 'SL', 'OT', 'TE'], inv: true, guests: true, sup: true },
  supervision: { dur: 60, child: 'opt', roles: ['PD', 'BA', 'QS', 'IS', 'IH', 'BT', 'TE', 'SH', 'ST', 'SL', 'OT'], inv: true },
  training: { dur: 120, child: 'no', roles: null, inv: true, groups: true },
  internal: { dur: 60, child: 'no', roles: null, inv: true, groups: true },
  other: { dur: 60, child: 'opt', roles: null, inv: true, groups: true, guests: true },
};
const CAL_DUR = [30, 45, 60, 90, 120];
const calT = (x) => esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar));
const calHM = (t, add) => { const [h, m] = t.split(':').map(Number); const z = h * 60 + m + add; return `${String(Math.floor(z / 60) % 24).padStart(2, '0')}:${String(z % 60).padStart(2, '0')}`; };
const calMin = (a, b) => { const [h1, m1] = a.split(':').map(Number); const [h2, m2] = b.split(':').map(Number); return h2 * 60 + m2 - (h1 * 60 + m1); };
async function calExtra() {
  if (!S.calPool) { const { data } = await sb.from('cal_pool').select('kind,staff_id'); S.calPool = data || []; }
  if (!S.calMail) { const { data } = await sb.from('staff').select('id,email').neq('status', 'left'); S.calMail = Object.fromEntries((data || []).map((r) => [r.id, r.email])); }
}
function calPeople(kind, all) {
  const c = CAL_CFG[kind] || CAL_CFG.other; const live = (S.staff || []).filter((y) => y.status !== 'left');
  if (all && !c.only) return live;
  const pool = (S.calPool || []).filter((p) => p.kind === kind).map((p) => p.staff_id);
  if (pool.length) return live.filter((y) => pool.includes(y.id) || (c.only && y.role_code === 'PD'));
  if (!c.roles) return live;
  return live.filter((y) => c.roles.includes(y.role_code) || (y.extra_roles || []).some((r) => c.roles.includes(r)));
}
async function calEdit(a, day, time, person) {
  await calExtra(); if (a) await calGuests(a);
  const x = a || { kind: 'session', status: 'booked', staff_ids: person ? [person] : [] };
  const s = a ? new Date(a.start_at) : null, e = a ? new Date(a.end_at) : null;
  const st0 = s ? hm(s) : (time || '09:00');
  const st = { kind: x.kind, all: false, sel: new Set(x.staff_ids || []), q: '' };
  const en0 = e ? hm(e) : calHM(st0, (CAL_CFG[x.kind] || CAL_CFG.other).dur);
  const depts = [...new Set((S.staff || []).filter((y) => y.status !== 'left').map((y) => y.dept_code).filter(Boolean))];
  modal(`<h2>${a ? L('تعديل الموعد', 'Edit appointment') : L('موعد جديد', 'New appointment')}</h2><form id="apf" class="form">
    <div class="calkinds">${Object.entries(CAL_KINDS).filter(([k]) => calKindOk(k) || k === x.kind).map(([k, t]) => `<button type="button" data-kind="${k}" class="${x.kind === k ? 'on' : ''}" style="--c:${t[2]}"><span class="dotc" style="background:${t[2]}"></span>${esc(T(t[0], t[1]))}</button>`).join('')}</div>
    <div class="grid g2">
    <div class="field"><label class="lbl">${L('اليوم', 'Day')} *</label><input type="date" name="day" required value="${s ? dIso(s) : day || today()}"></div>
    <div class="field"><div class="row" style="gap:8px"><div style="flex:1"><label class="lbl">${L('من', 'From')} *</label><input type="time" name="from" required value="${st0}" step="900"></div><div style="flex:1"><label class="lbl">${L('إلى', 'To')} *</label><input type="time" name="to" required value="${en0}" step="900"></div></div>
      <div class="durs">${CAL_DUR.map((m) => `<button type="button" data-dur="${m}">${m < 60 ? m + T(' د', ' min') : (m / 60) + T(' س', ' h')}</button>`).join('')}</div></div>
    <div class="field" id="fChild"><label class="lbl">${L('الطفل', 'Child')}<span id="chReq"></span></label><select name="client_id"><option value="">—</option>${(S.calCases || []).map((c) => `<option value="${c.client_id}" data-track="${c.track}" data-sup="${c.supervisor?.id || ''}" ${x.client_id === c.client_id && (x.track || c.track) === c.track ? 'selected' : ''}>${esc(cname(c, true))}${c.track === 'inclusion' ? ' · ' + T('دمج', 'Inclusion') : ''}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('الغرفة', 'Room')}</label><input type="text" name="room" value="${esc(x.room || '')}" placeholder="${esc(T('مثل: ABA 3', 'e.g. ABA 3'))}"></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl">${L('العنوان (دون اسم الطفل)', 'Title (no child name)')}</label><input type="text" name="title" value="${esc(x.title || '')}"></div>
    <div class="field" style="grid-column:1/-1"><div class="row" style="justify-content:space-between;align-items:center"><label class="lbl" style="margin:0">${L('مع من', 'With whom')} <span class="muted" id="pCount"></span></label><span class="row" style="gap:6px"><input type="search" id="pQ" placeholder="${esc(T('بحث', 'Search'))}" style="width:140px;padding:5px 10px"><a href="javascript:void 0" id="pAll"></a>${has('GM', 'PD') ? `<a href="javascript:void 0" id="pPool">${LI('تعديل القائمة', 'Edit list')}</a>` : ''}</span></div>
      <div class="durs" id="pGroups"></div><div class="choice" id="pList" style="max-height:200px;overflow:auto"></div></div>
    <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="status">${Object.entries(CAL_ST).map(([k, t]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${esc(T(t[0], t[1]))}</option>`).join('')}</select></div>
    <div class="field" id="cr" ${x.status === 'cancelled' ? '' : 'hidden'}><label class="lbl">${L('سبب الإلغاء', 'Cancellation reason')} *</label><select name="cancel_reason"><option value="">—</option>${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}" ${x.cancel_reason === en ? 'selected' : ''}>${esc(T(ar, en))}</option>`).join('')}</select></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl">${L('ملاحظة (دون اسم الطفل)', 'Note (no child name)')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>
    <div class="field invbox" id="fInv" style="grid-column:1/-1"><label class="chk"><input type="checkbox" name="invite" ${a ? '' : 'checked'}> <b>${L('أرسل دعوة اجتماع بالبريد لكل المذكورين', 'Email a meeting invitation to everyone listed')}</b></label>
      <div id="invMore"><div id="gWrap"><label class="lbl">${L('ضيوف من خارج الفريق (بريد إلكتروني، مثل ولي الأمر)', 'Guests outside the team (email, e.g. a parent)')}</label><input type="text" name="guests" value="${esc((x.guests || []).join(', '))}" placeholder="name@example.com, …" dir="ltr"></div>
      <div class="sub" id="noMail"></div>${x.invite_at ? `<div class="sub">${L('أُرسلت دعوة سابقًا في', 'An invitation was sent on')} ${esc(new Date(x.invite_at).toLocaleString(LOC()))}</div>` : ''}</div></div>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  const F = $('#apf');
  const paint = () => {
    const c = CAL_CFG[st.kind] || CAL_CFG.other;
    F.querySelectorAll('.calkinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === st.kind));
    $('#fChild').hidden = c.child === 'no'; $('#chReq').textContent = c.child === 'req' ? ' *' : '';
    let ppl = calPeople(st.kind, st.all);
    const extra = (S.staff || []).filter((y) => st.sel.has(y.id) && !ppl.includes(y)); ppl = [...extra, ...ppl];
    const q = st.q.trim().toLowerCase();
    const shown = q ? ppl.filter((y) => `${y.full_name_ar} ${y.full_name_en || ''}`.toLowerCase().includes(q)) : ppl;
    $('#pList').innerHTML = shown.map((y) => `<label class="${st.sel.has(y.id) ? 'on' : ''}"><input type="checkbox" value="${y.id}" ${st.sel.has(y.id) ? 'checked' : ''}> ${calT(y)}${S.calMail[y.id] ? '' : ' <span class="muted" title="' + esc(T('لا بريد', 'No email')) + '">✉︎̸</span>'}</label>`).join('') || `<span class="muted">${L('لا أحد في القائمة', 'Nobody on the list')}</span>`;
    $('#pList').querySelectorAll('input').forEach((i) => i.onchange = () => { i.checked ? st.sel.add(i.value) : st.sel.delete(i.value); i.parentElement.classList.toggle('on', i.checked); count(); });
    $('#pAll').hidden = !!c.only; $('#pAll').textContent = st.all ? T('المقترحون فقط', 'Suggested only') : T('كل الموظفين', 'All staff');
    $('#pGroups').innerHTML = (c.groups || st.all) ? depts.map((d) => `<button type="button" data-dept="${d}">${deptName(d)}</button>`).join('') : '';
    $('#pGroups').querySelectorAll('button').forEach((b) => b.onclick = () => { (S.staff || []).filter((y) => y.status !== 'left' && y.dept_code === b.dataset.dept).forEach((y) => st.sel.add(y.id)); st.all = true; paint(); });
    $('#fInv').hidden = !c.inv; $('#gWrap').hidden = !c.guests; count();
  };
  const count = () => {
    $('#pCount').textContent = st.sel.size ? `(${st.sel.size})` : '';
    const no = [...st.sel].filter((id) => !S.calMail[id]).map((id) => (S.staff || []).find((y) => y.id === id)).filter(Boolean);
    $('#noMail').innerHTML = no.length ? `${L('لن تصلهم الدعوة لأن لا بريد لهم', 'No email, so no invitation for')}: ${no.map(calT).join('، ')}` : '';
    $('#invMore').hidden = !F.invite.checked;
  };
  const kindSet = (k) => {
    const old = CAL_CFG[st.kind] || CAL_CFG.other; st.kind = k; st.all = false; const c = CAL_CFG[k] || CAL_CFG.other;
    if (!a && calMin(F.from.value, F.to.value) === old.dur) F.to.value = calHM(F.from.value, c.dur);
    if (!a && !F.title.value) F.title.placeholder = T(CAL_KINDS[k][0], CAL_KINDS[k][1]);
    if (c.child === 'no') F.client_id.value = '';
    if (!a) F.invite.checked = !!c.inv;
    paint();
  };
  F.querySelectorAll('.calkinds button').forEach((b) => b.onclick = () => kindSet(b.dataset.kind));
  F.querySelectorAll('[data-dur]').forEach((b) => b.onclick = () => { F.to.value = calHM(F.from.value, Number(b.dataset.dur)); });
  F.from.onchange = () => { F.to.value = calHM(F.from.value, (CAL_CFG[st.kind] || CAL_CFG.other).dur); };
  F.client_id.onchange = () => { const sup = F.client_id.selectedOptions[0]?.dataset.sup; if (sup && (CAL_CFG[st.kind] || {}).sup) { st.sel.add(sup); paint(); } };
  $('#pQ').oninput = (ev) => { st.q = ev.target.value; paint(); };
  $('#pAll').onclick = () => { st.all = !st.all; paint(); };
  if ($('#pPool')) $('#pPool').onclick = () => calPoolEdit(st.kind, () => calEdit(a ? { ...a, kind: st.kind, staff_ids: [...st.sel] } : { ...x, kind: st.kind, staff_ids: [...st.sel] }, F.day.value, F.from.value));
  F.invite.onchange = count;
  F.status.onchange = (ev) => { $('#cr').hidden = ev.target.value !== 'cancelled'; };
  kindSet(x.kind); if (!a) F.invite.checked = !!(CAL_CFG[x.kind] || {}).inv; count();
  F.onsubmit = async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target); const opt = ev.target.client_id.selectedOptions[0]; const c = CAL_CFG[st.kind] || CAL_CFG.other;
    if (c.child === 'req' && !f.get('client_id')) return toast(L('اختر الطفل.', 'Choose the child.'), true);
    if (!st.sel.size) return toast(L('اختر شخصًا واحدًا على الأقل.', 'Choose at least one person.'), true);
    const guests = String(f.get('guests') || '').split(/[\s,;،]+/).map((g) => g.trim()).filter(Boolean);
    const bad = guests.filter((g) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(g)); if (bad.length) return toast(L('بريد غير صحيح', 'Invalid email') + ': ' + bad.join(', '), true);
    const row = { kind: st.kind, title: f.get('title') || null, client_id: c.child === 'no' ? null : f.get('client_id') || null, track: c.child === 'no' ? null : opt?.dataset.track || null, supervisor_id: c.child === 'no' ? null : opt?.dataset.sup || null,
      room: (f.get('room') || '').trim() || null, staff_ids: [...st.sel], status: f.get('status'), cancel_reason: f.get('status') === 'cancelled' ? f.get('cancel_reason') || null : null,
      note: f.get('note') || null, guests: c.guests && guests.length ? guests : null, start_at: new Date(`${f.get('day')}T${f.get('from')}`).toISOString(), end_at: new Date(`${f.get('day')}T${f.get('to')}`).toISOString() };
    if (new Date(row.end_at) <= new Date(row.start_at)) return toast(L('وقت النهاية قبل البداية.', 'The end is before the start.'), true);
    const q = a ? sb.from('appointment').update(row).eq('id', a.id).select(APPT_COLS).single() : sb.from('appointment').insert(row).select(APPT_COLS).single();
    const { data: saved, error } = await q;
    if (error) {
      const m = String(error.message || '');
      return toast(m.includes('STAFF_DOUBLE_BOOKED') ? L('أحد الأشخاص لديه موعد آخر في هذا الوقت.', 'Someone already has another appointment at this time.')
        : m.includes('ROOM_DOUBLE_BOOKED') ? L('الغرفة محجوزة في هذا الوقت.', 'The room is booked at this time.')
        : m.includes('CANCEL_REASON_REQUIRED') ? L('اختر سبب الإلغاء.', 'Choose a cancellation reason.')
        : /row-level security|permission/i.test(m) ? L('يحجز المشرف لأطفاله فقط، وللاجتماعات التي هو فيها. لغير ذلك اطلب من مديرة البرامج أو القبول.', 'A supervisor books only for the children they supervise and meetings they attend. For anything else, ask the Program Director or Admissions.') : errMsg(error), true);
    }
    toast(L('حُفظ الموعد.', 'Appointment saved.'));
    if (c.inv && f.get('invite') && row.status !== 'cancelled') return calInvite({ ...x, ...(saved || {}), ...row, id: saved?.id || x.id });
    closeModal(); route();
  };
}
function calInvite(ap) {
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
  const cur = new Set(calPeople(kind, false).map((y) => y.id));
  const k = CAL_KINDS[kind] || CAL_KINDS.other;
  modal(`<h2>${L('من يظهر عند حجز', 'Who appears when booking')}: ${esc(T(k[0], k[1]))}</h2>
    <p class="muted">${kind === 'consultation' ? L('في الاستشارات تظهر مديرة البرامج دائمًا، ومن تضيفه هنا فقط.', 'For consultations the Program Director always appears, plus only the people added here.') : L('هذه قائمة المقترحين؛ يمكن لمن يحجز إظهار كل الموظفين عند الحاجة.', 'These are the suggested people; the booker can still show all staff when needed.')}</p>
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
