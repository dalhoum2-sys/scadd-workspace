/* SCADD Workspace v0.29: Families. Registered students, the full student page, and the archive (consultations, assessments, past files).
   Who sees what (enforced by RLS in the database, mirrored here):
   - Student list and page: GM, PD, AD; FM sees the list with fees.
   - Fees (per month, per student and per programme): GM and FM only. Centre and Inclusion are never added together.
   - Guardians: GM, PD, AD only. Files and profile: GM, PD, AD and the child's own case team.
   The page is built from sections (STU_SECTIONS). Each section says whether a later parent portal may show it (family: true),
   so the portal can reuse the same sections without the staff-only ones. */
'use strict';

const stuCan = () => has('GM', 'PD', 'AD', 'FM');
const stuFees = () => has('GM', 'FM');
const stuOffice = () => has('GM', 'PD', 'AD');
const STU_REG = clNow;
const STU = { q: '', prog: '', track: '', sup: '', sort: 'no', month: '' };
const FILE_KIND = { report: ['تقرير', 'Report'], assessment: ['تقييم', 'Assessment'], plan: ['خطة', 'Plan'], consent: ['موافقة', 'Consent'], id: ['هوية أو شهادة ميلاد', 'ID or birth certificate'], medical: ['طبي', 'Medical'], school: ['مدرسي', 'School'], other: ['أخرى', 'Other'] };
/* v0.41 (GM 27 Dec): diagnosis, medical notes and medical or assessment files are for the GM, the PD and the child's own supervisor only. The server enforces it (client_med_ok). */
const MED_KINDS = ['medical', 'assessment'];
const stuMed = () => has('GM', 'PD');
const REL = { father: ['الأب', 'Father'], mother: ['الأم', 'Mother'], guardian: ['ولي الأمر', 'Guardian'], other: ['آخر', 'Other'] };
const SVC = { behaviour: ['سلوكي (ABA)', 'Behaviour (ABA)'], speech: ['نطق ولغة', 'Speech and language'], ot: ['علاج وظيفي', 'Occupational therapy'], school: ['مدرسي', 'School'] };
const WD = [['الأحد', 'Sun'], ['الاثنين', 'Mon'], ['الثلاثاء', 'Tue'], ['الأربعاء', 'Wed'], ['الخميس', 'Thu'], ['الجمعة', 'Fri'], ['السبت', 'Sat']];

/* A table that is missing or refused reads as empty, so the page still opens while data is being prepared. */
const stuQ = async (p) => { const { data, error } = await p; return error ? [] : (data || []); };
const stuName = (id, idm) => { const n = idm[id]; return n ? T(n.name_ar || n.name_en || '', n.name_en || n.name_ar || '') : ''; };
const stuProg = (e) => PROGRAM[e.program] ? T(...PROGRAM[e.program]) : e.program;
const stuMonth = () => STU.month || today().slice(0, 7);

async function stuFeeMap(month) {
  if (!stuFees()) return {};
  const m = month + '-01';
  const [cur, arc] = await Promise.all([stuQ(sb.from('fin_charge').select('client_id,track,enrolment_id,net,cancelled').eq('service_month', m)),
    stuQ(sb.from('fin_charge_archive').select('client_id,track,amount').eq('service_month', m))]);
  const fee = {};
  const add = (cid, track, v) => { const x = fee[cid] ||= {}; x[track] = (x[track] || 0) + (+v || 0); };
  if (cur.length) cur.filter((r) => !r.cancelled).forEach((r) => add(r.client_id, r.track, r.net)); else arc.forEach((r) => add(r.client_id, r.track, r.amount));
  fee._src = cur.length ? 'current' : arc.length ? 'archive' : 'none';
  return fee;
}

