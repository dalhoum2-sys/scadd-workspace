/* SCADD Workspace — HR records module (سجل الموارد البشرية)
   Staff master record (hr_person), private contact data, review queue, exits and returns.
   Read: GM, PD, AD, FM · Write: GM, AD · Contact data: GM, AD · Finance review items: GM, FM. */
'use strict';

const HR_STATUS = {
  active: ['على رأس العمل', 'Active'], suspended: ['موقوف مؤقتًا', 'Suspended'],
  ended: ['انتهت الخدمة', 'Service ended'], consultant: ['مستشار متعاقد', 'Consultant'],
};
const HR_TYPE = {
  employee: ['موظف', 'Employee'], consultant: ['مستشار', 'Consultant'], shared_identity: ['بند مشترك', 'Shared payroll line'],
  history: ['سجل رواتب سابق', 'Earlier payroll only'], directory_only: ['دليل الموظفين فقط', 'Staff directory only'],
};
const HR_SEEN = {
  nov_payroll: ['كشف رواتب نوفمبر', 'November payroll'], earlier_payroll: ['كشف سابق', 'Earlier payroll'],
  directory: ['دليل الموظفين', 'Staff directory'], manual: ['إدخال يدوي', 'Manual entry'],
};
const HR_RV = { open: ['مفتوح', 'Open'], in_progress: ['قيد المتابعة', 'In progress'], closed: ['مغلق', 'Closed'] };
const HR_PREC = { exact: ['دقيق', 'Exact'], month: ['الشهر فقط', 'Month only'], year: ['السنة فقط', 'Year only'], unknown: ['غير معروف', 'Unknown'] };

const hrCanRead = () => has('GM', 'PD', 'AD', 'FM');
const hrCanWrite = () => has('GM', 'AD');
const hrLbl = (map, k) => (map[k] ? LI(map[k][0], map[k][1]) : '—');
const hrStatusBadge = (p) => p.hr_status
  ? `<span class="badge ${p.hr_status === 'active' ? 'b-approved' : p.hr_status === 'ended' ? '' : 'b-in_review'}">${LI(...HR_STATUS[p.hr_status])}</span>`
  : `<span class="badge b-returned">${LI('غير معتمد', 'Unconfirmed')}</span>${p.proposed_status ? `<div class="sub">${L('المقترح: ' + HR_STATUS[p.proposed_status][0], 'Proposed: ' + HR_STATUS[p.proposed_status][1])}</div>` : ''}`;
const hrRvBadge = (s) => `<span class="badge ${s === 'closed' ? 'b-approved' : s === 'in_progress' ? 'b-in_review' : 'b-returned'}">${LI(...HR_RV[s])}</span>`;
const hrName = (p) => p ? L(p.full_name_ar, p.full_name_en || '') : '—';

async function hrLoad() {
  const [P, R, M] = await Promise.all([
    sb.from('hr_person').select('*').order('staff_no'),
    sb.from('hr_review').select('*').order('ref'),
    sb.from('hr_movement').select('*').order('ref'),
  ]);
  for (const x of [P, R, M]) if (x.error) throw x.error;
  return { people: P.data || [], reviews: R.data || [], moves: M.data || [] };
}

async function viewHR(v, tab, arg) {
  if (!hrCanRead()) throw new Error('NOT_ALLOWED');
  tab = tab || 'register';
  if (tab === 'p') return viewHRPerson(v, arg);
  const d = await hrLoad();
  if (tab === 'review' || tab === 'moves') { location.replace('#/check'); return; }
  const eff = (p) => p.hr_status || p.proposed_status;
  const current = d.people.filter((p) => ['active', 'suspended', 'consultant'].includes(eff(p)));
  const month = ['month', 'attendance', 'leave'].includes(tab);
  const head = month ? ['هذا الشهر', 'This month', 'الحضور من ملف البصمة والإجازات وأرصدتها.', 'Attendance from the fingerprint file, leave and balances.']
    : tab === 'docs' ? ['الوثائق والتراخيص', 'Documents and licences', 'العقود والرخص والشهادات وتواريخ انتهائها.', 'Contracts, licences and certificates with their expiry dates.']
    : ['الموظفون', 'Staff', 'الملف الرئيسي لكل من عمل في سكاد. لا تُعتمد حالة أي ملف إلا بمرجع إثبات (عقد، كشف، كتاب).', 'The master file for everyone who has worked at SCADD. No status is confirmed without a supporting reference (contract, payroll, letter).'];
  v.innerHTML = `<div class="page-head"><div><h1>${L(head[0], head[1])}</h1><div class="sub">${L(head[2], head[3])}</div></div>
    ${!month && tab !== 'docs' && hrCanWrite() ? `<button class="btn primary" id="hrNew">${LI('ملف جديد', 'New file')}</button>` : ''}</div>
  ${!month && tab !== 'docs' ? `<p class="muted" style="margin:-6px 0 14px">${L(`${current.length} موظفين حاليين، و${d.people.length - current.length} ملفات سابقة أو للمراجعة.`, `${current.length} current staff, and ${d.people.length - current.length} past files or files to review.`)}</p>` : ''}
  <div id="hrb"></div>`;
  if ($('#hrNew')) $('#hrNew').onclick = () => hrPersonModal(null);
  const b = $('#hrb');
  if (month) {
    const m = /^\d{4}-\d{2}$/.test(arg || '') ? arg : today().slice(0, 7);
    b.innerHTML = `<div id="hm1"></div><h2 style="margin-top:30px">${L('الإجازات والأرصدة', 'Leave and balances')}</h2><div id="hm2"></div>`;
    await hrAttendance($('#hm1'), d, m); await hrLeave($('#hm2'), d, m.slice(0, 4));
  }
  else if (tab === 'register') hrRegister(b, d);
  else if (tab === 'docs') await hrDocs(b, d);
}

