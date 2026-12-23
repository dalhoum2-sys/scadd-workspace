/* SCADD Workspace — Today (GM home) and To check.
   Segall, Insanely Simple: one page answers one question, "what needs me now?". Each line is a sentence with a link;
   anything that is zero or empty is not shown. Red means act now, amber means soon, grey means housekeeping. */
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
  const [ov, hr, units, adm, fin, docs, mv, dts, wlate] = await settle([rpc('gm_overview'), rpc('hr_summary'), rpc('money_by_unit', { p_pay_month: payM, p_fee_month: incM }), rpc('adm_summary'),
    rpc('fin_summary', { p_month: incM }), rpc('hr_doc_alerts'), sb.from('hr_movement').select('id', { count: 'exact', head: true }).is('approved_last_day', null), rpc('my_data_tasks', { p_all: true }),
    sb.from('work_task').select('id', { count: 'exact', head: true }).in('status', ['open', 'in_progress']).lt('due_on', today()).then((r) => r.count || 0)]);
  const items = [];
  /* add(level, n, [Arabic one, Arabic many], [English one, English many], link); {n} is replaced by the number */
  const add = (lvl, n, ar, en, href) => { n = num(n); if (n > 0) items.push({ lvl, ar: ar[n === 1 ? 0 : 1].replace('{n}', n), en: en[n === 1 ? 0 : 1].replace('{n}', n), href }); };
  const inbox = S.ctx.inbox || 0;
  add('soon', wlate, ['مهمة مكلّفة تجاوزت موعدها', '{n} مهام مكلّفة تجاوزت موعدها'], ['1 assigned task is past its due date', '{n} assigned tasks are past their due date'], '#/work');
  { const o = (dts || []).filter((t) => t.status === 'open'); add('soon', o.filter((t) => t.priority === 1).length, ['معلومة طالب عاجلة ما زالت ناقصة عند المسؤول عنها', '{n} معلومات طلاب عاجلة ما زالت ناقصة عند المسؤولين عنها'], ['1 urgent piece of student information is still missing with its owner', '{n} urgent pieces of student information are still missing with their owners'], '#/tasks'); }
  add('act', inbox, ['طلب واحد بانتظار قرارك', '{n} طلبات بانتظار قرارك'], ['1 request is waiting for your decision', '{n} requests are waiting for your decision'], '#/inbox');
  if (ov) {
    add('act', ov.approvals?.over3, ['طلب مفتوح منذ أكثر من 3 أيام', '{n} طلبات مفتوحة منذ أكثر من 3 أيام'], ['1 request has been open for more than 3 days', '{n} requests have been open for more than 3 days'], '#/records');
    const sen = num(ov.sensitive?.grievances) + num(ov.sensitive?.incidents) + num(ov.sensitive?.data_incidents);
    add('act', sen, ['تظلم أو حادث مفتوح', '{n} تظلمات أو حوادث مفتوحة'], ['1 grievance or incident is open', '{n} grievances or incidents are open'], '#/records/HR-GRV');
  }
  /* SCADD centre and Inclusion have separate payroll and income: one line each, never added together. */
  const UN = { centre: ['', ''], inclusion: ['الدمج: ', 'Inclusion: '] };
  Object.entries(units || {}).forEach(([u, x]) => {
    const [pa, pe] = UN[u] || ['', ''];
    const p = x.pay || {}, f = x.fees || {};
    add('act', p.open_lines, [`${pa}موظف واحد لم يُدفع له راتب ${monthName(payM)} كاملًا، والمتبقي ${jod(p.balance)}`, `${pa}{n} موظفين لم يُدفع لهم راتب ${monthName(payM)} كاملًا، والمتبقي ${jod(p.balance)}`],
      [`${pe}1 person is not fully paid for ${monthName(payM)}, with ${jod(p.balance)} still due`, `${pe}{n} people are not fully paid for ${monthName(payM)}, with ${jod(p.balance)} still due`], '#/pay');
    const oc = num(f.open_charges);
    add('act', num(f.balance) > 0.0005 ? 1 : 0, [`${pa}${jod(f.balance)} من رسوم ${monthName(incM)} غير محصّلة في ${oc} مطالبة`, ''], [`${pe}${jod(f.balance)} of ${monthName(incM)} fees is unpaid across ${oc} ${oc === 1 ? 'charge' : 'charges'}`, ''], '#/inc');
    add('soon', num(f.pending_cheque) > 0.0005 ? 1 : 0, [`${pa}${jod(f.pending_cheque)} في شيكات بانتظار تأكيد البنك`, ''], [`${pe}${jod(f.pending_cheque)} in cheques is waiting for bank confirmation`, ''], '#/inc');
  });
  if (adm) {
    add('act', adm.enquiries_overdue, ['طلب قبول فات موعد متابعته', '{n} طلبات قبول فات موعد متابعتها'], ['1 enquiry is past its follow-up date', '{n} enquiries are past their follow-up date'], '#/adm');
    add('soon', adm.enquiries_no_owner, ['طلب قبول لا يتابعه أحد', '{n} طلبات قبول لا يتابعها أحد'], ['1 enquiry has nobody following it up', '{n} enquiries have nobody following them up'], '#/adm');
  }
  const docsSoon = Array.isArray(docs) ? docs.filter((x) => x.days_left != null && x.days_left <= 30).length : 0;
  add('soon', docsSoon, ['رخصة أو وثيقة تنتهي خلال 30 يومًا', '{n} رخص أو وثائق تنتهي خلال 30 يومًا'], ['1 licence or document expires within 30 days', '{n} licences or documents expire within 30 days'], '#/hr/docs');
  ((ov && ov.probation) || []).filter((p) => p.days_left != null && p.days_left <= 30).forEach((p) =>
    items.push({ lvl: 'soon', ar: `تنتهي فترة تجربة ${p.name_ar} بعد ${p.days_left} يومًا`, en: `${p.name_en || p.name_ar}'s probation ends in ${p.days_left} days`, href: `#/person/${p.id}` }));
  const toCheck = num(hr?.open_reviews) + num(adm?.open_reviews) + num(mv?.count);
  add('soon', toCheck, ['سجل واحد بانتظار التدقيق', '{n} سجلات بانتظار التدقيق'], ['1 record is waiting to be checked', '{n} records are waiting to be checked'], '#/check');
  if (hr) add('', hr.unconfirmed, ['ملف موظف بلا حالة معتمدة بعد', '{n} ملفات موظفين بلا حالة معتمدة بعد'], ['1 staff file has no confirmed status yet', '{n} staff files have no confirmed status yet'], '#/hr');
  if (fin) add('', fin.receipts_no_proof, ['سند قبض بلا إثبات كامل', '{n} سندات قبض بلا إثبات كامل'], ['1 receipt is missing proof', '{n} receipts are missing proof'], '#/inc/receipts');
  if (ov) add('', (ov.leave_7d || []).length, ['موظف في إجازة خلال الأيام السبعة القادمة', '{n} موظفين في إجازة خلال الأيام السبعة القادمة'], ['1 person is on leave in the next 7 days', '{n} people are on leave in the next 7 days'], '#/absences');
  const order = { act: 0, soon: 1, '': 2 }; items.sort((a, b) => order[a.lvl] - order[b.lvl]);

  const cf = units?.centre?.fees, cp = units?.centre?.pay;
  const cover = cf && num(cf.net) > 0 ? Math.round((num(cf.paid) / num(cf.net)) * 100) + '%' : '—';
  const vital = (href, val, ar, en) => `<a href="${href}"><b class="ltr">${val}</b><span>${L(ar, en)}</span></a>`;
  const me = S.ctx.staff; const h = new Date().getHours();
  const greet = h < 12 ? T('صباح الخير', 'Good morning') : T('مساء الخير', h < 18 ? 'Good afternoon' : 'Good evening');
  const clin = S.ctx.settings?.clinical_app_url;
  v.innerHTML = `<div class="page-head"><div><p class="hello">${esc(greet)}${LANG === 'en' ? ',' : '،'} ${esc(T((me.name_ar || '').split(' ')[0], (me.name_en || '').split(' ')[0]))}</p>
      <p class="muted" style="margin:2px 0 0">${esc(new Date().toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }))}</p></div>
      ${clin ? `<a class="btn" href="${esc(clin)}" target="_blank" rel="noopener">${LI('نظام الجلسات', 'Session system')}</a>` : ''}</div>
    <div class="card"><h2 style="margin-top:0">${L('ما يحتاجك الآن', 'What needs you now')}</h2>
      ${items.length ? `<div class="needs">${items.map((i) => `<a href="${i.href}"><span class="dot ${i.lvl}"></span><span>${esc(T(i.ar, i.en))}</span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`).join('')}</div>`
        : `<div class="allclear">${L('لا شيء ينتظرك. كل شيء على ما يرام.', 'Nothing needs you. All clear.')}</div>`}</div>
    <div id="teamc"></div>
    <div class="vital">
      ${vital('#/hr', hr ? hr.proposed_active : '—', 'موظفون على رأس عملهم', 'people on staff')}
      ${vital('#/adm/students', adm ? adm.active : '—', 'أطفال مسجلون', 'children enrolled')}
      ${vital('#/inc', cover, `من رسوم المركز لشهر ${monthName(incM)} محصّلة`, `of ${monthName(incM)} centre fees collected`)}
      ${vital('#/pay', cp ? jd(cp.net) : '—', `صافي رواتب المركز ${monthName(payM)}`, `${monthName(payM)} centre net payroll`)}
    </div>`;
  teamCard($('#teamc'));
}

