/* SCADD Workspace — admissions and registration (Office Manager) and income: fees, receipts, bank matching, revenue (GM + FM only).
   Privacy: clients are held by code only (SCADD-C-0000). No child or parent names, phones or birth dates are stored here;
   the family file stays with reception and the clinical system. Legacy workbook codes (ST/AP/EN/CH/RC) are kept as references. */
'use strict';

const admCanRead = () => has('GM', 'PD', 'AD');
const admCanWrite = () => has('GM', 'AD');
const incCan = () => has('GM', 'FM');
const CL_STATE = { december_list: ['قائمة ديسمبر', 'December list'], past_record: ['سجل سابق', 'Past record'], stop_noted: ['توقف مذكور', 'Stop noted'], cancelled: ['ملغى', 'Cancelled'] };
const CL_ST = { active: ['منتظم', 'Active', 'approved'], paused: ['متوقف مؤقتًا', 'Paused', 'returned'], ended: ['منتهٍ', 'Ended', 'plain'], cancelled: ['ملغى', 'Cancelled', 'cancelled'], inactive: ['غير منتظم', 'Inactive', 'plain'] };
const EQ_TYPE = { consultation: ['استشارة', 'Consultation'], assessment: ['تقييم', 'Assessment'], registration: ['تسجيل', 'Registration'], other: ['أخرى', 'Other'] };
const EQ_STAGE = { follow_up: ['للمتابعة', 'Follow up', 'returned'], booked: ['موعد محجوز', 'Booked', 'in_review'], assessed: ['تم التقييم', 'Assessed', 'in_review'], registered: ['مسجل', 'Registered', 'approved'], not_registered: ['لم يسجل', 'Not registered', 'plain'], closed: ['مغلق', 'Closed', 'plain'] };
const EQ_OPEN = ['follow_up', 'booked', 'assessed'];
const TRACK = { center: ['المركز', 'Centre'], inclusion: ['الدمج', 'Inclusion'], other: ['خدمات أخرى', 'Other services'] };
const PROGRAM = { school_readiness: ['التهيئة المدرسية', 'School readiness'], readiness_sessions: ['التهيئة والجلسات', 'Readiness and sessions'], inclusion: ['الدمج', 'Inclusion'], day_care: ['الرعاية النهارية', 'Day care'], sessions: ['جلسات', 'Sessions'], online: ['جلسات عن بعد', 'Online sessions'], unspecified: ['غير محدد', 'Unspecified'] };
const EN_STATE = { needs_match: ['مطابقة مطلوبة', 'Needs matching', 'returned'], confirmed: ['مؤكد في القائمتين', 'Confirmed in both lists', 'in_review'], active: ['منتظم', 'Active', 'approved'], ended: ['منتهٍ', 'Ended', 'plain'], cancelled: ['ملغى', 'Cancelled', 'cancelled'] };
const RC_METHOD = { cash: ['نقدي', 'Cash'], visa: ['فيزا', 'Card'], cliq: ['كليك', 'CliQ'], bank_transfer: ['تحويل بنكي', 'Bank transfer'], cheque: ['شيك', 'Cheque'], unspecified: ['غير محدد', 'Unspecified'] };
const RC_STATE = { recorded: ['مسجل', 'Recorded', 'approved'], awaiting_clearance: ['بانتظار الصرف', 'Awaiting clearance', 'returned'], bounced: ['مرتجع', 'Bounced', 'rejected'], cancelled: ['ملغى', 'Cancelled', 'cancelled'] };
const PAY_ST = { open: ['مفتوح', 'Open', 'rejected'], partial: ['جزئي', 'Partial', 'returned'], paid: ['مسدد', 'Paid', 'approved'], cheque_pending: ['شيك معلّق', 'Cheque pending', 'returned'], no_fee: ['بلا رسم', 'No fee', 'plain'], cancelled: ['ملغى', 'Cancelled', 'cancelled'] };
const BK_CH = { bank_transfer: ['تحويل بنكي', 'Bank transfer'], card_settlement: ['تسوية بطاقات', 'Card settlement'], cliq: ['كليك', 'CliQ'], cheque: ['شيك', 'Cheque'], cash_deposit: ['إيداع نقدي', 'Cash deposit'], other: ['أخرى', 'Other'] };
const BK_SRC = { awaiting_pos_report: ['بانتظار تقرير نقاط البيع', 'Awaiting POS report'], allocated_confirmed: ['تخصيص مؤكد', 'Allocation confirmed'], unallocated: ['غير مخصّصة', 'Unallocated'], candidate: ['مرشحة للمراجعة', 'Candidate for review'], likely_match: ['مطابقة مرجّحة', 'Likely match'] };
const bdg = (m, k) => { const t = m[k] || [k, '', 'plain']; return `<span class="badge b-${t[2] || 'plain'}">${LI(t[0], t[1])}</span>`; };
const selOpts = (m, sel, blank) => (blank ? '<option value="">—</option>' : '') + Object.entries(m).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${t[0]} · ${t[1]}</option>`).join('');
const clEff = (c) => c.status || c.proposed_status;
const clNow = (c) => ['active', 'paused'].includes(clEff(c));   // a current student; everyone else is in the archive
const clCode = (c) => c ? `<span class="ltr" style="white-space:nowrap">${esc(c.client_no)}</span>${c.legacy_code ? `<div class="sub ltr">${esc(c.legacy_code)}</div>` : ''}` : '—';
const clOpts = (clients, sel) => { const o = (z) => z.map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.client_no)}${c.legacy_code ? ' · ' + esc(c.legacy_code) : ''}</option>`).join(''), old = clients.filter((c) => !clNow(c));
  return '<option value="">—</option>' + o(clients.filter(clNow)) + (old.length ? `<optgroup label="${esc(T('الأرشيف', 'Archive'))}">${o(old)}</optgroup>` : ''); };
