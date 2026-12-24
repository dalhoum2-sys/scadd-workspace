/* SCADD Workspace — contracts and payroll. Visible to the General Manager and the Financial Manager only
   (GM decision 18 Dec 2026; database policies allow GM and FM only). Amounts in JOD, 3 decimals.
   The system records and calculates; payment is made only against an approved voucher. */
'use strict';

const payCan = () => has('GM', 'FM');
const jd = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const PAY_CAT = { employee: ['موظف', 'Employee'], consultant: ['مستشار', 'Consultant'], shared_identity: ['هوية مشتركة', 'Shared identity'] };
const PAY_METHOD = { bank: ['تحويل بنكي', 'Bank transfer'], cash: ['نقداً', 'Cash'], cheque: ['شيك', 'Cheque'], wallet: ['محفظة إلكترونية', 'E-wallet'] };
const CT_TYPE = { fixed: ['محدد المدة', 'Fixed term'], indefinite: ['غير محدد المدة', 'Indefinite'], consultancy: ['استشارة', 'Consultancy'], part_time: ['دوام جزئي', 'Part time'], training: ['تدريب', 'Training'], other: ['أخرى', 'Other'] };
const CT_DOC = { contract_review: ['مراجعة العقد', 'Contract review', 'returned'], identity_check: ['تحقق الهوية', 'Identity check', 'returned'], documented: ['موثق', 'Documented', 'approved'], ended: ['منتهٍ', 'Ended', 'plain'] };
const opt = (map, sel) => Object.entries(map).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('');
const payStBadge = (st) => st === 'approved' ? `<span class="badge b-approved">${LI('معتمد', 'Approved')}</span>` : st === 'cancelled' ? `<span class="badge b-cancelled">${LI('ملغى', 'Cancelled')}</span>` : `<span class="badge">${LI('مسودة', 'Draft')}</span>`;

async function viewPay(v, tab, arg) {
  if (!payCan()) throw new Error('NOT_ALLOWED');
  tab = tab || 'month';
  const P = await sb.from('hr_person').select('id,staff_no,full_name_ar,full_name_en,dept_code,record_type,hr_status,proposed_status').order('staff_no');
  if (P.error) throw P.error;
  const people = P.data || []; const pm = Object.fromEntries(people.map((p) => [p.id, p]));
  const head = tab === 'contracts' ? ['العقود', 'Contracts'] : ['الرواتب', 'Payroll'];
  v.innerHTML = `<div class="page-head"><div><h1>${L(head[0], head[1])}</h1>
    <div class="sub">${L('سري: للمدير العام والمدير المالي فقط. لا يُعتمد أي صرف إلا بسند صرف مرقّم. الصافي = المستحق + الإضافات − الضمان − الضريبة − السلف (يحسبه النظام)؛ حصة الضمان مقترحة 7.5% ويعدّلها المدير المالي.', 'Confidential: General Manager and Financial Manager only. No payment is approved without a numbered voucher. Net = due + additions − social security − tax − advances (calculated); social security is proposed at 7.5% and the Financial Manager adjusts it.')}</div></div>
    ${tab === 'contracts' ? `<a class="btn" href="#/pay">${LI('الرواتب', 'Payroll')}</a>` : `<a class="btn" href="#/pay/contracts">${LI('العقود', 'Contracts')}</a>`}</div>
    ${unitBar()}<div id="payb"></div>`;
  const b = $('#payb');
  if (tab === 'contracts') return payContracts(b, people, pm);
  if (tab === 'archive') return payArchive(b, pm, arg);
  return payMonth(b, people, pm, arg);
}