async function viewStudents(v) {
  if (!stuCan()) throw new Error('NOT_ALLOWED');
  const month = stuMonth();
  const [cl, ids, en, ct, fee] = await Promise.all([stuQ(sb.from('client').select('*').order('client_no')), stuQ(sb.from('client_identity').select('client_id,name_ar,name_en')),
    stuQ(sb.from('enrolment').select('*')), stuQ(sb.from('case_team').select('client_id,staff_id,role,to_date').eq('role', 'supervisor').is('to_date', null)), stuFeeMap(month)]);
  const idm = Object.fromEntries(ids.map((x) => [x.client_id, x]));
  const enm = {}; en.filter((e) => !['ended', 'cancelled'].includes(e.state)).forEach((e) => (enm[e.client_id] ||= []).push(e));
  const sup = {}; ct.forEach((t) => { sup[t.client_id] = t.staff_id; });
  const list = cl.filter(STU_REG);
  const sups = [...new Set(Object.values(sup))];
  v.innerHTML = `<div class="page-head"><div><h1>${L('الطلاب', 'Students')}</h1><div class="sub">${L('الطلاب المسجلون حاليًا. الاستشارات والتقييمات والملفات السابقة في الأرشيف.', 'Students registered now. Consultations, assessments and past files are in the archive.')}</div></div>
    <div class="row">${stuOffice() ? `<a class="btn" href="#/adm/archive">${LI('الأرشيف', 'Archive')}</a>` : ''}</div></div>
    <p class="muted" style="margin:-6px 0 14px">${L(`${list.length} طالبًا مسجلًا.`, `${list.length} registered students.`)}</p>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      <input type="search" id="sq" value="${esc(STU.q)}" placeholder="${esc(T('بحث بالاسم أو الرقم', 'Search name or number'))}" style="flex:2;min-width:200px">
      <select id="sp"><option value="">${L('كل البرامج', 'All programmes')}</option>${Object.entries(PROGRAM).map(([k, t]) => `<option value="${k}">${L(...t)}</option>`).join('')}</select>
      <select id="st"><option value="">${L('كل المسارات', 'All tracks')}</option>${Object.entries(TRACK).map(([k, t]) => `<option value="${k}">${L(...t)}</option>`).join('')}</select>
      ${stuOffice() ? `<select id="ss"><option value="">${L('كل المشرفين', 'All supervisors')}</option><option value="none">${L('بلا مشرف', 'No supervisor')}</option>${sups.map((s) => `<option value="${s}">${esc(T(staffName(s), (S.staff.find((x) => x.id === s) || {}).full_name_en || staffName(s)))}</option>`).join('')}</select>` : ''}
      <select id="so">${[['no', 'الرقم', 'Number'], ['name', 'الاسم', 'Name'], ['prog', 'البرنامج', 'Programme'], ...(stuFees() ? [['fee', 'الرسوم', 'Fee']] : [])].map(([k, a, e]) => `<option value="${k}">${L('ترتيب: ', 'Sort: ')}${L(a, e)}</option>`).join('')}</select>
      ${stuFees() ? `<input type="month" id="sm" value="${month}" title="${esc(T('شهر الرسوم', 'Fee month'))}">` : ''}</div></div>
    ${stuFees() ? '<div id="sfs"></div>' : ''}<div id="stb"></div>`;
  [['#sp', 'prog'], ['#st', 'track'], ['#ss', 'sup'], ['#so', 'sort']].forEach(([k, f]) => { if ($(k)) $(k).value = STU[f]; });
  const nm = (c) => stuName(c.id, idm) || c.client_no;
  const progs = (c) => (enm[c.id] || []);
  const feeOf = (c) => fee[c.id] || {};
  const feeTxt = (c) => Object.entries(feeOf(c)).map(([t, x]) => `<div class="ltr">${jd(x)}${Object.keys(feeOf(c)).length > 1 ? ` <span class="sub">${esc(T(...(TRACK[t] || [t, t])))}</span>` : ''}</div>`).join('') || '—';
  const draw = () => {
    const q = STU.q.trim().toLowerCase();
    let rows = list.filter((c) => (!q || `${nm(c)} ${(idm[c.id] || {}).name_en || ''} ${c.client_no} ${c.legacy_code || ''}`.toLowerCase().includes(q))
      && (!STU.prog || progs(c).some((e) => e.program === STU.prog)) && (!STU.track || progs(c).some((e) => e.track === STU.track))
      && (!STU.sup || (STU.sup === 'none' ? !sup[c.id] : sup[c.id] === STU.sup)));
    const fsum = (c) => Object.values(feeOf(c)).reduce((a, b) => a + b, 0);
    const cmp = { no: (a, b) => a.client_no.localeCompare(b.client_no), name: (a, b) => nm(a).localeCompare(nm(b), LANG === 'en' ? 'en' : 'ar'),
      prog: (a, b) => (progs(a).map(stuProg).join() || 'ي').localeCompare(progs(b).map(stuProg).join() || 'ي') || nm(a).localeCompare(nm(b)), fee: (a, b) => fsum(b) - fsum(a) }[STU.sort] || ((a, b) => 0);
    rows = [...rows].sort(cmp);
    $('#stb').innerHTML = rows.length ? `<div class="sub" style="margin-bottom:6px">${L(`${rows.length} من ${list.length}`, `${rows.length} of ${list.length}`)}</div><div class="tbl"><table>
      <tr><th>${L('الرقم', 'Number')}</th><th>${L('الاسم', 'Name')}</th><th>${L('البرنامج', 'Programme')}</th>${stuFees() ? `<th>${L('الرسوم ' + month, 'Fee ' + month)}</th>` : `<th>${L('المشرف', 'Supervisor')}</th>`}</tr>
      ${rows.map((c) => `<tr class="click" data-s="${c.id}"><td class="ltr" style="white-space:nowrap">${esc(c.client_no)}</td><td>${esc(nm(c))}${clEff(c) === 'paused' ? ` <span class="badge b-returned">${LI('متوقف مؤقتًا', 'Paused')}</span>` : ''}</td>
        <td>${progs(c).map((e) => `<div>${esc(stuProg(e))}${e.track === 'inclusion' ? '' : ''}</div>`).join('') || '—'}</td>
        <td>${stuFees() ? feeTxt(c) : esc(sup[c.id] ? T(staffName(sup[c.id]), (S.staff.find((x) => x.id === sup[c.id]) || {}).full_name_en || staffName(sup[c.id])) : '—')}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا طلاب مطابقون.', 'No matching students.')}</div>`;
    $('#stb').querySelectorAll('[data-s]').forEach((r) => r.onclick = () => (location.hash = `#/adm/s/${r.dataset.s}`));
    if ($('#sfs')) {
      // Fees by programme for the month. Each track (centre, Inclusion) has its own total; they are never added together.
      const by = {};
      list.forEach((c) => Object.entries(feeOf(c)).forEach(([t, x]) => {
        const ps = progs(c).filter((e) => e.track === t); const p = ps.length ? stuProg(ps[0]) : T('غير محدد', 'Not set');
        const g = (by[t] ||= {}); const r = (g[p] ||= { n: 0, s: 0 }); r.n++; r.s += x; }));
      $('#sfs').innerHTML = Object.keys(by).length ? `<div class="grid g2" style="margin-bottom:12px">${Object.entries(by).map(([t, g]) => `<div class="card tight"><h3 style="margin-top:0">${L('رسوم ', 'Fees, ')}${esc(T(...(TRACK[t] || [t, t])))} · <span class="ltr">${month}</span></h3>
        <div class="tbl"><table><tr><th>${L('البرنامج', 'Programme')}</th><th>${L('الطلاب', 'Students')}</th><th>${L('الرسوم', 'Fees')}</th></tr>${Object.entries(g).sort((a, b) => b[1].s - a[1].s).map(([p, r]) => `<tr><td>${esc(p)}</td><td>${r.n}</td><td class="ltr">${jd(r.s)}</td></tr>`).join('')}
        <tr><td><b>${L('المجموع', 'Total')}</b></td><td><b>${Object.values(g).reduce((a, r) => a + r.n, 0)}</b></td><td class="ltr"><b>${jd(Object.values(g).reduce((a, r) => a + r.s, 0))}</b></td></tr></table></div></div>`).join('')}</div>
        ${fee._src === 'archive' ? `<div class="note">${L('رسوم هذا الشهر من أرشيف الفواتير (للقراءة فقط).', 'This month\'s fees come from the invoice archive (read only).')}</div>` : ''}`
        : `<div class="note">${L('لا رسوم مسجلة لهذا الشهر.', 'No fees recorded for this month.')}</div>`;
    }
  };
  $('#sq').oninput = (e) => { STU.q = e.target.value; draw(); };
  [['#sp', 'prog'], ['#st', 'track'], ['#ss', 'sup'], ['#so', 'sort']].forEach(([k, f]) => { if ($(k)) $(k).onchange = (e) => { STU[f] = e.target.value; draw(); }; });
  if ($('#sm')) $('#sm').onchange = (e) => { STU.month = e.target.value; viewStudents(v); };
  draw();
}

/* The student page: one place for everything about the child. */
const STU_SECTIONS = [
  { k: 'basic', ar: 'البيانات الأساسية', en: 'Basic details', family: true },
  { k: 'progs', ar: 'البرامج', en: 'Programmes', family: true },
  { k: 'team', ar: 'فريق العمل', en: 'Team', family: true },
  { k: 'week', ar: 'الجدول', en: 'Schedule', family: true },
  { k: 'files', ar: 'الملفات', en: 'Files', family: true },
  { k: 'medical', ar: 'المعلومات الطبية', en: 'Medical information', family: false, med: true },
  { k: 'family', ar: 'الأسرة', en: 'Family', family: true, office: true },
  { k: 'history', ar: 'الجلسات السابقة', en: 'Past sessions', family: false },
  { k: 'fees', ar: 'الرسوم', en: 'Fees', family: true, fees: true },
  { k: 'admin', ar: 'السجل الإداري', en: 'Admin record', family: false, office: true },
];

