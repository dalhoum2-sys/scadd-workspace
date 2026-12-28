/* SCADD Workspace — full add / edit / remove for every list (v0.9).
   One editor for every table: fields come from the database itself (rec_meta), so a new column
   appears here without code changes. Every change is written to the audit log by the database. */

const REC_TABLES = {
  client: ['ملف مستفيد', 'Client file'], adm_enquiry: ['طلب قبول', 'Enquiry'], enrolment: ['تسجيل', 'Enrolment'],
  adm_review: ['بند تدقيق', 'Check item'], fin_charge: ['رسم', 'Fee'], fin_receipt: ['سند قبض', 'Receipt'], fin_bank: ['حركة بنكية', 'Bank line'],
  fin_revenue: ['إيراد', 'Revenue'], hr_person: ['ملف موظف', 'Staff file'], hr_movement: ['حركة تعيين أو خروج', 'Joining or leaving record'],
  hr_review: ['بند تدقيق', 'Check item'], hr_leave: ['إجازة', 'Leave'], hr_document: ['وثيقة موظف', 'Staff document'],
  hr_attendance: ['حضور يوم', 'Attendance day'], hr_contract: ['عقد', 'Contract'], hr_leave_opening: ['رصيد مدور', 'Carried balance'],
  pay_line: ['بند راتب', 'Payroll line'], pay_payment: ['دفعة راتب', 'Salary payment'], announcements: ['إعلان', 'Notice'],
  documents: ['وثيقة', 'Document'], kpi_defs: ['مؤشر أداء', 'KPI'], departments: ['قسم', 'Department'], behaviours: ['سلوك وظيفي', 'Position behaviour'],
  dev_goals: ['هدف تطوير', 'Development goal'], roles: ['منصب', 'Position'], onboarding: ['بند تهيئة', 'Onboarding item'],
};
/* Who may remove (the database still decides through its access rules). */
const REC_DEL = {
  fin_charge: ['GM', 'FM'], fin_receipt: ['GM', 'FM'], fin_bank: ['GM', 'FM'], fin_revenue: ['GM', 'FM'], pay_line: ['GM', 'FM'], pay_payment: ['GM', 'FM'], hr_contract: ['GM', 'FM'],
  client: ['GM', 'AD'], adm_enquiry: ['GM', 'AD'], enrolment: ['GM', 'AD'], adm_review: ['GM'], hr_review: ['GM'],
  hr_person: ['GM'], hr_movement: ['GM', 'AD'], hr_leave: ['GM', 'AD'], hr_document: ['GM', 'AD'], hr_attendance: ['GM', 'AD'], hr_leave_opening: ['GM', 'AD'],
  announcements: ['GM', 'PD', 'AD'], documents: ['GM', 'AD'], dev_goals: ['GM'],
};
const canRemove = (t) => has(...(REC_DEL[t] || ['GM']));

