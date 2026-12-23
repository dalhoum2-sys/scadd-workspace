/* SCADD Workspace — Operations board (v0.14).
   For the Operations Manager (and PD / GM): where every open request stands, who holds it and for
   how long; which daily operations forms are done today; who is (not) using the system yet.
   Red means someone must act. In the first months the red flags exist to make the system the only way of working.
   Grievances, resignations, incidents and other restricted forms never appear here. */

const OPS_DAILY = [
  // code, ar, en, due hour (Sun–Thu), due hour (Sat)
  ['F01', 'جولة الصباح', 'Morning round', 10, 10],
  ['F06', 'ضبط الجلسات اليومي', 'Daily session control', 11, 11],
  ['F08', 'جاهزية الغرف', 'Room readiness', 10, 10],
  ['F04', 'ملخص الجولات', 'Rounds summary', 15, 13],
  ['F05', 'تقرير نهاية اليوم', 'End-of-day report', 17, 14],
];
const OPS_RED_DAYS = 3; // an open request untouched for 3 days or more is red; 2 days is amber

function opsAge(days) {
  const d = +days || 0;
  if (d === 0) return T('اليوم', 'today');
  if (d === 1) return T('منذ يوم', '1 day');
  if (d === 2) return T('منذ يومين', '2 days');
  return T(`منذ ${d} أيام`, `${d} days`);
}