async function viewStudent(v, id) {
  if (!stuCan()) throw new Error('NOT_ALLOWED');
  const from = new Date(); from.setHours(0, 0, 0, 0); const to = new Date(from); to.setDate(to.getDate() + 14);
  const [cl, idn, prof, en, ct, plan, wk, ap, files, gu, hist, enq, rv, ch, arc, med] = await Promise.all([
    stuQ(sb.from('client').select('*').eq('id', id)), stuQ(sb.from('client_identity').select('*').eq('client_id', id)),
    stuQ(sb.from('client_profile').select('*').eq('client_id', id)), stuQ(sb.from('enrolment').select('*').eq('client_id', id).order('start_date')),
    stuQ(sb.from('case_team').select('*').eq('client_id', id).is('to_date', null)), stuQ(sb.from('client_service_plan').select('*').eq('client_id', id)),
    stuQ(sb.from('client_weekly_time').select('*').eq('client_id', id).order('weekday').order('from_time')),
    stuQ(sb.from('appointment').select('id,kind,title,start_at,end_at,status,staff_ids,source_ref').eq('client_id', id).gte('start_at', from.toISOString()).lt('start_at', to.toISOString()).order('start_at')),
    stuQ(sb.from('client_file').select('*').eq('client_id', id).order('created_at', { ascending: false })),
    stuOffice() ? stuQ(sb.from('client_guardian').select('*').eq('client_id', id).order('is_primary', { ascending: false })) : [],
    stuQ(sb.from('client_session_month').select('*').eq('client_id', id).order('month', { ascending: false })),
    stuOffice() ? stuQ(sb.from('adm_enquiry').select('*').eq('client_id', id)) : [], stuOffice() ? stuQ(sb.from('adm_review').select('*').eq('client_id', id)) : [],
    stuFees() ? stuQ(sb.from('fin_charge').select('*').eq('client_id', id).order('service_month', { ascending: false })) : [],
    stuFees() ? stuQ(sb.from('fin_charge_archive').select('*').eq('client_id', id).order('service_month', { ascending: false })) : [],
    stuMed() ? stuQ(sb.from('client_medical').select('*').eq('client_id', id)) : []]);
  const c = cl[0]; if (!c) throw new Error('NOT_FOUND');
  const n = idn[0] || {}, p = prof[0] || {};
  const name = T(n.name_ar || n.name_en || '', n.name_en || n.name_ar || '') || c.client_no;
  const sname = (sid) => { const s = S.staff.find((x) => x.id === sid); return s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—'; };
  const kv = (rows) => `<div class="kv">${rows.filter((r) => r[1] !== undefined).map(([k, val]) => `<div class="k">${k}</div><div>${val === null || val === '' ? '—' : val}</div>`).join('')}</div>`;
  const empty = (ar, en) => `<div class="empty">${L(ar, en)}</div>`;
  const body = {
    basic: () => kv([[L('رقم الطالب', 'Student number'), `<span class="ltr">${esc(c.client_no)}</span>`], [L('الاسم بالعربية', 'Name in Arabic'), esc(n.name_ar || '')], [L('الاسم بالإنجليزية', 'Name in English'), `<span class="ltr">${esc(n.name_en || '')}</span>`],
      [L('تاريخ الميلاد', 'Birth date'), p.birth_date ? fmtDate(p.birth_date) : (c.birth_year ? L('سنة ', 'Year ') + c.birth_year : '')], [L('الجنس', 'Gender'), p.gender ? L(...(p.gender === 'm' ? ['ذكر', 'Male'] : ['أنثى', 'Female'])) : ''],
      [L('المدرسة', 'School'), esc([p.school, p.grade].filter(Boolean).join(' · '))], [L('تاريخ الالتحاق', 'Joined'), fmtDate(p.joined_on || c.first_seen)],
      [L('الحالة', 'Status'), bdg(CL_ST, clEff(c))], [L('ملاحظات', 'Notes'), esc(p.notes || c.notes || '')]]),
    progs: () => en.length ? `<div class="tbl"><table><tr><th>${L('البرنامج', 'Programme')}</th><th>${L('المسار', 'Track')}</th><th>${L('البداية', 'Start')}</th><th>${L('الوضع', 'State')}</th></tr>${en.map((e) => `<tr><td>${esc(stuProg(e))}</td><td>${LI(...(TRACK[e.track] || [e.track, e.track]))}</td><td>${fmtDate(e.start_date)}</td><td>${bdg(EN_STATE, e.state)}</td></tr>`).join('')}</table></div>`
      + (plan.length ? `<h4>${L('الخطة الأسبوعية المعتمدة', 'Weekly plan')}</h4><div class="tbl"><table><tr><th>${L('الخدمة', 'Service')}</th><th>${L('جلسات في الأسبوع', 'Sessions a week')}</th><th>${L('مدة الجلسة', 'Minutes')}</th><th>${L('المعالج الرئيسي', 'Main therapist')}</th></tr>${plan.map((x) => `<tr><td>${LI(...(SVC[x.service] || [x.service, x.service]))}</td><td>${x.weekly_sessions ?? '—'}</td><td>${x.minutes ?? '—'}</td><td>${x.main_staff_id ? esc(sname(x.main_staff_id)) : '—'}</td></tr>`).join('')}</table></div>` : '')
      : empty('لا برامج مسجلة.', 'No programmes recorded.'),
    team: () => ct.length ? `<div class="tbl"><table><tr><th>${L('الدور', 'Role')}</th><th>${L('الاسم', 'Name')}</th><th>${L('المسار', 'Track')}</th></tr>${[...ct].sort((a, b) => (a.role === 'supervisor' ? 0 : 1) - (b.role === 'supervisor' ? 0 : 1)).map((t) => `<tr><td>${t.role === 'supervisor' ? LI('المشرف', 'Supervisor') : LI('معالج', 'Therapist')}</td><td>${esc(sname(t.staff_id))}</td><td>${LI(...(TRACK[t.track] || [t.track, t.track]))}</td></tr>`).join('')}</table></div>` : empty('لم يُحدَّد فريق بعد. مديرة البرامج تعيّن المشرف.', 'No team yet. The Programme Director assigns the supervisor.'),
    week: () => {
      const times = wk.length ? `<h4>${L('أوقات الحضور', 'Attendance times')}</h4><div class="tbl"><table><tr><th>${L('اليوم', 'Day')}</th><th>${L('من', 'From')}</th><th>${L('إلى', 'To')}</th><th>${L('النوع', 'Kind')}</th></tr>${wk.map((w) => `<tr><td>${L(...WD[w.weekday] || ['', ''])}</td><td class="ltr">${String(w.from_time || '').slice(0, 5)}</td><td class="ltr">${String(w.to_time || '').slice(0, 5)}</td><td>${w.kind === 'school' ? LI('مدرسة', 'School') : LI('متاح للجلسات', 'Available for sessions')}</td></tr>`).join('')}</table></div>` : '';
      const seen = new Set(); const rows = ap.filter((a) => { const k = a.source_ref || a.id; if (seen.has(k + a.start_at)) return false; seen.add(k + a.start_at); return true; });
      return times + `<h4>${L('مواعيد الأسبوعين القادمين', 'Next two weeks')}</h4>` + (rows.length ? `<div class="tbl"><table><tr><th>${L('الموعد', 'When')}</th><th>${L('النوع', 'Kind')}</th><th>${L('مع', 'With')}</th><th>${L('الحالة', 'Status')}</th></tr>${rows.map((a) => `<tr><td style="white-space:nowrap">${fmtDT(a.start_at)}</td><td>${CAL_KINDS[a.kind] ? esc(T(CAL_KINDS[a.kind][0], CAL_KINDS[a.kind][1])) : esc(a.title || a.kind)}</td><td>${(a.staff_ids || []).map((s) => esc(sname(s))).join('، ')}</td><td>${CAL_ST[a.status] ? LI(...CAL_ST[a.status]) : esc(a.status || '')}</td></tr>`).join('')}</table></div>` : empty('لا مواعيد محجوزة.', 'Nothing booked.'))
        + `<div class="row" style="margin-top:8px"><a class="btn small" href="#/cal">${LI('فتح التقويم', 'Open the calendar')}</a></div>`;
    },
    files: () => (files.length ? `<div class="tbl"><table><tr><th>${L('الملف', 'File')}</th><th>${L('النوع', 'Kind')}</th><th>${L('التاريخ', 'Date')}</th><th>${L('يراه الأهل', 'Family sees')}</th></tr>${files.map((f) => `<tr><td><a href="#" data-f="${f.id}">${esc(f.title)}</a></td><td>${LI(...(FILE_KIND[f.kind] || FILE_KIND.other))}</td><td>${fmtDate(f.doc_date || f.created_at)}</td><td>${f.family_visible ? LI('نعم', 'Yes') : LI('لا', 'No')}</td></tr>`).join('')}</table></div>` : empty('لا ملفات بعد.', 'No files yet.'))
      + (stuOffice() ? `<div class="row" style="margin-top:8px"><button class="btn small primary" id="fup">${LI('رفع ملف', 'Upload a file')}</button></div>` : ''),
    medical: () => medView(med[0]),
    family: () => gu.length ? `<div class="tbl"><table><tr><th>${L('الصلة', 'Relation')}</th><th>${L('الاسم', 'Name')}</th><th>${L('الهاتف', 'Phone')}</th><th>${L('البريد', 'Email')}</th><th>${L('بوابة الأهل', 'Parent portal')}</th><th></th></tr>${gu.map((g) => `<tr><td>${g.relation ? LI(...REL[g.relation]) : '—'}${g.is_primary ? ` <span class="badge b-approved">${LI('أساسي', 'Main')}</span>` : ''}</td><td>${esc(g.name || '')}</td><td class="ltr">${esc([g.phone, g.phone2].filter(Boolean).join(' · '))}</td><td class="ltr">${esc(g.email || '')}</td><td>${g.portal_user_id ? LI('مفعلة', 'Active') : LI('لاحقًا', 'Later')}</td><td><button type="button" class="btn small" data-gu="${g.id}">${LI('تعديل', 'Edit')}</button></td></tr>`).join('')}</table></div>`
      : empty('لا بيانات للأسرة بعد. لم تكن في النظام القديم.', 'No family details yet. The old system did not hold them.'),
    history: () => hist.length ? `<div class="note">${L('من الجدولة القديمة: «مُعلَّمة منجزة» هي علامة الجدولة فقط، وليست حضورًا معتمدًا ولا أساسًا للرسوم.', 'From the old scheduler: "marked done" is only the scheduler\'s mark, not confirmed attendance and not a basis for fees.')}</div>
      <div class="tbl"><table><tr><th>${L('الشهر', 'Month')}</th><th>${L('الخدمة', 'Service')}</th><th>${L('محجوزة', 'Booked')}</th><th>${L('مُعلَّمة منجزة', 'Marked done')}</th><th>${L('غياب الطفل', 'Child absent')}</th><th>${L('غياب الموظف', 'Staff absent')}</th><th>${L('غير مُعلَّمة', 'Not marked')}</th></tr>
      ${hist.map((h) => `<tr><td class="ltr">${String(h.month).slice(0, 7)}</td><td>${LI(...(SVC[h.service] || [h.service, h.service]))}</td><td>${h.booked}</td><td>${h.marked_done}</td><td>${h.child_absent}</td><td>${h.staff_absent}</td><td>${h.not_marked}</td></tr>`).join('')}</table></div>`
      : empty('لا سجل جلسات سابق.', 'No past session record.'),
    fees: () => {
      const rows = [...ch.filter((r) => !r.cancelled).map((r) => ({ m: r.service_month, t: r.track, v: r.net, ref: r.invoice_no || r.ref })), ...arc.filter((r) => !ch.some((x) => x.service_month === r.service_month)).map((r) => ({ m: r.service_month, t: r.track, v: r.amount, ref: r.invoice_no, old: 1 }))].sort((a, b) => String(b.m).localeCompare(String(a.m)));
      return rows.length ? `<div class="tbl"><table><tr><th>${L('الشهر', 'Month')}</th><th>${L('المسار', 'Track')}</th><th>${L('القيمة', 'Amount')}</th><th>${L('الفاتورة', 'Invoice')}</th></tr>${rows.map((r) => `<tr><td class="ltr">${String(r.m).slice(0, 7)}</td><td>${LI(...(TRACK[r.t] || [r.t || '', r.t || '']))}</td><td class="ltr">${jd(r.v)}</td><td class="ltr">${esc(r.ref || '—')}${r.old ? ` <span class="sub">${L('أرشيف', 'archive')}</span>` : ''}</td></tr>`).join('')}</table></div>
        <div class="row" style="margin-top:8px"><a class="btn small" href="#/inc">${LI('الرسوم والإيصالات', 'Fees and receipts')}</a></div>` : empty('لا رسوم مسجلة.', 'No fees recorded.');
    },
    admin: () => kv([[L('الرمز القديم', 'Legacy code'), `<span class="ltr">${esc(c.legacy_code || '')}</span>`], [L('في المصدر', 'In source'), c.record_state ? LI(...CL_STATE[c.record_state]) : ''], [L('اكتمال الملف', 'File check'), c.file_check === 'incomplete' ? LI('ناقص', 'Incomplete') : LI('مكتمل أساسيًا', 'Basic complete')]])
      + (enq.length ? `<h4>${L('طلبات القبول', 'Enquiries')}</h4><div class="tbl"><table>${enq.map((e) => `<tr><td class="ltr">${esc(e.legacy_ref || e.ref)}</td><td>${fmtDate(e.enquiry_date)}</td><td>${LI(...EQ_TYPE[e.enquiry_type])}</td><td>${bdg(EQ_STAGE, e.stage)}</td></tr>`).join('')}</table></div>` : '')
      + `<h4>${L('المتابعات', 'Review items')}</h4><div id="crv"></div><div class="row" style="margin-top:8px"><a class="btn small" href="#/adm/c/${c.id}">${LI('السجل الإداري الكامل', 'Full admin record')}</a></div>`,
  };
  const secs = STU_SECTIONS.filter((s) => (!s.fees || stuFees()) && (!s.office || stuOffice()) && (!s.med || stuMed()) && !(has('FM') && !stuOffice() && !['basic', 'progs', 'fees'].includes(s.k)));
  /* v0.38: one small box per section with what matters most; a box opens to its full content, and editing happens inside it (GM 27 Dec). */
  const line = (t, cls) => (t ? `<p class="${cls || ''}">${t}</p>` : ''); const gap = (t) => line(t, 'gap');
  const uniq = (z) => [...new Set(z.filter(Boolean))]; const joined = (z) => esc(z.slice(0, 3).join('، ')) + (z.length > 3 ? ` ${L(`و${z.length - 3} غيرهم`, `and ${z.length - 3} more`)}` : '');
  const live = en.filter((e) => !['ended', 'cancelled'].includes(e.state)); const coming = ap.filter((a) => ['booked', 'confirmed'].includes(a.status) && new Date(a.end_at) > new Date());
  const lack = [[p.birth_date, 'تاريخ الميلاد', 'birth date'], [p.gender, 'الجنس', 'gender'], [p.school, 'المدرسة', 'school']].filter((x) => !x[0]).map((x) => T(x[1], x[2]));
  const g0 = gu[0]; const openRv = rv.filter((x) => !['closed', 'done', 'resolved'].includes(x.status));
  const brief = {
    basic: () => line(`${bdg(CL_ST, clEff(c))}${p.birth_date ? ` <span class="ltr">${fmtDate(p.birth_date)}</span>` : ''}`) + line(esc([p.school, p.grade].filter(Boolean).join(' · '))) + (lack.length && stuOffice() ? gap(`${L('ينقص', 'Missing')}: ${esc(lack.join('، '))}`) : ''),
    progs: () => (live.length ? line(`<b>${esc(uniq(live.map(stuProg)).join('، '))}</b>`) : gap(L('لا برنامج مسجل', 'No programme recorded'))) + (plan.length ? line(L(`جلسات الأسبوع حسب الخطة: ${plan.reduce((a, x) => a + (+x.weekly_sessions || 0), 0)}`, `${plan.reduce((a, x) => a + (+x.weekly_sessions || 0), 0)} planned sessions a week`)) : ''),
    team: () => { const sp = uniq(ct.filter((t) => t.role === 'supervisor').map((t) => sname(t.staff_id))), th = uniq(ct.filter((t) => t.role !== 'supervisor').map((t) => sname(t.staff_id)));
      return (sp.length ? line(`${L('المشرف', 'Supervisor')}: <b>${esc(sp.join('، '))}</b>`) : gap(L('لا مشرف بعد', 'No supervisor yet'))) + (th.length ? line(`${L('المعالجون', 'Therapists')}: ${joined(th)}`) : ''); },
    week: () => coming.length ? line(`${L('القادم', 'Next')}: <b>${new Date(coming[0].start_at).toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' })} · <bdi>${hm(new Date(coming[0].start_at))}</bdi></b>`) + line(L(`المواعيد في أسبوعين: ${coming.length}`, `Appointments in two weeks: ${coming.length}`)) : gap(L('لا مواعيد محجوزة', 'Nothing booked')),
    files: () => files.length ? line(`<b>${L(`عدد الملفات: ${files.length}`, `${files.length} files`)}</b>`) + line(`${L('الأحدث', 'Latest')}: ${esc(files[0].title)}`) : line(L('لا ملفات بعد', 'No files yet'), 'muted'),
    medical: () => med[0]?.diagnosis ? line(esc(med[0].diagnosis)) : gap(L('التشخيص غير مسجل', 'Diagnosis not recorded')),
    family: () => g0 ? line(`<b>${esc(g0.name || '')}</b>${g0.relation ? ` · ${L(...REL[g0.relation])}` : ''}`) + (g0.phone ? line(`<a class="ltr" href="tel:${esc(g0.phone.replace(/[^\d+]/g, ''))}">${esc(g0.phone)}</a>`) : gap(L('لا رقم هاتف', 'No phone number'))) : gap(L('لا بيانات للأسرة', 'No family details')),
    history: () => hist.length ? line(`${L('آخر شهر مسجل', 'Last recorded month')}: <b class="ltr">${String(hist[0].month).slice(0, 7)}</b>`) : line(L('لا سجل سابق', 'No past record'), 'muted'),
    fees: () => { const x = ch.find((q) => !q.cancelled); return x ? line(`<b class="ltr">${jd(x.net)}</b> · <span class="ltr">${String(x.service_month).slice(0, 7)}</span>`) : arc.length ? line(`<b class="ltr">${jd(arc[0].amount)}</b> · <span class="ltr">${String(arc[0].service_month).slice(0, 7)}</span>`) : line(L('لا رسوم مسجلة', 'No fees recorded'), 'muted'); },
    admin: () => (c.file_check === 'incomplete' ? gap(L('الملف ناقص', 'File incomplete')) : line(L('الملف مكتمل أساسيًا', 'File basically complete'))) + (openRv.length ? line(L(`متابعات مفتوحة: ${openRv.length}`, `Open review items: ${openRv.length}`)) : ''),
  };
  const act = { basic: ['تعديل', 'Edit'], medical: ['تعديل', 'Edit'], family: ['إضافة', 'Add'], files: ['رفع ملف', 'Upload'] };
  v.innerHTML = `<div class="page-head"><div><h1>${esc(name)}</h1><div class="muted ltr" style="text-align:start"><bdi>${esc(c.client_no)}</bdi></div></div><div class="row">${clArchBtn(c)}</div></div>
    ${STU_REG(c) ? '' : `<p class="muted" style="margin:-6px 0 14px">${L('هذا الملف في الأرشيف، وكل سجلاته محفوظة.', 'This file is in the archive. All its records are kept.')}</p>`}
    <div class="bx-grid">${secs.map((s) => `<section class="card bx" id="sec-${s.k}"><header><button type="button" class="bx-h" data-open="${s.k}" aria-expanded="false"><h3>${L(s.ar, s.en)}</h3></button>
      ${act[s.k] && stuOffice() ? `<button type="button" class="btn small" data-edit="${s.k}">${LI(...act[s.k])}</button>` : ''}</header><div class="bx-s" data-open="${s.k}">${brief[s.k]()}</div><div class="bx-b" hidden></div></section>`).join('')}</div>`;
  clWireArch(c, name);
  const wire = (box) => {
    if (box.querySelector('#crv')) { $('#crv').innerHTML = admReviewTable(rv, { clients: [c] }, false); admWireReviews($('#crv'), rv); }
    box.querySelectorAll('[data-f]').forEach((a) => a.onclick = (e) => { e.preventDefault(); openClientFile(files.find((x) => x.id === a.dataset.f)); });
    if (box.querySelector('#fup')) $('#fup').onclick = () => stuUpload(c);
    box.querySelectorAll('[data-gu]').forEach((b) => b.onclick = () => edit('family', gu.find((x) => x.id === b.dataset.gu)));
  };
  /* one box is open at a time, so the page stays short */
  const show = (k, fill) => {
    v.querySelectorAll('.bx').forEach((s) => { const on = s.id === 'sec-' + k; s.classList.toggle('open', on); const b = s.querySelector('.bx-b'); b.hidden = !on; if (!on) b.innerHTML = ''; s.querySelector('.bx-s').hidden = on; s.querySelector('.bx-h').setAttribute('aria-expanded', on); });
    if (!k) return; const s = $('#sec-' + k), b = s.querySelector('.bx-b'); if (fill) fill(b); else { b.innerHTML = body[k](); wire(b); } s.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const edit = (k, x) => (k === 'files' ? stuUpload(c) : show(k, (b) => (k === 'basic' ? stuEdit(b, c, n, p, () => show(null)) : k === 'medical' ? medEdit(b, c.id, med[0], () => show('medical')) : stuGuardian(b, c, x, gu, () => show('family')))));
  v.querySelectorAll('[data-open]').forEach((b) => b.onclick = (e) => { if (e.target.closest('a')) return; const k = b.dataset.open; show($('#sec-' + k).classList.contains('open') ? null : k); });
  v.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => edit(b.dataset.edit));
}

const stuFormBtns = () => `<div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-x>${LI('إلغاء', 'Cancel')}</button></div>`;
/* Parent or guardian: GM, PD and AD (policy cg_rw). One main contact per child. */
function stuGuardian(box, c, g, all, back) {
  const x = g || { is_primary: !all.length };
  box.innerHTML = `<form class="form"><div class="grid g3">
    <div class="field"><label class="lbl">${L('الصلة', 'Relation')}</label><select name="relation">${Object.entries(REL).map(([k, t]) => `<option value="${k}" ${x.relation === k ? 'selected' : ''}>${L(...t)}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('الاسم', 'Name')} *</label><input type="text" name="name" required value="${esc(x.name || '')}"></div>
    <div class="field"><label class="lbl">${L('الهاتف', 'Phone')}</label><input type="tel" name="phone" class="ltr" value="${esc(x.phone || '')}"></div>
    <div class="field"><label class="lbl">${L('هاتف آخر', 'Second phone')}</label><input type="tel" name="phone2" class="ltr" value="${esc(x.phone2 || '')}"></div>
    <div class="field"><label class="lbl">${L('البريد', 'Email')}</label><input type="email" name="email" class="ltr" value="${esc(x.email || '')}"></div></div>
    <label class="chk"><input type="checkbox" id="gmain" ${x.is_primary ? 'checked' : ''}> ${L('جهة التواصل الأساسية', 'Main contact')}</label>${stuFormBtns()}</form>`;
  box.querySelector('[data-x]').onclick = back;
  box.querySelector('form').onsubmit = async (ev) => { ev.preventDefault(); const row = { ...formRow(ev.target), is_primary: $('#gmain').checked };
    const q = await (g ? sb.from('client_guardian').update(row).eq('id', g.id) : sb.from('client_guardian').insert({ ...row, client_id: c.id })).select('id').single(); if (q.error) return toast(errMsg(q.error), true);
    if (row.is_primary) { const o = await sb.from('client_guardian').update({ is_primary: false }).eq('client_id', c.id).eq('is_primary', true).neq('id', q.data.id); if (o.error) return toast(errMsg(o.error), true); }
    toast(L('تم الحفظ', 'Saved')); route(); };
}

function medView(m) {
  m = m || {}; const row = (ar, en, x) => `<div class="k">${L(ar, en)}</div><div>${x ? esc(x) : '—'}</div>`;
  return `<div class="kv">${row('التشخيص', 'Diagnosis', m.diagnosis)}${row('مصدر التشخيص', 'Source of the diagnosis', m.diagnosis_source)}${row('ملاحظات طبية', 'Medical notes', m.medical_notes)}</div>
    <p class="muted" style="margin:8px 0 0">${L('لا يراها إلا المدير العام ومديرة البرامج ومشرف الطفل.', 'Only the General Manager, the Program Director and the child\'s supervisor can see this.')}</p>`;
}
function medEdit(box, clientId, m, back) {
  m = m || {};
  box.innerHTML = `<form class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('التشخيص', 'Diagnosis')}</label><input type="text" name="diagnosis" value="${esc(m.diagnosis || '')}"></div>
    <div class="field"><label class="lbl">${L('مصدر التشخيص (التقرير وتاريخه)', 'Source of the diagnosis (report and date)')}</label><input type="text" name="diagnosis_source" value="${esc(m.diagnosis_source || '')}"></div></div>
    <div class="field"><label class="lbl">${L('ملاحظات طبية (أدوية، حساسية، تنبيهات)', 'Medical notes (medication, allergies, warnings)')}</label><textarea name="medical_notes" rows="3">${esc(m.medical_notes || '')}</textarea></div>${stuFormBtns()}</form>`;
  box.querySelector('[data-x]').onclick = back;
  box.querySelector('form').onsubmit = async (ev) => { ev.preventDefault();
    const { error } = await sb.from('client_medical').upsert({ client_id: clientId, ...formRow(ev.target) }); if (error) return toast(errMsg(error), true);
    toast(L('تم الحفظ', 'Saved')); route(); };
}
async function openClientFile(f) {
  if (f.url) return window.open(f.url, '_blank', 'noopener');
  const { data, error } = await sb.storage.from('client-files').createSignedUrl(f.path, 300); if (error) return toast(errMsg(error), true); window.open(data.signedUrl, '_blank', 'noopener');
}
/* The child's supervisor works from the case page, so the medical box lives there too. */
async function medCase(box, clientId) {
  const [med, files] = await Promise.all([stuQ(sb.from('client_medical').select('*').eq('client_id', clientId)), stuQ(sb.from('client_file').select('*').eq('client_id', clientId).in('kind', MED_KINDS).order('created_at', { ascending: false }))]);
  if (!box.isConnected) return;
  const draw = () => {
    box.innerHTML = `<div class="row" style="justify-content:space-between"><h2 style="margin:0">${L('المعلومات الطبية', 'Medical information')}</h2><div class="row"><button type="button" class="btn small" id="cmf">${LI('رفع ملف', 'Upload a file')}</button><button type="button" class="btn small" id="cme">${LI('تعديل', 'Edit')}</button></div></div>
      <div id="cmb" style="margin-top:10px">${medView(med[0])}</div>${files.length ? `<div class="needs" style="margin-top:10px">${files.map((f) => `<a href="#" data-f="${f.id}"><span class="dot"></span><span>${esc(f.title)} <span class="muted">· ${L(...FILE_KIND[f.kind])} · ${fmtDate(f.doc_date || f.created_at)}</span></span></a>`).join('')}</div>` : ''}`;
    box.querySelector('#cme').onclick = () => medEdit(box.querySelector('#cmb'), clientId, med[0], draw);
    box.querySelector('#cmf').onclick = () => stuUpload({ id: clientId }, MED_KINDS);
    box.querySelectorAll('[data-f]').forEach((a) => a.onclick = (e) => { e.preventDefault(); openClientFile(files.find((x) => x.id === a.dataset.f)); });
  };
  draw();
}

function stuUpload(c, only) {
  const kinds = only || Object.keys(FILE_KIND).filter((k) => stuMed() || !MED_KINDS.includes(k));
  modal(`<h2>${L('رفع ملف للطالب', 'Upload a file for the student')}</h2><form id="uf" class="form">
    <div class="field"><label class="lbl">${L('العنوان', 'Title')} *</label><input type="text" name="title" required></div>
    <div class="grid g2"><div class="field"><label class="lbl">${L('النوع', 'Kind')}</label><select name="kind">${kinds.map((k) => `<option value="${k}">${L(...FILE_KIND[k])}</option>`).join('')}</select>${stuMed() || only ? '' : `<p class="muted" style="margin:4px 0 0">${L('التقارير الطبية والتقييمات يرفعها مشرف الطفل أو مديرة البرامج.', 'Medical reports and assessments are uploaded by the child\'s supervisor or the Program Director.')}</p>`}</div>
    <div class="field"><label class="lbl">${L('تاريخ الوثيقة', 'Document date')}</label><input type="date" name="doc_date"></div></div>
    <div class="field"><label class="lbl">${L('الملف (PDF أو صورة أو Word، حتى 20 ميغابايت)', 'File (PDF, image or Word, up to 20 MB)')} *</label><input type="file" name="file" required accept=".pdf,image/*,.doc,.docx"></div>
    <label class="row" style="gap:6px"><input type="checkbox" name="family_visible"> ${L('يمكن أن تراه الأسرة في بوابة الأهل لاحقًا', 'The family may see it in the parent portal later')}</label>
    ${saveBtns()}</form>`);
  $('#uf').onsubmit = async (ev) => { ev.preventDefault(); const fd = new FormData(ev.target); const file = fd.get('file');
    if (!file || !file.size) return; if (file.size > 20 * 1024 * 1024) return toast(L('الملف أكبر من 20 ميغابايت', 'The file is over 20 MB'), true);
    const path = `${c.id}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const up = await sb.storage.from('client-files').upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) return toast(errMsg(up.error), true);
    saveRow('client_file', { client_id: c.id, title: fd.get('title'), kind: fd.get('kind'), doc_date: fd.get('doc_date') || null, path, family_visible: !!fd.get('family_visible') }); };
}