/* Field names in plain words. Anything not listed is shown from its column name. */
const COLW = {
  account: ['الحساب البنكي', 'Bank account'],
  ref: ['المرجع', 'Reference'], legacy_ref: ['المرجع القديم', 'Old reference'], legacy_code: ['الرمز القديم', 'Old code'], legacy_codes: ['الرموز القديمة', 'Old codes'],
  client_no: ['رمز المستفيد', 'Client code'], client_id: ['المستفيد', 'Client'], birth_year: ['سنة الميلاد', 'Birth year'], record_state: ['حالة المصدر', 'Source state'],
  first_seen: ['أول ظهور', 'First seen'], prior_stop: ['توقف سابق', 'Earlier stop'], last_list: ['آخر قائمة', 'Last list'], file_check: ['اكتمال الملف', 'File check'],
  proposed_status: ['الحالة المقترحة', 'Proposed status'], status: ['الحالة', 'Status'], status_ref: ['مرجع الحالة', 'Status reference'], status_on: ['تاريخ الحالة', 'Status date'],
  status_by: ['ثبّتها', 'Confirmed by'], import_notes: ['ملاحظات الاستيراد', 'Import notes'], source_ref: ['مرجع المصدر', 'Source reference'], notes: ['ملاحظات', 'Notes'], note: ['ملاحظة', 'Note'],
  enquiry_date: ['تاريخ الطلب', 'Enquiry date'], enquiry_type: ['نوع الطلب', 'Type'], referral: ['جهة الإحالة', 'Referred by'], stage: ['المرحلة', 'Stage'],
  owner_id: ['المسؤول', 'Owner'], next_date: ['المتابعة القادمة', 'Next follow-up'], track: ['المسار', 'Track'], program: ['البرنامج', 'Programme'],
  start_date: ['البدء', 'Start'], end_date: ['الانتهاء', 'End'], state: ['الحالة', 'State'], enquiry_id: ['طلب القبول', 'Enquiry'], plan_ref: ['مرجع الخطة', 'Plan reference'],
  payer: ['الجهة الدافعة', 'Payer'], case_owner_id: ['مسؤول الحالة', 'Case owner'], topic: ['الموضوع', 'Topic'], what_to_check: ['ما يجب التحقق منه', 'What to check'],
  owner: ['الجهة المسؤولة', 'Owner'], closing_ref: ['مرجع الإغلاق', 'Closing reference'], closing_note: ['ملاحظة الإغلاق', 'Closing note'], closed_on: ['تاريخ الإغلاق', 'Closed on'], closed_by: ['أغلقه', 'Closed by'],
  enrolment_id: ['التسجيل', 'Enrolment'], service_month: ['شهر الخدمة', 'Service month'], invoice_no: ['رقم الفاتورة', 'Invoice no.'], invoice_date: ['تاريخ الفاتورة', 'Invoice date'],
  due_date: ['تاريخ الاستحقاق', 'Due date'], amount: ['المبلغ', 'Amount'], discount: ['الخصم', 'Discount'], discount_note: ['سبب الخصم', 'Discount reason'], cancelled: ['ملغى', 'Cancelled'],
  charge_id: ['الرسم', 'Fee'], receipt_date: ['تاريخ القبض', 'Receipt date'], method: ['الطريقة', 'Method'], voucher_no: ['رقم السند', 'Voucher no.'], bank_ref: ['المرجع البنكي', 'Bank reference'],
  collector_id: ['المحصّل', 'Collected by'], proof_ok: ['الإثبات مرفق', 'Proof attached'], txn_ref: ['مرجع الحركة', 'Transaction ref'], txn_date: ['تاريخ الحركة', 'Date'], channel: ['القناة', 'Channel'],
  source_status: ['حالة المصدر', 'Source status'], receipt_id: ['سند القبض', 'Receipt'], matched_on: ['تاريخ المطابقة', 'Matched on'], matched_by: ['طابقها', 'Matched by'],
  service_doc_ref: ['مستند الخدمة', 'Service document'], approved_ref: ['مرجع الاعتماد', 'Approval reference'], approved_by: ['اعتمده', 'Approved by'], approved_on: ['تاريخ الاعتماد', 'Approved on'],
  staff_no: ['رقم الموظف', 'Staff no.'], staff_id: ['حساب مساحة العمل', 'Workspace seat'], full_name_ar: ['الاسم بالعربية', 'Name (Arabic)'], full_name_en: ['الاسم بالإنجليزية', 'Name (English)'],
  record_type: ['نوع السجل', 'Record type'], dept_code: ['القسم', 'Department'], source_dept: ['القسم في المصدر', 'Department in source'], job_title_ar: ['المسمى بالعربية', 'Job title (Arabic)'],
  job_title_en: ['المسمى بالإنجليزية', 'Job title (English)'], hire_date: ['تاريخ التعيين', 'Hire date'], hire_date_precision: ['دقة تاريخ التعيين', 'Hire date precision'], hire_date_note: ['ملاحظة التعيين', 'Hire note'],
  last_seen: ['آخر ظهور', 'Last seen'], weekly_days: ['أيام العمل أسبوعيًا', 'Days per week'], hr_status: ['الحالة المعتمدة', 'Confirmed status'], status_verified_on: ['تاريخ التثبيت', 'Confirmed on'],
  status_verified_ref: ['مرجع التثبيت', 'Confirmation reference'], status_verified_by: ['ثبّتها', 'Confirmed by'], fingerprint_id: ['رقم البصمة', 'Fingerprint ID'],
  person_id: ['الموظف', 'Staff member'], start_text: ['البدء في المصدر', 'Start in source'], exit_date: ['تاريخ الخروج', 'Exit date'], exit_text: ['الخروج في المصدر', 'Exit in source'],
  return_date: ['تاريخ العودة', 'Return date'], review_status: ['حالة المراجعة', 'Review status'], explanation: ['التوضيح', 'Explanation'], last_payslip_month: ['آخر شهر راتب', 'Last payslip month'],
  approved_last_day: ['آخر يوم عمل معتمد', 'Approved last day'], approval_ref: ['مرجع الموافقة', 'Approval reference'], leave_type: ['نوع الإجازة', 'Leave type'], from_date: ['من', 'From'], to_date: ['إلى', 'To'],
  work_days: ['أيام العمل', 'Working days'], hospitalised: ['مع إقامة في المستشفى', 'Hospitalised'], submission_id: ['الطلب', 'Request'], doc_type: ['نوع الوثيقة', 'Document type'], title: ['العنوان', 'Title'],
  internal_ref: ['المرجع الداخلي', 'Internal reference'], issue_date: ['تاريخ الإصدار', 'Issued'], expiry_date: ['تاريخ الانتهاء', 'Expires'], issuer: ['الجهة المصدرة', 'Issuer'],
  verified_on: ['تاريخ التحقق', 'Verified on'], verified_by: ['تحقق منها', 'Verified by'], work_date: ['اليوم', 'Day'], time_in: ['الدخول', 'In'], time_out: ['الخروج', 'Out'], break_min: ['الاستراحة بالدقائق', 'Break (min)'],
  net_hours: ['صافي الساعات', 'Net hours'], late_min: ['التأخير بالدقائق', 'Late (min)'], source: ['المصدر', 'Source'], title_in_source: ['المسمى في المصدر', 'Title in source'], role_start: ['بداية الدور', 'Role start'],
  role_end: ['نهاية الدور', 'Role end'], ref_salary: ['الراتب المرجعي', 'Reference salary'], contract_type: ['نوع العقد', 'Contract type'], contract_ref: ['مرجع العقد', 'Contract reference'], branch: ['الفرع', 'Branch'],
  weekly_hours: ['الساعات الأسبوعية', 'Weekly hours'], doc_status: ['حالة التوثيق', 'Document status'], category: ['الفئة', 'Category'], pay_month: ['شهر الراتب', 'Pay month'], days: ['الأيام', 'Days'],
  basic: ['الأساسي', 'Basic'], due: ['المستحق', 'Due'], additions: ['الإضافات', 'Additions'], ssc: ['الضمان الاجتماعي', 'Social security'], tax: ['الضريبة', 'Tax'], advances: ['السلف', 'Advances'],
  paid_imported: ['المدفوع المستورد', 'Paid (imported)'], source_net: ['الصافي في المصدر', 'Net in source'], line_id: ['بند الراتب', 'Payroll line'], pay_date: ['تاريخ الدفع', 'Pay date'], voucher_ref: ['رقم سند الصرف', 'Voucher no.'],
  title_ar: ['العنوان بالعربية', 'Title (Arabic)'], title_en: ['العنوان بالإنجليزية', 'Title (English)'], body_ar: ['النص بالعربية', 'Text (Arabic)'], body_en: ['النص بالإنجليزية', 'Text (English)'],
  audience_roles: ['الأدوار المستهدفة', 'Audience roles'], code: ['الرمز', 'Code'], url: ['الرابط', 'Link'], version: ['الإصدار', 'Version'], name_ar: ['الاسم بالعربية', 'Name (Arabic)'], name_en: ['الاسم بالإنجليزية', 'Name (English)'],
  sort: ['الترتيب', 'Order'], level: ['المستوى', 'Level'], role_label: ['وصف الدور', 'Role label'], role_codes: ['الأدوار', 'Roles'], definition_ar: ['التعريف', 'Definition'], collector: ['يجمعه', 'Collected by'],
  verifier: ['يتحقق منه', 'Verified by'], period: ['الدورية', 'Period'], collector_roles: ['أدوار الإدخال', 'Entry roles'], viewer_roles: ['أدوار العرض', 'Viewer roles'], clinical_owned: ['يملكه المشروع العيادي', 'Owned by clinical project'],
  target: ['الهدف', 'Target'], target_note: ['ملاحظة الهدف', 'Target note'], higher_is_better: ['الأعلى أفضل', 'Higher is better'], status_note: ['ملاحظة الحالة', 'Status note'], text_ar: ['النص بالعربية', 'Text (Arabic)'],
  text_en: ['النص بالإنجليزية', 'Text (English)'], measure_ar: ['طريقة القياس', 'How it is measured'], detail: ['التفاصيل', 'Detail'], behaviour_code: ['السلوك', 'Behaviour'], kpi_code: ['المؤشر', 'KPI'],
  progress_note: ['ملاحظة التقدم', 'Progress note'], scope_ar: ['النطاق بالعربية', 'Scope (Arabic)'], scope_en: ['النطاق بالإنجليزية', 'Scope (English)'], year: ['السنة', 'Year'], days_carried: ['الأيام المدورة', 'Days carried'],
  item_ar: ['البند بالعربية', 'Item (Arabic)'], item_en: ['البند بالإنجليزية', 'Item (English)'], owner_role: ['الدور المسؤول', 'Owner role'], done_at: ['أُنجز في', 'Done at'], verified_at: ['تُحقق في', 'Verified at'],
};
const VALW = {
  centre: ['المركز', 'Centre'],
  active: ['نشط', 'Active'], inactive: ['غير نشط', 'Inactive'], cancelled: ['ملغى', 'Cancelled'], paused: ['متوقف مؤقتًا', 'Paused'], ended: ['منتهٍ', 'Ended'], suspended: ['موقوف', 'Suspended'], consultant: ['مستشار', 'Consultant'],
  open: ['مفتوح', 'Open'], in_progress: ['قيد العمل', 'In progress'], closed: ['مغلق', 'Closed'], done: ['منجز', 'Done'], dropped: ['متروك', 'Dropped'], draft: ['مسودة', 'Draft'], approved: ['معتمد', 'Approved'],
  requested: ['مطلوب', 'Requested'], rejected: ['مرفوض', 'Rejected'], recorded: ['مسجل', 'Recorded'], awaiting_clearance: ['بانتظار التحصيل', 'Awaiting clearance'], bounced: ['مرتجع', 'Bounced'],
  follow_up: ['متابعة', 'Follow up'], booked: ['محجوز', 'Booked'], assessed: ['تم التقييم', 'Assessed'], registered: ['مسجل', 'Registered'], not_registered: ['لم يسجل', 'Not registered'],
  consultation: ['استشارة', 'Consultation'], assessment: ['تقييم', 'Assessment'], registration: ['تسجيل', 'Registration'], other: ['أخرى', 'Other'],
  center: ['المركز', 'Centre'], inclusion: ['الدمج', 'Inclusion'], school_readiness: ['الاستعداد المدرسي', 'School readiness'], readiness_sessions: ['جلسات استعداد', 'Readiness sessions'],
  day_care: ['الرعاية النهارية', 'Day care'], sessions: ['جلسات', 'Sessions'], online: ['عن بعد', 'Online'], unspecified: ['غير محدد', 'Unspecified'], needs_match: ['يحتاج مطابقة', 'Needs matching'], confirmed: ['مؤكد', 'Confirmed'],
  REG: ['التسجيل', 'Registration'], FIN: ['المالية', 'Finance'], HR: ['الموارد البشرية', 'HR'], cash: ['نقدًا', 'Cash'], visa: ['بطاقة', 'Card'], cliq: ['كليك', 'CliQ'], bank_transfer: ['تحويل بنكي', 'Bank transfer'],
  cheque: ['شيك', 'Cheque'], bank: ['بنك', 'Bank'], wallet: ['محفظة', 'Wallet'], card_settlement: ['تسوية بطاقات', 'Card settlement'], cash_deposit: ['إيداع نقدي', 'Cash deposit'],
  awaiting_pos_report: ['بانتظار تقرير نقاط البيع', 'Awaiting POS report'], allocated_confirmed: ['مخصص ومؤكد', 'Allocated'], unallocated: ['غير مخصص', 'Unallocated'], candidate: ['مرشح', 'Candidate'], likely_match: ['مطابقة محتملة', 'Likely match'],
  december_list: ['قائمة ديسمبر', 'December list'], past_record: ['سجل سابق', 'Past record'], stop_noted: ['توقف مسجل', 'Stop noted'], incomplete: ['غير مكتمل', 'Incomplete'], basic_complete: ['مكتمل أساسيًا', 'Basic complete'],
  employee: ['موظف', 'Employee'], shared_identity: ['هوية مشتركة', 'Shared identity'], history: ['سابق', 'Former'], directory_only: ['في الدليل فقط', 'Directory only'],
  exact: ['دقيق', 'Exact'], month: ['شهر', 'Month'], unknown: ['غير معروف', 'Unknown'], nov_payroll: ['كشف نوفمبر', 'November payroll'], earlier_payroll: ['كشف سابق', 'Earlier payroll'], directory: ['الدليل', 'Directory'], manual: ['يدوي', 'Manual'],
  present: ['حاضر', 'Present'], absent: ['غائب', 'Absent'], leave: ['إجازة', 'Leave'], mission: ['مهمة عمل', 'Work mission'], holiday: ['عطلة', 'Holiday'], fingerprint: ['البصمة', 'Fingerprint'],
  annual: ['سنوية', 'Annual'], sick: ['مرضية', 'Sick'], emergency: ['طارئة', 'Emergency'], unpaid: ['دون راتب', 'Unpaid'], maternity: ['أمومة', 'Maternity'], paternity: ['أبوة', 'Paternity'], bereavement: ['وفاة', 'Bereavement'], hajj: ['حج', 'Hajj'],
  contract: ['عقد', 'Contract'], contract_annex: ['ملحق عقد', 'Contract annex'], practice_licence: ['رخصة مزاولة', 'Practice licence'], professional_cert: ['شهادة مهنية', 'Professional certificate'], degree: ['شهادة جامعية', 'Degree'],
  training: ['تدريب', 'Training'], id_copy: ['صورة هوية', 'ID copy'], pay_doc: ['وثيقة راتب أو بنك', 'Salary or bank document'], fixed: ['محدد المدة', 'Fixed term'], indefinite: ['غير محدد المدة', 'Indefinite'], consultancy: ['استشارة', 'Consultancy'], part_time: ['دوام جزئي', 'Part time'],
  contract_review: ['مراجعة العقد', 'Contract review'], identity_check: ['تحقق الهوية', 'Identity check'], documented: ['موثق', 'Documented'],
};
const human = (s) => String(s).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const colName = (c) => COLW[c] ? T(...COLW[c]) : human(c);
const valName = (v) => VALW[v] ? T(...VALW[v]) : human(v);