function hrRegister(b, d) {
  const rvCount = {}; d.reviews.forEach((r) => { if (r.status !== 'closed') rvCount[r.person_id] = (rvCount[r.person_id] || 0) + 1; });
  const depts = [...new Set(d.people.map((p) => p.dept_code).filter(Boolean))];
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
      <input type="search" id="hq" placeholder="بحث بالاسم أو الرمز · Search name or code" style="flex:2;min-width:200px">
      <select id="hs" style="flex:1"><option value="current">الحاليون (معتمد أو مقترح) · Current</option><option value="unconf">غير معتمدة · Unconfirmed</option><option value="past">السابقون · Past</option><option value="">الكل · All</option></select>
      <select id="hd" style="flex:1"><option value="">كل الأقسام · All departments</option>${depts.map((c) => `<option value="${c}">${esc(S.depts[c]?.name_ar || c)}</option>`).join('')}</select>
    </div></div><div id="hrt"></div>`;
  const draw = () => {
    const q = $('#hq').value.trim().toLowerCase(), st = $('#hs').value, dp = $('#hd').value;
    const rows = d.people.filter((p) => {
      const e = p.hr_status || p.proposed_status;
      if (st === 'current' && !['active', 'suspended', 'consultant'].includes(e)) return false;
      if (st === 'past' && e !== 'ended') return false;
      if (st === 'unconf' && p.hr_status) return false;
      if (dp && p.dept_code !== dp) return false;
      if (q && !`${p.full_name_ar} ${p.full_name_en || ''} ${p.staff_no} ${(p.legacy_codes || []).join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
    $('#hrt').innerHTML = rows.length ? `<div class="sub" style="margin-bottom:6px">${L(`${rows.length} ملف`, `${rows.length} files`)}</div><div class="tbl"><table>
      <tr><th>${L('الرمز', 'Code')}</th><th>${L('الاسم', 'Name')}</th><th>${L('القسم والمسمى', 'Department and title')}</th><th>${L('التعيين', 'Hired')}</th><th>${L('الحالة', 'Status')}</th><th>${L('متابعات', 'Reviews')}</th><th>${L('مساحة العمل', 'Workspace')}</th></tr>
      ${rows.map((p) => `<tr class="click" data-p="${p.id}"><td class="ltr">${esc(p.staff_no)}<div class="sub">${esc((p.legacy_codes || []).join(', '))}</div></td>
        <td>${hrName(p)}<div class="sub">${hrLbl(HR_TYPE, p.record_type)}</div></td>
        <td>${deptName(p.dept_code)}<div class="sub">${esc(p.job_title_ar || '')}</div></td>
        <td>${fmtDate(p.hire_date)}${p.end_date ? `<div class="sub">${L('النهاية ' + p.end_date, 'End ' + p.end_date)}</div>` : ''}</td>
        <td>${hrStatusBadge(p)}</td><td>${rvCount[p.id] ? `<span class="badge b-returned">${rvCount[p.id]}</span>` : '—'}</td>
        <td>${p.staff_id ? `<span class="badge b-approved">${LI('مربوط', 'Linked')}</span>` : '—'}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا ملفات مطابقة.', 'No matching files.')}</div>`;
    $('#hrt').querySelectorAll('[data-p]').forEach((r) => r.onclick = () => (location.hash = `#/hr/p/${r.dataset.p}`));
  };
  ['#hq', '#hs', '#hd'].forEach((s) => ($(s).oninput = draw));
  draw();
}

