/* SCADD Workspace — Management Dashboard on the GM home: one view across HR, payroll, admissions, income and the clinical system.
   Each block reads its own summary function, which returns nothing to roles that are not allowed to see it. */
'use strict';

async function mgmtLatestMonth(table, col) {
  const { data } = await sb.from(table).select(col).order(col, { ascending: false }).limit(1);
  return data && data.length ? String(data[0][col]).slice(0, 10) : today().slice(0, 7) + '-01';
}
async function mgmtBoard() {
  const [payM, incM] = await Promise.all([mgmtLatestMonth('pay_line', 'pay_month'), mgmtLatestMonth('fin_charge', 'service_month')]);
  const res = await Promise.allSettled([rpc('hr_summary'), rpc('pay_summary', { p_month: payM }), rpc('adm_summary'), rpc('fin_summary', { p_month: incM }), rpc('hr_doc_alerts')]);
  const [hr, pay, adm, fin, docs] = res.map((r) => (r.status === 'fulfilled' ? r.value : null));
  const mon = (m) => new Date(m + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  const line = (ar, en, val, warn) => `<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line,#eee)"><span>${LI(ar, en)}</span><b class="ltr ${warn ? 'bad' : ''}" style="white-space:nowrap">${val}</b></div>`;
  const card = (href, ic, ar, en, sub, body) => `<div class="card tight"><div class="row"><span class="ic ${ic}" style="width:34px;height:34px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center">▦</span><h3 style="margin:0">${L(ar, en)}</h3><span class="spacer"></span><a class="sub" href="${href}">${LI('فتح', 'Open')}</a></div>
    ${sub ? `<div class="sub" style="margin:4px 0 8px">${sub}</div>` : ''}${body}</div>`;
  const na = `<div class="empty">${L('غير متاح بعد.', 'Not available yet.')}</div>`;
  const docsSoon = Array.isArray(docs) ? docs.filter((x) => x.days_left != null && x.days_left <= 30).length : null;
  const cover = fin && fin.net > 0 ? Math.round((fin.paid / fin.net) * 1000) / 10 + '%' : '—';
  const clin = S.ctx.settings?.clinical_app_url;
  return `<div class="card" style="margin-top:16px"><div class="row"><h2 style="margin:0">${L('لوحة إدارة سكاد', 'SCADD Management Dashboard')}</h2><span class="spacer"></span><span class="sub">${L('الموارد البشرية · الرواتب · القبول · الدخل · النظام العيادي', 'HR · payroll · admissions · income · clinical system')}</span></div>
    <div class="grid g3" style="margin-top:12px">
    ${card('#/hr', 'blue', 'الموارد البشرية', 'People', '', hr ? line('ملفات حالية (مقترحة)', 'Current files (proposed)', hr.proposed_active) + line('حالات معتمدة', 'Statuses confirmed', `${hr.confirmed}/${hr.files}`, hr.confirmed < hr.files)
      + line('متابعات مفتوحة', 'Open review items', hr.open_reviews, hr.open_reviews > 0) + line('حاليون بلا تاريخ تعيين', 'Current without hire date', hr.no_hire_date, hr.no_hire_date > 0)
      + (docsSoon != null ? line('وثائق تنتهي خلال 30 يومًا', 'Documents expiring in 30 days', docsSoon, docsSoon > 0) : '') : na)}
    ${card('#/pay', 'violet', 'الرواتب', 'Payroll', L(`كشف ${mon(payM)}`, `Payroll ${mon(payM)}`), pay ? line('البنود', 'Lines', pay.lines) + line('الصافي', 'Net', jd(pay.net)) + line('المدفوع', 'Paid', jd(pay.paid))
      + line('الرصيد غير المدفوع', 'Unpaid balance', jd(pay.balance), pay.balance > 0.0005) + line('بنود مفتوحة', 'Open lines', pay.open_lines, pay.open_lines > 0) : na)}
    ${card('#/adm', 'teal', 'القبول والتسجيل', 'Admissions', '', adm ? line('طلبات مفتوحة', 'Open enquiries', adm.enquiries_open ?? '—') + line('بلا مسؤول متابعة', 'Without follow-up owner', adm.enquiries_no_owner ?? '—', adm.enquiries_no_owner > 0)
      + line('مستفيدون منتظمون (قائمة ديسمبر)', 'Active clients (December list)', adm.active) + line('تسجيلات تحتاج مطابقة', 'Enrolments needing match', adm.enrol_need_match, adm.enrol_need_match > 0)
      + line('ملفات ناقصة', 'Incomplete files', adm.incomplete, adm.incomplete > 0) : na)}
    ${card('#/inc', 'amber', 'الدخل والتحصيل', 'Income', L(`شهر الخدمة ${mon(incM)}`, `Service month ${mon(incM)}`), fin ? line('صافي الرسوم', 'Net fees', jd(fin.net)) + line('دفعات مسجلة', 'Payments recorded', jd(fin.paid)) + line('نسبة التغطية', 'Coverage', cover)
      + line('رصيد مفتوح', 'Open balance', jd(fin.balance), fin.balance > 0.0005) + line('شيكات معلّقة', 'Cheques pending', jd(fin.pending_cheque), fin.pending_cheque > 0)
      + line('سندات قبض بلا إثبات', 'Receipts missing proof', fin.receipts_no_proof, fin.receipts_no_proof > 0) + line('إيراد معتمد', 'Approved revenue', fin.revenue_approved > 0 ? jd(fin.revenue_approved) : L('غير متاح', 'Not available')) : na)}
    ${card('#/clinical', 'blue', 'النظام العيادي (ABA)', 'Clinical system (ABA)', L('يملكه المشروع العيادي؛ مساحة العمل ترتبط به فقط.', 'Owned by the clinical project; the Workspace only links to it.'),
      clin ? `<a class="btn primary" href="${esc(clin)}" target="_blank" rel="noopener">${LI('فتح نظام الجلسات', 'Open session system')}</a>` : `<div class="note">${L('يعمل الكادر على تطبيق ABA المثبت على أجهزتهم. يُضاف الرابط هنا بعد اكتمال الاختبار.', 'Staff use the installed ABA app on their devices. The link is added here once testing is complete.')}</div>`)}
    </div></div>`;
}
