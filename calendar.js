/* SCADD Workspace — calendar and booking (v0.13).
   Layout follows the macOS Calendar screens the GM chose: toolbar with Day | Week | Month, a large date title with
   ‹ Today ›, a side panel with a mini month and coloured calendars, and an hour grid. Light, right-to-left in Arabic.
   Day view shows one column per person, so the Program Director sees who is with which child and where.
   Children appear by SCADD-C code only. Nobody can be double-booked, and no room twice at the same time. */

const CAL_KINDS = {
  session: ['جلسة', 'Session', '#0a84ff'], consultation: ['استشارة', 'Consultation', '#30b0c7'], assessment: ['تقييم', 'Assessment', '#af52de'],
  parent_meeting: ['لقاء أسرة', 'Family meeting', '#ff9f0a'], supervision: ['إشراف', 'Supervision', '#34c759'], training: ['تدريب', 'Training', '#5e5ce6'],
  internal: ['داخلي', 'Internal', '#8e8e93'], other: ['أخرى', 'Other', '#a2845e'],
};
const CAL_ST = { booked: ['محجوز', 'Booked'], confirmed: ['مؤكد', 'Confirmed'], done: ['تم', 'Done'], cancelled: ['ملغى', 'Cancelled'], no_show: ['لم يحضر', 'No-show'] };
const CAL_CANCEL = [['مرض الطفل', 'Child illness'], ['ظرف عائلي', 'Family reason'], ['مواصلات', 'Transport'], ['مرض الموظف', 'Staff illness'], ['إجازة الموظف', 'Staff leave'], ['لا بديل مؤهل', 'No qualified substitute'], ['إغلاق أو عطلة', 'Closure or holiday'], ['خطأ في الجدولة', 'Scheduling error'], ['أخرى', 'Other']];
const CAL_H0 = 8, CAL_H1 = 18, CAL_PX = 56;
const calCanWrite = () => has('GM', 'PD', 'AD', 'OP');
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
  const [{ data: ap, error }, cases] = await Promise.all([
    sb.from('appointment').select('*').gte('start_at', from.toISOString()).lt('start_at', to.toISOString()).order('start_at'),
    S.calCases ? Promise.resolve(S.calCases) : rpc('my_cases', calAll() ? { p_all: true } : {}).catch(() => []),
  ]);
  if (error) throw error;
  S.calCases = cases || [];
  const cmap = Object.fromEntries(S.calCases.map((c) => [c.client_id, c.client_no]));
  const me = S.ctx.staff.id;
  let list = (ap || []).filter((a) => !CAL.off.has(a.kind));
  if (CAL.who === 'me' || !calAll()) list = list.filter((a) => (a.staff_ids || []).includes(me) || a.supervisor_id === me || !calAll());
  else if (CAL.who) list = list.filter((a) => (a.staff_ids || []).includes(CAL.who) || a.supervisor_id === CAL.who);
  const title = CAL.view === 'month' ? d.toLocaleDateString(LOC(), { month: 'long', year: 'numeric' })
    : CAL.view === 'week' ? `${from.toLocaleDateString(LOC(), { day: 'numeric', month: 'long' })} – ${dAdd(to, -1).toLocaleDateString(LOC(), { day: 'numeric', month: 'long', year: 'numeric' })}`
    : d.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const staffOpts = (S.staff || []).filter((s) => s.status !== 'left');
  v.innerHTML = `<div class="cal">
    <div class="cal-bar"><nav class="seg">${[['day', 'يوم', 'Day'], ['week', 'أسبوع', 'Week'], ['month', 'شهر', 'Month']].map(([k, a, e]) => `<a href="javascript:void 0" data-cv="${k}" class="${CAL.view === k ? 'on' : ''}">${L(a, e)}</a>`).join('')}</nav>
      <span class="spacer"></span>${calCanWrite() ? `<button class="btn primary" id="calNew">${LI('موعد جديد', 'New appointment')}</button>` : ''}</div>
    <div class="cal-head"><h1>${esc(title)}</h1><div class="row"><button class="btn small" data-step="-1">${LANG === 'en' ? '‹' : '›'}</button><button class="btn small" data-step="0">${L('اليوم', 'Today')}</button><button class="btn small" data-step="1">${LANG === 'en' ? '›' : '‹'}</button></div></div>
    <div class="cal-body"><aside class="cal-side">${calMini(d)}
      <h4>${L('التقاويم', 'Calendars')}</h4>${Object.entries(CAL_KINDS).map(([k, t]) => `<label class="cal-k"><input type="checkbox" data-k="${k}" ${CAL.off.has(k) ? '' : 'checked'} style="accent-color:${t[2]}"><span>${L(t[0], t[1])}</span></label>`).join('')}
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
  v.querySelectorAll('[data-ap]').forEach((a) => a.onclick = (e) => { e.stopPropagation(); calShow((ap || []).find((x) => x.id === a.dataset.ap), cmap); });
  if (calCanWrite()) v.querySelectorAll('[data-slot]').forEach((c) => c.onclick = (e) => {
    const r = c.getBoundingClientRect(); const h = CAL_H0 + Math.floor((e.clientY - r.top) / CAL_PX * 2) / 2;
    calEdit(null, c.dataset.slot, `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`, c.dataset.person || null);
  });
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
    <b>${hm(s)} ${esc(a.title || T(k[0], k[1]))}</b>${a.client_id ? ` <span class="ltr">${esc(cmap[a.client_id] || '')}</span>` : ''}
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
    ${cols.map((c) => `<div class="gc-col" data-slot="${c.key}" ${c.person ? `data-person="${c.person}"` : ''} style="height:${hours.length * CAL_PX}px">${c.items.map((a) => { const [tp, h] = pos(a); return calCard(a, cmap, tp, h); }).join('')}</div>`).join('')}</div></div>
    ${!list.length ? `<p class="muted" style="text-align:center;margin-top:12px">${L('لا مواعيد في هذه الفترة.', 'No appointments in this period.')}</p>` : ''}`;
}