/* ---------------- monthly payroll ---------------- */
async function payMonth(b, people, pm, month) {
  if (!(month && /^\d{4}-\d{2}$/.test(month))) {
    const { data } = await sb.from('pay_line').select('pay_month').order('pay_month', { ascending: false }).limit(1);
    month = data && data.length ? data[0].pay_month.slice(0, 7) : today().slice(0, 7);
  }
  const { data: all, error } = await sb.from('pay_line_v').select('*').eq('pay_month', month + '-01').order('ref');
  if (error) throw error;
  const lines = all.filter((l) => inUnit(l.dept_code === 'INC'));
  if (!all.length) { const { count } = await sb.from('pay_archive').select('id', { count: 'exact', head: true }).eq('pay_month', month + '-01'); if (count) return payArchive(b, pm, month); }
  const sum = (k) => lines.reduce((a, l) => a + Number(l[k] || 0), 0);
  const byDept = {};
  lines.forEach((l) => { const d = byDept[l.dept_code || '—'] ||= { n: 0, gross: 0, net: 0, bal: 0 }; d.n++; d.gross += +l.gross; d.net += +l.net; d.bal += +l.balance; });
  const open = lines.filter((l) => +l.balance > 0.0005);
  b.innerHTML = `<div id="pbg"></div><div class="card tight" style="margin-bottom:12px"><div class="row">
      <label class="lbl" style="margin:0">${L('الشهر', 'Month')}</label><input type="month" id="pmo" value="${month}" style="max-width:200px">
      <span class="spacer"></span><button class="btn primary" id="pstart">${LI('بدء كشف الشهر', 'Start month')}</button></div></div>
    <div class="grid g4" style="margin-bottom:12px">
      ${tile('بنود الكشف', 'Payroll lines', lines.length, L(`${lines.filter((l) => l.status === 'approved').length} معتمدة`, `${lines.filter((l) => l.status === 'approved').length} approved`))}
      ${tile('الإجمالي', 'Gross', jd(sum('gross')), 'JOD')}
      ${tile('الصافي', 'Net', jd(sum('net')), L(`المدفوع ${jd(sum('paid_total'))}`, `Paid ${jd(sum('paid_total'))}`))}
      ${tile('الرصيد غير المدفوع', 'Unpaid balance', jd(sum('balance')), L(`${open.length} بنداً مفتوحاً`, `${open.length} open lines`))}</div>
    ${lines.length ? `<div style="margin-bottom:12px"><div class="card tight"><h3 style="margin-top:0">${L('حسب القسم', 'By department')}</h3><div class="tbl"><table>
      <tr><th>${L('القسم', 'Dept')}</th><th>${L('العدد', 'Count')}</th><th>${L('الإجمالي', 'Gross')}</th><th>${L('الصافي', 'Net')}</th><th>${L('الرصيد', 'Balance')}</th></tr>
      ${Object.entries(byDept).sort((a, b2) => b2[1].net - a[1].net).map(([k, d]) => `<tr><td>${k === '—' ? '—' : deptName(k)}</td><td>${d.n}</td><td class="ltr">${jd(d.gross)}</td><td class="ltr">${jd(d.net)}</td><td class="ltr">${d.bal > 0.0005 ? `<b class="bad">${jd(d.bal)}</b>` : jd(d.bal)}</td></tr>`).join('')}</table></div></div>
</div>
    <div class="row" style="margin-bottom:8px"><input type="search" id="pq" placeholder="بحث بالاسم أو الرمز · Search name or code" style="max-width:280px">
      <label class="row" style="gap:6px"><input type="checkbox" id="popen"> ${L('غير المدفوع فقط', 'Unpaid only')}</label></div>
    <div class="tbl"><table id="ptab"><tr><th>${L('المرجع', 'Ref')}</th><th>${L('الموظف', 'Staff')}</th><th>${L('الفئة', 'Category')}</th><th>${L('الأيام', 'Days')}</th><th>${L('الإجمالي', 'Gross')}</th><th>${L('الاقتطاعات', 'Deductions')}</th><th>${L('الصافي', 'Net')}</th><th>${L('المدفوع', 'Paid')}</th><th>${L('الرصيد', 'Balance')}</th><th>${L('الحالة', 'Status')}</th></tr>
      ${lines.map((l) => { const p = pm[l.person_id] || {}; return `<tr class="click" data-l="${l.id}" data-s="${esc((p.staff_no || '') + ' ' + (p.full_name_ar || '') + ' ' + (p.full_name_en || '')).toLowerCase()}" data-o="${+l.balance > 0.0005 ? 1 : 0}">
        <td class="ltr" style="white-space:nowrap">${esc(l.ref)}</td><td style="min-width:150px">${esc(T(p.full_name_ar || '', p.full_name_en))}<div class="sub ltr" style="white-space:nowrap">${esc(p.staff_no || '')} · ${deptName(l.dept_code)}</div></td><td>${LI(...PAY_CAT[l.category])}</td><td>${+l.days}</td>
        <td class="ltr">${jd(l.gross)}</td><td class="ltr">${jd(+l.ssc + +l.tax + +l.advances)}</td><td class="ltr"><b>${jd(l.net)}</b></td><td class="ltr">${jd(l.paid_total)}${l.draft_payments ? ` <span class="badge b-returned">${l.draft_payments}</span>` : ''}</td>
        <td class="ltr">${+l.balance > 0.0005 ? `<b class="bad">${jd(l.balance)}</b>` : jd(l.balance)}</td><td>${payStBadge(l.status)}</td></tr>`; }).join('')}</table></div>`
    : `<div class="empty">${L('لا كشف لهذا الشهر. اضغط «بدء كشف الشهر» لإنشاء بنود مسودة من الرواتب المرجعية في العقود.', 'No payroll for this month. Press "Start month" to create draft lines from the contracts\' reference salaries.')}</div>`}`;
  $('#pmo').onchange = () => (location.hash = `#/pay/month/${$('#pmo').value}`);
  payBankGaps($('#pbg'));
  $('#pstart').onclick = () => payStartModal(month);
  const filt = () => { const q = ($('#pq').value || '').toLowerCase().trim(); const o = $('#popen').checked;
    b.querySelectorAll('#ptab tr[data-l]').forEach((r) => { r.style.display = (!q || r.dataset.s.includes(q)) && (!o || r.dataset.o === '1') ? '' : 'none'; }); };
  if ($('#pq')) { $('#pq').oninput = filt; $('#popen').onchange = filt; }
  b.querySelectorAll('[data-l]').forEach((r) => r.onclick = () => payLineModal(lines.find((l) => l.id === r.dataset.l), pm));
}