function stuEdit(box, c, n, p, back) {
  box.innerHTML = `<form id="pf" class="form"><div class="grid g3">
    <div class="field"><label class="lbl">${L('الاسم بالعربية', 'Name in Arabic')}</label><input type="text" name="name_ar" value="${esc(n.name_ar || '')}"></div>
    <div class="field"><label class="lbl">${L('الاسم بالإنجليزية', 'Name in English')}</label><input type="text" name="name_en" class="ltr" value="${esc(n.name_en || '')}"></div>
    <div class="field"><label class="lbl">${L('تاريخ الميلاد', 'Birth date')}</label><input type="date" name="birth_date" value="${p.birth_date || ''}"></div>
    <div class="field"><label class="lbl">${L('الجنس', 'Gender')}</label><select name="gender"><option value="">—</option><option value="m" ${p.gender === 'm' ? 'selected' : ''}>${L('ذكر', 'Male')}</option><option value="f" ${p.gender === 'f' ? 'selected' : ''}>${L('أنثى', 'Female')}</option></select></div>
    <div class="field"><label class="lbl">${L('المدرسة', 'School')}</label><input type="text" name="school" value="${esc(p.school || '')}"></div>
    <div class="field"><label class="lbl">${L('الصف', 'Grade')}</label><input type="text" name="grade" value="${esc(p.grade || '')}"></div>
    <div class="field"><label class="lbl">${L('تاريخ الالتحاق', 'Joined')}</label><input type="date" name="joined_on" value="${p.joined_on || ''}"></div></div>
    <div class="field"><label class="lbl">${L('ملاحظات', 'Notes')}</label><input type="text" name="notes" value="${esc(p.notes || '')}"></div>${stuFormBtns()}</form>`;
  box.querySelector('[data-x]').onclick = back;
  $('#pf').onsubmit = async (ev) => { ev.preventDefault(); const f = formRow(ev.target);
    const idr = { client_id: c.id, name_ar: f.name_ar, name_en: f.name_en }; delete f.name_ar; delete f.name_en;
    const a = await sb.from('client_identity').upsert(idr); if (a.error) return toast(errMsg(a.error), true);
    const b = await sb.from('client_profile').upsert({ client_id: c.id, ...f, updated_at: new Date().toISOString() }); if (b.error) return toast(errMsg(b.error), true);
    toast(L('تم الحفظ', 'Saved')); route(); };
}