function calMonth(from, d, list, cmap) {
  const t = dIso(new Date());
  return `<div class="month-cal">${[...Array(7)].map((_, i) => `<span class="mh">${esc(dAdd(from, i).toLocaleDateString(LOC(), { weekday: 'short' }))}</span>`).join('')}
    ${[...Array(42)].map((_, i) => { const x = dAdd(from, i); const k = dIso(x); const its = list.filter((a) => dIso(new Date(a.start_at)) === k);
      return `<div class="mc ${x.getMonth() !== d.getMonth() ? 'o' : ''}" data-day="${k}" data-go="1"><span class="n ${k === t ? 't' : ''}">${x.getDate()}</span>
        ${its.slice(0, 3).map((a) => { const kk = CAL_KINDS[a.kind] || CAL_KINDS.other; return `<a href="javascript:void 0" class="pill ${a.status}" data-ap="${a.id}" style="--c:${kk[2]}">${hm(new Date(a.start_at))} ${esc(a.title || T(kk[0], kk[1]))}${a.client_id ? ' ' + esc(cmap[a.client_id] || '') : ''}</a>`; }).join('')}
        ${its.length > 3 ? `<span class="more">${L(`و${its.length - 3} أخرى`, `+${its.length - 3} more`)}</span>` : ''}</div>`; }).join('')}</div>`;
}

function calShow(a, cmap) {
  if (!a) return; const k = CAL_KINDS[a.kind] || CAL_KINDS.other; const s = new Date(a.start_at), e = new Date(a.end_at);
  const names = (ids) => (ids || []).map((id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : ''; }).join('، ');
  modal(`<h2 style="display:flex;gap:8px;align-items:center"><span class="dotc" style="background:${k[2]}"></span>${esc(a.title || T(k[0], k[1]))}</h2>
    <div class="kvr"><span>${L('الوقت', 'Time')}</span><b>${esc(s.toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' }))} · ${hm(s)}–${hm(e)}</b></div>
    ${a.client_id ? `<div class="kvr"><span>${L('الطفل', 'Child')}</span><b class="ltr">${esc(cmap[a.client_id] || '')}</b></div>` : ''}
    <div class="kvr"><span>${L('مع', 'With')}</span><b>${names(a.staff_ids) || '—'}</b></div>
    ${a.supervisor_id ? `<div class="kvr"><span>${L('المشرف', 'Supervisor')}</span><b>${names([a.supervisor_id])}</b></div>` : ''}
    ${a.room ? `<div class="kvr"><span>${L('الغرفة', 'Room')}</span><b>${esc(a.room)}</b></div>` : ''}
    <div class="kvr"><span>${L('الحالة', 'Status')}</span><b>${L(...CAL_ST[a.status])}${a.cancel_reason ? ' · ' + esc(a.cancel_reason) : ''}</b></div>
    ${a.change_status === 'pending' ? `<p style="color:var(--bad);margin:8px 0 0">${L('تغيّر وقت هذه الجلسة أو معالجها، وهي بانتظار موافقة مشرف الطفل.', 'This session\'s time or therapist changed; it waits for the child\'s supervisor to approve.')}</p>` : a.change_status === 'rejected' && a.change_note ? `<p class="muted">${L('رُفض آخر تغيير', 'Last change rejected')}: ${esc(a.change_note)}</p>` : ''}
    ${a.note ? `<p class="muted">${esc(a.note)}</p>` : ''}
    <div class="row" style="margin-top:12px">${calCanWrite() ? `<button class="btn primary" id="apEd">${LI('تعديل', 'Edit')}</button>` : ''}<button class="btn" data-close>${LI('إغلاق', 'Close')}</button></div>`);
  if ($('#apEd')) $('#apEd').onclick = () => calEdit(a);
}

