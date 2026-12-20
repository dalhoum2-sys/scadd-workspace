/* SCADD Workspace — Problem map (v0.15).
   What kind of problems people meet, who meets them, and how long they take to close. The GM uses it to
   develop the centre and the system. The Office Manager sees the same map without restricted forms
   (grievances, incidents, resignations) and without finance; the PD sees restricted forms too.
   Daily routine forms (rounds, reports, feedback) are not problems and are left out. */

const ISSUE_DAYS = [30, 90, 365];

async function viewIssues(v, arg) {
  const days = ISSUE_DAYS.includes(+arg) ? +arg : 90;
  const d = await rpc('problem_map', { p_days: days });
  const groups = d.groups || []; const byRole = d.by_role || [];
  const max = Math.max(1, ...groups.map((g) => +g.n));
  const cats = [...new Set(byRole.map((r) => r.cat))];
  const roles = [...new Set(byRole.map((r) => r.role))];
  const cell = (role, cat) => +(byRole.find((r) => r.role === role && r.cat === cat)?.n || 0);
  const slow = groups.filter((g) => g.avg_days != null && +g.avg_days >= 3).sort((a, b) => b.avg_days - a.avg_days);
  const returned = groups.reduce((a, g) => a + +g.returned, 0);
  const go = LANG === 'en' ? '›' : '‹';
  const need = [];
  const add = (lvl, n, ar, en, href) => +n && need.push(`<a href="${href}"><span class="dot ${lvl}"></span><span><b>${n}</b> ${esc(T(ar, en))}</span><span class="go">${go}</span></a>`);
  add('act', slow.length, 'نوع مشكلة يأخذ 3 أيام أو أكثر حتى يُغلق', 'problem types take 3 days or more to close', '#/issues/' + days);
  add('soon', returned, 'طلب أُعيد إلى صاحبه لنقص فيه', 'requests were sent back for something missing', '#/records');
  add('soon', d.system, 'ملاحظة على النظام نفسه من الموظفين', 'notes from staff about the system itself', '#/records/QM-SUG');

  v.innerHTML = `<div class="page-head"><div><h1>${L('المشكلات', 'Problems')}</h1>
      <div class="muted">${esc(T(`${d.total || 0} طلبًا ومشكلة في آخر ${days} يومًا · ${d.open || 0} مفتوحة`, `${d.total || 0} requests and problems in the last ${days} days · ${d.open || 0} open`))}</div>
      <div class="sub">${L('ما يواجهه الموظفون في عملهم، مأخوذ من كل طلب ومشكلة تُرسل عبر النظام. النماذج اليومية الروتينية لا تُحسب هنا. كلما استخدم الجميع النظام صارت الصورة أدق.', 'What staff meet in their work, taken from every request and problem sent through the system. Routine daily forms are not counted. The more everyone uses the system, the truer the picture.')}</div></div>
      <div class="row"><nav class="seg" style="margin:0">${ISSUE_DAYS.map((n) => `<a class="${n === days ? 'on' : ''}" href="#/issues/${n}">${esc(T(`${n} يومًا`, `${n} days`))}</a>`).join('')}</nav>
      <a class="btn" href="#/forms/QM-SUG">${L('ملاحظة على النظام', 'Note about the system')}</a></div></div>
    ${need.length ? `<div class="card"><div class="needs">${need.join('')}</div></div>` : ''}
    <h3 class="section">${L('أنواع المشكلات', 'Kinds of problems')}</h3>
    <div class="card">${groups.length ? `<div class="tbl"><table><tr><th>${L('النوع', 'Kind')}</th><th style="width:34%"></th><th>${L('مفتوحة', 'Open')}</th><th>${L('أيام حتى الإغلاق', 'Days to close')}</th><th>${L('من يرفعها', 'Raised by')}</th></tr>
      ${groups.map((g) => `<tr><td><b>${esc(T(g.title_ar, g.title_en))}</b>${g.sub ? ` <span class="muted">· ${esc(T(g.sub.ar, g.sub.en))}</span>` : ''}${g.restricted ? ` <span class="badge">${LI('سري', 'Restricted')}</span>` : ''}</td>
        <td><div style="display:flex;align-items:center;gap:8px"><div style="height:8px;border-radius:4px;background:var(--accent,#0a84ff);width:${Math.max(4, Math.round(100 * g.n / max))}%"></div><b>${g.n}</b></div></td>
        <td>${+g.open ? `<b style="color:var(--warn)">${g.open}</b>` : '<span class="muted">0</span>'}</td>
        <td>${g.avg_days == null ? '<span class="muted">—</span>' : `<span style="${+g.avg_days >= 3 ? 'color:var(--bad);font-weight:700' : ''}">${(+g.avg_days).toFixed(1)}</span>`}</td>
        <td class="muted">${(g.roles || []).map((r) => roleName(r)).join('، ')}</td></tr>`).join('')}</table></div>`
      : `<div class="allclear">${L('لم يُرسل أي طلب أو مشكلة في هذه الفترة بعد. ستمتلئ هذه الصفحة حين يبدأ الموظفون استخدام النظام.', 'No requests or problems were sent in this period yet. This page fills once staff start using the system.')}</div>`}</div>
    ${roles.length ? `<h3 class="section">${L('من يواجه ماذا', 'Who meets what')}</h3>
    <div class="card"><div class="tbl"><table><tr><th>${L('الوظيفة', 'Role')}</th>${cats.map((c) => `<th>${CATS[c] ? L(...CATS[c]) : esc(c)}</th>`).join('')}</tr>
      ${roles.map((r) => `<tr><td><b>${roleName(r)}</b></td>${cats.map((c) => { const n = cell(r, c); return `<td>${n ? `<b>${n}</b>` : '<span class="muted">·</span>'}</td>`; }).join('')}</tr>`).join('')}</table></div></div>` : ''}`;
}
