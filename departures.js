/* SCADD Workspace v0.42 — departures (HR-DP), GM 27 Dec 2026.
   The direct supervisor states "no objection", the Operations Manager decides and names the cover, and the Program Director
   is informed: nothing waits for her, and she can comment on a departure or stop it until it is over. Refusals are shown to her too.
   The rules live in the database (dp_decide, departure_stop, dp_feed); this file only draws them. */
'use strict';

const dpAuth = (r) => (r.form_code === 'HR-DP' && r.status === 'in_review' && r.step >= 2 ? 'approved' : r.status); // decided; only the recording is left
const dpDay = (d) => new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'numeric' });
const dpWhen = (x) => `${dpDay(x.date)} · <bdi class="ltr" style="white-space:nowrap">${esc(String(x.from).slice(0, 5))}–${esc(String(x.to).slice(0, 5))}</bdi>`;
/* The route as it really runs for this person. */
function dpRoute(def, s) {
  const skip = s.form_code === 'HR-DP' && s.data?.sup_skip; if (!skip) return def;
  const r = def.route.map((x) => ({ ...x }));
  if (skip === 'own') { r[0] = { ...r[0], label_ar: 'لا خطوة للمشرف', label_en: 'No supervisor step' }; r[1] = { ...r[1], label_ar: 'المدير العام: يقرر ويحدد البديل', label_en: 'General Manager: decides and names the cover' }; }
  else r[0] = { ...r[0], label_ar: 'مديرة البرامج (المشرفة المباشرة): للعلم', label_en: 'Program Director (direct supervisor): informed' };
  return { ...def, route: r };
}

/* Extra parts of the request page: the cover, the decision box, and the stop box. */
function dpCoverLine(s) {
  if (s.form_code !== 'HR-DP' || !(s.data.cover_staff || s.data.cover_none)) return '';
  return `<div class="k">${L('البديل', 'Cover')}</div><div>${s.data.cover_staff ? L(staffName(s.data.cover_staff), staffNameEn(s.data.cover_staff) || staffName(s.data.cover_staff)) : L('لا تحتاج إلى تغطية', 'No cover needed')}</div>`;
}
async function dpDecideBox(el, s, after) {
  const o = await rpc('dp_options', { p_id: s.id });
  const n = o.sessions.length;
  const opt = (x) => `<option value="${x.id}" ${x.away ? 'disabled' : ''}>${esc(T(x.ar, x.en))}${x.away ? T(' · غير موجود في هذا الوقت', ' · away at this time') : x.busy ? T(' · لديه موعد في هذا الوقت', ' · has an appointment at this time') : T(' · متفرغ', ' · free')}</option>`;
  const same = o.staff.filter((x) => x.same), rest = o.staff.filter((x) => !x.same);
  el.innerHTML = `<div class="field"><p style="margin:0 0 8px">${n ? `${L('جلسات تتأثر', 'Sessions affected')}: ${o.sessions.map((x) => `<bdi class="ltr">${hmT(x.start_at)}–${hmT(x.end_at)}</bdi>`).join(T('، ', ', '))}. <a href="#/sched">${L('عدّل الجلسات من الجداول', 'Change the sessions in Schedule')}</a>` : L('لا جلسات في التقويم في هذا الوقت.', 'No sessions in the calendar at this time.')}</p>
      <label class="lbl" for="dpC">${L('البديل', 'Cover')} <span class="req">*</span></label>
      <select id="dpC"><option value="">—</option><option value="none">${esc(T('لا تحتاج إلى تغطية', 'No cover needed'))}</option>
        ${same.length ? `<optgroup label="${esc(T('الوظيفة نفسها', 'Same job'))}">${same.map(opt).join('')}</optgroup>` : ''}<optgroup label="${esc(T('موظفون آخرون', 'Other staff'))}">${rest.map(opt).join('')}</optgroup></select></div>`;
  return async (note) => {
    const c = $('#dpC').value; if (!c) { toast(errMsg('COVER_REQUIRED'), true); return false; }
    await rpc('dp_decide', { p_id: s.id, p_cover: c === 'none' ? null : c, p_none: c === 'none', p_comment: note || null }); after(); return true;
  };
}
function dpStop(id, after) {
  modal(`<h2>${L('إيقاف المغادرة', 'Stop the departure')}</h2><p class="muted">${L('يصل الإيقاف وسببه إلى الموظف، ويُبلَّغ مدير العمليات والبديل.', 'The employee gets the stop and its reason; the Operations Manager and the cover are told.')}</p>
    <div class="field"><label class="lbl" for="dpW">${L('السبب', 'Reason')} *</label><textarea id="dpW" rows="3"></textarea></div>
    <div class="row" style="margin-top:12px"><button class="btn bad" id="dpGo">${LI('إيقاف', 'Stop')}</button><button class="btn" data-close>${LI('رجوع', 'Back')}</button></div>`);
  $('#dpGo').onclick = async () => {
    const why = $('#dpW').value.trim(); if (!why) return toast(L('اكتب السبب', 'Write the reason'), true);
    $('#dpGo').disabled = true;
    try { await rpc('departure_stop', { p_id: id, p_reason: why }); closeModal(); toast(L('أُوقفت المغادرة', 'Departure stopped')); after(); } catch (e) { $('#dpGo').disabled = false; toast(errMsg(e), true); }
  };
}
const dpCanStop = (s) => s.form_code === 'HR-DP' && has('PD', 'GM') && s.submitted_by !== S.ctx.staff.id && ['submitted', 'in_review', 'approved'].includes(s.status)
  && new Date(`${s.data.date}T${String(s.data.to_time).slice(0, 5)}:00`) > new Date();