const staffOpts = (sel) => '<option value="">—</option>' + S.staff.filter((s) => s.status !== 'inactive').map((s) => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.full_name_ar)}</option>`).join('');
const formRow = (form) => { const f = Object.fromEntries(new FormData(form).entries()); for (const k in f) if (f[k] === '') f[k] = null; return f; };
const saveBtns = () => `<div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`;
async function saveRow(table, row, id) {
  const { error } = id ? await sb.from(table).update(row).eq('id', id) : await sb.from(table).insert(row);
  if (error) { toast(errMsg(error), true); return false; }
  closeModal(); toast(L('تم الحفظ', 'Saved')); route(); return true;
}

/* =============== ADMISSIONS AND REGISTRATION =============== */
async function admLoad() {
  const [C, E, N, R] = await Promise.all([
    sb.from('client').select('*').order('client_no'),
    sb.from('adm_enquiry').select('*').order('enquiry_date', { ascending: false, nullsFirst: false }),
    sb.from('enrolment').select('*').order('legacy_ref'),
    sb.from('adm_review').select('*').order('ref'),
  ]);
  for (const x of [C, E, N, R]) if (x.error) throw x.error;
  return { clients: C.data || [], enquiries: E.data || [], enrols: N.data || [], reviews: R.data || [] };
}
async function viewAdm(v, tab, arg) {
  if (tab === 'students') return viewStudents(v);
  if (tab === 's') return viewStudent(v, arg);
  if (tab === 'archive') return viewArchive(v);
  if (!admCanRead()) throw new Error('NOT_ALLOWED');
  tab = tab || 'enquiries';
  const [d, sm] = await Promise.all([admLoad(), rpc('adm_summary')]);
  if (tab === 'c') return admClient(v, d, arg);
  if (tab === 'review') { location.replace('#/check'); return; }
  const head = { enquiries: ['طلبات القبول', 'Enquiries', `${sm.enquiries_open ?? 0} طلبات مفتوحة.`, `${sm.enquiries_open ?? 0} open enquiries.`],
    clients: ['ملفات الأطفال', "Children's files", `${sm.active} أطفال مسجلون، و${sm.incomplete} ملفات ناقصة.`, `${sm.active} children enrolled, and ${sm.incomplete} files incomplete.`],
    enrolments: ['البرامج', 'Programmes', `${sm.enrolments} تسجيلات، منها ${sm.enrol_need_match} تحتاج مطابقة.`, `${sm.enrolments} enrolments, ${sm.enrol_need_match} needing a match.`] }[tab] || ['', '', '', ''];
  v.innerHTML = `<div class="page-head"><div><h1>${L(head[0], head[1])}</h1>
    <div class="sub">${L('بالرموز فقط (SCADD-C). لا تُسجَّل هنا أسماء الأطفال أو أولياء الأمور أو أرقام هواتفهم؛ ملف الأسرة يبقى لدى الاستقبال.', 'Codes only (SCADD-C). Child and parent names and phone numbers are not recorded here; the family file stays with reception.')}</div></div>
    ${tab === 'clients' ? `<a class="btn" href="#/adm/enrolments">${LI('البرامج', 'Programmes')}</a>` : tab === 'enrolments' ? `<a class="btn" href="#/adm/clients">${LI('الملفات', 'Files')}</a>` : ''}</div>
  <p class="muted" style="margin:-6px 0 14px">${L(head[2], head[3])}</p>
  <div id="admb"></div>`;
  const b = $('#admb');
  if (tab === 'clients') admClients(b, d);
  else if (tab === 'enrolments') admEnrols(b, d);
  else admEnquiries(b, d);
}
function admEnquiries(b, d) {
  const cm = Object.fromEntries(d.clients.map((c) => [c.id, c]));
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
    <select id="es"><option value="open">المفتوحة · Open</option>${selOpts(EQ_STAGE, '', false)}<option value="">الكل · All</option></select>
    <select id="et"><option value="">كل الأنواع · All types</option>${selOpts(EQ_TYPE)}</select>
    <label class="row" style="gap:6px"><input type="checkbox" id="eno"> ${L('بلا مسؤول', 'No owner')}</label>
    <span class="spacer"></span><a class="btn" href="#/adm/archive">${LI('الأرشيف', 'Archive')}</a>${admCanWrite() ? `<button class="btn primary" id="en">${LI('طلب جديد', 'New enquiry')}</button>` : ''}</div></div>
    <div class="note">${L('كل طلب يُسجَّل مرة واحدة، ويُحدَّد له مسؤول متابعة وموعد تالٍ. الطلب لا ينشئ رسومًا.', 'Record each enquiry once, with a follow-up owner and next date. An enquiry does not create fees.')}</div><div id="el" style="margin-top:12px"></div>`;
  const draw = () => {
    const s = $('#es').value, t = $('#et').value, no = $('#eno').checked;
    const list = d.enquiries.filter((e) => !e.archived_on && (!s || (s === 'open' ? EQ_OPEN.includes(e.stage) : e.stage === s)) && (!t || e.enquiry_type === t) && (!no || !e.owner_id));
    $('#el').innerHTML = list.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('التاريخ', 'Date')}</th><th>${L('النوع', 'Type')}</th><th>${L('المرحلة', 'Stage')}</th><th>${L('المستفيد', 'Client')}</th><th>${L('مسؤول المتابعة', 'Owner')}</th><th>${L('الموعد التالي', 'Next date')}</th><th>${L('ملاحظة', 'Note')}</th></tr>
      ${list.map((e) => `<tr class="click" data-e="${e.id}"><td class="ltr" style="white-space:nowrap">${esc(e.legacy_ref || e.ref)}</td><td style="white-space:nowrap">${fmtDate(e.enquiry_date)}</td><td>${LI(...EQ_TYPE[e.enquiry_type])}</td><td>${bdg(EQ_STAGE, e.stage)}</td>
        <td>${e.client_id ? clCode(cm[e.client_id]) : '—'}</td><td>${e.owner_id ? esc(staffName(e.owner_id)) : `<span class="badge b-returned">${LI('بلا مسؤول', 'No owner')}</span>`}</td>
        <td style="white-space:nowrap">${e.next_date ? (EQ_OPEN.includes(e.stage) && e.next_date < today() ? `<b class="bad">${fmtDate(e.next_date)}</b>` : fmtDate(e.next_date)) : '—'}</td><td class="sub">${esc(e.note || '')}</td></tr>`).join('')}</table></div>
      <div class="sub" style="margin-top:6px">${L(`${list.length} طلباً`, `${list.length} enquiries`)}</div>` : `<div class="empty">${L('لا طلبات.', 'No enquiries.')}</div>`;
    $('#el').querySelectorAll('[data-e]').forEach((r) => r.onclick = () => admCanWrite() && admEnquiryModal(d.enquiries.find((x) => x.id === r.dataset.e), d));
  };
  ['#es', '#et', '#eno'].forEach((k) => ($(k).onchange = draw));
  if ($('#en')) $('#en').onclick = () => admEnquiryModal(null, d);
  draw();
}
function admEnquiryModal(e, d) {
  const x = e || { enquiry_date: today(), stage: 'follow_up', enquiry_type: 'consultation' };
  S.recNext = e && e.id ? { t: 'adm_enquiry', id: e.id } : null;
  modal(`<h2>${e ? esc(e.legacy_ref || e.ref) : L('طلب قبول جديد', 'New enquiry')}</h2><form id="eqf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('التاريخ', 'Date')} *</label><input type="date" name="enquiry_date" required value="${x.enquiry_date || ''}"></div>
    <div class="field"><label class="lbl">${L('النوع', 'Type')} *</label><select name="enquiry_type">${selOpts(EQ_TYPE, x.enquiry_type)}</select></div>
    <div class="field"><label class="lbl">${L('المرحلة', 'Stage')}</label><select name="stage">${selOpts(EQ_STAGE, x.stage)}</select></div>
    <div class="field"><label class="lbl">${L('جهة الإحالة', 'Referral source')}</label><input type="text" name="referral" value="${esc(x.referral || '')}" placeholder="إعلان، مدرسة، طبيب… · Ad, school, doctor…"></div>
    <div class="field"><label class="lbl">${L('رمز المستفيد (بعد تثبيت الهوية)', 'Client code (after identity is confirmed)')}</label><select name="client_id">${clOpts(d.clients, x.client_id)}</select></div>
    <div class="field"><label class="lbl">${L('مسؤول المتابعة', 'Follow-up owner')}</label><select name="owner_id">${staffOpts(x.owner_id)}</select></div>
    <div class="field"><label class="lbl">${L('الموعد التالي', 'Next date')}</label><input type="date" name="next_date" value="${x.next_date || ''}"></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة (دون أسماء أو أرقام هواتف)', 'Note (no names or phone numbers)')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>
    ${saveBtns()}</form>${e ? `<div class="row" style="margin-top:10px"><button type="button" class="btn" id="eqa">${LI('إلى الأرشيف', 'Send to archive')}</button></div>` : ''}`);
  if ($('#eqa')) $('#eqa').onclick = () => enqArchive(e.id, true);
  $('#eqf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target);
    if (EQ_OPEN.includes(f.stage) && !f.owner_id) return toast(L('حدد مسؤول المتابعة للطلب المفتوح', 'Set a follow-up owner for an open enquiry'), true);
    saveRow('adm_enquiry', f, e && e.id); };
}
/* The archive keeps an enquiry as it is, stage included; it only leaves the working list and the counts. Restoring puts it back. */
async function enqArchive(id, on) {
  const { error } = await sb.from('adm_enquiry').update({ archived_on: on ? today() : null, archived_by: on ? S.ctx.staff?.id || null : null, archive_note: null }).eq('id', id);
  if (error) return toast(errMsg(error), true);
  closeModal(); toast(on ? L('أُرسل إلى الأرشيف.', 'Sent to the archive.') : L('أُعيد الطلب إلى القائمة.', 'The enquiry is back in the list.')); route();
}
/* A student's archive: the server closes the team and enrolments, and the restore opens exactly those again (client_archive, client_restore). */
function clArchiveModal(c, name) {
  modal(`<h2>${L('إرسال إلى الأرشيف', 'Send to archive')}</h2><p class="muted">${name ? esc(name) + ' · ' : ''}<span class="ltr">${esc(c.client_no)}</span></p>
    <p>${L('يبقى الملف وكل سجلاته محفوظة، ويخرج الطالب من القوائم والأعداد والمهام، وينتهي ربطه بفريقه. يمكن إعادته في أي وقت.', 'The file and all its records are kept. The student leaves the lists, counts and tasks, and the link to the team ends. You can restore them at any time.')}</p>
    <form id="caf" class="form"><div class="grid g2"><div class="field"><label class="lbl">${L('آخر يوم', 'Last day')} *</label><input type="date" name="d" required value="${today()}"></div>
    <div class="field"><label class="lbl">${L('السبب', 'Reason')} *</label><select name="r" required><option value="">—</option>${[['انتهاء البرنامج', 'Programme finished'], ['انسحاب الأسرة', 'Family withdrew'], ['انتقال إلى مركز آخر', 'Moved to another centre'], ['لم يكمل التسجيل', 'Did not complete registration'], ['أخرى', 'Other']].map(([x, y]) => `<option value="${esc(y)}">${esc(T(x, y))}</option>`).join('')}</select></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة أو مرجع القرار', 'Note or decision reference')}</label><input type="text" name="n"></div>
    <div class="row" style="margin-top:10px"><button class="btn primary">${LI('أرسل إلى الأرشيف', 'Send to archive')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#caf').onsubmit = async (ev) => { ev.preventDefault(); const f = new FormData(ev.target);
    try { await rpc('client_archive', { p_client: c.id, p_last_day: f.get('d'), p_reason: [f.get('r'), f.get('n')].filter(Boolean).join(' · ') }); closeModal(); toast(L('أُرسل إلى الأرشيف.', 'Sent to the archive.')); route(); }
    catch (e) { toast(errMsg(e), true); } };
}
const clArchBtn = (c) => !admCanWrite() ? '' : clNow(c) ? `<button class="btn" id="carc">${LI('إلى الأرشيف', 'Send to archive')}</button>` : `<button class="btn" id="cres">${LI('إعادة من الأرشيف', 'Restore from archive')}</button>`;
function clWireArch(c, name) { const a = $('#carc'), r = $('#cres'); if (a) a.onclick = () => clArchiveModal(c, name); if (r) r.onclick = () => clRestore(c.id); }
async function clRestore(id) { try { await rpc('client_restore', { p_client: id }); toast(L('أُعيد إلى قائمة الطلاب.', 'Back in the student list.')); route(); } catch (e) { toast(errMsg(e), true); } }
function admClients(b, d) {
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
    <input type="search" id="cq" placeholder="بحث بالرمز · Search code" style="max-width:220px">
    <select id="cs"><option value="now">${L('الطلاب الحاليون', 'Current students')}</option><option value="">كل الحالات · All</option>${Object.entries(CL_ST).map(([k, t]) => `<option value="${k}">${t[0]} · ${t[1]}</option>`).join('')}</select>
    <select id="cr"><option value="">كل المصادر · All sources</option>${selOpts(CL_STATE)}</select>
    <label class="row" style="gap:6px"><input type="checkbox" id="cu"> ${L('غير مؤكدة فقط', 'Unconfirmed only')}</label>
    <span class="spacer"></span>${admCanWrite() ? `<button class="btn primary" id="cn">${LI('ملف جديد', 'New file')}</button>` : ''}</div></div><div id="cl"></div>`;
  const draw = () => {
    const q = $('#cq').value.trim().toLowerCase(), s = $('#cs').value, r = $('#cr').value, u = $('#cu').checked;
    const list = d.clients.filter((c) => (!q || (c.client_no + ' ' + (c.legacy_code || '')).toLowerCase().includes(q)) && (!s || (s === 'now' ? clNow(c) : clEff(c) === s)) && (!r || c.record_state === r) && (!u || !c.status));
    $('#cl').innerHTML = `<div class="tbl"><table><tr><th>${L('الرمز', 'Code')}</th><th>${L('سنة الميلاد', 'Birth year')}</th><th>${L('المصدر', 'Source state')}</th><th>${L('أقدم تسجيل', 'First seen')}</th><th>${L('آخر كشف', 'Last list')}</th><th>${L('اكتمال الملف', 'File check')}</th><th>${L('الحالة', 'Status')}</th></tr>
      ${list.map((c) => `<tr class="click" data-c="${c.id}"><td>${clCode(c)}</td><td>${c.birth_year || '—'}</td><td>${c.record_state ? LI(...CL_STATE[c.record_state]) : '—'}</td><td style="white-space:nowrap">${fmtDate(c.first_seen)}</td><td style="white-space:nowrap">${c.last_list ? String(c.last_list).slice(0, 7) : '—'}</td>
        <td>${c.file_check === 'incomplete' ? `<span class="badge b-returned">${LI('ناقص', 'Incomplete')}</span>` : `<span class="badge b-approved">${LI('مكتمل أساسيًا', 'Basic complete')}</span>`}</td>
        <td>${bdg(CL_ST, clEff(c))}${c.status ? '' : `<div class="sub">${L('مقترحة', 'proposed')}</div>`}</td></tr>`).join('')}</table></div><div class="sub" style="margin-top:6px">${L(`${list.length} ملفاً`, `${list.length} files`)}</div>`;
    $('#cl').querySelectorAll('[data-c]').forEach((x) => x.onclick = () => (location.hash = `#/adm/c/${x.dataset.c}`));
  };
  $('#cq').oninput = draw; ['#cs', '#cr', '#cu'].forEach((k) => ($(k).onchange = draw));
  if ($('#cn')) $('#cn').onclick = () => admClientModal(null);
  draw();
}
function admClientModal(c) {
  const x = c || { file_check: 'incomplete', proposed_status: 'active' };
  S.recNext = c && c.id ? { t: 'client', id: c.id } : null;
  modal(`<h2>${c ? esc(c.client_no) : L('ملف مستفيد جديد', 'New client file')}</h2>
    ${c ? '' : `<div class="note">${L('يُنشأ الرمز تلقائيًا (SCADD-C). ابحث أولًا عن ملف قائم لدى الاستقبال حتى لا يتكرر الطفل بملفين.', 'The code is created automatically (SCADD-C). Check reception\'s records first so no child gets two files.')}</div>`}
    <form id="clf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('سنة الميلاد', 'Birth year')}</label><input type="number" name="birth_year" min="1990" max="2100" value="${x.birth_year || ''}"></div>
    <div class="field"><label class="lbl">${L('اكتمال الملف', 'File check')}</label><select name="file_check"><option value="incomplete" ${x.file_check === 'incomplete' ? 'selected' : ''}>ناقص · Incomplete</option><option value="basic_complete" ${x.file_check === 'basic_complete' ? 'selected' : ''}>مكتمل أساسيًا · Basic complete</option></select></div>
    <div class="field"><label class="lbl">${L('أقدم تسجيل', 'First seen')}</label><input type="date" name="first_seen" value="${x.first_seen || ''}"></div>
    <div class="field"><label class="lbl">${L('الرمز القديم', 'Legacy code')}</label><input type="text" name="legacy_code" value="${esc(x.legacy_code || '')}" ${c ? 'disabled' : ''}></div></div>
    <div class="field"><label class="lbl">${L('ملاحظات (دون أسماء)', 'Notes (no names)')}</label><input type="text" name="notes" value="${esc(x.notes || '')}"></div>${saveBtns()}</form>`);
  $('#clf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target); if (f.birth_year) f.birth_year = Number(f.birth_year);
    if (c) delete f.legacy_code; else f.proposed_status = 'active';
    saveRow('client', f, c && c.id); };
}
function admClient(v, d, id) {
  const c = d.clients.find((x) => x.id === id); if (!c) throw new Error('NOT_FOUND');
  const enq = d.enquiries.filter((e) => e.client_id === id), en = d.enrols.filter((e) => e.client_id === id), rv = d.reviews.filter((r) => r.client_id === id);
  v.innerHTML = `<div class="page-head"><div><a href="#/adm/clients" class="sub">← ${L('ملفات المستفيدين', 'Client files')}</a><h1 class="ltr" style="text-align:start">${esc(c.client_no)}</h1>
    <div class="sub">${c.legacy_code ? L('الرمز القديم: ', 'Legacy code: ') + esc(c.legacy_code) : ''}</div></div>${admCanWrite() ? `<div class="row"><button class="btn" id="ce">${LI('تعديل', 'Edit')}</button>${clArchBtn(c)}</div>` : ''}</div>
  <div class="grid g2"><div class="card"><h3 style="margin-top:0">${L('الملف', 'File')}</h3><div class="kv">
    <div class="k">${L('الحالة', 'Status')}</div><div>${bdg(CL_ST, clEff(c))} ${c.status ? `<span class="sub">${esc(c.status_ref)} · ${fmtDate(c.status_on)}</span>` : `<span class="sub">${L('مقترحة من الملف، غير مؤكدة', 'proposed from the workbook, not confirmed')}</span>`}</div>
    <div class="k">${L('في المصدر', 'In source')}</div><div>${c.record_state ? LI(...CL_STATE[c.record_state]) : '—'}</div>
    <div class="k">${L('سنة الميلاد', 'Birth year')}</div><div>${c.birth_year || '—'}</div>
    <div class="k">${L('أقدم تسجيل', 'First seen')}</div><div>${fmtDate(c.first_seen)}</div><div class="k">${L('توقف سابق', 'Prior stop')}</div><div>${fmtDate(c.prior_stop)}</div>
    <div class="k">${L('آخر كشف', 'Last list')}</div><div>${c.last_list ? String(c.last_list).slice(0, 7) : '—'}</div>
    <div class="k">${L('ملاحظات الاستيراد', 'Import notes')}</div><div>${esc(c.import_notes || '—')}</div><div class="k">${L('ملاحظات', 'Notes')}</div><div>${esc(c.notes || '—')}</div></div></div>
  ${admCanWrite() && clNow(c) ? `<div class="card"><h3 style="margin-top:0">${L('تأكيد الحالة', 'Confirm status')}</h3><form id="csf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="status">${['active', 'paused'].map((k) => `<option value="${k}" ${k === (c.status || c.proposed_status) ? 'selected' : ''}>${CL_ST[k][0]} · ${CL_ST[k][1]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('التاريخ', 'Date')}</label><input type="date" name="status_on" required value="${c.status_on || today()}"></div></div>
    <div class="field"><label class="lbl">${L('المرجع (قائمة الحضور، خطة معتمدة، كتاب توقف)', 'Reference (attendance list, approved plan, stop letter)')} *</label><input type="text" name="status_ref" required value="${esc(c.status_ref || '')}"></div>
    <button class="btn primary">${LI('تأكيد', 'Confirm')}</button></form></div>` : ''}</div>
  <h3>${L('التسجيلات', 'Enrolments')}</h3>${admEnrolTable(en, d)}
  <h3>${L('طلبات القبول', 'Enquiries')}</h3>${enq.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('التاريخ', 'Date')}</th><th>${L('النوع', 'Type')}</th><th>${L('المرحلة', 'Stage')}</th></tr>${enq.map((e) => `<tr><td class="ltr">${esc(e.legacy_ref || e.ref)}</td><td>${fmtDate(e.enquiry_date)}</td><td>${LI(...EQ_TYPE[e.enquiry_type])}</td><td>${bdg(EQ_STAGE, e.stage)}</td></tr>`).join('')}</table></div>` : `<div class="empty">—</div>`}
  <h3>${L('المتابعات', 'Review items')}</h3><div id="crv"></div>`;
  $('#crv').innerHTML = admReviewTable(rv, d, false); admWireReviews($('#crv'), rv);
  if ($('#ce')) $('#ce').onclick = () => admClientModal(c);
  clWireArch(c);
  v.querySelectorAll('[data-n]').forEach((r) => r.onclick = () => admCanWrite() && admEnrolModal(d.enrols.find((x) => x.id === r.dataset.n), d));
  if ($('#csf')) $('#csf').onsubmit = (ev) => { ev.preventDefault(); saveRow('client', formRow(ev.target), c.id); };
}
function admEnrolTable(list, d) {
  const cm = Object.fromEntries(d.clients.map((c) => [c.id, c]));
  return list.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('المستفيد', 'Client')}</th><th>${L('المسار', 'Track')}</th><th>${L('البرنامج', 'Programme')}</th><th>${L('البداية', 'Start')}</th><th>${L('النهاية', 'End')}</th><th>${L('مرجع الخطة', 'Plan ref')}</th><th>${L('مسؤول الملف', 'Case owner')}</th><th>${L('الوضع', 'State')}</th></tr>
    ${list.map((e) => `<tr class="click" data-n="${e.id}"><td class="ltr" style="white-space:nowrap">${esc(e.legacy_ref || e.ref)}</td><td>${clCode(cm[e.client_id])}</td><td>${LI(...TRACK[e.track])}</td><td>${LI(...PROGRAM[e.program])}</td>
      <td style="white-space:nowrap">${fmtDate(e.start_date)}</td><td style="white-space:nowrap">${fmtDate(e.end_date)}</td><td>${esc(e.plan_ref || '—')}</td><td>${e.case_owner_id ? esc(staffName(e.case_owner_id)) : '—'}</td><td>${bdg(EN_STATE, e.state)}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${L('لا تسجيلات.', 'No enrolments.')}</div>`;
}
function admEnrols(b, d) {
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row">
    <select id="ns"><option value="">كل الأوضاع · All states</option>${selOpts(EN_STATE)}</select><select id="nt"><option value="">كل المسارات · All tracks</option>${selOpts(TRACK)}</select>
    <select id="np"><option value="">كل البرامج · All programmes</option>${selOpts(PROGRAM)}</select>
    <span class="spacer"></span>${admCanWrite() ? `<button class="btn primary" id="nn">${LI('تسجيل جديد', 'New enrolment')}</button>` : ''}</div></div>
    <div class="note">${L('لكل مسار تسجيل مستقل. لا يصبح التسجيل «منتظمًا» إلا بمرجع الخطة المعتمدة من مدير البرامج، والرسم تحدده المالية.', 'Each track is a separate enrolment. An enrolment becomes "active" only with the plan reference approved by the Program Director; Finance sets the fee.')}</div><div id="nl" style="margin-top:12px"></div>`;
  const draw = () => { const s = $('#ns').value, t = $('#nt').value, p = $('#np').value;
    $('#nl').innerHTML = admEnrolTable(d.enrols.filter((e) => (!s || e.state === s) && (!t || e.track === t) && (!p || e.program === p)), d);
    $('#nl').querySelectorAll('[data-n]').forEach((r) => r.onclick = () => admCanWrite() && admEnrolModal(d.enrols.find((x) => x.id === r.dataset.n), d)); };
  ['#ns', '#nt', '#np'].forEach((k) => ($(k).onchange = draw));
  if ($('#nn')) $('#nn').onclick = () => admEnrolModal(null, d);
  draw();
}
function admEnrolModal(e, d) {
  const x = e || { state: 'needs_match', track: 'center', program: 'unspecified', start_date: today() };
  S.recNext = e && e.id ? { t: 'enrolment', id: e.id } : null;
  modal(`<h2>${e ? esc(e.legacy_ref || e.ref) : L('تسجيل جديد', 'New enrolment')}</h2><form id="enf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('المستفيد', 'Client')} *</label><select name="client_id" required ${e ? 'disabled' : ''}>${clOpts(d.clients, x.client_id)}</select></div>
    <div class="field"><label class="lbl">${L('المسار', 'Track')} *</label><select name="track">${selOpts(TRACK, x.track)}</select></div>
    <div class="field"><label class="lbl">${L('البرنامج', 'Programme')}</label><select name="program">${selOpts(PROGRAM, x.program)}</select></div>
    <div class="field"><label class="lbl">${L('الوضع', 'State')}</label><select name="state">${selOpts(EN_STATE, x.state)}</select></div>
    <div class="field"><label class="lbl">${L('البداية', 'Start')}</label><input type="date" name="start_date" value="${x.start_date || ''}"></div>
    <div class="field"><label class="lbl">${L('النهاية', 'End')}</label><input type="date" name="end_date" value="${x.end_date || ''}"></div>
    <div class="field"><label class="lbl">${L('مرجع الخطة المعتمدة', 'Approved plan reference')}</label><input type="text" name="plan_ref" value="${esc(x.plan_ref || '')}"></div>
    <div class="field"><label class="lbl">${L('الجهة الدافعة', 'Payer')}</label><select name="payer">${['', 'الأسرة · Family', 'مدرسة · School', 'جهة داعمة · Sponsor', 'تأمين · Insurance'].map((p) => `<option value="${p}" ${p === (x.payer || '') ? 'selected' : ''}>${p || '—'}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('مسؤول الملف', 'Case owner')}</label><select name="case_owner_id">${staffOpts(x.case_owner_id)}</select></div>
    <div class="field"><label class="lbl">${L('طلب القبول', 'Enquiry')}</label><select name="enquiry_id"><option value="">—</option>${d.enquiries.filter((q) => !x.client_id || !q.client_id || q.client_id === x.client_id).map((q) => `<option value="${q.id}" ${q.id === x.enquiry_id ? 'selected' : ''}>${esc(q.legacy_ref || q.ref)} · ${fmtDate(q.enquiry_date)}</option>`).join('')}</select></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>${saveBtns()}</form>`);
  $('#enf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target); if (e) delete f.client_id;
    if (f.state === 'active' && !f.plan_ref) return toast(L('أدخل مرجع الخطة المعتمدة قبل اعتبار التسجيل منتظمًا', 'Enter the approved plan reference before marking the enrolment active'), true);
    saveRow('enrolment', f, e && e.id); };
}
function admReviewTable(list, d, withClient = true) {
  const cm = Object.fromEntries(d.clients.map((c) => [c.id, c]));
  return list.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th>${withClient ? `<th>${L('المستفيد', 'Client')}</th>` : ''}<th>${L('الموضوع', 'Topic')}</th><th>${L('ما يجب التحقق منه', 'What to check')}</th><th>${L('الجهة', 'Owner')}</th><th>${L('الحالة', 'Status')}</th><th></th></tr>
    ${list.map((r) => `<tr class="click" data-rec="adm_review:${r.id}"><td class="ltr" style="white-space:nowrap">${esc(r.ref)}${r.legacy_ref ? `<div class="sub">${esc(r.legacy_ref)}</div>` : ''}</td>${withClient ? `<td>${r.client_id ? `<a href="#/adm/c/${r.client_id}">${clCode(cm[r.client_id])}</a>` : '—'}</td>` : ''}
      <td>${esc(r.topic)}</td><td style="max-width:420px">${esc(r.what_to_check)}${r.status === 'closed' ? `<div class="sub">${esc(fmtDate(r.closed_on))} · ${esc(r.closing_ref || '')}${r.closing_note ? ' · ' + esc(r.closing_note) : ''}</div>` : ''}</td>
      <td>${r.owner === 'FIN' ? LI('المالية', 'Finance') : LI('التسجيل', 'Registration')}</td><td>${hrRvBadge(r.status)}</td>
      <td style="white-space:nowrap">${r.status !== 'closed' ? `<button class="btn small" data-aqp="${r.id}">${LI('قيد المتابعة', 'In progress')}</button> <button class="btn small ok" data-aqc="${r.id}">${LI('إغلاق', 'Close')}</button>` : ''}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${L('لا متابعات.', 'No review items.')}</div>`;
}
function admWireReviews(root, reviews) {
  root.querySelectorAll('[data-aqp]').forEach((x) => x.onclick = async () => { const { error } = await sb.from('adm_review').update({ status: 'in_progress' }).eq('id', x.dataset.aqp); if (error) return toast(errMsg(error), true); route(); });
  root.querySelectorAll('[data-aqc]').forEach((x) => x.onclick = () => {
    const r = reviews.find((y) => y.id === x.dataset.aqc);
    S.recNext = { t: 'adm_review', id: r.id };
    modal(`<h2>${L('إغلاق متابعة', 'Close review item')} <span class="badge ltr">${esc(r.ref)}</span></h2><p>${esc(r.what_to_check)}</p><form id="aqf" class="form">
      <div class="field"><label class="lbl">${L('مرجع الإثبات', 'Supporting reference')} *</label><input type="text" name="closing_ref" required></div>
      <div class="field"><label class="lbl">${L('نتيجة المراجعة (دون أسماء)', 'Outcome (no names)')}</label><textarea name="closing_note" rows="3"></textarea></div>
      <div class="field"><label class="lbl">${L('تاريخ الإغلاق', 'Closed on')}</label><input type="date" name="closed_on" value="${today()}" required></div>
      <div class="row"><button class="btn primary">${LI('إغلاق', 'Close item')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#aqf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target); f.status = 'closed'; saveRow('adm_review', f, r.id); };
  });
}
function admReviews(b, d) {
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row"><select id="qs"><option value="open">المفتوحة · Open</option><option value="closed">المغلقة · Closed</option><option value="">الكل · All</option></select>
    <span class="spacer"></span>${admCanWrite() ? `<button class="btn" id="qn">${LI('متابعة جديدة', 'New item')}</button>` : ''}</div></div><div id="ql"></div>`;
  const draw = () => { const s = $('#qs').value; const list = d.reviews.filter((r) => !s || (s === 'open' ? r.status !== 'closed' : r.status === 'closed'));
    $('#ql').innerHTML = admReviewTable(list, d); admWireReviews($('#ql'), d.reviews); };
  $('#qs').onchange = draw;
  if ($('#qn')) $('#qn').onclick = () => {
    modal(`<h2>${L('متابعة جديدة', 'New review item')}</h2><form id="nqf" class="form">
      <div class="field"><label class="lbl">${L('المستفيد', 'Client')}</label><select name="client_id">${clOpts(d.clients)}</select></div>
      <div class="field"><label class="lbl">${L('الموضوع', 'Topic')} *</label><input type="text" name="topic" required></div>
      <div class="field"><label class="lbl">${L('ما يجب التحقق منه (دون أسماء)', 'What to check (no names)')} *</label><textarea name="what_to_check" rows="3" required></textarea></div>
      <div class="field"><label class="lbl">${L('الجهة', 'Owner')}</label><select name="owner"><option value="REG">التسجيل · Registration</option>${has('GM') ? '<option value="FIN">المالية · Finance</option>' : ''}</select></div>${saveBtns()}</form>`);
    $('#nqf').onsubmit = (ev) => { ev.preventDefault(); saveRow('adm_review', formRow(ev.target)); };
  };
  draw();
}

/* =============== INCOME: FEES, RECEIPTS, BANK, REVENUE (GM + FM) =============== */
async function viewInc(v, tab, arg) {
  if (!incCan()) throw new Error('NOT_ALLOWED');
  tab = tab || 'fees';
  const [C, N] = await Promise.all([sb.from('client').select('id,client_no,legacy_code,status,proposed_status').order('client_no'), sb.from('enrolment').select('id,ref,legacy_ref,client_id,track,program,state')]);
  if (C.error) throw C.error; if (N.error) throw N.error;
  const ctx = { clients: C.data || [], enrols: N.data || [] }; ctx.cm = Object.fromEntries(ctx.clients.map((c) => [c.id, c]));
  const head = { fees: ['الرسوم', 'Fees'], receipts: ['سندات القبض', 'Receipts'], bank: ['البنك', 'Bank'], revenue: ['الإيراد المعتمد', 'Approved revenue'], archive: ['أرشيف الفواتير', 'Invoice archive'] }[tab] || ['', ''];
  v.innerHTML = `<div class="page-head"><div><h1>${L(head[0], head[1])}</h1>
    <div class="sub">${L('سري: للمدير العام والمدير المالي فقط. التحصيل لا يُعدّ إيرادًا إلا بعد اعتماد مستند الخدمة. سطر لكل مطالبة؛ التخفيض يُذكر سببه ومرجعه؛ الشيك المعلّق لا يُحسب نقدًا قبل إشعار البنك؛ سند القبض مكتمل حين يحمل الرقم والتاريخ والطريقة والمحصّل.', 'Confidential: General Manager and Financial Manager only. Collection is not revenue until the service document is approved. One line per claim; every discount has a reason and reference; a pending cheque is not cash until the bank confirms it; a receipt is complete with its number, date, method and collector.')}</div></div>
    ${['fees', 'archive'].includes(tab) ? `<div class="row"><a class="btn" href="#/inc/receipts">${LI('سندات القبض', 'Receipts')}</a><a class="btn" href="#/inc/revenue">${LI('الإيراد', 'Revenue')}</a></div>` : tab === 'bank' ? '' : `<a class="btn" href="#/inc">${LI('الرسوم', 'Fees')}</a>`}</div>
    ${unitBar()}<div id="incb"></div>`;
  const b = $('#incb');
  if (tab === 'receipts') return incReceipts(b, ctx);
  if (tab === 'bank') return incBank(b, ctx);
  if (tab === 'revenue') return incRevenue(b, ctx, arg);
  if (tab === 'archive') return incArchive(b, ctx, arg);
  return incFees(b, ctx, arg);
}
async function incFees(b, ctx, month) {
  if (!(month && /^\d{4}-\d{2}$/.test(month))) {
    const { data } = await sb.from('fin_charge').select('service_month').lte('service_month', today().slice(0, 7) + '-01').order('service_month', { ascending: false }).limit(1);
    month = data && data.length ? data[0].service_month.slice(0, 7) : today().slice(0, 7);
  }
  let [{ data: ch, error }, sm] = await Promise.all([sb.from('fin_charge_v').select('*').eq('service_month', month + '-01').order('legacy_ref'), rpc('fin_summary', { p_month: month + '-01' })]);
  if (error) throw error;
  const chAll = ch; ch = chAll.filter((c) => inUnit(c.track === 'inclusion'));
  { const live = ch.filter((c) => !c.cancelled); const s = (k, l = live) => l.reduce((a, c) => a + Number(c[k] || 0), 0);
    Object.assign(sm, { amount: s('amount', ch), discount: s('discount', ch), net: s('net'), paid: s('paid'), pending_cheque: s('pending_cheque'), balance: s('balance'),
      open_charges: live.filter((c) => +c.balance > 0.0005).length, no_invoice: live.filter((c) => !c.invoice_no).length, receipts_no_proof: s('receipts_no_proof'),
      by_track: Object.fromEntries(Object.entries(sm.by_track || {}).filter(([k]) => inUnit(k === 'inclusion'))) }); }
  { const { count } = await sb.from('fin_bank').select('id', { count: 'exact', head: true }).is('receipt_id', null).eq('account', UNIT === 'inclusion' ? 'inclusion' : 'centre'); sm.bank_unmatched = count || 0; }
  if (!chAll.length) { const { count } = await sb.from('fin_charge_archive').select('id', { count: 'exact', head: true }).eq('service_month', month + '-01'); if (count) return incArchive(b, ctx, month); }
  const cover = sm.net > 0 ? Math.round((sm.paid / sm.net) * 1000) / 10 : null;
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row"><label class="lbl" style="margin:0">${L('شهر الخدمة', 'Service month')}</label><input type="month" id="fm" value="${month}" style="max-width:200px">
      <span class="spacer"></span><button class="btn" id="fdraft">${LI('رسوم الشهر التالي', 'Next month\'s fees')}</button><button class="btn primary" id="fnew">${LI('رسم جديد', 'New charge')}</button></div></div>
    <div class="grid g4" style="margin-bottom:12px">
      ${tile('صافي الرسوم', 'Net fees', jd(sm.net), L(`قبل التخفيض ${jd(sm.amount)} · تخفيضات ${jd(sm.discount)}`, `Before discounts ${jd(sm.amount)} · discounts ${jd(sm.discount)}`))}
      ${tile('دفعات مسجلة', 'Payments recorded', jd(sm.paid), L(`نسبة التغطية ${cover ?? '—'}% · شيكات معلّقة ${jd(sm.pending_cheque)}`, `Coverage ${cover ?? '—'}% · cheques pending ${jd(sm.pending_cheque)}`))}
      ${tile('رصيد مفتوح', 'Open balance', jd(sm.balance), L(`${sm.open_charges} رسماً مفتوحاً · المفتوح مع المعلّق ${jd(+sm.balance + +sm.pending_cheque)}`, `${sm.open_charges} open charges · open incl. pending ${jd(+sm.balance + +sm.pending_cheque)}`))}
      ${tile('جودة الإثبات', 'Proof quality', sm.receipts_no_proof, L(`سندات قبض ناقصة · ${sm.no_invoice} رسوم بلا فاتورة · ${sm.bank_unmatched} حركة بنكية غير مطابقة`, `receipts missing proof · ${sm.no_invoice} charges without invoice · ${sm.bank_unmatched} bank lines unmatched`))}</div>
    <div style="margin-bottom:12px"><div class="card tight"><h3 style="margin-top:0">${L('حسب المسار', 'By track')}</h3><div class="tbl"><table><tr><th>${L('المسار', 'Track')}</th><th>${L('الصافي', 'Net')}</th><th>${L('المدفوع', 'Paid')}</th><th>${L('الرصيد', 'Balance')}</th><th>${L('التغطية', 'Coverage')}</th></tr>
      ${Object.entries(sm.by_track || {}).map(([k, t]) => `<tr><td>${LI(...(TRACK[k] || [k, '']))}</td><td class="ltr">${jd(t.net)}</td><td class="ltr">${jd(t.paid)}</td><td class="ltr">${+t.balance > 0.0005 ? `<b class="bad">${jd(t.balance)}</b>` : jd(t.balance)}</td><td>${t.net > 0 ? Math.round((t.paid / t.net) * 1000) / 10 + '%' : '—'}</td></tr>`).join('')}</table></div></div>
</div>
    <div class="row" style="margin-bottom:8px"><select id="fs"><option value="">كل الحالات · All</option>${selOpts(PAY_ST)}</select><select id="ft"><option value="">كل المسارات · All tracks</option>${selOpts(TRACK)}</select></div>
    <div id="fl"></div>`;
  const draw = () => { const s = $('#fs').value, t = $('#ft').value; const list = ch.filter((c) => (!s || c.pay_status === s) && (!t || c.track === t));
    $('#fl').innerHTML = list.length ? `<div class="tbl"><table><tr><th>${L('الرمز', 'Ref')}</th><th>${L('المستفيد', 'Client')}</th><th>${L('المسار', 'Track')}</th><th>${L('الفاتورة', 'Invoice')}</th><th>${L('الرسم', 'Fee')}</th><th>${L('التخفيض', 'Discount')}</th><th>${L('الصافي', 'Net')}</th><th>${L('المدفوع', 'Paid')}</th><th>${L('الرصيد', 'Balance')}</th><th>${L('الحالة', 'Status')}</th></tr>
      ${list.map((c) => `<tr class="click" data-f="${c.id}"><td class="ltr" style="white-space:nowrap">${esc(c.legacy_ref || c.ref)}</td><td>${clCode(ctx.cm[c.client_id])}</td><td>${LI(...TRACK[c.track])}</td>
        <td class="ltr">${c.invoice_no ? esc(c.invoice_no) : `<span class="badge b-returned">${LI('بلا رقم', 'None')}</span>`}</td><td class="ltr">${jd(c.amount)}</td><td class="ltr">${+c.discount ? jd(c.discount) : '—'}</td><td class="ltr"><b>${jd(c.net)}</b></td>
        <td class="ltr">${jd(c.paid)}${c.receipts_no_proof ? ` <span class="badge b-returned" title="receipts missing proof">${c.receipts_no_proof}</span>` : ''}</td><td class="ltr">${+c.balance > 0.0005 ? `<b class="bad">${jd(c.balance)}</b>` : jd(c.balance)}</td><td>${bdg(PAY_ST, c.pay_status)}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا رسوم لهذا الشهر.', 'No charges for this month.')}</div>`;
    $('#fl').querySelectorAll('[data-f]').forEach((r) => r.onclick = () => incChargeModal(ch.find((x) => x.id === r.dataset.f), ctx)); };
  $('#fs').onchange = draw; $('#ft').onchange = draw;
  $('#fm').onchange = () => (location.hash = `#/inc/fees/${$('#fm').value}`);
  $('#fnew').onclick = () => incChargeModal(null, ctx, month);
  $('#fdraft').onclick = () => feeDraftModal(month);
  draw();
}
async function incChargeModal(c, ctx, month) {
  const x = c || { service_month: (month || today().slice(0, 7)) + '-01', track: 'center', amount: 0, discount: 0 };
  const rc = c ? ((await sb.from('fin_receipt').select('*').eq('charge_id', c.id).order('receipt_date')).data || []) : [];
  S.recNext = c && c.id ? { t: 'fin_charge', id: c.id } : null;
  modal(`<h2>${c ? esc(c.legacy_ref || c.ref) : L('رسم جديد', 'New charge')}</h2><form id="chf" class="form"><div class="grid g3">
    <div class="field"><label class="lbl">${L('المستفيد', 'Client')} *</label><select name="client_id" required ${c ? 'disabled' : ''}>${clOpts(ctx.clients, x.client_id)}</select></div>
    <div class="field"><label class="lbl">${L('التسجيل', 'Enrolment')}</label><select name="enrolment_id"><option value="">—</option>${ctx.enrols.filter((e) => !x.client_id || e.client_id === x.client_id).map((e) => `<option value="${e.id}" ${e.id === x.enrolment_id ? 'selected' : ''}>${esc(e.legacy_ref || e.ref)} · ${PROGRAM[e.program][0]}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('المسار', 'Track')}</label><select name="track">${selOpts(TRACK, x.track)}</select></div>
    <div class="field"><label class="lbl">${L('شهر الخدمة', 'Service month')} *</label><input type="month" name="service_month" required value="${String(x.service_month).slice(0, 7)}"></div>
    <div class="field"><label class="lbl">${L('رقم الفاتورة', 'Invoice no.')}</label><input type="text" name="invoice_no" value="${esc(x.invoice_no || '')}"></div>
    <div class="field"><label class="lbl">${L('تاريخ الفاتورة', 'Invoice date')}</label><input type="date" name="invoice_date" value="${x.invoice_date || ''}"></div>
    <div class="field"><label class="lbl">${L('الرسم', 'Fee')} *</label><input type="number" step="0.001" min="0" name="amount" required value="${x.amount}"></div>
    <div class="field"><label class="lbl">${L('التخفيض أو الإلغاء', 'Discount or write-off')}</label><input type="number" step="0.001" min="0" name="discount" value="${x.discount}"></div>
    <div class="field"><label class="lbl">${L('تاريخ الاستحقاق', 'Due date')}</label><input type="date" name="due_date" value="${x.due_date || ''}"></div></div>
    <div class="field"><label class="lbl">${L('بيان التسوية ومرجعها', 'Discount reason and reference')}</label><input type="text" name="discount_note" value="${esc(x.discount_note || '')}"></div>
    <label class="row" style="gap:6px"><input type="checkbox" name="cancelled" ${x.cancelled ? 'checked' : ''}> ${L('رسم ملغى (يُستبعد من التحصيل)', 'Cancelled charge (excluded from collection)')}</label>
    ${c && c.source_ref ? `<div class="sub">${L('المصدر', 'Source')}: ${esc(c.source_ref)}</div>` : ''}${saveBtns()}</form>
    ${c ? `<h3>${L('سندات القبض', 'Receipts')}</h3><div class="row" style="margin-bottom:8px"><span>الرصيد · Balance: <b class="ltr ${+c.balance > 0.0005 ? 'bad' : ''}">${jd(c.balance)}</b></span><span class="spacer"></span><button class="btn primary" id="rcn">${LI('سند قبض', 'Record receipt')}</button></div>${incReceiptTable(rc, ctx, false)}` : ''}`);
  $('#chf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target);
    f.service_month = f.service_month + '-01'; f.amount = Number(f.amount || 0); f.discount = Number(f.discount || 0); f.cancelled = !!f.cancelled;
    if (f.discount > f.amount) return toast(L('التخفيض أكبر من الرسم', 'Discount is more than the fee'), true);
    if (f.discount > 0 && !f.discount_note) return toast(L('اذكر سبب التخفيض ومرجعه', 'Give the discount reason and reference'), true);
    if (c) delete f.client_id; saveRow('fin_charge', f, c && c.id); };
  if ($('#rcn')) $('#rcn').onclick = () => incReceiptModal(null, ctx, c);
  document.querySelectorAll('#mbg [data-r]').forEach((r) => r.onclick = () => incReceiptModal(rc.find((y) => y.id === r.dataset.r), ctx, c));
}
function incReceiptTable(list, ctx, withCharge = true) {
  return list.length ? `<div class="tbl"><table><tr><th>${L('الرمز', 'Ref')}</th>${withCharge ? `<th>${L('الرسم', 'Charge')}</th><th>${L('المستفيد', 'Client')}</th>` : ''}<th>${L('التاريخ', 'Date')}</th><th>${L('الطريقة', 'Method')}</th><th>${L('المبلغ', 'Amount')}</th><th>${L('رقم السند', 'Voucher')}</th><th>${L('المحصّل', 'Collector')}</th><th>${L('الوضع', 'State')}</th><th>${L('الإثبات', 'Proof')}</th></tr>
    ${list.map((r) => `<tr class="click" data-r="${r.id}"><td class="ltr" style="white-space:nowrap">${esc(r.legacy_ref || r.ref)}</td>${withCharge ? `<td class="ltr">${esc(r.charge_ref || '')}</td><td>${clCode(ctx.cm[r.client_id])}</td>` : ''}
      <td style="white-space:nowrap">${fmtDate(r.receipt_date)}</td><td>${LI(...RC_METHOD[r.method])}</td><td class="ltr">${jd(r.amount)}</td><td class="ltr">${esc(r.voucher_no || '—')}</td><td>${r.collector_id ? esc(staffName(r.collector_id)) : '—'}</td><td>${bdg(RC_STATE, r.state)}</td>
      <td>${r.proof_ok ? `<span class="badge b-approved">${LI('مكتمل', 'Complete')}</span>` : `<span class="badge b-returned">${LI('ناقص', 'Missing')}</span>`}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${L('لا سندات قبض.', 'No receipts.')}</div>`;
}
function incReceiptModal(r, ctx, charge) {
  const x = r || { receipt_date: today(), method: 'cash', state: 'recorded', amount: charge ? Math.max(+charge.balance, 0) : '' };
  S.recNext = r && r.id ? { t: 'fin_receipt', id: r.id } : null;
  modal(`<h2>${r ? esc(r.legacy_ref || r.ref) : L('سند قبض جديد', 'New receipt')}${charge ? ` <span class="badge ltr">${esc(charge.legacy_ref || charge.ref)}</span>` : ''}</h2><form id="rcf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('التاريخ', 'Date')}</label><input type="date" name="receipt_date" value="${x.receipt_date || ''}"></div>
    <div class="field"><label class="lbl">${L('المبلغ', 'Amount')} *</label><input type="number" step="0.001" min="0.001" name="amount" required value="${x.amount}"></div>
    <div class="field"><label class="lbl">${L('الطريقة', 'Method')}</label><select name="method">${selOpts(RC_METHOD, x.method)}</select></div>
    <div class="field"><label class="lbl">${L('الوضع', 'State')}</label><select name="state">${selOpts(RC_STATE, x.state)}</select></div>
    <div class="field"><label class="lbl">${L('رقم سند القبض', 'Receipt voucher no.')}</label><input type="text" name="voucher_no" value="${esc(x.voucher_no || '')}"></div>
    <div class="field"><label class="lbl">${L('المحصّل', 'Collector')}</label><select name="collector_id">${staffOpts(x.collector_id)}</select></div>
    <div class="field"><label class="lbl">${L('مرجع البنك أو الشيك', 'Bank or cheque reference')}</label><input type="text" name="bank_ref" value="${esc(x.bank_ref || '')}"></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>${saveBtns()}</form>`);
  $('#rcf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target); f.amount = Number(f.amount);
    if (f.method === 'cheque' && f.state === 'recorded' && !f.bank_ref) return toast(L('أدخل مرجع إشعار البنك قبل اعتبار الشيك مُحصّلًا', 'Enter the bank notice reference before treating the cheque as collected'), true);
    if (!r) f.charge_id = charge.id; saveRow('fin_receipt', f, r && r.id); };
}
async function incReceipts(b, ctx) {
  let [{ data: rc, error }, { data: ch }] = await Promise.all([sb.from('fin_receipt').select('*').order('legacy_ref'), sb.from('fin_charge').select('id,ref,legacy_ref,client_id,track')]);
  if (error) throw error;
  const chm = Object.fromEntries((ch || []).map((c) => [c.id, c]));
  rc = rc.filter((r) => inUnit(chm[r.charge_id]?.track === 'inclusion'));
  rc.forEach((r) => { const c = chm[r.charge_id] || {}; r.charge_ref = c.legacy_ref || c.ref; r.client_id = c.client_id; });
  const miss = rc.filter((r) => !r.proof_ok && r.state !== 'cancelled');
  b.innerHTML = `<div class="grid g4" style="margin-bottom:12px">${tile('سندات القبض', 'Receipts', rc.length)}${tile('إثبات ناقص', 'Proof missing', miss.length, L('رقم السند، التاريخ، الطريقة، المحصّل', 'Voucher no., date, method, collector'))}
    ${tile('بانتظار الصرف', 'Awaiting clearance', jd(rc.filter((r) => r.state === 'awaiting_clearance').reduce((a, r) => a + +r.amount, 0)))}${tile('دون طريقة دفع', 'Method unspecified', rc.filter((r) => r.method === 'unspecified').length)}</div>
    <div class="row" style="margin-bottom:8px"><label class="row" style="gap:6px"><input type="checkbox" id="rm" checked> ${L('الناقصة فقط', 'Missing proof only')}</label></div><div id="rl"></div>`;
  const draw = () => { const list = $('#rm').checked ? miss : rc; $('#rl').innerHTML = incReceiptTable(list, ctx);
    $('#rl').querySelectorAll('[data-r]').forEach((x) => x.onclick = () => incReceiptModal(rc.find((y) => y.id === x.dataset.r), ctx)); };
  $('#rm').onchange = draw; draw();
}
async function incBank(b, ctx) {
  const [{ data: bkAll, error }, { data: rc }, { data: chs }] = await Promise.all([sb.from('fin_bank').select('*').order('txn_date', { ascending: false }), sb.from('fin_receipt').select('id,ref,legacy_ref,amount,receipt_date,method,state,charge_id'), sb.from('fin_charge').select('id,track')]);
  if (error) throw error;
  const trk = Object.fromEntries((chs || []).map((c) => [c.id, c.track]));
  (rc || []).forEach((r) => { r.unit = trk[r.charge_id] === 'inclusion' ? 'inclusion' : 'centre'; });
  const bk = bkAll.filter((x) => inUnit(x.account === 'inclusion'));
  const noAcct = UNIT === 'inclusion' && !bkAll.some((x) => x.account === 'inclusion');
  const rm = Object.fromEntries((rc || []).map((r) => [r.id, r]));
  const un = bk.filter((x) => !x.receipt_id);
  b.innerHTML = `<div class="grid g4" style="margin-bottom:12px">${tile('حركات واردة', 'Incoming lines', bk.length, jd(bk.reduce((a, x) => a + +x.amount, 0)))}${tile('غير مطابقة', 'Unmatched', un.length, jd(un.reduce((a, x) => a + +x.amount, 0)))}
    ${tile('مطابقة مرجّحة', 'Likely matches', bk.filter((x) => !x.receipt_id && x.source_status === 'likely_match').length)}${tile('بانتظار تقرير نقاط البيع', 'Awaiting POS report', bk.filter((x) => x.source_status === 'awaiting_pos_report').length)}</div>
    ${noAcct ? `<div class="note">${L('لا حركات بعد في حساب الدمج الداخلي. أضف حركاته هنا عند فتحه؛ حركات حساب المركز لا تظهر هنا ولا تُجمع معه.', 'No lines yet in the Inclusion internal account. Add its lines here once it is open; centre account lines do not show here and are never added to it.')}</div>` : ''}
    <div class="note">${L('الحركة البنكية لا تُضاف إلى التحصيل مرة ثانية؛ تُربط بسند القبض المقابل بعد التحقق من الشهر وهوية الدافع.', 'A bank line is never added to collection a second time; link it to the matching receipt after checking the month and the payer.')}</div>
    <div class="row" style="margin:12px 0"><label class="row" style="gap:6px"><input type="checkbox" id="bu" checked> ${L('غير المطابقة فقط', 'Unmatched only')}</label><span class="spacer"></span><button class="btn" id="bn">${LI('حركة جديدة', 'New bank line')}</button></div><div id="bl"></div>`;
  const draw = () => { const list = $('#bu').checked ? un : bk;
    $('#bl').innerHTML = list.length ? `<div class="tbl"><table><tr><th>${L('التاريخ', 'Date')}</th><th>${L('مرجع الحركة', 'Txn ref')}</th><th>${L('القناة', 'Channel')}</th><th>${L('الوارد', 'Amount')}</th><th>${L('حالة المصدر', 'Source status')}</th><th>${L('السند المقابل', 'Matched receipt')}</th><th>${L('ملاحظة', 'Note')}</th></tr>
      ${list.map((x) => `<tr class="click" data-b="${x.id}"><td style="white-space:nowrap">${fmtDate(x.txn_date)}</td><td class="ltr sub">${esc(x.txn_ref)}</td><td>${LI(...BK_CH[x.channel])}</td><td class="ltr"><b>${jd(x.amount)}</b></td><td>${x.source_status ? LI(...BK_SRC[x.source_status]) : '—'}</td>
        <td class="ltr">${x.receipt_id ? `<span class="badge b-approved">${esc((rm[x.receipt_id] || {}).legacy_ref || (rm[x.receipt_id] || {}).ref || '')}</span>` : '—'}</td><td class="sub" style="max-width:320px">${esc(x.note || '')}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا حركات.', 'No lines.')}</div>`;
    $('#bl').querySelectorAll('[data-b]').forEach((r) => r.onclick = () => incBankModal(bk.find((y) => y.id === r.dataset.b), rc || [])); };
  $('#bu').onchange = draw; $('#bn').onclick = () => incBankModal(null, rc || []); draw();
}
function incBankModal(x0, rc) {
  const x = x0 || { txn_date: today(), channel: 'bank_transfer' };
  const acct = x.account || UNIT;
  const near = rc.filter((r) => r.state !== 'cancelled' && (acct === 'centre' || r.unit === 'inclusion')).sort((a, b2) => (a.unit !== acct) - (b2.unit !== acct) || Math.abs(a.amount - (x.amount || 0)) - Math.abs(b2.amount - (x.amount || 0)));
  S.recNext = x0 && x0.id ? { t: 'fin_bank', id: x0.id } : null;
  modal(`<h2>${x0 ? L('مطابقة حركة بنكية', 'Match bank line') : L('حركة بنكية جديدة', 'New bank line')}</h2><form id="bkf" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('التاريخ', 'Date')} *</label><input type="date" name="txn_date" required value="${x.txn_date || ''}" ${x0 ? 'disabled' : ''}></div>
    <div class="field"><label class="lbl">${L('مرجع الحركة', 'Txn ref')} *</label><input type="text" name="txn_ref" required value="${esc(x.txn_ref || '')}" ${x0 ? 'disabled' : ''}></div>
    <div class="field"><label class="lbl">${L('القناة', 'Channel')}</label><select name="channel" ${x0 ? 'disabled' : ''}>${selOpts(BK_CH, x.channel)}</select></div>
    <div class="field"><label class="lbl">${L('الوارد', 'Amount')} *</label><input type="number" step="0.001" name="amount" required value="${x.amount ?? ''}" ${x0 ? 'disabled' : ''}></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl">${L('سند القبض المقابل (الأقرب مبلغًا أولًا)', 'Matching receipt (closest amount first)')}</label><select name="receipt_id"><option value="">— ${L('غير مطابقة', 'unmatched')}</option>${near.map((r) => `<option value="${r.id}" ${r.id === x.receipt_id ? 'selected' : ''}>${esc(r.legacy_ref || r.ref)} · ${jd(r.amount)} · ${fmtDate(r.receipt_date)} · ${RC_METHOD[r.method][0]}${r.unit !== acct ? ' · ' + L('الدمج', 'Inclusion') : ''}</option>`).join('')}</select></div></div>
    <div class="sub">${L('الحساب: ', 'Account: ')}<b>${acct === 'inclusion' ? L('حساب الدمج الداخلي', 'Inclusion internal account') : L('حساب المركز', 'Centre account')}</b></div>
    <div class="field"><label class="lbl">${L('ملاحظة المطابقة (دون أسماء)', 'Matching note (no names)')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>${saveBtns()}</form>`);
  $('#bkf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target);
    if (x0) saveRow('fin_bank', { receipt_id: f.receipt_id, note: f.note }, x0.id); else { f.amount = Number(f.amount); f.account = acct; saveRow('fin_bank', f); } };
}
async function incRevenue(b, ctx, month) {
  month = month && /^\d{4}-\d{2}$/.test(month) ? month : today().slice(0, 7);
  const { data: rv, error } = await sb.from('fin_revenue').select('*').eq('service_month', month + '-01').order('created_at');
  if (error) throw error;
  const appr = rv.filter((r) => r.approved_ref);
  b.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row"><label class="lbl" style="margin:0">${L('شهر الخدمة', 'Service month')}</label><input type="month" id="vm" value="${month}" style="max-width:200px"><span class="spacer"></span><button class="btn primary" id="vn">${LI('إيراد جديد', 'New revenue line')}</button></div></div>
    <div class="grid g3" style="margin-bottom:12px">${tile('سطور الإيراد', 'Revenue lines', rv.length)}${tile('إيراد معتمد', 'Approved revenue', jd(appr.reduce((a, r) => a + +r.amount, 0)))}${tile('بانتظار الاعتماد', 'Awaiting approval', rv.length - appr.length)}</div>
    <div class="note">${L('يُسجَّل الإيراد للخدمة المنفذة فعلًا وبمستند الخدمة (حضور أو سجل جلسات). التحصيل وحده لا ينشئ إيرادًا.', 'Revenue is recorded for service actually delivered, with its service document (attendance or session log). Collection alone does not create revenue.')}</div>
    <div style="margin-top:12px">${rv.length ? `<div class="tbl"><table><tr><th>${L('المستفيد', 'Client')}</th><th>${L('المبلغ', 'Amount')}</th><th>${L('مستند الخدمة', 'Service document')}</th><th>${L('مرجع الاعتماد', 'Approval ref')}</th><th>${L('المعتمد', 'Approved by')}</th></tr>
      ${rv.map((r) => `<tr class="click" data-v="${r.id}"><td>${clCode(ctx.cm[r.client_id])}</td><td class="ltr">${jd(r.amount)}</td><td>${esc(r.service_doc_ref)}</td><td>${r.approved_ref ? esc(r.approved_ref) : `<span class="badge b-returned">${LI('غير معتمد', 'Not approved')}</span>`}</td><td>${r.approved_by ? esc(staffName(r.approved_by)) + ' · ' + fmtDate(r.approved_on) : '—'}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا إيراد معتمد لهذا الشهر بعد. يبقى المؤشر «غير متاح» حتى تُدخل مستندات الخدمة.', 'No revenue for this month yet. The indicator stays "not available" until service documents are entered.')}</div>`}</div>`;
  $('#vm').onchange = () => (location.hash = `#/inc/revenue/${$('#vm').value}`);
  const open = (r) => { const x = r || { service_month: month + '-01' };
    S.recNext = r && r.id ? { t: 'fin_revenue', id: r.id } : null;
    modal(`<h2>${L('إيراد خدمة منفذة', 'Revenue for delivered service')}</h2><form id="rvf" class="form"><div class="grid g2">
      <div class="field"><label class="lbl">${L('المستفيد', 'Client')} *</label><select name="client_id" required>${clOpts(ctx.clients, x.client_id)}</select></div>
      <div class="field"><label class="lbl">${L('المبلغ', 'Amount')} *</label><input type="number" step="0.001" min="0" name="amount" required value="${x.amount ?? ''}"></div>
      <div class="field"><label class="lbl">${L('مستند الخدمة', 'Service document')} *</label><input type="text" name="service_doc_ref" required value="${esc(x.service_doc_ref || '')}"></div>
      <div class="field"><label class="lbl">${L('مرجع الاعتماد المالي', 'Finance approval ref')}</label><input type="text" name="approved_ref" value="${esc(x.approved_ref || '')}"></div></div>
      <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" name="note" value="${esc(x.note || '')}"></div>${saveBtns()}</form>`);
    $('#rvf').onsubmit = (ev) => { ev.preventDefault(); const f = formRow(ev.target); f.amount = Number(f.amount); f.service_month = month + '-01'; saveRow('fin_revenue', f, r && r.id); }; };
  $('#vn').onclick = () => open(null);
  b.querySelectorAll('[data-v]').forEach((x) => x.onclick = () => open(rv.find((y) => y.id === x.dataset.v)));
}
async function incArchive(b, ctx, month) {
  const { data: rowsAll, error } = await sb.from('fin_charge_archive').select('*').order('service_month').order('id');
  if (error) throw error;
  const rows = rowsAll.filter((r) => inUnit(r.track === 'inclusion'));
  const months = {};
  rows.forEach((r) => { const m = months[r.service_month] ||= { n: 0, amt: 0, paid: 0, nonum: 0 }; m.n++; m.amt += +r.amount || 0; if (/paid/i.test(r.source_status || '')) m.paid += +r.amount || 0; if (!r.invoice_no) m.nonum++; });
  const sel = month && months[month + '-01'] ? month + '-01' : null;
  const list = sel ? rows.filter((r) => r.service_month === sel) : [];
  b.innerHTML = `<div class="note">${L('فواتير كانون الثاني إلى تشرين الثاني 2026 كما وردت في سجلات الطلاب. للقراءة فقط؛ لا تدخل في إجمالي الشهر الحالي ولا تثبت القبض.', 'Invoices January to November 2026 as found in the student records. Read only; not part of the current month and not proof of collection.')}</div>
    <div class="grid g2" style="margin-top:12px"><div class="card tight"><div class="tbl"><table><tr><th>${L('الشهر', 'Month')}</th><th>${L('الفواتير', 'Invoices')}</th><th>${L('القيمة', 'Amount')}</th><th>${L('موسومة مدفوعة', 'Marked paid')}</th><th>${L('بلا رقم', 'No number')}</th></tr>
      ${Object.entries(months).map(([m, x]) => `<tr class="click ${m === sel ? 'sel' : ''}" data-m="${m.slice(0, 7)}"><td class="ltr">${m.slice(0, 7)}</td><td>${x.n}</td><td class="ltr">${jd(x.amt)}</td><td class="ltr">${jd(x.paid)}</td><td>${x.nonum}</td></tr>`).join('')}</table></div></div>
    <div class="card tight">${sel ? `<h3 style="margin-top:0" class="ltr">${sel.slice(0, 7)}</h3><div class="tbl"><table><tr><th>${L('المستفيد', 'Client')}</th><th>${L('المسار', 'Track')}</th><th>${L('البرنامج في المصدر', 'Programme in source')}</th><th>${L('الفاتورة', 'Invoice')}</th><th>${L('القيمة', 'Amount')}</th><th>${L('وضع المصدر', 'Source status')}</th><th>${L('الفحص', 'Check')}</th></tr>
      ${list.map((r) => `<tr><td>${clCode(ctx.cm[r.client_id])}</td><td>${TRACK[r.track] ? LI(...TRACK[r.track]) : esc(r.track || '')}</td><td>${esc(r.program_source || '')}</td><td class="ltr">${esc(r.invoice_no || '—')}</td><td class="ltr">${r.amount != null ? jd(r.amount) : '—'}</td><td>${esc(r.source_status || '')}</td><td class="sub">${esc(r.check_note || '')}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('اختر شهرًا لعرض فواتيره.', 'Choose a month to see its invoices.')}</div>`}</div></div>`;
  b.querySelectorAll('[data-m]').forEach((r) => r.onclick = () => (location.hash = `#/inc/fees/${r.dataset.m}`));
}

/* v0.31 next month's fees. Copies this month's live charges to the next month for students who are still registered
   (status active or paused) and whose enrolment has not ended. Each copy is marked as a draft for the Financial Manager to
   review and invoice. A student who already has a charge for that month and track is left alone. Centre and Inclusion stay
   separate: totals are shown per track only. */
async function feeDraftModal(month) {
  const [y, m] = month.split('-').map(Number); const nx = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  let r; try { r = await rpc('fee_month_draft', { p_month: nx + '-01', p_dry: true }); } catch (e) { toast(errMsg(e), true); return; }
  const rows = r.rows || []; const OUT = { new: ['سيُنشأ', 'Will be made'], already_there: ['موجود مسبقًا', 'Already there'], not_registered: ['غير مسجّل الآن', 'Not registered now'], enrolment_ended: ['انتهى التسجيل في البرنامج', 'Enrolment ended'] };
  const tracks = [...new Set(rows.filter((x) => x.outcome === 'new').map((x) => x.track))];
  const fresh = rows.filter((x) => x.outcome === 'new');
  modal(`<h2>${L(`رسوم ${nx} من ${month}`, `Fees for ${nx} from ${month}`)}</h2>
    <p class="muted">${L('تُنسخ رسوم هذا الشهر للطلاب المسجّلين فقط، وتُعلَّم «مسودة للمراجعة». راجع كل سطر وعدّله ثم أصدر الفاتورة كالمعتاد.', 'This month\'s charges are copied for registered students only and marked "draft to review". Check and edit each line, then invoice as usual.')}</p>
    <div class="kvr"><span>${L('سيُنشأ', 'Will be made')}</span><b>${fresh.length}</b></div>
    ${tracks.map((t) => { const l = fresh.filter((x) => x.track === t); return `<div class="kvr"><span>${LI(...(TRACK[t] || [t, t]))}</span><b class="ltr">${l.length} · ${jd(l.reduce((a, x) => a + (+x.amount || 0) - (+x.discount || 0), 0))}</b></div>`; }).join('')}
    ${Object.keys(OUT).filter((k) => k !== 'new').map((k) => { const l = rows.filter((x) => x.outcome === k); return l.length ? `<div class="kvr"><span>${L(...OUT[k])}</span><b class="ltr">${l.length} · ${esc(l.map((x) => x.client_no).join(', '))}</b></div>` : ''; }).join('')}
    <div class="row" style="margin-top:12px">${fresh.length ? `<button class="btn primary" id="fdGo">${LI(`أنشئ ${fresh.length} رسمًا`, `Make ${fresh.length} charges`)}</button>` : ''}<button class="btn" data-close>${LI('إغلاق', 'Close')}</button></div>`);
  if ($('#fdGo')) $('#fdGo').onclick = async () => {
    try { const x = await rpc('fee_month_draft', { p_month: nx + '-01', p_dry: false }); closeModal(); toast(L(`أُنشئ ${x.made} رسمًا لشهر ${nx}`, `Made ${x.made} charges for ${nx}`)); location.hash = `#/inc/fees/${nx}`; }
    catch (e) { toast(errMsg(e), true); }
  };
}
