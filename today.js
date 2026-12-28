/* SCADD Workspace — Today (GM home) and To check.
   Segall, Insanely Simple: one page answers one question, "what needs me now?". Each line is a sentence with a link;
   anything that is zero or empty is not shown. Red means act now, amber means soon. The list comes from alerts.js: the GM's own
   items, and what is late with someone else after it has gone up the line. */
'use strict';

async function latestMonth(table, col) {
  const { data } = await sb.from(table).select(col).lte(col, today().slice(0, 7) + '-01').order(col, { ascending: false }).limit(1); // a draft for next month must not replace this month
  return data && data.length ? String(data[0][col]).slice(0, 10) : today().slice(0, 7) + '-01';
}
const monthName = (m) => new Date(m + 'T00:00:00').toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { month: 'long', year: 'numeric' });
const settle = async (ps) => (await Promise.allSettled(ps)).map((r) => (r.status === 'fulfilled' ? r.value : null));
const num = (n) => Number(n || 0);
const jod = (n) => (LANG === 'en' ? 'JOD ' : '') + jd(n) + (LANG === 'en' ? '' : ' دينار');

async function viewToday(v) {
  const [payM, incM] = await Promise.all([latestMonth('pay_line', 'pay_month'), latestMonth('fin_charge', 'service_month')]);
  const [hr, units, adm, items] = await settle([rpc('hr_summary'), rpc('money_by_unit', { p_pay_month: payM, p_fee_month: incM }), rpc('adm_summary'), alertsLoad()]);

  const cf = units?.centre?.fees, cp = units?.centre?.pay;
  const cover = cf && num(cf.net) > 0 ? Math.round((num(cf.paid) / num(cf.net)) * 100) + '%' : '—';
  const vital = (href, val, ar, en) => `<a href="${href}"><b class="ltr">${val}</b><span>${L(ar, en)}</span></a>`;
  const me = S.ctx.staff; const h = new Date().getHours();
  const greet = h < 12 ? T('صباح الخير', 'Good morning') : T('مساء الخير', h < 18 ? 'Good afternoon' : 'Good evening');
  const clin = S.ctx.settings?.clinical_app_url;
  v.innerHTML = `<div class="page-head"><div><p class="hello">${esc(greet)}${LANG === 'en' ? ',' : '،'} ${esc(T((me.name_ar || '').split(' ')[0], (me.name_en || '').split(' ')[0]))}</p>
      <p class="muted" style="margin:2px 0 0">${esc(new Date().toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }))}</p></div>
      ${clin ? `<a class="btn" href="#/clinical">${LI('نظام الجلسات', 'Session system')}</a>` : ''}</div>
    ${alertCard(items)}
    <div id="hboard" style="margin-top:14px"></div>
    <div id="teamc"></div>
    <div class="vital">
      ${vital('#/hr', hr ? hr.proposed_active : '—', 'موظفون على رأس عملهم', 'people on staff')}
      ${vital('#/adm/students', adm ? adm.active : '—', 'أطفال مسجلون', 'children enrolled')}
      ${vital('#/inc', cover, `من رسوم المركز لشهر ${monthName(incM)} محصّلة`, `of ${monthName(incM)} centre fees collected`)}
      ${vital('#/pay', cp && num(cp.lines) ? jd(cp.net) : '—', `صافي رواتب المركز ${monthName(payM)}`, `${monthName(payM)} centre net payroll`)}
    </div>`;
  teamCard($('#teamc')); boardCard($('#hboard'));
}