/* One line per departure: who, when, what was decided and by whom. */
function dpRows(list) {
  return `<div class="needs">${list.map((x) => {
    const l = x.last || {}; const by = l.ar ? T(l.ar, l.en) : ''; const why = l.comment || '';
    const st = l.decision === 'stop' ? L(`أوقفها ${by}: ${why}`, `Stopped by ${by}: ${why}`)
      : x.status === 'rejected' ? L(`رفضها ${by}: ${why}`, `Refused by ${by}: ${why}`)
      : x.status === 'returned' ? L(`أعادها ${by}: ${why}`, `Returned by ${by}: ${why}`)
      : x.status === 'approved' ? `${L(`اعتمدها ${by}`, `Approved by ${by}`)} · ${x.none ? L('لا تحتاج إلى تغطية', 'no cover needed') : `${L('البديل', 'cover')}: ${esc(T(x.cover_ar || '—', x.cover_en || '—'))}`}`
      : x.step === 0 ? L('عند المشرف المباشر', 'With the direct supervisor') : L('بانتظار القرار', 'Waiting for the decision');
    return `<div style="display:flex;align-items:center;gap:8px"><a href="#/sub/${x.id}" style="flex:1;min-width:0"><span class="dot"></span><span><b>${esc(T(x.ar, x.en))}</b> · ${dpWhen(x)}<br><span class="muted">${esc(x.reason || '')}${x.reason ? ' · ' : ''}${st}</span></span></a>${x.can_stop ? `<button class="btn small" data-dpstop="${x.id}">${LI('إيقاف', 'Stop')}</button>` : ''}</div>`;
  }).join('')}</div>`;
}
const dpWire = (el, after) => el.querySelectorAll('[data-dpstop]').forEach((b) => b.onclick = () => dpStop(b.dataset.dpstop, after));

/* Program Director's home: for information, and nothing at all when there is nothing to know. */
async function dpCard(el) {
  try {
    const d = await rpc('dp_feed'); const list = (d.all || []).filter((x) => x.date >= today());
    if (!list.length && !d.grievances) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="card" style="margin-top:14px"><div class="row"><h2 style="margin:0">${L('للعلم: المغادرات', 'For your information: departures')}</h2><span class="spacer"></span><a class="btn small" href="#/dp">${LI('آخر 7 أيام', 'Last 7 days')}</a></div>
      ${list.length ? dpRows(list) : `<p class="muted" style="margin:8px 0 0">${L('لا مغادرات اليوم أو بعده.', 'No departures today or later.')}</p>`}
      ${d.grievances ? `<div class="needs"><a href="#/records/HR-GRV"><span class="dot soon"></span><span>${L('تظلمات مفتوحة', 'Open grievances')}: <b class="ltr">${d.grievances}</b></span></a></div>` : ''}</div>`;
    dpWire(el, () => dpCard(el));
  } catch (_) { el.innerHTML = `<div class="card" style="margin-top:14px"><p class="bad" style="margin:0">${L('تعذّر تحميل المغادرات. حدّث الصفحة.', 'Departures could not be loaded. Refresh the page.')}</p></div>`; }
}

async function viewDp(v) {
  const d = await rpc('dp_feed'); const c = d.cover || [];
  v.innerHTML = `<div class="page-head"><div><h1>${L('المغادرات', 'Departures')}</h1></div></div>
    ${c.length || !d.all ? `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${L('أنت البديل', 'You are the cover')}</h2>${c.length ? `<div class="needs">${c.map((x) => `<a href="#/cal/${esc(x.date)}"><span class="dot ${x.stopped ? '' : 'act'}"></span><span><b>${esc(T(x.ar, x.en))}</b> · ${dpWhen(x)}${x.stopped ? `<br><span class="muted">${L('أُوقفت المغادرة، ولا حاجة إلى التغطية.', 'The departure was stopped; no cover needed.')}</span>` : ''}</span></a>`).join('')}</div>`
      : `<div class="allclear">${L('لا تغطية مطلوبة منك.', 'You are not covering anyone.')}</div>`}</div>` : ''}
    ${d.all ? `<div class="card"><h2 style="margin-top:0">${L('القادمة وآخر 7 أيام', 'Coming, and the last 7 days')}</h2>${d.all.length ? dpRows(d.all) : `<div class="allclear">${L('لا مغادرات.', 'No departures.')}</div>`}</div>` : ''}`;
  dpWire(v, () => viewDp(v));
}
