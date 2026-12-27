/* SCADD Workspace — Problems (v0.38).
   GM 27 Dec: totals alone tell nobody what to do. The page now lists each open item: what it is, who has it now, and what the
   reader's own part is (your action, your request, or for information). The list reads submissions directly, so everyone sees only
   what the approved viewer and route roles allow (can_view); nothing is counted that the reader may not open.
   GM and PD also get the totals by kind and role (RPC problem_map) to develop the centre and the system.
   Daily routine forms (rounds, reports, feedback) and finance forms are not problems and are left out. */

const ISSUE_DAYS = [30, 90, 365];
const ISSUE_SKIP = ['F01', 'F04', 'F05', 'F06', 'F08', 'F11', 'A05', 'F12', 'A36', 'AD-FP', 'OP-EVT', 'OP-EVS', 'OP-INS', 'CH-INT'];
const issueAsk = (s) => !!S.forms[s.form_code] && !ISSUE_SKIP.includes(s.form_code) && S.forms[s.form_code].category !== 'finance';

/* One line per item; it opens to the full details and the route. */
function issueRow(s, part, lv) {
  const f = S.forms[s.form_code]; const val = (x) => (x.type === 'client' ? '' : showVal(x, s.data[x.key], s.data));
  const kid = f.fields.find((x) => x.type === 'client' && s.data[x.key]); const c = kid && (S.cases || []).find((x) => x.client_id === s.data[kid.key]);
  const kind = f.fields.find((x) => x.type === 'select' && s.data[x.key]); const text = f.fields.find((x) => ['textarea', 'text'].includes(x.type) && s.data[x.key]);
  const open = ['submitted', 'in_review'].includes(s.status); const st = f.route[s.step];
  const who = (role) => (S.staff || []).filter((y) => y.status !== 'left' && y.role_code === role);
  const nmOf = (id) => esc(T(staffName(id), staffNameEn(id) || staffName(id)));
  const holder = s.status === 'returned' ? nmOf(s.submitted_by) : open && st ? (who(st.role).length === 1 ? nmOf(who(st.role)[0].id) : S.roles[st.role] ? roleName(st.role) : L(st.label_ar, st.label_en)) : '';
  const age = Math.floor((Date.now() - new Date(s.created_at)) / 86400000);
  const ago = age < 1 ? L('اليوم', 'today') : age === 1 ? L('منذ يوم', '1 day ago') : age === 2 ? L('منذ يومين', '2 days ago') : L(`منذ ${age} ${age < 11 ? 'أيام' : 'يومًا'}`, `${age} days ago`);
  return `<details class="is"><summary><span class="dot ${lv}"></span><span class="is-t"><b>${L(f.title_ar, f.title_en)}${kind ? ` · ${val(kind)}` : ''}</b>${kid ? ` <span>${c ? cname(c) : `<bdi>${esc(s.data[kid.key + '_no'] || '')}</bdi>`}</span>` : ''}
      ${text ? `<em>${esc(String(s.data[text.key]).slice(0, 140))}</em>` : ''}</span>
      <span class="is-w">${holder ? `${L('الآن عند', 'Now with')} <b>${holder}</b>` : badge(s.status)}<small>${ago}</small></span></summary>
    <div class="is-b">${part ? `<p class="is-p">${part}</p>` : ''}
      <div class="kv">${f.fields.filter((x) => s.data[x.key] != null && s.data[x.key] !== '').map((x) => `<div class="k">${L(x.label_ar, x.label_en)}</div><div>${x.type === 'client' ? (c ? cname(c) : `<bdi>${esc(s.data[x.key + '_no'] || '—')}</bdi>`) : val(x)}</div>`).join('')}
        <div class="k">${L('رفعه', 'Raised by')}</div><div>${nmOf(s.submitted_by)} · <bdi>${fmtDate(s.created_at)}</bdi> · <bdi>${esc(s.ref_no || '')}</bdi></div>
        ${f.route.length ? `<div class="k">${L('المسار', 'Route')}</div><div>${f.route.map((x, n) => { const t = L(x.label_ar, x.label_en); return open && n === s.step ? `<b>${t}</b>` : `<span class="muted">${t}</span>`; }).join(LANG === 'en' ? ' → ' : ' ← ')}</div>` : ''}</div>
      <a class="btn small ${lv === 'act' ? 'primary' : ''}" href="#/sub/${s.id}">${lv === 'act' ? LI('افتح واتخذ الإجراء', 'Open and act') : LI('افتح السجل أو أضف تعليقًا', 'Open the record or comment')}</a></div></details>`;
}
async function issueList() {
  const since = addDays(today(), -90); await loadCases().catch(() => []);
  const [r, inbox] = await Promise.all([sb.from('submissions').select('*').or(`status.in.(submitted,in_review,returned),created_at.gte.${since}`).not('status', 'in', '(draft,cancelled)').order('created_at', { ascending: false }).limit(1000), rpc('my_inbox').catch(() => [])]);
  if (r.error) throw r.error;
  const me = S.ctx.staff.id; const mineNow = new Set((inbox || []).map((x) => x.id)); const all = r.data.filter(issueAsk);
  const open = all.filter((s) => ['submitted', 'in_review', 'returned'].includes(s.status)), closed = all.filter((s) => !open.includes(s));
  const act = [], own = [], info = [];
  open.forEach((s) => {
    const later = S.forms[s.form_code].route.slice(s.step + 1).some((x) => has(x.role));
    if (mineNow.has(s.id)) act.push(issueRow(s, L('الدور عليك الآن.', 'It is your turn now.'), 'act'));
    else if (s.submitted_by === me && s.status === 'returned') act.push(issueRow(s, L('أُعيد إليك لاستكماله.', 'It was returned to you to complete.'), 'act'));
    else if (s.submitted_by === me) own.push(issueRow(s, L('هذا طلبك. لا إجراء مطلوب منك الآن.', 'This is your request. Nothing is needed from you now.'), 'soon'));
    else info.push(issueRow(s, later ? L('للاطلاع الآن، وسيصل إليك بعد هذه الخطوة.', 'For information now; it reaches you after this step.') : L('للاطلاع فقط: القرار ليس من صلاحياتك. يمكنك إضافة تعليق إن كانت لديك معلومة.', 'For information only: the decision is not yours. You can add a comment if you know something.'), ''));
  });
  const box = (ar, en, z) => (z.length ? `<h3 class="section">${L(ar, en)} · ${z.length}</h3><div class="card is-l">${z.join('')}</div>` : '');
  return { open: open.length, act: act.length, html: `${open.length ? '' : `<div class="card"><div class="allclear">${L('لا مشكلات مفتوحة.', 'No open problems.')}</div></div>`}
    ${box('مطلوب منك', 'Needs you', act)}${box('طلباتك عند غيرك', 'Your requests, with others', own)}${box('للاطلاع', 'For information', info)}
    ${closed.length ? `<details class="is-c"><summary>${L(`أُغلقت في آخر 90 يومًا · ${closed.length}`, `Closed in the last 90 days · ${closed.length}`)}</summary><div class="card is-l">${closed.map((s) => issueRow(s, '', '')).join('')}</div></details>` : ''}` };
}

