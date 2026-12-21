/* SCADD Workspace — dashboards by hierarchy (v0.9).
   Every leader gets the same page for the people under them: GM → PD / FM → managers and heads →
   supervisors and analysts → ABATs, teachers and therapists. Tap a leader to go one level down. */

const TEAM_NEEDS = [
  ['to_approve', 'act', ['طلب بانتظار الاعتماد', 'طلبات بانتظار الاعتماد'], ['request waiting for approval', 'requests waiting for approval'], '#/inbox'],
  ['probation_30d', 'act', ['فترة تجربة تنتهي خلال 30 يومًا', 'فترات تجربة تنتهي خلال 30 يومًا'], ['probation ends within 30 days', 'probations end within 30 days'], null],
  ['docs_expiring', 'soon', ['وثيقة تنتهي خلال 60 يومًا', 'وثائق تنتهي خلال 60 يومًا'], ['document expires within 60 days', 'documents expire within 60 days'], '#/hr/docs'],
  ['onb_overdue', 'soon', ['بند تهيئة متأخر', 'بنود تهيئة متأخرة'], ['onboarding item overdue', 'onboarding items overdue'], null],
  ['on_leave', 'blue', ['موظف في إجازة اليوم', 'موظفون في إجازة اليوم'], ['person on leave today', 'people on leave today'], '#/absences'],
  ['absent_m', 'soon', ['يوم غياب هذا الشهر', 'أيام غياب هذا الشهر'], ['day absent this month', 'days absent this month'], '#/hr/month'],
  ['late_m', 'soon', ['تأخير هذا الشهر', 'تأخيرات هذا الشهر'], ['late arrival this month', 'late arrivals this month'], '#/hr/month'],
  ['no_feedback_30d', 'blue', ['موظف دون تغذية راجعة منذ 30 يومًا', 'موظفون دون تغذية راجعة منذ 30 يومًا'], ['person without feedback in 30 days', 'people without feedback in 30 days'], '#/forms/F11'],
  ['no_login', 'blue', ['موظف دون دخول للنظام', 'موظفون دون دخول للنظام'], ['person without a login yet', 'people without a login yet'], '#/admin/staff'],
];

/* People under a lead, in three separate groups: management, services inside the centre, and Inclusion
   (separate income and payroll). A group heading shows only when more than one group is present. */