function hrReviewTable(list, people, withPerson = true) {
  return list.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th>${withPerson ? `<th>${L('الموظف', 'Staff')}</th>` : ''}<th>${L('الموضوع', 'Topic')}</th><th>${L('ما يجب التحقق منه', 'What to check')}</th><th>${L('الجهة', 'Owner')}</th><th>${L('الحالة', 'Status')}</th><th></th></tr>
    ${list.map((r) => { const p = people.find((x) => x.id === r.person_id); return `<tr class="click" data-rec="hr_review:${r.id}"><td class="ltr">${esc(r.ref)}${r.legacy_ref ? `<div class="sub">${esc(r.legacy_ref)}</div>` : ''}</td>
      ${withPerson ? `<td>${p ? `<a href="#/hr/p/${p.id}">${esc(T(p.full_name_ar, p.full_name_en))}</a><div class="sub ltr">${esc(p.staff_no)}</div>` : '—'}</td>` : ''}
      <td>${esc(r.topic)}</td><td style="max-width:420px">${esc(r.what_to_check)}${r.status === 'closed' ? `<div class="sub">${L('أُغلق ' + fmtDate(r.closed_on) + ' · المرجع: ' + (r.closing_ref || ''), 'Closed ' + fmtDate(r.closed_on) + ' · Ref: ' + (r.closing_ref || ''))}${r.closing_note ? ' · ' + esc(r.closing_note) : ''}</div>` : ''}</td>
      <td>${r.owner === 'FIN' ? LI('المالية', 'Finance') : LI('الموارد البشرية', 'HR')}</td><td>${hrRvBadge(r.status)}</td>
      <td style="white-space:nowrap">${r.status !== 'closed' ? `<button class="btn small" data-rvp="${r.id}">${LI('قيد المتابعة', 'In progress')}</button> <button class="btn small ok" data-rvc="${r.id}">${LI('إغلاق', 'Close')}</button>` : ''}</td></tr>`; }).join('')}</table></div>`
    : `<div class="empty">${L('لا متابعات.', 'No review items.')}</div>`;
}
function hrWireReviews(root, reviews) {
  root.querySelectorAll('[data-rvp]').forEach((x) => x.onclick = async () => {
    const { error } = await sb.from('hr_review').update({ status: 'in_progress' }).eq('id', x.dataset.rvp);
    if (error) return toast(errMsg(error), true); toast(L('تم', 'Done')); route();
  });
  root.querySelectorAll('[data-rvc]').forEach((x) => x.onclick = () => {
    const r = reviews.find((y) => y.id === x.dataset.rvc);
    S.recNext = { t: 'hr_review', id: r.id };
    modal(`<h2>${L('إغلاق متابعة', 'Close review item')} <span class="badge ltr">${esc(r.ref)}</span></h2><p>${esc(r.what_to_check)}</p><form id="rcf" class="form">
      <div class="field"><label class="lbl">${L('مرجع الإثبات (عقد، كشف، كتاب، رقم مراسلة)', 'Supporting reference (contract, payroll, letter, correspondence no.)')} *</label><input type="text" name="closing_ref" required></div>
      <div class="field"><label class="lbl">${L('نتيجة المراجعة', 'Outcome')}</label><textarea name="closing_note" rows="3"></textarea></div>
      <div class="field"><label class="lbl">${L('تاريخ الإغلاق', 'Closed on')}</label><input type="date" name="closed_on" value="${today()}" required></div>
      <div class="note">${L('عدّل الملف نفسه أولًا إن كانت النتيجة تغيّر بياناته.', 'Update the file itself first if the outcome changes its details.')}</div>
      <div class="row"><button class="btn primary">${LI('إغلاق', 'Close item')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#rcf').onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      const { error } = await sb.from('hr_review').update({ status: 'closed', closing_ref: f.closing_ref.trim(), closing_note: f.closing_note || null, closed_on: f.closed_on }).eq('id', r.id);
      if (error) return toast(errMsg(error), true); closeModal(); toast(L('أُغلقت', 'Closed')); route();
    };
  });
}
function hrReviewModal(personId, people) {
  modal(`<h2>${L('متابعة جديدة', 'New review item')}</h2><form id="nrf" class="form">
    <div class="field"><label class="lbl">${L('الموظف', 'Staff')}</label><select name="person_id"><option value="">—</option>${people.map((p) => `<option value="${p.id}" ${p.id === personId ? 'selected' : ''}>${esc(p.staff_no)} · ${esc(T(p.full_name_ar, p.full_name_en))}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('الموضوع', 'Topic')} *</label><input type="text" name="topic" required></div>
    <div class="field"><label class="lbl">${L('ما يجب التحقق منه', 'What to check')} *</label><textarea name="what_to_check" rows="3" required></textarea></div>
    <div class="field"><label class="lbl">${L('الجهة المسؤولة', 'Owner')}</label><select name="owner"><option value="HR">الموارد البشرية · HR</option>${has('GM', 'FM') ? '<option value="FIN">المالية · Finance</option>' : ''}</select></div>
    <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#nrf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries()); f.person_id = f.person_id || null;
    const { error } = await sb.from('hr_review').insert(f);
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
  };
}
function hrReviewList(b, d) {
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
    <select id="rs"><option value="open">المفتوحة · Open</option><option value="closed">المغلقة · Closed</option><option value="">الكل · All</option></select>
    <select id="rt"><option value="">كل المواضيع · All topics</option>${[...new Set(d.reviews.map((r) => r.topic))].map((t) => `<option>${esc(t)}</option>`).join('')}</select>
    <span class="spacer"></span>${hrCanWrite() || has('FM') ? `<button class="btn" id="rn">${LI('متابعة جديدة', 'New item')}</button>` : ''}</div></div><div id="rl"></div>`;
  const draw = () => {
    const s = $('#rs').value, t = $('#rt').value;
    const list = d.reviews.filter((r) => (!s || (s === 'open' ? r.status !== 'closed' : r.status === 'closed')) && (!t || r.topic === t));
    $('#rl').innerHTML = hrReviewTable(list, d.people); hrWireReviews($('#rl'), d.reviews);
  };
  $('#rs').onchange = draw; $('#rt').onchange = draw; if ($('#rn')) $('#rn').onclick = () => hrReviewModal(null, d.people);
  draw();
}

function hrMovesTable(list, people, withPerson = true) {
  return list.length ? `<div class="tbl"><table><tr><th>${L('الرقم', 'No.')}</th>${withPerson ? `<th>${L('الموظف', 'Staff')}</th>` : ''}<th>${L('البدء', 'Start')}</th><th>${L('الخروج', 'Exit')}</th><th>${L('العودة', 'Return')}</th><th>${L('القراءة الأولية', 'Initial reading')}</th><th>${L('آخر يوم معتمد', 'Approved last day')}</th><th></th></tr>
    ${list.map((m) => { const p = people.find((x) => x.id === m.person_id); return `<tr class="click" data-rec="hr_movement:${m.id}"><td class="ltr">${esc(m.ref)}</td>
      ${withPerson ? `<td>${p ? `<a href="#/hr/p/${p.id}">${esc(T(p.full_name_ar, p.full_name_en))}</a>` : '—'}</td>` : ''}
      <td>${esc(m.start_text || '—')}</td><td>${m.exit_date ? fmtDate(m.exit_date) : esc(m.exit_text || '—')}</td><td>${fmtDate(m.return_date)}</td>
      <td>${esc(m.review_status || '')}<div class="sub" style="max-width:380px">${esc(m.explanation || '')}</div></td>
      <td>${m.approved_last_day ? `${fmtDate(m.approved_last_day)}<div class="sub">${esc(m.approval_ref)}</div>` : `<span class="badge b-returned">${LI('بانتظار الإثبات', 'Awaiting proof')}</span>`}</td>
      <td>${hrCanWrite() && !m.approved_last_day ? `<button class="btn small ok" data-mv="${m.id}">${LI('اعتماد', 'Approve')}</button>` : ''}</td></tr>`; }).join('')}</table></div>`
    : `<div class="empty">${L('لا حالات.', 'No cases.')}</div>`;
}
function hrWireMoves(root, moves) {
  root.querySelectorAll('[data-mv]').forEach((x) => x.onclick = () => {
    const m = moves.find((y) => y.id === x.dataset.mv);
    S.recNext = { t: 'hr_movement', id: m.id };
    modal(`<h2>${L('اعتماد آخر يوم عمل', 'Approve last working day')} <span class="badge ltr">${esc(m.ref)}</span></h2><form id="mvf" class="form">
      <div class="field"><label class="lbl">${L('آخر يوم عمل معتمد', 'Approved last working day')} *</label><input type="date" name="approved_last_day" required value="${esc(m.exit_date || '')}"></div>
      <div class="field"><label class="lbl">${L('مرجع الاعتماد (استقالة، براءة ذمة، مخالصة، كتاب)', 'Approval reference (resignation, clearance, settlement, letter)')} *</label><input type="text" name="approval_ref" required></div>
      <div class="note">${L('بعد الاعتماد حدّث تاريخ نهاية الخدمة وحالة الملف من صفحة الموظف.', 'After approving, update the end date and status on the staff file.')}</div>
      <div class="row"><button class="btn primary">${LI('اعتماد', 'Approve')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#mvf').onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      const { error } = await sb.from('hr_movement').update({ approved_last_day: f.approved_last_day, approval_ref: f.approval_ref.trim() }).eq('id', m.id);
      if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الاعتماد', 'Approved')); route();
    };
  });
}
function hrMovesList(b, d) {
  b.innerHTML = `<div class="note">${L('حالات الخروج والعودة كما وردت في السجلات حتى 8 ديسمبر 2026. اعتمد آخر يوم عمل بمرجع موثق قبل أي تسوية.', 'Exit and return cases as found in the records up to 8 Dec 2026. Approve the last working day with a documented reference before any settlement.')}</div>
    ${hrMovesTable(d.moves, d.people)}`;
  hrWireMoves(b, d.moves);
}