const HIDE = new Set(['created_at', 'updated_at', 'created_by']);
const LONG = /^(note|notes|detail|explanation|what_to_check|closing_note|import_notes|discount_note|progress_note|definition_ar|body_ar|body_en|measure_ar|text_ar|text_en|scope_ar|scope_en|hire_date_note|target_note|status_note)$/;

const _meta = {};
async function recMeta(t) {
  if (_meta[t]) return _meta[t];
  const m = await rpc('rec_meta', { p_table: t });
  m.opts = {};
  (m.checks || []).forEach((c) => {
    const x = c.match(/\(\(?(\w+) = ANY \(\(?ARRAY\[(.+?)\]\)?\)\)/);
    if (x) m.opts[x[1]] = [...x[2].matchAll(/'([^']*)'/g)].map((y) => y[1]);
  });
  m.fk = Object.fromEntries((m.fks || []).map((f) => [f.c, f.t]));
  return (_meta[t] = m);
}

/* Choices for linked records: show something a person recognises, never a raw id. */
const FK_SRC = {
  client: ['client', 'id,client_no,legacy_code', 'client_no', (r) => r.client_no + (r.legacy_code ? ` (${r.legacy_code})` : '')],
  hr_person: ['hr_person', 'id,staff_no,full_name_ar,full_name_en', 'staff_no', (r) => `${r.staff_no} · ${T(r.full_name_ar, r.full_name_en)}`],
  enrolment: ['enrolment', 'id,ref,legacy_ref', 'ref', (r) => r.legacy_ref || r.ref], adm_enquiry: ['adm_enquiry', 'id,ref,legacy_ref', 'ref', (r) => r.legacy_ref || r.ref],
  fin_charge: ['fin_charge', 'id,ref,legacy_ref,service_month', 'ref', (r) => `${r.legacy_ref || r.ref} · ${String(r.service_month).slice(0, 7)}`],
  fin_receipt: ['fin_receipt', 'id,ref,legacy_ref', 'ref', (r) => r.legacy_ref || r.ref], pay_line: ['pay_line', 'id,ref,pay_month', 'ref', (r) => `${r.ref} · ${String(r.pay_month).slice(0, 7)}`],
  kpi_defs: ['kpi_defs', 'code,name_ar,name_en', 'sort', (r) => `${r.code} · ${T(r.name_ar, r.name_en)}`, 'code'],
  behaviours: ['behaviours', 'code,text_ar,text_en', 'sort', (r) => `${r.code} · ${T(r.text_ar, r.text_en)}`.slice(0, 90), 'code'],
};
async function fkOptions(t) {
  if (t === 'staff') return S.staff.filter((s) => s.status !== 'left').map((s) => [s.id, T(s.full_name_ar, s.full_name_en)]);
  if (t === 'departments') return Object.entries(S.depts).map(([k, d]) => [k, T(d.name_ar, d.name_en)]);
  const src = FK_SRC[t]; if (!src) return null;
  const { data } = await sb.from(src[0]).select(src[1]).order(src[2]).limit(2000);
  return (data || []).map((r) => [r[src[4] || 'id'], src[3](r)]);
}

function recInput(c, val, m, fkOpts) {
  const id = 'rf_' + c.c; const req = c.nn && !c.def ? ' required' : '';
  const v = val ?? '';
  const sel = (opts, labeler) => `<select id="${id}"${req}><option value="">—</option>${opts.map(([k, lab]) => `<option value="${esc(k)}" ${String(v) === String(k) ? 'selected' : ''}>${esc(labeler ? labeler(lab) : lab)}</option>`).join('')}</select>`;
  if (fkOpts) return sel(fkOpts);
  if (m.opts[c.c]) return sel(m.opts[c.c].map((o) => [o, o]), valName);
  if (c.ty === 'boolean') return sel([['true', T('نعم', 'Yes')], ['false', T('لا', 'No')]]);
  if (c.ty === 'date') return `<input type="date" id="${id}" value="${esc(String(v).slice(0, 10))}"${req}>`;
  if (c.ty.startsWith('time')) return `<input type="time" id="${id}" value="${esc(String(v).slice(0, 5))}"${req}>`;
  if (['numeric', 'integer', 'smallint', 'bigint', 'real', 'double precision'].includes(c.ty)) return `<input type="number" step="any" id="${id}" class="ltr" value="${esc(v)}"${req}>`;
  if (c.ty === 'ARRAY') return `<input type="text" id="${id}" class="ltr" value="${esc((val || []).join(', '))}" placeholder="GM, PD"${req}>`;
  if (LONG.test(c.c)) return `<textarea id="${id}"${req}>${esc(v)}</textarea>`;
  return `<input type="text" id="${id}" value="${esc(v)}" class="${/_en$|url|ref|code|_no$/.test(c.c) ? 'ltr' : ''}"${req}>`;
}
function recRead(c) {
  const el = $('#rf_' + c.c); if (!el) return undefined;
  const x = el.value.trim();
  if (c.ty === 'ARRAY') return x ? x.split(/\s*[,،]\s*/).filter(Boolean) : [];
  if (x === '') return null;
  if (c.ty === 'boolean') return x === 'true';
  if (['numeric', 'integer', 'smallint', 'bigint', 'real', 'double precision'].includes(c.ty)) return Number(x);
  return x;
}

/* Open the editor. id null = add a new record; defaults pre-fill fields (e.g. the person you are looking at). */
async function recEdit(t, id, defaults = {}, done) {
  const m = await recMeta(t);
  let row = { ...defaults };
  if (id) { const { data, error } = await sb.from(t).select('*').eq(m.pk, id).maybeSingle(); if (error || !data) return toast(error ? errMsg(error) : T('لا يمكنك فتح هذا السجل', 'You cannot open this record'), true); row = data; }
  const cols = m.cols.filter((c) => !HIDE.has(c.c) && !c.gen && !(c.c === m.pk && c.ty === 'uuid'));
  const fk = {}; await Promise.all(cols.filter((c) => m.fk[c.c]).map(async (c) => { fk[c.c] = await fkOptions(m.fk[c.c]); }));
  const auto = (c) => c.def && ['ref', 'client_no', 'staff_no'].includes(c.c);
  const name = REC_TABLES[t] || [t, t];
  modal(`<h2>${id ? L(...name) : L('إضافة', 'Add') + ' ' + L(...name)}${id && (row.ref || row.client_no || row.staff_no || row.code) ? ` <span class="badge ltr">${esc(row.legacy_ref || row.ref || row.client_no || row.staff_no || row.code)}</span>` : ''}</h2>
    <form id="recf" class="form"><div class="grid g2">
    ${cols.map((c) => auto(c) ? '' : `<div class="field${LONG.test(c.c) ? ' wide' : ''}"><label class="lbl">${esc(colName(c.c))}${c.nn && !c.def ? ' *' : ''}</label>${recInput(c, row[c.c], m, fk[c.c])}</div>`).join('')}
    </div><div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`, id ? { t, id } : null, true);
  $('#recf').onsubmit = async (ev) => {
    ev.preventDefault();
    const out = {}; cols.forEach((c) => { if (auto(c)) return; const x = recRead(c); if (x !== undefined) out[c.c] = x; });
    if (!id && m.cols.some((c) => c.c === 'created_by') && S.ctx.staff) out.created_by = out.created_by || S.ctx.staff.id;
    if (!id) Object.keys(out).forEach((k) => { if (out[k] === null) delete out[k]; });
    const q = id ? sb.from(t).update(out).eq(m.pk, id).select() : sb.from(t).insert(out).select();
    const { data, error } = await q;
    if (error) return toast(errMsg(error), true);
    if (!data || !data.length) return toast(T('لم يُحفظ: لا تملك صلاحية تعديل هذا السجل', 'Not saved: you are not allowed to change this record'), true);
    closeModal(); toast(T('تم الحفظ', 'Saved')); done ? done(data[0]) : route();
  };
}

/* Footer added to every record window: "All fields" and a two-step "Remove". */
function recFooter(rec, isEditor) {
  if (!rec || !rec.t || !rec.id) return '';
  const rm = canRemove(rec.t);
  if (!rm && isEditor) return '';
  return `<div class="recfoot">${isEditor ? '' : `<button type="button" class="btn small" data-allfields>${LI('كل الحقول', 'All fields')}</button>`}
    ${rm ? `<button type="button" class="btn small danger-ghost" data-rm>${LI('حذف السجل', 'Remove')}</button>` : ''}</div>`;
}
function recWireFooter(root, rec) {
  const a = root.querySelector('[data-allfields]'); if (a) a.onclick = () => recEdit(rec.t, rec.id);
  const b = root.querySelector('[data-rm]'); if (!b) return;
  b.onclick = async () => {
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.classList.add('danger'); b.innerHTML = LI('اضغط مرة أخرى للتأكيد', 'Tap again to confirm'); return; }
    b.disabled = true;
    const m = await recMeta(rec.t);
    const { data, error } = await sb.from(rec.t).delete().eq(m.pk, rec.id).select();
    if (error) {
      b.disabled = false;
      return toast(error.code === '23503' ? T('لا يمكن الحذف لأن سجلات أخرى مرتبطة به (مثل السندات أو الدفعات). احذفها أولًا أو غيّر الحالة إلى ملغى.', 'This record is linked to other records (such as receipts or payments). Remove those first, or set its status to cancelled.') : errMsg(error), true);
    }
    if (!data || !data.length) { b.disabled = false; return toast(T('لا تملك صلاحية حذف هذا السجل', 'You are not allowed to remove this record'), true); }
    closeModal(); toast(T('حُذف السجل. يبقى أثره في سجل التدقيق.', 'Removed. The audit log keeps a trace.')); route();
  };
}

