/* SCADD Workspace — daily HR: attendance (fingerprint import), leave record and balances, staff documents.
   Leave rules: Labour Law 8/1996 Art. 61 and 65; SCADD HR Manual 2020 §6.5.3 and §6.6.2.
   Working hours (GM decision 12 Dec 2026): Sun–Thu 09:00–17:00, Sat 09:00–14:00, Friday rest day. */
'use strict';

const ATT_ST = { present: ['حاضر', 'Present'], absent: ['غياب', 'Absent'], leave: ['إجازة', 'Leave'], mission: ['مهمة عمل', 'Work assignment'], holiday: ['عطلة', 'Holiday'] };
const LV_TYPE = {
  annual: ['سنوية', 'Annual'], sick: ['مرضية', 'Sick'], emergency: ['طارئة', 'Emergency'], unpaid: ['بدون راتب', 'Unpaid'],
  maternity: ['أمومة', 'Maternity'], paternity: ['أبوة', 'Paternity'], bereavement: ['وفاة قريب', 'Bereavement'], hajj: ['حج', 'Hajj'], other: ['أخرى', 'Other'],
};
const LV_ST = { requested: ['طلب', 'Requested'], approved: ['معتمدة', 'Approved'], rejected: ['مرفوضة', 'Rejected'], cancelled: ['ملغاة', 'Cancelled'] };
const DOC_TYPE = {
  contract: ['عقد عمل', 'Employment contract'], contract_annex: ['ملحق عقد', 'Contract annex'], practice_licence: ['رخصة مزاولة', 'Practice licence'],
  professional_cert: ['شهادة مهنية', 'Professional certificate'], degree: ['شهادة جامعية', 'Degree'], training: ['شهادة تدريب', 'Training certificate'],
  id_copy: ['صورة هوية', 'ID copy'], pay_doc: ['وثيقة راتب أو بنك', 'Salary or bank document'], other: ['أخرى', 'Other'],
};
const curPeople = (people) => people.filter((p) => ['active', 'suspended', 'consultant'].includes(p.hr_status || p.proposed_status));
const personOpts = (people, sel) => curPeople(people).map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(p.staff_no)} · ${esc(T(p.full_name_ar, p.full_name_en))}</option>`).join('');
const monthStr = (d) => (d || today()).slice(0, 7);

/* Working days between two dates: Friday is the weekly rest day. Public holidays are deducted by hand. */
function workDays(from, to) {
  if (!from || !to || to < from) return 0;
  let n = 0; const d = new Date(from + 'T00:00:00'); const e = new Date(to + 'T00:00:00');
  while (d <= e) { if (d.getDay() !== 5) n++; d.setDate(d.getDate() + 1); }
  return n;
}

/* ---------------- attendance ---------------- */
async function hrAttendance(b, d, month) {
  month = month && /^\d{4}-\d{2}$/.test(month) ? month : monthStr();
  const rows = await rpc('hr_attendance_month', { p_month: month + '-01' });
  const tot = rows.reduce((a, r) => ({ late: a.late + r.late_days, abs: a.abs + r.absent, miss: a.miss + r.missing_out }), { late: 0, abs: 0, miss: 0 });
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
      <label class="lbl" style="margin:0">${L('الشهر', 'Month')}</label><input type="month" id="am" value="${month}" style="max-width:200px">
      <span class="spacer"></span>
      ${hrCanWrite() ? `<button class="btn primary" id="aimp">${LI('استيراد ملف البصمة', 'Import fingerprint file')}</button><button class="btn" id="aman">${LI('إدخال يدوي', 'Manual entry')}</button>` : ''}</div></div>
    <div class="note">${L('الدوام: الأحد إلى الخميس 9:00 حتى 17:00، والسبت 9:00 حتى 14:00. يُحسب التأخير من الساعة 9:00. لا يخصم النظام أي أجر؛ القرار للإدارة وفق النظام الداخلي.', 'Hours: Sun–Thu 9:00–17:00, Sat 9:00–14:00. Lateness counts from 9:00. The system deducts no pay; management decides under the internal bylaw.')}</div>
    <div class="grid g4" style="margin:12px 0">
      ${tile('موظفون لهم حركات', 'Staff with records', rows.length)}${tile('أيام تأخير', 'Late days', tot.late)}${tile('أيام غياب', 'Absence days', tot.abs)}${tile('خروج غير مسجل', 'Missing clock-out', tot.miss)}</div>
    ${rows.length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Staff')}</th><th>${L('القسم', 'Dept')}</th><th>${L('أيام مسجلة', 'Days recorded')}</th><th>${L('حضور', 'Present')}</th><th>${L('غياب', 'Absent')}</th><th>${L('إجازة', 'Leave')}</th><th>${L('تأخير (أيام / دقائق)', 'Late (days / min)')}</th><th>${L('الساعات', 'Hours')}</th><th>${L('خروج ناقص', 'No clock-out')}</th></tr>
      ${rows.map((r) => `<tr class="click" data-p="${r.person_id}"><td>${esc(r.name_ar)}<div class="sub ltr">${esc(r.staff_no)}</div></td><td>${deptName(r.dept_code)}</td><td>${r.days_recorded}</td><td>${r.present}</td>
        <td>${r.absent ? `<span class="badge b-rejected">${r.absent}</span>` : 0}</td><td>${r.on_leave}</td><td>${r.late_days ? `<span class="badge b-returned ltr">${r.late_days} / ${r.late_minutes}</span>` : 0}</td><td>${Number(r.hours).toFixed(1)}</td><td>${r.missing_out || 0}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا حركات حضور لهذا الشهر. استورد ملف البصمة الشهري.', 'No attendance for this month. Import the monthly fingerprint file.')}</div>`}`;
  $('#am').onchange = () => (location.hash = `#/hr/month/${$('#am').value}`);
  b.querySelectorAll('[data-p]').forEach((r) => r.onclick = () => (location.hash = `#/hr/p/${r.dataset.p}`));
  if ($('#aman')) $('#aman').onclick = () => attManualModal(d.people);
  if ($('#aimp')) $('#aimp').onclick = () => attImportModal(d.people);
}
function attManualModal(people, pid) {
  modal(`<h2>${L('إدخال حضور يدوي', 'Manual attendance entry')}</h2><form id="amf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('الموظف', 'Staff')} *</label><select name="person_id" required><option value="">—</option>${personOpts(people, pid)}</select></div>
    <div class="field"><label class="lbl">${L('التاريخ', 'Date')} *</label><input type="date" name="work_date" required value="${today()}"></div>
    <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="status">${Object.entries(ATT_ST).map(([k, t]) => `<option value="${k}">${t[0]} · ${t[1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('الاستراحة بالدقائق', 'Break (minutes)')}</label><input type="number" name="break_min" min="0" max="240" value="0"></div>
    <div class="field"><label class="lbl">${L('الدخول', 'In')}</label><input type="time" name="time_in"></div>
    <div class="field"><label class="lbl">${L('الخروج', 'Out')}</label><input type="time" name="time_out"></div></div>
    <div class="field"><label class="lbl">${L('المرجع أو السبب', 'Reference or reason')} *</label><input type="text" name="ref" required></div>
    <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#amf').onsubmit = async (e) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
    for (const k in f) if (f[k] === '') f[k] = null; f.source = 'manual'; f.break_min = Number(f.break_min || 0);
    const { error } = await sb.from('hr_attendance').upsert(f, { onConflict: 'person_id,work_date' });
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
  };
}
function parseCSV(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return { head: [], rows: [] };
  const sep = [',', ';', '\t'].map((s) => [s, lines[0].split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  return { head: split(lines[0]), rows: lines.slice(1).map(split) };
}
function normDate(s) {
  s = (s || '').trim().split(/[ T]/)[0];
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; // day first (Jordan)
  return null;
}
function normTime(s) {
  s = (s || '').trim(); const dt = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM|ص|م)?/i); if (!dt) return null;
  let h = Number(dt[1]); const pm = /PM|م/i.test(dt[3] || ''), am = /AM|ص/i.test(dt[3] || '');
  if (pm && h < 12) h += 12; if (am && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${dt[2]}`;
}
function attImportModal(people) {
  modal(`<h2>${L('استيراد ملف البصمة', 'Import fingerprint file')}</h2>
    <div class="note">${L('صدّر الشهر من جهاز البصمة بصيغة CSV. يطابق النظام الموظف برقم البصمة أو رمز SCADD-S أو الرمز القديم. إذا ورد أكثر من حركة في اليوم يُؤخذ أول دخول وآخر خروج. التاريخ يُقرأ اليوم أولًا.', 'Export the month from the fingerprint device as CSV. Staff are matched by fingerprint ID, SCADD-S code or old code. Several punches in a day become first in and last out. Dates are read day first.')}</div>
    <div class="field"><label class="lbl">${L('الملف', 'File')}</label><input type="file" id="aif" accept=".csv,.txt"></div>
    <div id="aimap"></div>`);
  $('#aif').onchange = async () => {
    const file = $('#aif').files[0]; if (!file) return;
    const { head, rows } = parseCSV(await file.text());
    const guess = (re) => Math.max(0, head.findIndex((h) => re.test(h)));
    const sel = (id, i) => `<select id="${id}">${head.map((h, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}<option value="-1">—</option></select>`;
    $('#aimap').innerHTML = `<div class="grid g2">
      <div class="field"><label class="lbl">${L('عمود رقم الموظف', 'Staff ID column')}</label>${sel('cc', guess(/id|no|code|رقم|رمز/i))}</div>
      <div class="field"><label class="lbl">${L('عمود التاريخ', 'Date column')}</label>${sel('cd', guess(/date|تاريخ/i))}</div>
      <div class="field"><label class="lbl">${L('عمود الدخول (أو وقت الحركة)', 'In column (or punch time)')}</label>${sel('ci', guess(/in|time|دخول|وقت/i))}</div>
      <div class="field"><label class="lbl">${L('عمود الخروج (اختياري)', 'Out column (optional)')}</label>${sel('co', head.findIndex((h) => /out|خروج/i.test(h)))}</div></div>
      <div class="sub">${L(`${rows.length} صف في الملف`, `${rows.length} rows in the file`)}</div>
      <div class="row" style="margin-top:10px"><button class="btn" id="aprev">${LI('معاينة', 'Preview')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div><div id="aires"></div>`;
    $('#aprev').onclick = () => {
      const ix = { c: +$('#cc').value, d: +$('#cd').value, i: +$('#ci').value, o: +$('#co').value };
      const key = {}; people.forEach((p) => { [p.fingerprint_id, p.staff_no, ...(p.legacy_codes || [])].filter(Boolean).forEach((k) => (key[String(k).trim().toUpperCase()] = p.id)); });
      const agg = {}; const unmatched = new Set(); let bad = 0;
      rows.forEach((r) => {
        const pid = key[String(r[ix.c] || '').trim().toUpperCase()]; const dt = normDate(r[ix.d]);
        const tIn = normTime(r[ix.i]); const tOut = ix.o >= 0 ? normTime(r[ix.o]) : null;
        if (!pid) { if (r[ix.c]) unmatched.add(r[ix.c]); return; } if (!dt) { bad++; return; }
        const k = pid + '|' + dt; const a = agg[k] || (agg[k] = { person_id: pid, work_date: dt, times: [] });
        [tIn, tOut].filter(Boolean).forEach((t) => a.times.push(t));
      });
      const recs = Object.values(agg).map((a) => { a.times.sort(); return { person_id: a.person_id, work_date: a.work_date, status: 'present', time_in: a.times[0] || null, time_out: a.times.length > 1 ? a.times[a.times.length - 1] : null, source: 'fingerprint', ref: file.name }; });
      $('#aires').innerHTML = `<div class="note ${unmatched.size || bad ? 'warn' : ''}" style="margin-top:10px">${L(`${recs.length} يوم عمل جاهز للحفظ · ${unmatched.size} رقم غير مطابق · ${bad} تاريخ غير مقروء`, `${recs.length} working days ready · ${unmatched.size} IDs not matched · ${bad} unreadable dates`)}
        ${unmatched.size ? `<div class="sub ltr">${esc([...unmatched].slice(0, 30).join(', '))}</div><div class="sub">${L('أضف رقم البصمة في ملف الموظف ثم أعد الاستيراد.', 'Add the fingerprint ID on the staff file, then import again.')}</div>` : ''}</div>
        ${recs.length ? `<button class="btn primary" id="asave">${LI('حفظ الحركات', 'Save records')}</button>` : ''}`;
      if ($('#asave')) $('#asave').onclick = async () => {
        for (let i = 0; i < recs.length; i += 500) {
          const { error } = await sb.from('hr_attendance').upsert(recs.slice(i, i + 500), { onConflict: 'person_id,work_date' });
          if (error) return toast(errMsg(error), true);
        }
        closeModal(); toast(L(`حُفظ ${recs.length} يوم`, `${recs.length} days saved`)); route();
      };
    };
  };
}

/* ---------------- leave ---------------- */
async function hrLeave(b, d, year) {
  year = /^\d{4}$/.test(year || '') ? +year : new Date().getFullYear();
  const [bal, lv] = await Promise.all([
    rpc('hr_leave_balances', { p_year: year }),
    sb.from('hr_leave').select('*').gte('from_date', `${year}-01-01`).lte('from_date', `${year}-12-31`).order('from_date', { ascending: false }),
  ]);
  if (lv.error) throw lv.error;
  const byId = Object.fromEntries(d.people.map((p) => [p.id, p]));
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
      <label class="lbl" style="margin:0">${L('السنة', 'Year')}</label><select id="ly" style="max-width:140px">${[year + 1, year, year - 1, year - 2].map((y) => `<option ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <span class="spacer"></span>${hrCanWrite() ? `<button class="btn primary" id="lnew">${LI('تسجيل إجازة', 'Record leave')}</button>` : ''}</div></div>
    <div class="note">${L('الاستحقاق السنوي 14 يومًا، و21 يومًا بعد خمس سنوات خدمة (قانون العمل م 61، الدليل 6.5.3)، ويُحتسب نسبيًا لمن التحق خلال السنة. الإجازة المرضية 14 يومًا بأجر كامل ثم 14 يومًا بأجر كامل إن أُدخل المستشفى وإلا بنصف الأجر (م 65، الدليل 6.6.2). طلبات الإجازة المعتمدة في النماذج تُسجل هنا تلقائيًا.', 'Annual entitlement is 14 days, 21 after five years of service (Labour Law Art. 61, HR Manual 6.5.3), prorated for joiners. Sick leave is 14 days on full pay, then 14 more on full pay if hospitalised or half pay otherwise (Art. 65, Manual 6.6.2). Leave forms approved in the Workspace are recorded here automatically.')}</div>
    <h3 style="margin-top:16px">${L('الأرصدة', 'Balances')} ${year}</h3>
    <div class="tbl"><table><tr><th>${L('الموظف', 'Staff')}</th><th>${L('التعيين', 'Hired')}</th><th>${L('الاستحقاق', 'Entitlement')}</th><th>${L('مدور', 'Carried')}</th><th>${L('سنوية مأخوذة', 'Annual taken')}</th><th>${L('المتبقي', 'Remaining')}</th><th>${L('مرضية', 'Sick')}</th><th>${L('أخرى', 'Other')}</th></tr>
      ${bal.map((r) => `<tr><td><a href="#/hr/p/${r.person_id}">${esc(r.name_ar)}</a><div class="sub ltr">${esc(r.staff_no)}</div></td>
        <td>${fmtDate(r.hire_date)}${!r.hire_date ? `<div class="sub">${L('بلا تاريخ: يُفترض 14', 'No date: 14 assumed')}</div>` : !r.eligible ? `<div class="sub">${L('قبل إتمام 3 أشهر', 'Under 3 months')}</div>` : ''}</td>
        <td>${r.entitlement}</td><td>${hrCanWrite() ? `<button class="btn small" data-co="${r.person_id}" data-v="${r.carried}">${r.carried}</button>` : r.carried}</td><td>${r.annual_taken}</td>
        <td><b class="${r.remaining < 0 ? 'bad' : ''}">${r.remaining}</b></td><td>${r.sick_taken > 14 ? `<span class="badge b-returned">${r.sick_taken}</span>` : r.sick_taken}</td><td>${r.other_taken}</td></tr>`).join('')}</table></div>
    <h3 style="margin-top:20px">${L('سجل الإجازات', 'Leave record')} ${year}</h3>
    ${lv.data.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('الموظف', 'Staff')}</th><th>${L('النوع', 'Type')}</th><th>${L('من', 'From')}</th><th>${L('إلى', 'To')}</th><th>${L('أيام العمل', 'Working days')}</th><th>${L('الحالة', 'Status')}</th><th>${L('مرجع الاعتماد', 'Approval ref')}</th></tr>
      ${lv.data.map((l) => `<tr class="click" data-rec="hr_leave:${l.id}"><td class="ltr">${esc(l.ref)}</td><td>${esc(byId[l.person_id]?.full_name_ar || '—')}</td><td>${hrLbl(LV_TYPE, l.leave_type)}${l.hospitalised ? ` <span class="badge">${LI('مستشفى', 'Hospital')}</span>` : ''}</td>
        <td>${fmtDate(l.from_date)}</td><td>${fmtDate(l.to_date)}</td><td>${l.work_days}</td><td>${hrLbl(LV_ST, l.status)}</td>
        <td>${l.submission_id ? `<a href="#/sub/${l.submission_id}">${esc(l.approval_ref)}</a>` : esc(l.approval_ref || '—')}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا إجازات مسجلة في هذه السنة.', 'No leave recorded this year.')}</div>`}`;
  $('#ly').onchange = () => (location.hash = `#/hr/month/${$('#ly').value}-${today().slice(5, 7)}`);
  if ($('#lnew')) $('#lnew').onclick = () => leaveModal(d.people);
  b.querySelectorAll('[data-co]').forEach((x) => x.onclick = () => {
    modal(`<h2>${L('الرصيد المدور', 'Carried-forward balance')} ${year}</h2><form id="cof" class="form">
      <div class="field"><label class="lbl">${L('الأيام المدورة من السنة السابقة', 'Days carried from the previous year')}</label><input type="number" step="0.5" name="carried_days" value="${esc(x.dataset.v)}"></div>
      <div class="field"><label class="lbl">${L('المرجع', 'Reference')} *</label><input type="text" name="ref" required></div>
      <div class="note">${L('يُستعمل المدور خلال السنة التالية وإلا سقط (الدليل 6.5.3).', 'Carried days must be used in the following year or they lapse (HR Manual 6.5.3).')}</div>
      <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#cof').onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target).entries());
      const { error } = await sb.from('hr_leave_opening').upsert({ person_id: x.dataset.co, year, carried_days: Number(f.carried_days || 0), ref: f.ref });
      if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
    };
  });
}
function leaveModal(people, pid) {
  modal(`<h2>${L('تسجيل إجازة', 'Record leave')}</h2><form id="lvf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('الموظف', 'Staff')} *</label><select name="person_id" required><option value="">—</option>${personOpts(people, pid)}</select></div>
    <div class="field"><label class="lbl">${L('النوع', 'Type')}</label><select name="leave_type">${Object.entries(LV_TYPE).map(([k, t]) => `<option value="${k}">${t[0]} · ${t[1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('من', 'From')} *</label><input type="date" name="from_date" required></div>
    <div class="field"><label class="lbl">${L('إلى', 'To')} *</label><input type="date" name="to_date" required></div>
    <div class="field"><label class="lbl">${L('أيام العمل (عدا الجمعة؛ اطرح العطل الرسمية)', 'Working days (Fridays excluded; deduct public holidays)')} *</label><input type="number" step="0.5" min="0.5" name="work_days" required></div>
    <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="status">${Object.entries(LV_ST).map(([k, t]) => `<option value="${k}" ${k === 'approved' ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('مرجع الاعتماد', 'Approval reference')}</label><input type="text" name="approval_ref"></div>
    <div class="field"><label class="lbl"><input type="checkbox" name="hospitalised" value="true"> ${L('إدخال مستشفى (للمرضية)', 'Hospitalised (sick leave)')}</label></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" name="note"></div>
    <div class="note">${L('الإجازة يعتمدها مدير البرامج بعد اقتراح المشرف للتغطية. استعمل نموذج طلب الإجازة كلما أمكن؛ هذا الإدخال للحالات الورقية أو السابقة.', 'Leave is approved by the PD after the supervisor proposes cover. Use the leave request form where possible; this entry is for paper or past cases.')}</div>
    <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  const f = $('#lvf');
  const calc = () => { const n = workDays(f.from_date.value, f.to_date.value); if (n) f.work_days.value = n; };
  f.from_date.onchange = calc; f.to_date.onchange = calc;
  f.onsubmit = async (e) => {
    e.preventDefault(); const x = Object.fromEntries(new FormData(f).entries());
    for (const k in x) if (x[k] === '') x[k] = null; x.hospitalised = !!x.hospitalised; x.work_days = Number(x.work_days);
    if (x.status === 'approved' && !x.approval_ref) return toast(L('اكتب مرجع الاعتماد', 'Enter the approval reference'), true);
    const { error } = await sb.from('hr_leave').insert(x);
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
  };
}

/* ---------------- documents ---------------- */
async function hrDocs(b, d) {
  const [al, all] = await Promise.all([rpc('hr_doc_alerts'), sb.from('hr_document').select('*').order('expiry_date', { nullsFirst: false })]);
  if (all.error) throw all.error;
  const byId = Object.fromEntries(d.people.map((p) => [p.id, p]));
  b.innerHTML = `<div class="row" style="margin-bottom:12px"><span class="spacer"></span>${hrCanWrite() ? `<button class="btn primary" id="dnew">${LI('إضافة وثيقة', 'Add document')}</button>` : ''}</div>
    <div class="card"><h2>${L('تنبيهات الانتهاء (30 يومًا)', 'Expiry alerts (30 days)')}</h2>
      ${al.length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Staff')}</th><th>${L('الوثيقة', 'Document')}</th><th>${L('تنتهي', 'Expires')}</th><th>${L('متبقٍ', 'Days left')}</th></tr>
        ${al.map((a) => `<tr><td><a href="#/hr/p/${a.person_id}">${esc(a.name_ar)}</a></td><td>${hrLbl(DOC_TYPE, a.doc_type)} ${esc(a.title || '')}</td><td>${fmtDate(a.expiry_date)}</td>
          <td><span class="badge ${a.days_left < 0 ? 'b-rejected' : 'b-returned'}">${a.days_left < 0 ? L('منتهية', 'Expired') : a.days_left}</span></td></tr>`).join('')}</table></div>`
        : `<div class="empty">${L('لا وثائق تنتهي خلال 30 يومًا.', 'No documents expire within 30 days.')}</div>`}</div>
    <div class="card" style="margin-top:16px"><h2>${L('سجل الوثائق', 'Document register')}</h2>${docsTable(all.data, byId, true)}</div>`;
  if ($('#dnew')) $('#dnew').onclick = () => docModal(d.people);
}
function docsTable(list, byId, withPerson) {
  return list.length ? `<div class="tbl"><table><tr>${withPerson ? `<th>${L('الموظف', 'Staff')}</th>` : ''}<th>${L('النوع', 'Type')}</th><th>${L('العنوان والمرجع', 'Title and ref')}</th><th>${L('الإصدار', 'Issued')}</th><th>${L('الانتهاء', 'Expires')}</th><th>${L('الجهة', 'Issuer')}</th><th>${L('التحقق', 'Verified')}</th></tr>
    ${list.map((x) => `<tr class="click" data-rec="hr_document:${x.id}">${withPerson ? `<td><a href="#/hr/p/${x.person_id}">${esc(byId[x.person_id]?.full_name_ar || '—')}</a></td>` : ''}<td>${hrLbl(DOC_TYPE, x.doc_type)}</td>
      <td>${esc(x.title || '—')}<div class="sub">${esc(x.internal_ref || '')}</div></td><td>${fmtDate(x.issue_date)}</td><td>${fmtDate(x.expiry_date)}</td><td>${esc(x.issuer || '—')}</td>
      <td>${x.verified_on ? `${fmtDate(x.verified_on)}<div class="sub">${esc(staffName(x.verified_by))}</div>` : '—'}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${L('لا وثائق مسجلة بعد.', 'No documents recorded yet.')}</div>`;
}
function docModal(people, pid) {
  modal(`<h2>${L('إضافة وثيقة', 'Add document')}</h2><form id="dcf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('الموظف', 'Staff')} *</label><select name="person_id" required><option value="">—</option>${personOpts(people, pid)}</select></div>
    <div class="field"><label class="lbl">${L('النوع', 'Type')}</label><select name="doc_type">${Object.entries(DOC_TYPE).filter(([k]) => isGM() || !/^(contract|pay_doc)/.test(k)).map(([k, t]) => `<option value="${k}">${t[0]} · ${t[1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('العنوان', 'Title')}</label><input type="text" name="title"></div>
    <div class="field"><label class="lbl">${L('المرجع الداخلي (رقم الملف الورقي)', 'Internal reference (paper file no.)')}</label><input type="text" name="internal_ref"></div>
    <div class="field"><label class="lbl">${L('تاريخ الإصدار', 'Issue date')}</label><input type="date" name="issue_date"></div>
    <div class="field"><label class="lbl">${L('تاريخ الانتهاء', 'Expiry date')}</label><input type="date" name="expiry_date"></div>
    <div class="field"><label class="lbl">${L('جهة الإصدار', 'Issuer')}</label><input type="text" name="issuer"></div>
    <div class="field"><label class="lbl"><input type="checkbox" name="verified" value="1" checked> ${L('اطلعت على الأصل', 'I have seen the original')}</label></div></div>
    <div class="note">${L('لا تُرفع صور الوثائق هنا. يُحفظ الأصل في الملف الورقي ويُسجل مرجعه فقط.', 'Document scans are not uploaded here. The original stays in the paper file; only its reference is recorded.')}</div>
    <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#dcf').onsubmit = async (e) => {
    e.preventDefault(); const x = Object.fromEntries(new FormData(e.target).entries());
    const ver = !!x.verified; delete x.verified; for (const k in x) if (x[k] === '') x[k] = null;
    if (ver) { x.verified_on = today(); x.verified_by = S.ctx.staff.id; }
    const { error } = await sb.from('hr_document').insert(x);
    if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم الحفظ', 'Saved')); route();
  };
}

/* ---------------- staff file: daily sections ---------------- */
async function hrPersonDaily(el, p, people) {
  const y = new Date().getFullYear();
  const [bal, lv, docs, att] = await Promise.all([
    rpc('hr_leave_balances', { p_year: y }),
    sb.from('hr_leave').select('*').eq('person_id', p.id).order('from_date', { ascending: false }).limit(20),
    sb.from('hr_document').select('*').eq('person_id', p.id).order('expiry_date'),
    sb.from('hr_attendance').select('*').eq('person_id', p.id).gte('work_date', addDays(today(), -31)).order('work_date', { ascending: false }),
  ]);
  const b = (bal || []).find((r) => r.person_id === p.id);
  const a = att.data || [];
  el.innerHTML = `<div class="grid g2" style="margin-top:16px">
    <div class="card"><div class="row"><h2 style="margin:0">${L('الإجازات', 'Leave')} ${y}</h2><span class="spacer"></span>${hrCanWrite() ? `<button class="btn small" id="plv">${LI('تسجيل إجازة', 'Record leave')}</button>` : ''}</div>
      ${b ? `<div class="grid g3" style="margin:10px 0">${tile('المتبقي', 'Remaining', b.remaining, L(`من ${Number(b.entitlement) + Number(b.carried)}`, `of ${Number(b.entitlement) + Number(b.carried)}`))}${tile('سنوية مأخوذة', 'Annual taken', b.annual_taken)}${tile('مرضية', 'Sick', b.sick_taken)}</div>` : `<div class="sub">${L('لا رصيد: الملف ليس على رأس العمل.', 'No balance: the file is not active.')}</div>`}
      ${(lv.data || []).length ? `<div class="tbl"><table>${lv.data.map((l) => `<tr class="click" data-rec="hr_leave:${l.id}"><td>${hrLbl(LV_TYPE, l.leave_type)}</td><td>${fmtDate(l.from_date)} → ${fmtDate(l.to_date)}</td><td>${l.work_days}</td><td>${hrLbl(LV_ST, l.status)}</td></tr>`).join('')}</table></div>` : ''}</div>
    <div class="card"><div class="row"><h2 style="margin:0">${L('الحضور آخر 30 يومًا', 'Attendance, last 30 days')}</h2><span class="spacer"></span>${hrCanWrite() ? `<button class="btn small" id="pat">${LI('إدخال يدوي', 'Manual entry')}</button>` : ''}</div>
      <div class="grid g3" style="margin:10px 0">${tile('أيام حضور', 'Days present', a.filter((x) => x.status === 'present').length)}${tile('أيام تأخير', 'Late days', a.filter((x) => x.late_min > 0).length)}${tile('غياب', 'Absent', a.filter((x) => x.status === 'absent').length)}</div>
      ${a.length ? `<div class="tbl"><table>${a.slice(0, 10).map((x) => `<tr class="click" data-rec="hr_attendance:${x.id}"><td>${fmtDate(x.work_date)}</td><td>${hrLbl(ATT_ST, x.status)}</td><td class="ltr">${esc((x.time_in || '').slice(0, 5))} – ${esc((x.time_out || '').slice(0, 5))}</td><td>${x.late_min ? `<span class="badge b-returned">+${x.late_min}</span>` : ''}</td></tr>`).join('')}</table></div>` : `<div class="empty">${L('لا حركات.', 'No records.')}</div>`}</div>
  </div>
  <div class="card" style="margin-top:16px"><div class="row"><h2 style="margin:0">${L('الوثائق والتراخيص', 'Documents and licences')}</h2><span class="spacer"></span>${hrCanWrite() ? `<button class="btn small" id="pdc">${LI('إضافة وثيقة', 'Add document')}</button>` : ''}</div>
    <div style="margin-top:10px">${docsTable(docs.data || [], {}, false)}</div></div>`;
  if ($('#plv')) $('#plv').onclick = () => leaveModal(people, p.id);
  if ($('#pat')) $('#pat').onclick = () => attManualModal(people, p.id);
  if ($('#pdc')) $('#pdc').onclick = () => docModal(people, p.id);
}