async function viewIssues(v, arg) {
  const days = ISSUE_DAYS.includes(+arg) ? +arg : 90;
  const q = await issueList(); const wide = has('GM', 'PD'); const note = `<a class="btn" href="#/forms/QM-SUG">${L('ملاحظة على النظام', 'Note about the system')}</a>`;
  const head = `<div class="page-head"><div><h1>${L('المشكلات', 'Problems')}</h1><div class="muted">${L(`${q.open} مفتوحة · ${q.act ? `${q.act} مطلوبة منك` : 'لا شيء مطلوب منك الآن'}`, `${q.open} open · ${q.act ? `${q.act} need you` : 'nothing needs you now'}`)}</div></div><div class="row">${note}</div></div>`;
  if (!wide) { v.innerHTML = head + q.html; return; }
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

  v.innerHTML = `${head}${q.html}
    <div class="page-head" style="margin-top:28px"><div><h2 style="margin:0">${L('الصورة العامة', 'The overall picture')}</h2><div class="muted">${esc(T(`${d.total || 0} طلبًا ومشكلة في آخر ${days} يومًا · ${d.open || 0} مفتوحة`, `${d.total || 0} requests and problems in the last ${days} days · ${d.open || 0} open`))}</div></div>
      <nav class="seg" style="margin:0">${ISSUE_DAYS.map((n) => `<a class="${n === days ? 'on' : ''}" href="#/issues/${n}">${esc(T(`${n} يومًا`, `${n} days`))}</a>`).join('')}</nav></div>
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