/* ---------------- To check: one list for every open review item ---------------- */
async function viewCheck(v) {
  const q = (p) => p.then((r) => (r.error ? [] : r.data || []));
  const [hrR, admR, moves, people, clients] = await Promise.all([
    q(sb.from('hr_review').select('*').neq('status', 'closed').order('ref')),
    q(sb.from('adm_review').select('*').neq('status', 'closed').order('ref')),
    has('GM', 'PD', 'AD') ? q(sb.from('hr_movement').select('*').is('approved_last_day', null).order('ref')) : Promise.resolve([]),
    q(sb.from('hr_person').select('id,staff_no,full_name_ar,full_name_en')),
    q(sb.from('client').select('id,client_no')),
  ]);
  const pm = Object.fromEntries(people.map((p) => [p.id, p])), cm = Object.fromEntries(clients.map((c) => [c.id, c]));
  const AREA = { people: ['الموظفون', 'People', 'violet'], families: ['الأسر', 'Families', 'teal'], money: ['المال', 'Money', 'amber'] };
  const who = (id) => pm[id] ? `<a href="#/hr/p/${id}">${esc(T(pm[id].full_name_ar, pm[id].full_name_en))}</a>` : '—';
  const rows = [
    ...hrR.map((r) => ({ area: r.owner === 'FIN' ? 'money' : 'people', ref: r.ref, about: who(r.person_id), topic: r.topic, what: r.what_to_check, status: r.status,
      act: `${r.status === 'open' ? `<button class="btn small" data-rvp="${r.id}">${LI('بدأت', 'Started')}</button> ` : ''}<button class="btn small ok" data-rvc="${r.id}">${LI('تم', 'Done')}</button>` })),
    ...moves.map((m) => ({ area: 'people', ref: m.ref, about: who(m.person_id), topic: T('اعتماد آخر يوم عمل', 'Approve the last working day'), what: m.explanation || m.review_status || '', status: 'open',
      act: hrCanWrite() ? `<button class="btn small ok" data-mv="${m.id}">${LI('اعتماد', 'Approve')}</button>` : '' })),
    ...admR.map((r) => ({ area: r.owner === 'FIN' ? 'money' : 'families', ref: r.ref, about: cm[r.client_id] ? `<a href="#/adm/c/${r.client_id}" class="ltr">${esc(cm[r.client_id].client_no)}</a>` : '—', topic: r.topic, what: r.what_to_check, status: r.status,
      act: `${r.status === 'open' ? `<button class="btn small" data-aqp="${r.id}">${LI('بدأت', 'Started')}</button> ` : ''}<button class="btn small ok" data-aqc="${r.id}">${LI('تم', 'Done')}</button>` })),
  ];
  rows.push(...(await mfPendingRows(who)));
  const counts = Object.fromEntries(Object.keys(AREA).map((k) => [k, rows.filter((r) => r.area === k).length]));
  v.innerHTML = `<div class="page-head"><div><h1>${L('للتدقيق', 'To check')}</h1>
      <div class="sub">${L('كل ما يحتاج تحققًا قبل اعتماده، من الموظفين والأسر والمال، في قائمة واحدة. «تم» يطلب مرجع الإثبات.', 'Everything that needs verifying before it is approved, from people, families and money, in one list. "Done" asks for the supporting reference.')}</div></div></div>
    <div class="row" style="margin-bottom:14px"><select id="ca"><option value="">${L('كل المجالات', 'All areas')} (${rows.length})</option>${Object.entries(AREA).filter(([k]) => counts[k]).map(([k, t]) => `<option value="${k}">${esc(T(t[0], t[1]))} (${counts[k]})</option>`).join('')}</select></div>
    <div id="cl"></div>`;
  const draw = () => {
    const a = $('#ca').value; const list = rows.filter((r) => !a || r.area === a);
    $('#cl').innerHTML = list.length ? `<div class="card" style="padding:6px 0">${list.map((r) => `<div class="row" style="padding:12px 18px;border-bottom:1px solid #f0f0f3;align-items:flex-start;gap:14px;flex-wrap:nowrap">
        <span class="pic ${AREA[r.area][2]}" title="${esc(T(AREA[r.area][0], AREA[r.area][1]))}" style="width:26px;height:26px;font-size:11px">●</span>
        <div style="flex:1;min-width:0"><div><b>${esc(r.topic)}</b> · ${r.about} <span class="sub ltr" style="display:inline">${esc(r.ref)}</span>${r.status === 'in_progress' ? ` <span class="badge b-in_review">${LI('قيد المتابعة', 'In progress')}</span>` : ''}</div>
          <div class="muted" style="margin-top:3px;font-size:13.5px">${esc(r.what)}</div></div>
        <div style="white-space:nowrap">${r.act}</div></div>`).join('')}</div>`
      : `<div class="card allclear">${L('لا شيء بانتظار التدقيق.', 'Nothing is waiting to be checked.')}</div>`;
    hrWireReviews($('#cl'), hrR); admWireReviews($('#cl'), admR); hrWireMoves($('#cl'), moves); mfWire($('#cl'));
  };
  $('#ca').onchange = draw; draw();
}