const TEAM_MGMT = ['GM', 'PD', 'OP', 'AD', 'FM'];
const TEAM_INC = ['IH', 'IS', 'SH'];
function teamGroups(people) {
  const MG = ['MGT', 'PRG', 'OPS', 'ADM', 'FIN'];
  const isMg = (p) => TEAM_MGMT.includes(p.role_code) || MG.includes(p.dept_code);
  const isInc = (p) => TEAM_INC.includes(p.role_code) || p.dept_code === 'INC';
  const g = [['الإدارة', 'Management', people.filter(isMg)]];
  const depts = ['ABA', 'SLP', 'OT', 'SED'];
  depts.forEach((dc) => { const S0 = S.depts[dc] || {}; g.push([S0.name_ar || dc, S0.name_en || dc, people.filter((p) => !isMg(p) && !isInc(p) && p.dept_code === dc)]); });
  g.push(['خدمات أخرى في المركز', 'Other centre services', people.filter((p) => !isMg(p) && !isInc(p) && !depts.includes(p.dept_code))]);
  g.push(['الدمج (دخل ورواتب مستقلة)', 'Inclusion (separate income and payroll)', people.filter(isInc)]);
  const out = g.filter((x) => x[2].length);
  return out.length > 1 ? out : out.map((x) => ['', '', x[2]]);
}
async function viewTeam(v, sid) {
  const d = await rpc('team_dashboard', sid ? { sid } : {});
  const h = d.head || {}; const t = d.totals || {}; const people = d.everyone || d.direct || [];
  const self = !sid || sid === S.ctx.staff.id;
  const plural = (n, arr) => arr[n === 1 ? 0 : 1];
  const needs = TEAM_NEEDS.filter(([k]) => +t[k] > 0).map(([k, lvl, ar, en, href]) => {
    const n = +t[k];
    return `<a href="${href && (href !== '#/admin/staff' || isGM()) ? href : 'javascript:void 0'}"><span class="dot ${lvl}"></span><span><b>${n}</b> ${esc(T(plural(n, ar), plural(n, en)))}</span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`;
  });
  const chain = (d.chain || []).map((c) => `<a href="#/team/${c.id}">${esc(T(c.name_ar, c.name_en))}</a>`).join(` <span class="muted">${LANG === 'en' ? '›' : '‹'}</span> `);
  const roles = Object.entries(t.by_role || {}).sort((a, b) => (S.roles[a[0]]?.sort ?? 99) - (S.roles[b[0]]?.sort ?? 99));
  const signal = (p) => {
    const s = [];
    if (p.on_leave) s.push(`<span class="badge">${LI('في إجازة', 'On leave')}</span>`);
    if (p.status === 'trial') s.push(`<span class="badge b-returned">${LI('تجربة', 'Probation')}</span>`);
    if (+p.absent_m) s.push(`<span class="badge b-returned">${esc(T(`غياب ${p.absent_m}`, `${p.absent_m} absent`))}</span>`);
    if (+p.onb_overdue) s.push(`<span class="badge b-returned">${esc(T(`تهيئة متأخرة ${p.onb_overdue}`, `${p.onb_overdue} onboarding late`))}</span>`);
    if (+p.docs_expiring) s.push(`<span class="badge b-returned">${esc(T('وثيقة تنتهي قريبًا', 'Document expiring'))}</span>`);
    return s.join(' ');
  };
  v.innerHTML = `<div class="page-head"><div>
      ${chain ? `<div class="crumbs">${chain}</div>` : ''}
      <h1>${self ? L('فريقي', 'My team') : esc(T(h.name_ar, h.name_en))}</h1>
      <div class="muted">${self ? '' : roleName(h.role) + ' · '}${esc(T(`${t.team || 0} ${t.team === 1 ? 'شخص' : 'أشخاص'} تحت ${self ? 'إشرافك' : 'إشرافه'}`, `${t.team || 0} ${t.team === 1 ? 'person' : 'people'} under ${self ? 'you' : 'this lead'}`))}</div>
      <div class="sub">${L('لوحة لكل مستوى في الهيكل: اضغط على أي قائد لترى فريقه، وعلى أي موظف لترى لوحته الشخصية. مؤشرات الجلسات العيادية موجودة في نظام الجلسات.', 'One dashboard for each level of the structure: tap a lead to see their team, or a person to see their own dashboard. Clinical session indicators live in the session system.')}</div></div>
      <div class="row">${has('BA', 'QS', 'SL', 'OT', 'IH', 'IS', 'PD', 'GM') ? `<a class="btn primary" href="#/forms/F11">${LI('تغذية راجعة', 'Give feedback')}</a>` : ''}${!self ? `<a class="btn" href="#/person/${h.id}">${LI('لوحته الشخصية', 'Personal dashboard')}</a>` : ''}</div></div>
    <div class="card"><h2 style="margin-top:0">${L('ما يحتاج انتباهك', 'What needs attention')}</h2>
      ${needs.length ? `<div class="needs">${needs.join('')}</div>` : `<div class="allclear">${L('لا شيء يحتاج انتباهك في هذا الفريق.', 'Nothing needs attention in this team.')}</div>`}</div>
    ${roles.length ? `<div class="chips" style="margin:14px 0">${roles.map(([r, n]) => `<span class="chip"><b>${n}</b> ${roleName(r)}</span>`).join('')}</div>` : ''}
    ${people.length ? teamGroups(people).map(([gar, gen, list]) => `${gar ? `<h3 class="section">${L(gar, gen)}</h3>` : ''}<div class="people">${list.map((p) => `<a class="pcard" href="#/${+p.reports ? 'team' : 'person'}/${p.id}">
        <div class="pname"><b>${esc(T(p.full_name_ar, p.full_name_en))}</b><span class="muted">${roleName(p.role_code)}${+p.lvl > 1 && p.sup_ar ? ` · ${L('يتبع', 'reports to')} ${esc(T(p.sup_ar, p.sup_en))}` : ''}</span></div>
        <div class="pstats">
          ${+p.reports ? `<span><b>${p.reports}</b> ${L('في فريقه', 'in their team')}</span>` : ''}
          <span><b>${p.requests_open}</b> ${L('طلبات مفتوحة', 'open requests')}</span>
          <span><b>${p.goals_open}</b> ${L('أهداف', 'goals')}</span>
          <span><b>${p.fb_30d}</b> ${L('تغذية راجعة 30 يومًا', 'feedback, 30 days')}</span>
        </div>
        <div class="psig">${signal(p)}</div>
        <span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`).join('')}</div>`).join('')
      : `<div class="card empty">${L('لا يوجد أحد تحت هذا المستوى.', 'Nobody reports at this level.')}</div>`}`;
}

/* Small team card on a supervisor's own home page. */
async function teamCard(el) {
  try {
    const d = await rpc('team_dashboard', {}); const t = d.totals || {};
    if (!+t.team) return;
    const n = TEAM_NEEDS.reduce((a, [k, lvl]) => a + (lvl !== 'blue' && +t[k] > 0 ? 1 : 0), 0);
    el.innerHTML = `<a class="card teamlink" href="#/team"><span class="pic violet">◉</span><span><b>${L('فريقي', 'My team')}</b><span class="muted">${esc(T(`${t.team} تحت إشرافك`, `${t.team} under you`))}${n ? ' · ' + esc(T(`${n} ${n === 1 ? 'أمر يحتاج انتباهك' : 'أمور تحتاج انتباهك'}`, `${n} ${n === 1 ? 'thing needs' : 'things need'} attention`)) : ''}</span></span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`;
  } catch (_) { /* not a supervisor */ }
}