async function viewHRPerson(v, id) {
  const [d, pv] = await Promise.all([hrLoad(), sb.from('hr_person_private').select('*').eq('person_id', id).maybeSingle()]);
  const p = d.people.find((x) => x.id === id); if (!p) throw new Error('NOT_ALLOWED');
  const priv = pv.data; const canPriv = has('GM', 'AD');
  const ws = p.staff_id ? S.staff.find((s) => s.id === p.staff_id) : null;
  const rv = d.reviews.filter((r) => r.person_id === id), mv = d.moves.filter((m) => m.person_id === id);
  v.innerHTML = `<div class="page-head"><div><div class="row"><span class="badge ltr">${esc(p.staff_no)}</span>${hrStatusBadge(p)}</div>
      <h1 style="margin-top:6px">${hrName(p)}</h1><div class="sub">${deptName(p.dept_code)} · ${L(p.job_title_ar || '—', p.job_title_en || '')}</div></div>
    <div class="row"><a class="btn" href="#/hr/register">${LI('السجل', 'Register')}</a>${hrCanWrite() ? `<button class="btn" id="pe">${LI('تعديل الملف', 'Edit file')}</button>` : ''}
      ${p.staff_id && hrCanWrite() ? `<a class="btn" href="#/file/${p.staff_id}">${LI('ملفه ووثائقه', 'File and documents')}</a>` : ''}
      ${ws && (S.staff || []).some((x) => x.supervisor_id === ws.id && x.status !== 'left') && has('GM', 'PD', 'AD') ? `<a class="btn" href="#/team/${ws.id}">${LI('فريقه', 'Their team')}</a>` : ''}
      ${ws && has('GM', 'PD') ? `<a class="btn" href="#/person/${ws.id}">${LI('لوحته', 'Their dashboard')}</a>` : ''}
      ${ws && isGM() ? `<a class="btn" href="#/as/${ws.id}">${LI('شاشته', 'Their screen')}</a>` : ''}
      ${isGM() && (p.hr_status || p.proposed_status) !== 'ended' ? `<button class="btn" id="parc">${LI('إلى الأرشيف', 'Send to archive')}</button>` : ''}
      ${isGM() && (p.hr_status || p.proposed_status) === 'ended' ? `<button class="btn" id="pres">${LI('إعادة من الأرشيف', 'Restore from archive')}</button>` : ''}
      ${isGM() ? `<button class="btn" id="pdel" style="color:var(--bad)">${LI('حذف نهائي', 'Delete for good')}</button>` : ''}</div></div>
  <div class="grid g2">
    <div class="card"><h2>${L('بيانات التوظيف', 'Employment')}</h2><div class="kv">
      <div class="k">${L('نوع السجل', 'Record type')}</div><div>${hrLbl(HR_TYPE, p.record_type)}</div>
      <div class="k">${L('الرموز السابقة', 'Earlier codes')}</div><div class="ltr">${esc((p.legacy_codes || []).join(', ') || '—')}</div>
      <div class="k">${L('القسم في المصدر', 'Department in source')}</div><div>${esc(p.source_dept || '—')}</div>
      <div class="k">${L('تاريخ التعيين', 'Hire date')}</div><div>${fmtDate(p.hire_date)} <span class="sub">${hrLbl(HR_PREC, p.hire_date_precision)}</span>${p.hire_date_note ? `<div class="sub">${esc(p.hire_date_note)}</div>` : ''}</div>
      <div class="k">${L('نهاية الخدمة', 'End of service')}</div><div>${fmtDate(p.end_date)}</div>
      <div class="k">${L('أيام العمل الأسبوعية', 'Working days per week')}</div><div>${esc(p.weekly_days ?? '—')}</div>
      <div class="k">${L('رقم البصمة', 'Fingerprint ID')}</div><div class="ltr">${esc(p.fingerprint_id || '—')}</div>
      <div class="k">${L('آخر ظهور', 'Last seen in')}</div><div>${hrLbl(HR_SEEN, p.last_seen)}</div>
      <div class="k">${L('ملاحظات الاستيراد', 'Import notes')}</div><div class="sub">${esc(p.import_notes || '—')}</div>
      <div class="k">${L('المصدر والصف', 'Source and row')}</div><div class="sub">${esc(p.source_ref || '—')}</div>
      <div class="k">${L('ملاحظات', 'Notes')}</div><div>${esc(p.notes || '—')}</div>
      <div class="k">${L('حساب مساحة العمل', 'Workspace profile')}</div><div>${ws ? `${esc(ws.full_name_ar)} <span class="badge ltr">${esc(ws.code || '')}</span>${isGM() ? ` <a class="sub" href="#/person/${ws.id}">${LI('لوحته', 'Dashboard')}</a>` : ''}` : L('غير مربوط', 'Not linked')}</div>
    </div></div>
    <div>
      <div class="card"><h2>${L('اعتماد الحالة', 'Status confirmation')}</h2>
        ${p.hr_status ? `<div class="kv"><div class="k">${L('الحالة المعتمدة', 'Confirmed status')}</div><div>${hrLbl(HR_STATUS, p.hr_status)}</div>
          <div class="k">${L('تاريخ التحقق', 'Verified on')}</div><div>${fmtDate(p.status_verified_on)}</div>
          <div class="k">${L('مرجع التحقق', 'Reference')}</div><div>${esc(p.status_verified_ref)}</div>
          <div class="k">${L('تحقق منه', 'Verified by')}</div><div>${esc(staffName(p.status_verified_by))}</div></div>`
          : `<div class="note warn">${L('لم تُعتمد الحالة بعد. ' + (p.proposed_status ? 'الحالة المقترحة من السجلات: ' + HR_STATUS[p.proposed_status][0] + '.' : ''), 'Status not confirmed yet. ' + (p.proposed_status ? 'Status suggested by the records: ' + HR_STATUS[p.proposed_status][1] + '.' : ''))}</div>`}
        ${hrCanWrite() ? `<form id="csf" class="form" style="margin-top:10px"><div class="grid g3">
          <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="hr_status">${Object.entries(HR_STATUS).filter(([k]) => k !== 'ended' || isGM() || (p.hr_status || p.proposed_status) === 'ended').map(([k, t]) => `<option value="${k}" ${(p.hr_status || p.proposed_status) === k ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('')}</select></div>
          <div class="field"><label class="lbl">${L('تاريخ التحقق', 'Verified on')}</label><input type="date" name="status_verified_on" value="${today()}" required></div>
          <div class="field"><label class="lbl">${L('المرجع', 'Reference')} *</label><input type="text" name="status_verified_ref" required placeholder="عقد / كشف / كتاب"></div></div>
          <button class="btn primary">${LI(p.hr_status ? 'تحديث الحالة' : 'اعتماد الحالة', p.hr_status ? 'Update status' : 'Confirm status')}</button></form>` : ''}
      </div>
      ${canPriv ? `<div class="card" style="margin-top:16px"><h2>${L('بيانات الاتصال والهوية', 'Contact and ID')} <span class="badge">${LI('سري', 'Restricted')}</span></h2>
        <form id="pvf" class="form"><div class="grid g2">
          <div class="field"><label class="lbl">${L('الهاتف', 'Phone')}</label><input type="text" name="phone" class="ltr" value="${esc(priv?.phone || '')}"></div>
          <div class="field"><label class="lbl">${L('هاتف آخر', 'Other phone')}</label><input type="text" name="phone_alt" class="ltr" value="${esc(priv?.phone_alt || '')}"></div>
          <div class="field"><label class="lbl">${L('بريد العمل', 'Work email')}</label><input type="email" name="work_email" class="ltr" value="${esc(priv?.work_email || '')}"></div>
          <div class="field"><label class="lbl">${L('البريد الشخصي', 'Personal email')}</label><input type="email" name="personal_email" class="ltr" value="${esc(priv?.personal_email || '')}"></div>
          <div class="field"><label class="lbl">${L('الرقم الوطني', 'National ID')}</label><input type="text" name="national_id" class="ltr" value="${esc(priv?.national_id || '')}"></div></div>
          <div class="note">${L('يراها المدير العام ومديرة المكتب فقط. أدخل الرقم الوطني من الوثيقة الرسمية.', 'Visible to the GM and Office Manager only. Enter the national ID from the official document.')}</div>
          <button class="btn">${LI('حفظ', 'Save')}</button></form></div>` : ''}
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="row"><h2 style="margin:0">${L('المتابعات', 'Review items')}</h2><span class="spacer"></span>${hrCanWrite() ? `<button class="btn small" id="prn">${LI('متابعة جديدة', 'New item')}</button>` : ''}</div>
    <div id="prv" style="margin-top:10px">${hrReviewTable(rv, d.people, false)}</div></div>
  ${mv.length ? `<div class="card" style="margin-top:16px"><h2>${L('الخروج والعودة', 'Exits and returns')}</h2><div id="pmv">${hrMovesTable(mv, d.people, false)}</div></div>` : ''}
  <div id="pdaily"></div><div id="pcontract"></div>`;
  hrWireReviews($('#prv'), rv); if ($('#pmv')) hrWireMoves($('#pmv'), mv);
  if ($('#prn')) $('#prn').onclick = () => hrReviewModal(id, d.people);
  if (has('GM', 'PD', 'AD')) hrPersonDaily($('#pdaily'), p, d.people);
  if (has('GM', 'FM')) hrPersonContracts($('#pcontract'), p, d.people);
  if ($('#pe')) $('#pe').onclick = () => hrPersonModal(p);
  hrWireArchive(p);
  if ($('#csf')) $('#csf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries()); f.status_verified_ref = f.status_verified_ref.trim();
    if (!f.status_verified_ref) return toast(L('اكتب مرجع الإثبات', 'Enter the supporting reference'), true);
    const { error } = await sb.from('hr_person').update(f).eq('id', id);
    if (error) return toast(errMsg(error), true); toast(L('تم الاعتماد', 'Confirmed')); route();
  };
  if ($('#pvf')) $('#pvf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    for (const k in f) f[k] = f[k].trim() || null; f.person_id = id;
    const { error } = await sb.from('hr_person_private').upsert(f);
    if (error) return toast(errMsg(error), true); toast(L('تم الحفظ', 'Saved'));
  };
}

function hrPersonModal(p) {
  p = p || {};
  const types = Object.entries(HR_TYPE);
  S.recNext = p && p.id ? { t: 'hr_person', id: p.id } : null;
  modal(`<h2>${p.id ? L('تعديل ملف', 'Edit file') : L('ملف جديد', 'New staff file')}${p.staff_no ? ` <span class="badge ltr">${esc(p.staff_no)}</span>` : ''}</h2><form id="hpf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('الاسم الرباعي بالعربية', 'Full name (Arabic)')} *</label><input type="text" name="full_name_ar" required value="${esc(T(p.full_name_ar || '', p.full_name_en))}"></div>
    <div class="field"><label class="lbl">${L('الاسم بالإنجليزية', 'Name (English)')}</label><input type="text" name="full_name_en" class="ltr" value="${esc(p.full_name_en || '')}"></div>
    <div class="field"><label class="lbl">${L('نوع السجل', 'Record type')}</label><select name="record_type">${types.map(([k, t]) => `<option value="${k}" ${(p.record_type || 'employee') === k ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('القسم', 'Department')}</label><select name="dept_code"><option value="">—</option>${Object.values(S.depts).map((x) => `<option value="${x.code}" ${p.dept_code === x.code ? 'selected' : ''}>${esc(x.name_ar)} · ${esc(x.name_en)}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('المسمى بالعربية', 'Job title (Arabic)')}</label><input type="text" name="job_title_ar" value="${esc(p.job_title_ar || '')}"></div>
    <div class="field"><label class="lbl">${L('المسمى بالإنجليزية', 'Job title (English)')}</label><input type="text" name="job_title_en" class="ltr" value="${esc(p.job_title_en || '')}"></div>
    <div class="field"><label class="lbl">${L('تاريخ التعيين', 'Hire date')}</label><input type="date" name="hire_date" value="${esc(p.hire_date || '')}"></div>
    <div class="field"><label class="lbl">${L('دقة تاريخ التعيين', 'Hire date accuracy')}</label><select name="hire_date_precision">${Object.entries(HR_PREC).map(([k, t]) => `<option value="${k}" ${(p.hire_date_precision || (p.id ? 'unknown' : 'exact')) === k ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('ملاحظة على التاريخ', 'Note on the date')}</label><input type="text" name="hire_date_note" value="${esc(p.hire_date_note || '')}"></div>
    <div class="field"><label class="lbl">${L('نهاية الخدمة', 'End of service')}</label><input type="date" name="end_date" value="${esc(p.end_date || '')}"></div>
    <div class="field"><label class="lbl">${L('أيام العمل الأسبوعية', 'Working days per week')}</label><input type="number" name="weekly_days" min="1" max="7" value="${esc(p.weekly_days ?? '')}"></div>
    <div class="field"><label class="lbl">${L('رقم البصمة', 'Fingerprint ID')}</label><input type="text" name="fingerprint_id" class="ltr" value="${esc(p.fingerprint_id || '')}"></div>
    ${isGM() ? `<div class="field"><label class="lbl">${L('حساب مساحة العمل', 'Workspace profile')}</label><select name="staff_id"><option value="">—</option>${S.staff.map((s) => `<option value="${s.id}" ${p.staff_id === s.id ? 'selected' : ''}>${esc(s.code || '')} · ${esc(s.full_name_ar)}</option>`).join('')}</select></div>` : ''}
  </div>
  <div class="field"><label class="lbl">${L('ملاحظات', 'Notes')}</label><textarea name="notes" rows="2">${esc(p.notes || '')}</textarea></div>
  ${p.id ? '' : `<div class="note">${L('يُمنح الملف رمزًا دائمًا SCADD-S تلقائيًا. اعتمد حالته من صفحة الموظف بعد الحفظ.', 'The file gets a permanent SCADD-S code automatically. Confirm its status on the staff page after saving.')}</div>`}
  <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#hpf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    for (const k in f) if (f[k] === '') f[k] = null;
    if (!p.id) { f.last_seen = 'manual'; }
    const q = p.id ? sb.from('hr_person').update(f).eq('id', p.id).select().single() : sb.from('hr_person').insert(f).select().single();
    const { data, error } = await q;
    if (error) return toast(error.code === '23505' ? L('حساب مساحة العمل مربوط بملف آخر', 'That Workspace profile is linked to another file') : errMsg(error), true);
    closeModal(); toast(L('تم الحفظ', 'Saved')); location.hash = `#/hr/p/${data.id}`; route();
  };
}

/* Contracts sit on the person's page (GM + FM only), not in a separate tab. */
async function hrPersonContracts(el, p, people) {
  const { data: cts, error } = await sb.from('hr_contract').select('*').eq('person_id', p.id).order('role_start', { ascending: false });
  if (error || !el.isConnected) return;
  el.innerHTML = `<div class="row" style="margin-top:26px"><h3 style="margin:0">${L('العقد والراتب المرجعي', 'Contract and reference salary')}</h3><span class="spacer"></span><button class="btn small" id="pcn">${LI('عقد جديد', 'New contract')}</button></div>
    ${cts.length ? `<div class="tbl" style="margin-top:8px"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('المسمى', 'Title')}</th><th>${L('من', 'From')}</th><th>${L('إلى', 'To')}</th><th>${L('الراتب المرجعي', 'Ref. salary')}</th><th>${L('رقم العقد', 'Contract no.')}</th><th>${L('التوثيق', 'Documentation')}</th></tr>
      ${cts.map((c) => `<tr class="click" data-ct="${c.id}"><td class="ltr">${esc(c.ref)}</td><td>${esc(c.title_in_source || '')}</td><td style="white-space:nowrap">${fmtDate(c.role_start)}</td><td style="white-space:nowrap">${fmtDate(c.role_end)}</td>
        <td class="ltr">${c.ref_salary != null ? jd(c.ref_salary) : '—'}</td><td class="ltr">${esc(c.contract_ref || '—')}</td><td><span class="badge b-${CT_DOC[c.doc_status][2]}">${LI(CT_DOC[c.doc_status][0], CT_DOC[c.doc_status][1])}</span></td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا عقد مسجل.', 'No contract recorded.')}</div>`}`;
  $('#pcn').onclick = () => payContractModal({ person_id: p.id, doc_status: 'contract_review', _new: true }, people);
  el.querySelectorAll('[data-ct]').forEach((r) => r.onclick = () => payContractModal(cts.find((c) => c.id === r.dataset.ct), people));
}

/* Archive keeps the file and its history; the person leaves current lists, their case links end and their login is switched off. */
function hrWireArchive(p) {
  const a = $('#parc'), r = $('#pres');
  if (a) a.onclick = () => {
    modal(`<h2>${L('إرسال إلى الأرشيف', 'Send to archive')}</h2><p class="muted">${hrName(p)} · <span class="ltr">${esc(p.staff_no)}</span></p>
      <p>${L('يبقى الملف وكل سجلاته محفوظة، ويختفي الموظف من القوائم الحالية، وينتهي ربطه بالأطفال، ويُوقف دخوله للنظام.', 'The file and all its records are kept. The person leaves current lists, their links to children end and their login is switched off.')}</p>
      <form id="arf" class="form"><div class="grid g2"><div class="field"><label class="lbl">${L('آخر يوم عمل', 'Last working day')} *</label><input type="date" name="d" required value="${today()}"></div>
      <div class="field"><label class="lbl">${L('السبب', 'Reason')} *</label><select name="r" required><option value="">—</option>${[['استقالة', 'Resignation'], ['انتهاء عقد', 'End of contract'], ['إنهاء خدمة', 'Termination'], ['انتهاء فترة التجربة', 'End of probation'], ['أخرى', 'Other']].map(([x, y]) => `<option value="${esc(y)}">${esc(T(x, y))}</option>`).join('')}</select></div></div>
      <div class="field"><label class="lbl">${L('ملاحظة أو مرجع القرار', 'Note or decision reference')}</label><input type="text" name="n"></div>
      <div class="row" style="margin-top:10px"><button class="btn primary">${LI('أرسل إلى الأرشيف', 'Send to archive')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#arf').onsubmit = async (ev) => { ev.preventDefault(); const f = new FormData(ev.target);
      try {
        const res = await rpc('staff_archive', { p_person: p.id, p_last_day: f.get('d'), p_reason: [f.get('r'), f.get('n')].filter(Boolean).join(' · ') });
        closeModal();
        if (res && res.has_login && isGM()) await accountAction('disable_login', res.staff_id, {}, true);
        toast(L('أُرسل إلى الأرشيف.', 'Sent to archive.')); route();
      } catch (e) { toast(errMsg(e), true); } };
  };
  const x = $('#pdel');
  if (x) x.onclick = () => {
    modal(`<h2 style="color:var(--bad)">${L('حذف نهائي', 'Delete for good')}</h2><p class="muted">${hrName(p)} · <span class="ltr">${esc(p.staff_no)}</span></p>
      <p>${L('يُحذف ملف الموظف ووثائقه وحضوره وإجازاته وحسابه البنكي ودخوله للنظام، ولا يمكن التراجع. يبقى في سجل التدقيق أنه حُذف ومن حذفه. إن كان له رواتب مسجلة فلن يُحذف؛ استخدم الأرشيف بدلًا من ذلك.', 'The file, documents, attendance, leave, bank account and login are deleted and cannot be brought back. The audit log keeps that it was deleted and by whom. A person with payroll records cannot be deleted; use the archive instead.')}</p>
      <div class="field"><label class="lbl">${L('للتأكيد اكتب رقم الموظف', 'To confirm, type the staff number')}: <b class="ltr">${esc(p.staff_no)}</b></label><input type="text" id="delc" class="ltr" autocomplete="off"></div>
      <div class="row" style="margin-top:10px"><button class="btn" id="delgo" style="background:var(--bad);color:#fff;border-color:var(--bad)" disabled>${LI('احذف نهائيًا', 'Delete for good')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#delc').oninput = () => { $('#delgo').disabled = $('#delc').value.trim() !== p.staff_no; };
    $('#delgo').onclick = async () => {
      $('#delgo').disabled = true;
      try {
        const { data: files } = await sb.storage.from('staff-files').list(p.id, { limit: 1000 });
        await rpc('staff_delete', { p_person: p.id, p_confirm: $('#delc').value.trim() });
        if (files && files.length) await sb.storage.from('staff-files').remove(files.map((f) => `${p.id}/${f.name}`));
        closeModal(); toast(L('حُذف نهائيًا.', 'Deleted for good.')); location.hash = '#/hr';
      } catch (e) {
        $('#delgo').disabled = false;
        toast(String(e.message || e).includes('HAS_PAYROLL') ? L('له رواتب مسجلة، فلا يُحذف. أرسله إلى الأرشيف.', 'This person has payroll records and cannot be deleted. Send them to the archive.') : errMsg(e), true);
      }
    };
  };
  if (r) r.onclick = async () => { try { await rpc('staff_restore', { p_person: p.id }); toast(L('أُعيد. فعّل دخوله من الإدارة إن لزم.', 'Restored. Turn their login back on in Admin if needed.')); route(); } catch (e) { toast(errMsg(e), true); } };
}