/* ---------------- To check: one list for every open review item ---------------- */
async function viewCheck(v) {
  const q = (p) => p.then((r) => (r.error ? [] : r.data || []));
  const [hrR, admR, moves, people, clients] = await Promise.all([
    q(sb.from('hr_review').select('*').neq('status', 'closed').order('ref')),
    q(sb.from('adm_review').select('*').neq('status', 'closed').order('ref')),
    has('GM', 'PD', 'AD') ? q(sb.from('hr_movement').select('*').is('approved_last_day', null).order('ref')) : Promise.resolve([]),
    q(sb.from('hr_person').select('id,staff_no,full_name_ar,full_name_en,hr_status,proposed_status')),
    q(sb.from('client').select('id,client_no,status,proposed_status')),
  ]);
  const pm = Object.fromEntries(people.map((p) => [p.id, p])), cm = Object.fromEntries(clients.map((c) => [c.id, c]));
  const AREA = { people: ['الموظفون', 'People', 'violet'], families: ['الأسر', 'Families', 'teal'], money: ['المال', 'Money', 'amber'] };
  const who = (id) => pm[id] ? `<a href="#/hr/p/${id}">${esc(T(pm[id].full_name_ar, pm[id].full_name_en))}</a>` : '—';
  /* v0.57: items about people in the archive stay, but out of the list and the counts unless asked for. Money items always show. */
  const left = (id) => !!pm[id] && (pm[id].hr_status || pm[id].proposed_status) === 'ended';
  const rows = [
    ...hrR.map((r) => ({ old: r.owner !== 'FIN' && left(r.person_id), area: r.owner === 'FIN' ? 'money' : 'people', ref: r.ref, about: who(r.person_id), topic: r.topic, what: r.what_to_check, status: r.status,
      act: `${r.status === 'open' ? `<button class="btn small" data-rvp="${r.id}">${LI('بدأت', 'Started')}</button> ` : ''}<button class="btn small ok" data-rvc="${r.id}">${LI('تم', 'Done')}</button>` })),
    ...moves.map((m) => ({ old: left(m.person_id), area: 'people', ref: m.ref, about: who(m.person_id), topic: T('اعتماد آخر يوم عمل', 'Approve the last working day'), what: m.explanation || m.review_status || '', status: 'open',
      act: hrCanWrite() ? `<button class="btn small ok" data-mv="${m.id}">${LI('اعتماد', 'Approve')}</button>` : '' })),
    ...admR.map((r) => ({ old: r.owner !== 'FIN' && !!cm[r.client_id] && !clNow(cm[r.client_id]), area: r.owner === 'FIN' ? 'money' : 'families', ref: r.ref, about: cm[r.client_id] ? `<a href="#/adm/c/${r.client_id}" class="ltr">${esc(cm[r.client_id].client_no)}</a>` : '—', topic: r.topic, what: r.what_to_check, status: r.status,
      act: `${r.status === 'open' ? `<button class="btn small" data-aqp="${r.id}">${LI('بدأت', 'Started')}</button> ` : ''}<button class="btn small ok" data-aqc="${r.id}">${LI('تم', 'Done')}</button>` })),
  ];
  rows.push(...(await mfPendingRows(who)));
  const cur = rows.filter((r) => !r.old), nOld = rows.length - cur.length;
  const counts = Object.fromEntries(Object.keys(AREA).map((k) => [k, cur.filter((r) => r.area === k).length]));
  v.innerHTML = `<div class="page-head"><div><h1>${L('للتدقيق', 'To check')}</h1>
      <div class="sub">${L('كل ما يحتاج تحققًا قبل اعتماده، من الموظفين والأسر والمال، في قائمة واحدة. «تم» يطلب مرجع الإثبات.', 'Everything that needs verifying before it is approved, from people, families and money, in one list. "Done" asks for the supporting reference.')}</div></div></div>
    <div class="row" style="margin-bottom:14px"><select id="ca"><option value="">${L('كل المجالات', 'All areas')} (${cur.length})</option>${Object.entries(AREA).filter(([k]) => counts[k]).map(([k, t]) => `<option value="${k}">${esc(T(t[0], t[1]))} (${counts[k]})</option>`).join('')}</select>
      ${nOld ? `<label class="row" style="gap:6px"><input type="checkbox" id="co"> ${L(`أظهر ما يخص الأرشيف (${nOld})`, `Show archived people (${nOld})`)}</label>` : ''}</div>
    <div id="cl"></div>`;
  const draw = () => {
    const a = $('#ca').value; const list = ($('#co')?.checked ? rows : cur).filter((r) => !a || r.area === a);
    $('#cl').innerHTML = list.length ? `<div class="card" style="padding:6px 0">${list.map((r) => `<div class="row" style="padding:12px 18px;border-bottom:1px solid #f0f0f3;align-items:flex-start;gap:14px;flex-wrap:nowrap">
        <span class="pic ${AREA[r.area][2]}" title="${esc(T(AREA[r.area][0], AREA[r.area][1]))}" style="width:26px;height:26px;font-size:11px">●</span>
        <div style="flex:1;min-width:0"><div><b>${esc(r.topic)}</b> · ${r.about} <span class="sub ltr" style="display:inline">${esc(r.ref)}</span>${r.status === 'in_progress' ? ` <span class="badge b-in_review">${LI('قيد المتابعة', 'In progress')}</span>` : ''}</div>
          <div class="muted" style="margin-top:3px;font-size:13.5px">${esc(r.what)}</div></div>
        <div style="white-space:nowrap">${r.act}</div></div>`).join('')}</div>`
      : `<div class="card allclear">${L('لا شيء بانتظار التدقيق.', 'Nothing is waiting to be checked.')}</div>`;
    hrWireReviews($('#cl'), hrR); admWireReviews($('#cl'), admR); hrWireMoves($('#cl'), moves); mfWire($('#cl'));
  };
  $('#ca').onchange = draw; if ($('#co')) $('#co').onchange = draw; draw();
}