/* Archive: enquiries sent to the archive, and everyone who is not a registered student. Kept in a CRM-ready shape (crm_contact) for the CRM to take over later. */
async function viewArchive(v) {
  if (!stuOffice()) throw new Error('NOT_ALLOWED');
  const [cl, ids, eq, crm] = await Promise.all([stuQ(sb.from('client').select('*').order('client_no')), stuQ(sb.from('client_identity').select('client_id,name_ar,name_en')),
    stuQ(sb.from('adm_enquiry').select('*').order('enquiry_date', { ascending: false, nullsFirst: false })), stuQ(sb.from('crm_contact').select('*').order('last_contact', { ascending: false, nullsFirst: false }))]);
  const idm = Object.fromEntries(ids.map((x) => [x.client_id, x]));
  const reg = new Set(cl.filter(STU_REG).map((c) => c.id));
  const past = cl.filter((c) => !reg.has(c.id));
  const enq = eq.filter((e) => e.archived_on), cm = Object.fromEntries(cl.map((c) => [c.id, c]));
  const tab = STU.arch || 'enq';
  v.innerHTML = `<div class="page-head"><div><h1>${L('الأرشيف', 'Archive')}</h1><div class="sub">${L('الاستشارات والتقييمات وطلبات القبول والملفات السابقة. لا يُحذف منها شيء، ويمكن إعادة أي منها إلى العمل.', 'Consultations, assessments, enquiries and past files. Nothing here is deleted, and anything can be restored.')}</div></div>
    <div class="row"><a class="btn" href="#/adm/clients">${LI('كل الملفات والبرامج', 'All files and programmes')}</a></div></div>
    <div class="row" style="margin-bottom:12px">${[['enq', 'الاستشارات والتقييمات', 'Consultations and assessments', enq.length], ['past', 'الملفات السابقة', 'Past files', past.length], ['crm', 'جهات الاتصال', 'Contacts', crm.length]].map(([k, a, e, nn]) => `<button class="btn ${k === tab ? 'primary' : ''}" data-t="${k}">${LI(a, e)} · ${nn}</button>`).join('')}</div>
    <div class="card tight" style="margin-bottom:12px"><input type="search" id="aq2" placeholder="${esc(T('بحث', 'Search'))}" style="width:100%"></div><div id="arb"></div>`;
  v.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { STU.arch = b.dataset.t; viewArchive(v); });
  const draw = () => {
    const q = $('#aq2').value.trim().toLowerCase(); const m = (s) => !q || s.toLowerCase().includes(q);
    if (tab === 'enq') { const rows = enq.filter((e) => m(`${e.legacy_ref || ''} ${e.ref || ''} ${e.note || ''} ${e.referral || ''} ${e.client_id ? `${(cm[e.client_id] || {}).client_no || ''} ${(idm[e.client_id] || {}).name_ar || ''} ${(idm[e.client_id] || {}).name_en || ''}` : ''}`));
      $('#arb').innerHTML = rows.length ? `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('التاريخ', 'Date')}</th><th>${L('النوع', 'Type')}</th><th>${L('المرحلة', 'Stage')}</th><th>${L('الطفل', 'Child')}</th><th>${L('الإحالة', 'Referral')}</th><th>${L('ملاحظة', 'Note')}</th>${admCanWrite() ? '<th></th>' : ''}</tr>
        ${rows.map((e) => `<tr><td class="ltr">${esc(e.legacy_ref || e.ref)}</td><td style="white-space:nowrap">${fmtDate(e.enquiry_date)}</td><td>${LI(...EQ_TYPE[e.enquiry_type])}</td><td>${bdg(EQ_STAGE, e.stage)}</td><td>${e.client_id ? `<a href="#/adm/s/${e.client_id}">${esc(stuName(e.client_id, idm) || (cm[e.client_id] || {}).client_no || '')}</a>` : '—'}</td><td>${esc(e.referral || '')}</td><td class="sub">${esc(e.note || '')}</td>${admCanWrite() ? `<td><button class="btn small" data-er="${e.id}">${LI('إعادة', 'Restore')}</button></td>` : ''}</tr>`).join('')}</table></div>
        <div class="row" style="margin-top:8px"><a class="btn small" href="#/adm">${LI('متابعة الطلبات المفتوحة', 'Follow up open enquiries')}</a></div>` : `<div class="empty">${L('لا شيء.', 'Nothing here.')}</div>`;
      $('#arb').querySelectorAll('[data-er]').forEach((x) => x.onclick = () => enqArchive(x.dataset.er, false)); }
    else if (tab === 'past') { const rows = past.filter((c) => m(`${c.client_no} ${c.legacy_code || ''} ${(idm[c.id] || {}).name_ar || ''} ${(idm[c.id] || {}).name_en || ''}`));
      $('#arb').innerHTML = rows.length ? `<div class="tbl"><table><tr><th>${L('الرقم', 'Number')}</th><th>${L('الاسم', 'Name')}</th><th>${L('الحالة', 'Status')}</th><th>${L('آخر كشف', 'Last list')}</th>${admCanWrite() ? '<th></th>' : ''}</tr>
        ${rows.map((c) => `<tr class="click" data-s="${c.id}"><td class="ltr">${esc(c.client_no)}</td><td>${esc(stuName(c.id, idm))}</td><td>${bdg(CL_ST, clEff(c))}</td><td class="ltr">${c.last_list ? String(c.last_list).slice(0, 7) : '—'}</td>${admCanWrite() ? `<td><button class="btn small" data-cr="${c.id}">${LI('إعادة', 'Restore')}</button></td>` : ''}</tr>`).join('')}</table></div>` : `<div class="empty">${L('لا شيء.', 'Nothing here.')}</div>`;
      $('#arb').querySelectorAll('[data-cr]').forEach((x) => x.onclick = (ev) => { ev.stopPropagation(); clRestore(x.dataset.cr); });
      $('#arb').querySelectorAll('[data-s]').forEach((r) => r.onclick = () => (location.hash = `#/adm/s/${r.dataset.s}`)); }
    else { const rows = crm.filter((x) => m(`${x.child_name || ''} ${x.guardian_name || ''} ${x.phone || ''} ${x.notes || ''}`));
      $('#arb').innerHTML = rows.length ? `<div class="tbl"><table><tr><th>${L('النوع', 'Kind')}</th><th>${L('الطفل', 'Child')}</th><th>${L('ولي الأمر', 'Guardian')}</th><th>${L('الهاتف', 'Phone')}</th><th>${L('آخر تواصل', 'Last contact')}</th><th>${L('النتيجة', 'Outcome')}</th></tr>
        ${rows.map((x) => `<tr><td>${L(...({ consultation: ['استشارة', 'Consultation'], assessment: ['تقييم', 'Assessment'], enquiry: ['استفسار', 'Enquiry'], waitlist: ['قائمة انتظار', 'Waiting list'], former: ['طالب سابق', 'Former student'] }[x.kind] || [x.kind, x.kind]))}</td><td>${esc(x.child_name || '')}</td><td>${esc(x.guardian_name || '')}</td><td class="ltr">${esc(x.phone || '')}</td><td>${fmtDate(x.last_contact || x.first_contact)}</td><td>${esc(x.outcome || '')}</td></tr>`).join('')}</table></div>`
        : `<div class="empty">${L('لا جهات اتصال محفوظة بعد. النظام القديم لا يحفظ بيانات الاستشارات بأسماء وأرقام.', 'No contacts saved yet. The old system did not keep consultation contacts.')}</div>`; }
  };
  $('#aq2').oninput = draw; draw();
}