function payStartModal(month) {
  modal(`<h2>${L('بدء كشف شهر', 'Start a payroll month')}</h2><form id="psf" class="form">
    <div class="note">${L('ينشئ بند مسودة لكل موظف حالي أو مستشار له راتب مرجعي في عقده ولا بند له في الشهر نفسه. البنود الموجودة لا تتغير.', 'Creates one draft line for each current employee or consultant who has a reference salary in their contract and no line in that month. Existing lines are not changed.')}</div>
    <div class="grid g2"><div class="field"><label class="lbl">${L('الشهر', 'Month')} *</label><input type="month" name="m" required value="${month}"></div>
    <div class="field"><label class="lbl">${L('نسبة الضمان (حصة الموظف) %', 'Social security rate (employee share) %')}</label><input type="number" name="r" min="0" max="20" step="0.25" value="7.5"></div></div>
    <div class="row"><button class="btn primary">${LI('إنشاء البنود', 'Create lines')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#psf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    try { const n = await rpc('pay_start_month', { p_month: f.m + '-01', p_ssc_rate: Number(f.r || 0) / 100 });
      closeModal(); toast(L(`أُنشئ ${n} بنداً`, `${n} lines created`)); location.hash = `#/pay/month/${f.m}`; route();
    } catch (err) { toast(errMsg(err), true); }
  };
}