async function viewOps(v) {
  const d = await rpc('ops_board');
  const now = new Date(); const dow = now.getDay(); const hr = now.getHours() + now.getMinutes() / 60;
  const workday = dow !== 5; const sat = dow === 6;
  const go = LANG === 'en' ? '›' : '‹';
  const stuck = d.stuck || [];
  const red = stuck.filter((s) => +s.days >= OPS_RED_DAYS);
  const noHolder = stuck.filter((s) => !s.holder_id);

  // Daily operations forms
  const daily = OPS_DAILY.map(([c, ar, en, due, dueSat]) => {
    const n = +(d.daily || {})[c] || 0; const late = workday && !n && hr >= (sat ? dueSat : due);
    return { c, ar, en, n, late, due: sat ? dueSat : due };
  });
  const lateForms = daily.filter((x) => x.late);

  // System use
  const weekAgo = Date.now() - 7 * 864e5;
  const usage = (d.usage || []).map((u) => ({ ...u, lvl: !u.has_login ? 'blue' : !u.last_in ? 'act' : new Date(u.last_in).getTime() < weekAgo ? 'soon' : 'ok' }));
  const neverIn = usage.filter((u) => u.lvl === 'act'); const idle = usage.filter((u) => u.lvl === 'soon');
  const noLogin = usage.filter((u) => u.lvl === 'blue');
  const cal = d.calendar || {};

  const need = [];
  const add = (lvl, n, ar, en, href) => n && need.push(`<a href="${href}"><span class="dot ${lvl}"></span><span><b>${n}</b> ${esc(T(ar, en))}</span><span class="go">${go}</span></a>`);
  add('act', red.length, `${red.length === 1 ? 'طلب واقف' : 'طلبات واقفة'} ${OPS_RED_DAYS} أيام أو أكثر`, `${red.length === 1 ? 'request' : 'requests'} stuck ${OPS_RED_DAYS} days or more`, '#/ops#stuck');
  add('act', lateForms.length, `${lateForms.length === 1 ? 'نموذج يومي متأخر' : 'نماذج يومية متأخرة'} اليوم`, `daily ${lateForms.length === 1 ? 'form is' : 'forms are'} late today`, '#/ops#daily');
  add('act', +cal.not_closed, `${+cal.not_closed === 1 ? 'موعد انتهى ولم يُغلق' : 'مواعيد انتهت ولم تُغلق'} (تم، لم يحضر، أُلغي)`, `${+cal.not_closed === 1 ? 'appointment ended and is' : 'appointments ended and are'} not closed (done, no-show, cancelled)`, '#/cal');
  add('act', neverIn.length, `${neverIn.length === 1 ? 'موظف لديه حساب ولم يدخل أبدًا' : 'موظفون لديهم حسابات ولم يدخلوا أبدًا'}`, `${neverIn.length === 1 ? 'person has a login and never signed in' : 'people have a login and never signed in'}`, '#/ops#use');
  add('soon', idle.length, `${idle.length === 1 ? 'موظف لم يدخل منذ أسبوع' : 'موظفون لم يدخلوا منذ أسبوع'}`, `${idle.length === 1 ? 'person has not signed in for a week' : 'people have not signed in for a week'}`, '#/ops#use');
  add('soon', noHolder.length, `${noHolder.length === 1 ? 'طلب لا يعرف النظام من يحمله' : 'طلبات لا يعرف النظام من يحملها'}`, `${noHolder.length === 1 ? 'request has' : 'requests have'} no known holder`, '#/ops#stuck');
  add('soon', +d.cases_no_supervisor, `${+d.cases_no_supervisor === 1 ? 'طفل دون مشرف محدد' : 'أطفال دون مشرف محدد'}`, `${+d.cases_no_supervisor === 1 ? 'child has' : 'children have'} no supervisor set`, '#/cases');
  if (has('GM', 'AD', 'PD')) add('soon', +d.docs_pending, `${+d.docs_pending === 1 ? 'وثيقة رفعها موظف بانتظار التدقيق' : 'وثائق رفعها الموظفون بانتظار التدقيق'}`, `${+d.docs_pending === 1 ? 'document uploaded by staff waits' : 'documents uploaded by staff wait'} to be checked`, has('GM', 'AD') ? '#/check' : '#/ops');

  const stuckRow = (s) => {
    const lvl = +s.days >= OPS_RED_DAYS ? 'act' : +s.days >= 2 ? 'soon' : '';
    const holder = s.holder_id ? esc(T(s.holder_ar, s.holder_en)) : `<span class="muted">${L('غير محدد', 'nobody set')}</span>`;
    return `<a href="#/sub/${s.id}"><span class="dot ${lvl}"></span><span><b>${esc(T(s.title_ar, s.title_en))}</b> <span class="muted">${esc(s.ref_no || '')}</span><br>
      <span class="muted">${L('عند', 'With')} ${holder} · ${esc(T(s.step_ar, s.step_en) || '')} · ${L('من', 'from')} ${esc(T(s.from_ar, s.from_en) || '')}</span></span>
      <span class="go" style="font-size:14px;white-space:nowrap">${esc(opsAge(s.days))}</span></a>`;
  };
  const useRow = (u) => `<tr data-lvl="${u.lvl}"><td><span class="dot ${u.lvl === 'ok' ? '' : u.lvl}" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${u.lvl === 'act' ? 'var(--bad)' : u.lvl === 'soon' ? 'var(--warn)' : u.lvl === 'ok' ? 'var(--ok)' : 'var(--faint)'}"></span></td>
      <td>${esc(T(u.name_ar, u.name_en))}</td><td class="muted">${roleName(u.role)}</td>
      <td>${!u.has_login ? L('لا يوجد حساب', 'No login') : u.last_in ? esc(fmtDate(u.last_in.slice(0, 10))) : `<b style="color:var(--bad)">${L('لم يدخل بعد', 'Never')}</b>`}</td>
      <td>${+u.sent_7d || '<span class="muted">0</span>'}</td></tr>`;
  const order = { act: 0, soon: 1, blue: 2, ok: 3 };

  v.innerHTML = `<div class="page-head"><div><h1>${L('سير العمليات', 'Operations')}</h1>
      <div class="muted">${esc(T(`${stuck.length} طلبًا مفتوحًا · ${cal.today || 0} موعدًا اليوم`, `${stuck.length} open requests · ${cal.today || 0} appointments today`))}</div>
      <div class="sub">${L(`الأحمر يعني أن أحدًا يجب أن يتصرف الآن. الطلب الذي لم يتحرك ${OPS_RED_DAYS} أيام يصبح أحمر. التظلمات والاستقالات والحوادث لا تظهر هنا، وتراها مديرة البرامج والمدير العام فقط.`, `Red means someone must act now. A request that has not moved for ${OPS_RED_DAYS} days turns red. Grievances, resignations and incidents never show here; only the Program Director and the General Manager see them.`)}</div></div>
      <div class="row"><a class="btn primary" href="#/forms/F01">${L('جولة الصباح', 'Morning round')}</a><a class="btn" href="#/forms/F02">${L('مشكلة تشغيلية', 'Operational issue')}</a><a class="btn" href="#/hours">${L('الساعات والحضور', 'Hours and attendance')}</a><a class="btn" href="#/evals">${L('نتائج التقييمات', 'Evaluation results')}</a></div></div>
    <div class="card"><h2 style="margin-top:0">${L('ما يحتاج تدخلًا', 'What needs action')}</h2>
      ${need.length ? `<div class="needs">${need.join('')}</div>` : `<div class="allclear">${L('كل شيء يسير كما يجب.', 'Everything is moving as it should.')}</div>`}</div>
    <h3 class="section" id="daily">${L('نماذج اليوم', 'Today\'s forms')}</h3>
    <div class="vital" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${daily.map((x) => `<a href="#/forms/${x.c}" style="${x.late ? 'box-shadow:inset 0 0 0 2px var(--bad)' : ''}"><b style="${x.late ? 'color:var(--bad)' : x.n ? 'color:var(--ok)' : ''}">${x.n ? '✓' : x.late ? '!' : '–'}</b><span>${esc(T(x.ar, x.en))}${x.late ? ' · ' + esc(T(`كان مطلوبًا قبل ${x.due}:00`, `due by ${x.due}:00`)) : ''}</span></a>`).join('')}</div>
    <h3 class="section" id="stuck">${L('أين يقف كل طلب', 'Where each request stands')}</h3>
    <div class="card">${stuck.length ? `<div class="needs">${[...stuck].sort((a, b) => b.days - a.days).map(stuckRow).join('')}</div>` : `<div class="allclear">${L('لا توجد طلبات مفتوحة.', 'No open requests.')}</div>`}</div>
    <h3 class="section" id="use">${L('من يستخدم النظام', 'Who uses the system')}</h3>
    <div class="card"><div class="muted" style="margin-bottom:8px">${esc(T(`${usage.length - noLogin.length} لديهم حساب · ${neverIn.length} لم يدخلوا أبدًا · ${idle.length} لم يدخلوا منذ أسبوع · ${noLogin.length} دون حساب`, `${usage.length - noLogin.length} have a login · ${neverIn.length} never signed in · ${idle.length} not this week · ${noLogin.length} without a login`))}</div>
      <div class="tbl" style="max-height:480px"><table><thead><tr><th></th><th>${L('الموظف', 'Person')}</th><th>${L('الوظيفة', 'Role')}</th><th>${L('آخر دخول', 'Last sign-in')}</th><th>${L('طلبات في 7 أيام', 'Sent in 7 days')}</th></tr></thead>
      <tbody>${[...usage].sort((a, b) => order[a.lvl] - order[b.lvl]).map(useRow).join('')}</tbody></table></div></div>
    <div class="card" style="margin-top:14px"><b>${L('وسائل التواصل الاجتماعي', 'Social media')}</b>
      <div class="muted">${L('لا يوجد بعد مصدر بيانات للنشر في النظام. يُسجَّل كل منشور الآن عبر نموذج متابعة مهمة تشغيلية (F03) حتى يُضاف سجل النشر.', 'There is no publishing log in the system yet. Record each post with the operational task follow-up form (F03) until a publishing log is added.')}</div></div>`;
  v.querySelectorAll('a[href^="#/ops#"]').forEach((a) => a.onclick = (e) => { e.preventDefault(); document.getElementById(a.getAttribute('href').split('#')[2])?.scrollIntoView({ behavior: 'smooth' }); });
}