/* Rows marked data-rec="table:id" open the editor; buttons data-new="table" add one (data-def='{"person_id":"…"}'). */
document.addEventListener('click', (e) => {
  const n = e.target.closest('[data-new]');
  if (n) { e.preventDefault(); let d = {}; try { d = JSON.parse(n.dataset.def || '{}'); } catch (_) {} recEdit(n.dataset.new, null, d); return; }
  const r = e.target.closest('tr[data-rec]');
  if (!r || e.target.closest('a,button,input,select,label')) return;
  const [t, id] = r.dataset.rec.split(':'); recEdit(t, id);
});

/* Admin → Lists: the building blocks of the app, each one editable. */
const LISTS = [
  ['departments', 'code,name_ar,name_en,sort', 'sort', ['الأقسام', 'Departments'], (r) => [r.code, T(r.name_ar, r.name_en)]],
  ['roles', 'code,name_ar,name_en,sort', 'sort', ['المناصب', 'Positions'], (r) => [r.code, T(r.name_ar, r.name_en)]],
  ['kpi_defs', 'code,name_ar,name_en,level,period,target,sort', 'sort', ['مؤشرات الأداء', 'KPIs'], (r) => [r.code, T(r.name_ar, r.name_en), r.level, r.period || '', r.target ?? '']],
  ['behaviours', 'code,text_ar,text_en,role_codes,sort', 'sort', ['السلوكيات الوظيفية', 'Position behaviours'], (r) => [r.code, T(r.text_ar, r.text_en), (r.role_codes || []).join(', ')]],
  ['announcements', 'id,title_ar,title_en,created_at', 'created_at', ['الإعلانات', 'Notices'], (r) => [fmtDate(r.created_at), T(r.title_ar, r.title_en)]],
  ['documents', 'id,code,title_ar,title_en,version', 'title_ar', ['الوثائق', 'Documents'], (r) => [r.code || '', T(r.title_ar, r.title_en), r.version || '']],
];
async function adminLists(ab, which) {
  which = which || 'departments';
  const cur = LISTS.find((x) => x[0] === which) || LISTS[0];
  const pk = ['announcements', 'documents'].includes(cur[0]) ? 'id' : 'code';
  const { data, error } = await sb.from(cur[0]).select(cur[1]).order(cur[2], { ascending: cur[0] !== 'announcements' });
  if (error) throw error;
  ab.innerHTML = `<nav class="seg" style="margin-bottom:12px">${LISTS.map((x) => `<a class="${x[0] === cur[0] ? 'on' : ''}" href="#/admin/lists/${x[0]}">${L(...x[3])}</a>`).join('')}</nav>
    <div class="row" style="margin-bottom:10px"><button class="btn primary" data-new="${cur[0]}">${LI('إضافة', 'Add')}</button></div>
    <div class="tbl"><table>${(data || []).map((r) => `<tr class="click" data-rec="${cur[0]}:${esc(r[pk])}">${cur[4](r).map((c, i) => `<td class="${i === 0 ? 'ltr' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
}