async function payLineModal(l, pm) {
  const p = pm[l.person_id] || {};
  const { data: pays, error } = await sb.from('pay_payment').select('*').eq('line_id', l.id).order('pay_date');
  if (error) return toast(errMsg(error), true);
  const ro = l.status === 'approved';
  const num = (k, lbl) => `<div class="field"><label class="lbl">${lbl}</label><input type="number" step="0.001" name="${k}" value="${l[k]}" ${ro ? 'disabled' : ''}></div>`;
  S.recNext = { t: 'pay_line', id: l.id };
  modal(`<h2>${esc(l.ref)} · ${esc(T(p.full_name_ar || '', p.full_name_en))}</h2><div class="sub ltr" style="margin-bottom:10px">${esc(p.staff_no || '')} · ${esc(p.full_name_en || '')}</div>
    <form id="plf" class="form"><div class="grid g3">
      <div class="field"><label class="lbl">${L('الأيام', 'Days')}</label><input type="number" step="0.5" min="0" max="31" name="days" value="${l.days}" ${ro ? 'disabled' : ''}></div>
      ${num('basic', L('الراتب الأساسي', 'Basic salary'))}${num('due', L('المستحق عن الأيام', 'Due for the days'))}
      ${num('additions', L('الإضافات', 'Additions'))}${num('ssc', L('الضمان (حصة الموظف)', 'Social security (employee)'))}${num('tax', L('ضريبة الدخل', 'Income tax'))}
      ${num('advances', L('السلف والتسويات', 'Advances and settlements'))}
      <div class="field"><label class="lbl">${L('الصافي (محسوب)', 'Net (calculated)')}</label><input type="text" id="pnet" disabled class="ltr"></div>
      <div class="field"><label class="lbl">${L('المدفوع قبل النظام', 'Paid before the system')}</label><input type="text" disabled value="${jd(l.paid_imported)}" class="ltr"></div></div>
      <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" name="note" value="${esc(l.note || '')}" ${ro ? 'disabled' : ''}></div>
      ${l.source_ref ? `<div class="sub">المصدر · Source: ${esc(l.source_ref)}${l.source_net != null ? ` · صافي المصدر · source net: <span class="ltr">${jd(l.source_net)}</span>` : ''}</div>` : ''}
      <div class="row" style="margin-top:10px">${ro ? `<span class="badge b-approved">${LI('معتمد', 'Approved')} ${esc(l.approved_on || '')}</span>${isGM() ? `<button type="button" class="btn" id="preopen">${LI('إعادة فتح', 'Reopen')}</button>` : ''}`
        : `<button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" id="pappr">${LI('حفظ واعتماد البند', 'Save and approve line')}</button>`}
        <span class="spacer"></span><button type="button" class="btn" data-close>${LI('إغلاق', 'Close')}</button></div></form>
    <h3>${L('الدفعات', 'Payments')}</h3>
    <div class="row" style="margin-bottom:8px"><span>الرصيد · Balance: <b class="ltr ${+l.balance > 0.0005 ? 'bad' : ''}">${jd(l.balance)}</b></span><span class="spacer"></span>
      ${+l.balance > 0.0005 ? `<button class="btn primary" id="ppnew">${LI('تسجيل دفعة', 'Record payment')}</button>` : ''}</div>
    ${pays.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('التاريخ', 'Date')}</th><th>${L('المبلغ', 'Amount')}</th><th>${L('الطريقة', 'Method')}</th><th>${L('سند الصرف', 'Voucher')}</th><th>${L('الحالة', 'Status')}</th><th></th></tr>
      ${pays.map((x) => `<tr class="click" data-rec="pay_payment:${x.id}"><td class="ltr" style="white-space:nowrap">${esc(x.ref)}</td><td style="white-space:nowrap">${fmtDate(x.pay_date)}</td><td class="ltr">${jd(x.amount)}</td><td>${LI(...PAY_METHOD[x.method])}</td><td class="ltr">${esc(x.voucher_ref || '—')}</td><td>${payStBadge(x.status)}</td>
        <td style="white-space:nowrap">${x.status === 'draft' ? `<button class="btn" data-pa="${x.id}">${LI('اعتماد', 'Approve')}</button> <button class="btn" data-pc="${x.id}">${LI('إلغاء', 'Cancel')}</button>` : ''}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا دفعات مسجلة في النظام لهذا البند.', 'No payments recorded in the system for this line.')}</div>`}`);
  const f = $('#plf');
  const calc = () => { const g = (k) => Number(f.elements[k].value || 0); $('#pnet').value = jd(g('due') + g('additions') - g('ssc') - g('tax') - g('advances')); };
  calc(); if (!ro) f.oninput = calc;
  const save = async (approve) => {
    const row = {}; ['days', 'basic', 'due', 'additions', 'ssc', 'tax', 'advances'].forEach((k) => (row[k] = Number(f.elements[k].value || 0)));
    row.note = f.elements.note.value || null; if (approve) row.status = 'approved';
    const { error: e2 } = await sb.from('pay_line').update(row).eq('id', l.id);
    if (e2) return toast(errMsg(e2), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
  };
  if (!ro) { f.onsubmit = (e) => { e.preventDefault(); save(false); }; $('#pappr').onclick = () => save(true); }
  if ($('#preopen')) $('#preopen').onclick = async () => { const { error: e3 } = await sb.from('pay_line').update({ status: 'draft', approved_by: null, approved_on: null }).eq('id', l.id); if (e3) return toast(errMsg(e3), true); closeModal(); route(); };
  if ($('#ppnew')) $('#ppnew').onclick = () => payPaymentModal(l);
  document.querySelectorAll('[data-pa]').forEach((btn) => btn.onclick = () => payApproveModal(pays.find((x) => x.id === btn.dataset.pa)));
  document.querySelectorAll('[data-pc]').forEach((btn) => btn.onclick = async () => { const { error: e4 } = await sb.from('pay_payment').update({ status: 'cancelled' }).eq('id', btn.dataset.pc); if (e4) return toast(errMsg(e4), true); closeModal(); toast(L('أُلغيت الدفعة', 'Payment cancelled')); route(); });
}

function payPaymentModal(l) {
  modal(`<h2>${L('تسجيل دفعة', 'Record a payment')} · ${esc(l.ref)}</h2><form id="ppf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('المبلغ', 'Amount')} *</label><input type="number" step="0.001" min="0.001" max="${l.balance}" name="amount" required value="${l.balance}"></div>
    <div class="field"><label class="lbl">${L('التاريخ', 'Date')} *</label><input type="date" name="pay_date" required value="${today()}"></div>
    <div class="field"><label class="lbl">${L('الطريقة', 'Method')} *</label><select name="method">${opt(PAY_METHOD, 'bank')}</select></div>
    <div class="field"><label class="lbl">${L('رقم سند الصرف', 'Payment voucher no.')}</label><input type="text" name="voucher_ref"></div></div>
    <label class="row" style="gap:6px"><input type="checkbox" name="approve"> ${L('اعتماد الآن (يتطلب رقم سند الصرف)', 'Approve now (needs the voucher number)')}</label>
    <div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#ppf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    if (f.approve && !f.voucher_ref.trim()) return toast(L('أدخل رقم سند الصرف قبل الاعتماد', 'Enter the voucher number before approving'), true);
    if (Number(f.amount) > Number(l.balance) + 0.0005) return toast(L('المبلغ أكبر من الرصيد', 'Amount is more than the balance'), true);
    const row = { line_id: l.id, amount: Number(f.amount), pay_date: f.pay_date, method: f.method, voucher_ref: f.voucher_ref.trim() || null, status: f.approve ? 'approved' : 'draft' };
    const { error } = await sb.from('pay_payment').insert(row);
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم تسجيل الدفعة', 'Payment recorded')); route();
  };
}
function payApproveModal(x) {
  S.recNext = { t: 'pay_payment', id: x.id };
  modal(`<h2>${L('اعتماد دفعة', 'Approve payment')} · ${esc(x.ref)}</h2><form id="paf" class="form">
    <div class="field"><label class="lbl">${L('رقم سند الصرف', 'Payment voucher no.')} *</label><input type="text" name="voucher_ref" required value="${esc(x.voucher_ref || '')}"></div>
    <div class="row"><button class="btn primary">${LI('اعتماد', 'Approve')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#paf').onsubmit = async (e) => {
    e.preventDefault(); const v = e.target.elements.voucher_ref.value.trim();
    const { error } = await sb.from('pay_payment').update({ status: 'approved', voucher_ref: v }).eq('id', x.id);
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('اعتُمدت الدفعة', 'Payment approved')); route();
  };
}

/* ---------------- contracts ---------------- */
async function payContracts(b, people, pm) {
  const { data: ctAll, error } = await sb.from('hr_contract').select('*').order('ref');
  if (error) throw error;
  const cts = ctAll.filter((c) => inUnit(pm[c.person_id]?.dept_code === 'INC'));
  const cnt = (s) => cts.filter((c) => c.doc_status === s).length;
  const soon = cts.filter((c) => c.role_end && c.role_end >= today() && c.role_end <= addDays(today(), 60));
  b.innerHTML = `<div class="grid g4" style="margin-bottom:12px">
      ${tile('العقود', 'Contracts', cts.length)}${tile('موثقة برقم عقد', 'Documented with a contract no.', `${cnt('documented')}/${cts.length}`, L('الهدف: كل العقود الحالية', 'Target: every current contract'))}
      ${tile('قيد المراجعة', 'Under review', cnt('contract_review') + cnt('identity_check'))}${tile('تنتهي خلال 60 يوماً', 'Ending within 60 days', soon.length)}</div>
    <div class="note">${L('العقد لا يُعدّ موثقاً إلا برقم العقد الموقّع. الراتب المرجعي هو أساس بدء كشف كل شهر.', 'A contract counts as documented only with the signed contract number. The reference salary is the basis for starting each payroll month.')}</div>
    <div class="row" style="margin:12px 0"><input type="search" id="cq" placeholder="بحث · Search" style="max-width:280px"><span class="spacer"></span><button class="btn primary" id="cnew">${LI('عقد جديد', 'New contract')}</button></div>
    <div class="tbl"><table id="ctab"><tr><th>${L('المرجع', 'Ref')}</th><th>${L('الموظف', 'Staff')}</th><th>${L('المسمى في المصدر', 'Title in source')}</th><th>${L('النوع', 'Type')}</th><th>${L('من', 'From')}</th><th>${L('إلى', 'To')}</th><th>${L('الراتب المرجعي', 'Ref. salary')}</th><th>${L('رقم العقد', 'Contract no.')}</th><th>${L('التوثيق', 'Documentation')}</th></tr>
    ${cts.map((c) => { const p = pm[c.person_id] || {}; const st = CT_DOC[c.doc_status]; return `<tr class="click" data-c="${c.id}" data-s="${esc((c.ref + ' ' + (p.staff_no || '') + ' ' + (p.full_name_ar || '') + ' ' + (p.full_name_en || '') + ' ' + (c.title_in_source || '')).toLowerCase())}">
      <td class="ltr">${esc(c.ref)}</td><td>${esc(T(p.full_name_ar || '', p.full_name_en))}<div class="sub ltr" style="white-space:nowrap">${esc(p.staff_no || '')}</div></td><td>${esc(c.title_in_source || '')}</td><td>${c.contract_type ? LI(...CT_TYPE[c.contract_type]) : '—'}</td>
      <td style="white-space:nowrap">${fmtDate(c.role_start)}</td><td style="white-space:nowrap">${fmtDate(c.role_end)}</td><td class="ltr">${c.ref_salary != null ? jd(c.ref_salary) : '—'}</td><td class="ltr">${esc(c.contract_ref || '—')}</td><td><span class="badge b-${st[2]}">${LI(st[0], st[1])}</span></td></tr>`; }).join('')}</table></div>`;
  $('#cq').oninput = () => { const q = $('#cq').value.toLowerCase().trim(); b.querySelectorAll('#ctab tr[data-c]').forEach((r) => (r.style.display = !q || r.dataset.s.includes(q) ? '' : 'none')); };
  $('#cnew').onclick = () => payContractModal(null, people);
  b.querySelectorAll('[data-c]').forEach((r) => r.onclick = () => payContractModal(cts.find((c) => c.id === r.dataset.c), people));
}
function payContractModal(c0, people) {
  const x = c0 || { doc_status: 'contract_review' }; const c = c0 && !c0._new ? c0 : null;
  const sorted = [...people].sort((a, b2) => a.staff_no.localeCompare(b2.staff_no));
  S.recNext = c ? { t: 'hr_contract', id: c.id } : null;
  modal(`<h2>${c ? esc(c.ref) : L('عقد جديد', 'New contract')}</h2><form id="ctf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('الموظف', 'Staff')} *</label><select name="person_id" required ${c ? 'disabled' : ''}><option value="">—</option>${sorted.map((p) => `<option value="${p.id}" ${p.id === x.person_id ? 'selected' : ''}>${esc(p.staff_no)} · ${esc(T(p.full_name_ar, p.full_name_en))}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('المسمى الوظيفي', 'Job title')}</label><input type="text" name="title_in_source" value="${esc(x.title_in_source || '')}"></div>
    <div class="field"><label class="lbl">${L('نوع العقد', 'Contract type')}</label><select name="contract_type"><option value="">—</option>${opt(CT_TYPE, x.contract_type)}</select></div>
    <div class="field"><label class="lbl">${L('الراتب المرجعي (دينار)', 'Reference salary (JOD)')}</label><input type="number" step="0.001" min="0" name="ref_salary" value="${x.ref_salary ?? ''}"></div>
    <div class="field"><label class="lbl">${L('بداية العقد', 'Start')}</label><input type="date" name="role_start" value="${x.role_start || ''}"></div>
    <div class="field"><label class="lbl">${L('نهاية العقد', 'End')}</label><input type="date" name="role_end" value="${x.role_end || ''}"></div>
    <div class="field"><label class="lbl">${L('ساعات أسبوعية', 'Weekly hours')}</label><input type="number" step="0.5" min="0" max="60" name="weekly_hours" value="${x.weekly_hours ?? ''}"></div>
    <div class="field"><label class="lbl">${L('الفرع', 'Branch')}</label><input type="text" name="branch" value="${esc(x.branch || '')}"></div>
    <div class="field"><label class="lbl">${L('رقم العقد الموقّع', 'Signed contract no.')}</label><input type="text" name="contract_ref" value="${esc(x.contract_ref || '')}"></div>
    <div class="field"><label class="lbl">${L('حالة التوثيق', 'Documentation status')}</label><select name="doc_status">${Object.entries(CT_DOC).map(([k, t]) => `<option value="${k}" ${k === x.doc_status ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('')}</select></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>
    <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#ctf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    for (const k in f) if (f[k] === '') f[k] = null;
    if (f.doc_status === 'documented' && !f.contract_ref) return toast(L('أدخل رقم العقد الموقّع قبل اعتباره موثقاً', 'Enter the signed contract number before marking it documented'), true);
    ['ref_salary', 'weekly_hours'].forEach((k) => { if (f[k] != null) f[k] = Number(f[k]); });
    let q;
    if (c) { delete f.person_id; q = sb.from('hr_contract').update(f).eq('id', c.id); }
    else {
      const p = people.find((y) => y.id === f.person_id);
      const { data: ex } = await sb.from('hr_contract').select('ref').like('ref', `CT-${p.staff_no.slice(8)}%`);
      f.ref = `CT-${p.staff_no.slice(8)}-${String((ex || []).length + 1).padStart(2, '0')}`;
      q = sb.from('hr_contract').insert(f);
    }
    const { error } = await q; if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
  };
}

/* ---------------- archive (read only) ---------------- */
async function payArchive(b, pm, month) {
  const { data: rowsAll, error } = await sb.from('pay_archive').select('*').order('pay_month').order('id');
  if (error) throw error;
  const rows = rowsAll.filter((r) => inUnit(pm[r.person_id]?.dept_code === 'INC'));
  const months = {};
  rows.forEach((r) => { const m = months[r.pay_month] ||= { n: 0, gross: 0, net: 0 }; m.n++; m.gross += +r.gross || 0; m.net += +r.net || 0; });
  const sel = month && months[month + '-01'] ? month + '-01' : null;
  const list = sel ? rows.filter((r) => r.pay_month === sel) : [];
  b.innerHTML = `<div class="note">${L('أرشيف كشوف كانون الثاني إلى تشرين الأول 2026 كما وردت في ملف الموارد البشرية. للقراءة فقط.', 'Payroll sheets January to October 2026 as received in the HR workbook. Read only.')}</div>
    <div class="grid g2" style="margin-top:12px"><div class="card tight"><div class="tbl"><table><tr><th>${L('الشهر', 'Month')}</th><th>${L('البنود', 'Lines')}</th><th>${L('الإجمالي', 'Gross')}</th><th>${L('الصافي', 'Net')}</th></tr>
      ${Object.entries(months).map(([m, x]) => `<tr class="click ${m === sel ? 'sel' : ''}" data-m="${m.slice(0, 7)}"><td class="ltr">${m.slice(0, 7)}</td><td>${x.n}</td><td class="ltr">${jd(x.gross)}</td><td class="ltr">${jd(x.net)}</td></tr>`).join('')}</table></div></div>
    <div class="card tight">${sel ? `<h3 style="margin-top:0" class="ltr">${sel.slice(0, 7)}</h3><div class="tbl"><table><tr><th>${L('الموظف', 'Staff')}</th><th>${L('الأيام', 'Days')}</th><th>${L('الإجمالي', 'Gross')}</th><th>${L('الاقتطاعات', 'Deductions')}</th><th>${L('الصافي', 'Net')}</th></tr>
      ${list.map((r) => { const p = pm[r.person_id] || {}; return `<tr><td>${esc(p.full_name_ar || r.source_name || '')}<div class="sub ltr" style="white-space:nowrap">${esc(p.staff_no || '')}</div></td><td>${r.days ?? ''}</td><td class="ltr">${jd(r.gross)}</td><td class="ltr">${jd((+r.ssc || 0) + (+r.tax || 0) + (+r.advances || 0))}</td><td class="ltr">${jd(r.net)}</td></tr>`; }).join('')}</table></div>`
      : `<div class="empty">${L('اختر شهراً لعرض بنوده.', 'Choose a month to see its lines.')}</div>`}</div></div>`;
  b.querySelectorAll('[data-m]').forEach((r) => r.onclick = () => (location.hash = `#/pay/month/${r.dataset.m}`));
}

/* v0.31 before payroll: people still employed with no bank account or IBAN on file. Those in the last payroll come first,
   because their salary cannot be transferred. GM and Financial Manager only (RPC pay_bank_gaps). */
async function payBankGaps(el) {
  if (!el) return; let g; try { g = await rpc('pay_bank_gaps'); } catch (e) { return; }
  g = g || []; if (!g.length) return;
  const paid = g.filter((x) => x.in_last_pay); const nm = (x) => esc(T(x.name_ar || '', x.name_en || x.name_ar || ''));
  el.innerHTML = `<div class="card" style="margin-bottom:12px;border-inline-start:4px solid var(--bad)"><div class="row"><h3 style="margin:0">${paid.length ? (paid.length === 1 ? L('موظف واحد في آخر كشف رواتب بلا حساب بنكي', '1 person in the last payroll has no bank account on file') : L(`${paid.length} موظفين في آخر كشف رواتب بلا حساب بنكي`, `${paid.length} people in the last payroll have no bank account on file`)) : L(`${g.length} موظفًا بلا حساب بنكي`, `${g.length} staff have no bank account on file`)}</h3></div>
    <p class="muted" style="margin:6px 0">${L('أكمل الحساب ورقم الآيبان أو اسم كليك (CliQ) قبل تحويل الرواتب. يدخلها الموظف من «ملفي» أو المدير المالي من ملف الموظف.', 'Complete the account and IBAN, or a CliQ alias, before salaries are transferred. The employee adds them in My file, or the Financial Manager in the staff file.')}</p>
    <details><summary>${L('القائمة', 'The list')} (${g.length})</summary><div class="needs" style="margin-top:6px">${g.map((x) => `<a href="#/hr/p/${x.person_id}"><span class="dot ${x.in_last_pay ? 'act' : 'soon'}"></span><span><span class="ltr">${esc(x.staff_no || '')}</span> ${nm(x)}${x.in_last_pay ? ` <span class="muted">· ${L('في آخر كشف', 'in last payroll')}</span>` : ''}${x.has_bank && !x.has_iban ? ` <span class="muted">· ${L('بلا آيبان', 'no IBAN')}</span>` : ''}</span></a>`).join('')}</div></details></div>`;
}