function calEdit(a, day, time, person) {
  const x = a || { kind: 'session', status: 'booked', staff_ids: person ? [person] : [] };
  const s = a ? new Date(a.start_at) : null, e = a ? new Date(a.end_at) : null;
  const st0 = s ? hm(s) : (time || '09:00'); const en0 = e ? hm(e) : (() => { const [h, m] = st0.split(':').map(Number); const t = h * 60 + m + 60; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; })();
  const staffOpts = (S.staff || []).filter((y) => y.status !== 'left');
  const sel = new Set(x.staff_ids || []);
  modal(`<h2>${a ? L('تعديل الموعد', 'Edit appointment') : L('موعد جديد', 'New appointment')}</h2><form id="apf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('النوع', 'Type')}</label><select name="kind">${Object.entries(CAL_KINDS).map(([k, t]) => `<option value="${k}" ${x.kind === k ? 'selected' : ''}>${esc(T(t[0], t[1]))}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('العنوان (دون أسماء)', 'Title (no names)')}</label><input type="text" name="title" value="${esc(x.title || '')}"></div>
    <div class="field"><label class="lbl">${L('اليوم', 'Day')} *</label><input type="date" name="day" required value="${s ? dIso(s) : day || today()}"></div>
    <div class="field"><div class="row" style="gap:8px"><div style="flex:1"><label class="lbl">${L('من', 'From')} *</label><input type="time" name="from" required value="${st0}" step="900"></div><div style="flex:1"><label class="lbl">${L('إلى', 'To')} *</label><input type="time" name="to" required value="${en0}" step="900"></div></div></div>
    <div class="field"><label class="lbl">${L('الطفل (الرمز)', 'Child (code)')}</label><select name="client_id"><option value="">—</option>${(S.calCases || []).map((c) => `<option value="${c.client_id}" data-track="${c.track}" data-sup="${c.supervisor?.id || ''}" ${x.client_id === c.client_id && (x.track || c.track) === c.track ? 'selected' : ''}>${esc(c.client_no)}${c.track === 'inclusion' ? ' · ' + T('دمج', 'Inclusion') : ''}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('الغرفة', 'Room')}</label><input type="text" name="room" value="${esc(x.room || '')}" placeholder="${esc(T('مثل: ABA 3', 'e.g. ABA 3'))}"></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl">${L('مع من', 'With whom')}</label><div class="choice" style="max-height:170px;overflow:auto">${staffOpts.map((y) => `<label class="${sel.has(y.id) ? 'on' : ''}"><input type="checkbox" name="staff" value="${y.id}" ${sel.has(y.id) ? 'checked' : ''}> ${esc(T(y.full_name_ar, y.full_name_en || y.full_name_ar))}</label>`).join('')}</div></div>
    <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="status">${Object.entries(CAL_ST).map(([k, t]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${esc(T(t[0], t[1]))}</option>`).join('')}</select></div>
    <div class="field" id="cr" ${x.status === 'cancelled' ? '' : 'hidden'}><label class="lbl">${L('سبب الإلغاء', 'Cancellation reason')} *</label><select name="cancel_reason"><option value="">—</option>${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}" ${x.cancel_reason === en ? 'selected' : ''}>${esc(T(ar, en))}</option>`).join('')}</select></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl">${L('ملاحظة (دون أسماء)', 'Note (no names)')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div></div>
    <div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  wireChoices($('#apf'));
  $('#apf').status.onchange = (ev) => { $('#cr').hidden = ev.target.value !== 'cancelled'; };
  $('#apf').onsubmit = async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target); const opt = ev.target.client_id.selectedOptions[0];
    const row = { kind: f.get('kind'), title: f.get('title') || null, client_id: f.get('client_id') || null, track: opt?.dataset.track || null, supervisor_id: opt?.dataset.sup || null,
      room: (f.get('room') || '').trim() || null, staff_ids: f.getAll('staff'), status: f.get('status'), cancel_reason: f.get('status') === 'cancelled' ? f.get('cancel_reason') || null : null,
      note: f.get('note') || null, start_at: new Date(`${f.get('day')}T${f.get('from')}`).toISOString(), end_at: new Date(`${f.get('day')}T${f.get('to')}`).toISOString() };
    const q = a ? sb.from('appointment').update(row).eq('id', a.id) : sb.from('appointment').insert(row);
    const { error } = await q;
    if (error) {
      const m = String(error.message || '');
      return toast(m.includes('STAFF_DOUBLE_BOOKED') ? L('أحد الأشخاص لديه موعد آخر في هذا الوقت.', 'Someone already has another appointment at this time.')
        : m.includes('ROOM_DOUBLE_BOOKED') ? L('الغرفة محجوزة في هذا الوقت.', 'The room is booked at this time.')
        : m.includes('CANCEL_REASON_REQUIRED') ? L('اختر سبب الإلغاء.', 'Choose a cancellation reason.') : errMsg(error), true);
    }
    closeModal(); toast(L('حُفظ الموعد.', 'Appointment saved.')); route();
  };
}
