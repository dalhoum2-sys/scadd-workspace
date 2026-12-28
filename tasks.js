/* SCADD Workspace v0.29, v0.54, v0.57: tasks on student files. Each missing piece of a student's information is a task for the person who owns that kind of
   information (registration: Office Manager; clinical and team: PD or the child's supervisor; fees: Financial Manager), ordered by priority.
   v0.57 (GM 28 Dec 2026): every task opens the entry it asks for, and closes by itself once the information is in place. "Done" without it is not possible.
   RPC my_data_tasks (own tasks; GM/PD/OP can see all), data_task_form (what is missing), data_task_solve (stores and closes),
   data_task_problem (report or answer a problem), data_task_close (written answer, not applicable). */
'use strict';

const DT_PRI = { 0: ['طارئ', 'Emergency', 'act'], 1: ['عاجل', 'Urgent', 'act'], 2: ['هذا الأسبوع', 'This week', 'soon'], 3: ['لاحقًا', 'Later', 'plain'] };
const DT_OWNER = { AD: ['مديرة المكتب', 'Office Manager'], PD: ['مديرة البرامج', 'Program Director'], FM: ['المدير المالي', 'Financial Manager'], OP: ['مدير العمليات', 'Operations Manager'], GM: ['المدير العام', 'General Manager'], SUP: ['مشرف الطفل', "Child's supervisor"] };
const DT_KIND = { info: ['معلومات الملف', 'File information'], clinical_note: ['ملاحظات عيادية', 'Clinical notes'], goal_file: ['ملفات الأهداف', 'Goal files'] };
/* each piece of information: its name, and the button when it is the only one missing */
const DT_ITEM = { supervisor: ['المشرف', 'Supervisor', 'تعيين مشرف', 'Assign a supervisor'], programme: ['البرنامج', 'Programme', 'اختيار البرنامج', 'Choose the programme'], sessions_booked: ['حجز الجلسات', 'Session booking', 'حجز الجلسات', 'Book sessions'],
  weekly_plan: ['الخطة الأسبوعية', 'Weekly plan', 'تحديد الخطة الأسبوعية', 'Set the weekly plan'], diagnosis: ['التشخيص', 'Diagnosis', 'إدخال التشخيص', 'Add the diagnosis'], parent_phone: ['هاتف ولي الأمر', 'Parent phone', 'إدخال الهاتف', 'Add the phone'],
  phone_owner: ['صاحب رقم الهاتف', 'Whose number it is', 'تحديد صاحب الرقم', 'Say whose number it is'], parent_names: ['اسما الأب والأم', "Parents' names", 'إدخال الاسمين', 'Add the names'], birth_date: ['تاريخ الميلاد', 'Birth date', 'إدخال تاريخ الميلاد', 'Add the birth date'],
  joined_on: ['تاريخ الالتحاق', 'Join date', 'إدخال تاريخ الالتحاق', 'Add the join date'], gender: ['الجنس', 'Gender', 'تحديد الجنس', 'Choose the gender'], nationality: ['الجنسية', 'Nationality', 'إدخال الجنسية', 'Add the nationality'],
  school: ['المدرسة', 'School', 'إدخال المدرسة', 'Add the school'], month_charge: ['رسم هذا الشهر', "This month's fee", 'تسجيل الرسم', 'Record the fee'] };
const DT_ACT = { birth: ['تأكيد تاريخ الميلاد', 'Confirm the birth date'], phone: ['تأكيد الأرقام', 'Confirm the numbers'], split: ['اختيار المشرفات', 'Choose supervisors'], hire: ['إدخال التاريخين', 'Enter the dates'], bank: ['إدخال الحساب', 'Enter the account'], bank_third: ['تسجيل الموافقة أو الحساب', 'Record consent or account'], contract: ['متابعة العقد', 'Follow the contract'] };
const DT_NAT = [['Jordanian', 'أردني'], ['Palestinian', 'فلسطيني'], ['Syrian', 'سوري'], ['Iraqi', 'عراقي'], ['Saudi Arabian', 'سعودي']];
const DT_NOSCHOOL = 'لم يلتحق بمدرسة بعد · Not at school yet', DT_NODX = 'لا يوجد تشخيص رسمي بعد · No formal diagnosis yet';
const DT = { all: false, owner: '', st: 'open', kind: '' };
const dtOwn = (t) => (t.owner_staff_id ? T(staffName(t.owner_staff_id), (S.staff.find((x) => x.id === t.owner_staff_id) || {}).full_name_en || staffName(t.owner_staff_id)) : T(...(DT_OWNER[t.owner_role] || [t.owner_role, t.owner_role])));
const dtKid = (t) => T(t.name_ar || '', t.name_en || t.name_ar || '') || t.client_no || '';
const dtSched = (id, track) => (has('GM', 'PD', 'OP') ? `#/sched/child/${encodeURIComponent(`${id}|${track || 'center'}`)}` : '#/cal');

async function viewTasks(v) {
  const canAll = has('GM', 'PD', 'OP');
  await rpc('data_task_sync').catch(() => null); // close tasks whose information has been filled in since
  const list = await rpc('my_data_tasks', { p_all: canAll && DT.all });
  v.innerHTML = `<div class="page-head"><div><h1>${L('مهام الطلاب', 'Student tasks')}</h1><div class="sub">${L('كل مهمة عند المسؤول عنها، من الطارئ إلى الأقل أهمية، ولها موعد. افتح المهمة وأدخل المطلوب فيها، فتُغلق وحدها عند اكتماله. المهمة التي تبقى مفتوحة بعد موعدها تُسجَّل متأخرة، ويمكنك كتابة السبب.', 'Each task sits with the person responsible, from emergency to least important, with a due date. Open it and enter what it asks for; it closes by itself once everything is there. A task still open after its date is recorded as late, and you can write the reason.')}</div></div></div>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      ${canAll ? `<select id="dta"><option value="0">${L('مهامي', 'My tasks')}</option><option value="1">${L('كل المهام', 'All tasks')}</option></select>` : ''}
      ${canAll && DT.all ? `<select id="dto"><option value="">${L('كل المسؤولين', 'All owners')}</option>${[...new Set(list.map(dtOwn))].map((o) => `<option ${DT.owner === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : ''}
      ${new Set(list.map((t) => t.kind || 'info')).size > 1 ? `<select id="dtk"><option value="">${L('كل الأنواع', 'All kinds')}</option>${Object.entries(DT_KIND).map(([k, t]) => `<option value="${k}" ${DT.kind === k ? 'selected' : ''}>${L(...t)}</option>`).join('')}</select>` : ''}
      <select id="dts"><option value="open">${L('المفتوحة', 'Open')}</option><option value="closed">${L('المغلقة', 'Closed')}</option><option value="">${L('الكل', 'All')}</option></select></div></div><div id="dtb"></div>`;
  if ($('#dta')) { $('#dta').value = DT.all ? '1' : '0'; $('#dta').onchange = (e) => { DT.all = e.target.value === '1'; DT.owner = ''; viewTasks(v); }; }
  $('#dts').value = DT.st;
  const draw = () => {
    const rows = list.filter((t) => (!DT.st || (DT.st === 'open' ? t.status === 'open' : t.status !== 'open')) && (!DT.owner || dtOwn(t) === DT.owner) && (!DT.kind || (t.kind || 'info') === DT.kind));
    const groups = [0, 1, 2, 3].map((p) => [p, rows.filter((t) => t.priority === p)]).filter(([, r]) => r.length);
    $('#dtb').innerHTML = groups.length ? groups.map(([p, r]) => `<h3><span class="dot ${DT_PRI[p][2]}"></span> ${L(DT_PRI[p][0], DT_PRI[p][1])} · ${r.length}</h3>${dtTable(r)}`).join('')
      : `<div class="empty">${L('لا مهام هنا.', 'No tasks here.')}</div>`;
    dtWire($('#dtb'), list, () => { waitCount(); viewTasks(v); });
  };
  $('#dts').onchange = (e) => { DT.st = e.target.value; draw(); };
  if ($('#dtk')) $('#dtk').onchange = (e) => { DT.kind = e.target.value; draw(); };
  if ($('#dto')) $('#dto').onchange = (e) => { DT.owner = e.target.value; draw(); };
  draw();
}

/* The one table of student tasks, used here and on Requests > Waiting for me. */
function dtTable(rows) {
  return `<div class="tbl dt-t" style="margin-bottom:14px"><table><tr><th>${L('الطالب', 'Student')}</th><th>${L('المطلوب', 'What is needed')}</th><th>${L('لماذا', 'Why')}</th><th>${L('المسؤول والموعد', 'Owner and due date')}</th><th></th></tr>
    ${rows.map((t) => `<tr><td>${t.client_id ? `<a href="${has('GM', 'PD', 'AD', 'FM') ? '#/adm/s/' : '#/cases/'}${t.client_id}">${esc(dtKid(t))}</a><div class="sub ltr">${esc(t.client_no || '')}</div>` : '—'}</td>
      <td><b>${esc(T(t.topic, t.topic_en || t.topic))}</b>${t.detail ? `<div class="sub">${esc(T(t.detail, t.detail_en || t.detail))}</div>` : ''}${dtFiles(t)}${t.answer && t.answer !== 'AUTO' ? `<div class="sub">${L('الرد: ', 'Answer: ')}${esc(t.answer)}</div>` : ''}${t.status === 'open' && t.problem ? `<div class="dt-p"><b>${L('مشكلة', 'Problem')}:</b> ${esc(t.problem)} <span class="muted">· ${esc(staffT(t.problem_by))}</span>${t.problem_reply ? `<br><b>${L('الرد', 'Reply')}:</b> ${esc(t.problem_reply)}` : ''}</div>` : ''}</td>
      <td class="sub" style="max-width:260px">${esc(T(t.why || '', t.why_en || t.why || ''))}</td>
      <td>${esc(dtOwn(t))}${t.due_on ? `<div class="sub">${t.past ? `<b class="bad">${fmtDate(t.due_on)}</b>` : fmtDate(t.due_on)}</div>` : ''}${t.late ? `<div class="sub"><b class="bad">${L('مسجّلة متأخرة', 'Recorded late')}: ${alertDays(t.late)}</b></div>` : ''}</td>
      <td><div class="dt-b">${dtButtons(t)}</div></td></tr>`).join('')}</table></div>`;
}
const staffT = (id) => { const s = (S.staff || []).find((x) => x.id === id); return s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—'; };
function dtButtons(t) {
  if (t.status !== 'open') return `${t.needs_file && t.can && t.status === 'done' ? `<button class="btn small" data-up="${t.id}">${LI('استبدال الملف', 'Replace the file')}</button>` : ''}<span class="badge ${t.status === 'done' ? 'b-approved' : ''}">${t.status === 'done' ? LI('تم', 'Done') : LI('لا ينطبق', 'Not applicable')}</span>`;
  if (!t.can) return '';
  const it = t.items || []; let main;
  if (t.needs_file) main = `<button class="btn small primary" data-up="${t.id}">${LI('رفع الملف المكتمل', 'Upload the completed file')}</button>`;
  else if (it.length === 1 && it[0] === 'sessions_booked') main = `<a class="btn small primary" href="${dtSched(t.client_id)}">${LI(...DT_ITEM.sessions_booked.slice(2))}</a>`;
  else if (it.length) main = `<button class="btn small primary" data-solve="${t.id}">${it.length === 1 && DT_ITEM[it[0]] ? LI(...DT_ITEM[it[0]].slice(2)) : LI('إدخال المعلومات', 'Enter the information')}</button>`;
  else if (t.action) main = `<button class="btn small primary" data-solve="${t.id}">${LI(...DT_ACT[t.action])}</button>`;
  else main = `<button class="btn small primary" data-ans="${t.id}">${LI('كتابة الرد', 'Write the answer')}</button>`;
  return `${t.answer_it ? `<button class="btn small primary" data-rep="${t.id}">${LI('الرد على المشكلة', 'Answer the problem')}</button>` : ''}${main}${t.na_ok ? `<button class="btn small" data-na="${t.id}">${LI('لا ينطبق', 'Not applicable')}</button>` : ''}${(t.problem && !t.problem_reply) || !t.mine || isGM() ? '' : `<button class="btn small" data-prob="${t.id}">${LI('توجد مشكلة', 'There is a problem')}</button>`}`;
}
function dtWire(el, list, after) {
  const on = (k, fn) => el.querySelectorAll(`[data-${k}]`).forEach((b) => { b.onclick = (e) => { e.preventDefault(); fn(list.find((t) => t.id === b.dataset[k]), b); }; });
  el.querySelectorAll('[data-dl]').forEach((a) => a.onclick = async (e) => { e.preventDefault(); const { data, error } = await sb.storage.from('task-files').createSignedUrl(a.dataset.dl, 300, { download: a.dataset.nm || true }); if (error) return toast(errMsg(error), true); location.href = data.signedUrl; });
  on('up', (t) => dtUpload(t, after));
  on('solve', async (t, b) => { b.disabled = true; try { dtSolve(t, await rpc('data_task_form', { p_id: t.id }), after); } catch (e) { toast(errMsg(e), true); } b.disabled = false; });
  on('ans', (t) => dtAsk(L('ما النتيجة؟', 'What is the result?'), T(t.topic, t.topic_en || t.topic), (x) => rpc('data_task_close', { p_id: t.id, p_status: 'done', p_answer: x }), after));
  on('na', (t) => dtAsk(L('لماذا لا ينطبق؟', 'Why does it not apply?'), T(t.topic, t.topic_en || t.topic), (x) => rpc('data_task_close', { p_id: t.id, p_status: 'not_applicable', p_answer: x }), after));
  on('prob', (t) => dtProblem(t, after));
  on('rep', (t) => dtAsk(L('ردك على المشكلة', 'Your reply to the problem'), t.problem, (x) => rpc('data_task_problem', { p_id: t.id, p_reply: x }), after));
}
/* one question, one written answer */
function dtAsk(q, about, send, after) {
  modal(`<h2>${q}</h2><p class="muted">${esc(about || '')}</p><div class="field"><textarea id="dtn" rows="3" aria-label="${q}"></textarea></div>
    <div class="row"><button class="btn primary" id="dtg">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
  $('#dtn').focus();
  $('#dtg').onclick = async (e) => { const x = $('#dtn').value.trim(); if (!x) return toast(L(...ERRORS.NOTE_REQUIRED), true); e.target.closest('button').disabled = true; try { await send(x); closeModal(); toast(L('تم الحفظ', 'Saved')); after(); } catch (er) { if ($('#dtg')) $('#dtg').disabled = false; toast(errMsg(er), true); } };
}
function dtProblem(t, after) {
  const gm = t.confidential || ['PD', 'FM'].includes(t.owner_role);
  dtAsk(L('ما الذي يمنع إنجاز المهمة؟', 'What stops you from finishing it?'), T(gm ? 'تصل إلى المدير العام، ويظهر رده في المهمة. تبقى المهمة مفتوحة. لا تكتب أرقام هواتف أو مبالغ أو تشخيصًا.' : 'تصل إلى مديرة البرامج، ويظهر ردها في المهمة. تبقى المهمة مفتوحة. لا تكتب أرقام هواتف أو مبالغ أو تشخيصًا.',
    `This goes to the ${gm ? 'General Manager' : 'Program Director'}, whose reply shows on the task. The task stays open. Do not write phone numbers, amounts or a diagnosis.`), (x) => rpc('data_task_problem', { p_id: t.id, p_text: x }), after);
}

/* ---- the entry itself: only the fields this task asks for ---- */
const dtF = (label, body, wide) => `<div class="field ${wide ? 'wide' : ''}"><label class="lbl">${label}</label>${body}</div>`;
const dtPills = (name, opts, val) => `<div class="pl-pills" data-pick="${name}">${opts.map(([k, l]) => `<button type="button" data-v="${esc(k)}" class="${k === val ? 'on' : ''}" aria-pressed="${k === val}">${l}</button>`).join('')}</div>`;
const dtInp = (name, val, type = 'text', more = '') => `<input type="${type}" data-k="${name}" value="${esc(val || '')}" ${more}>`;
const dtOwnerOpts = [['father', ...REL.father], ['mother', ...REL.mother], ['guardian', ...REL.guardian], ['other', 'شخص آخر', 'Someone else'], ['wrong', 'رقم خطأ', 'Wrong number']];
function dtNum(n, i, fixed) {
  const rel = n.loose ? '' : n.rel || '';
  return `<div class="dt-n" data-num="${i}">${fixed ? `<b class="ltr" data-ph="${esc(n.phone)}">${esc(n.phone)}</b>` : `<input type="tel" class="ltr" data-tel inputmode="tel" placeholder="07xxxxxxxx" aria-label="${esc(T('رقم الهاتف', 'Phone number'))}">`}
    <select data-rel aria-label="${esc(T('صاحب الرقم', 'Whose number'))}"><option value="">${L('صاحب الرقم؟', 'Whose is it?')}</option>${dtOwnerOpts.filter((o) => fixed || o[0] !== 'wrong').map(([k, a, e]) => `<option value="${k}" ${rel === k ? 'selected' : ''}>${L(a, e)}</option>`).join('')}</select>
    <input type="text" data-who placeholder="${esc(T('اسمه وصلته بالطفل', 'Name and relation to the child'))}" value="${rel === 'other' ? esc(n.name || '') : ''}" ${rel === 'other' ? '' : 'hidden'}>
    <label class="dt-m"><input type="radio" name="dtmain" ${n.main || (!fixed && i === 0) ? 'checked' : ''}> ${L('نتصل به أولًا', 'Call this one first')}</label></div>`;
}
function dtSolve(t, f, after) {
  const it = f.items || [], a = t.action, p = f.profile || {}, out = []; const hasI = (k) => it.includes(k);
  const tracks = f.tracks?.length ? f.tracks : [{ track: 'center' }]; const many = tracks.length > 1;
  if (hasI('supervisor')) {
    const ppl = S.staff.filter((s) => s.status !== 'left' && CASE_SUP_ROLES.includes(s.role_code)).map((s) => ({ s, n: (f.load || {})[s.id] || 0 })).sort((x, y) => x.n - y.n);
    tracks.filter((x) => !x.sup).forEach((x) => out.push(dtF(`${L('المشرف', 'Supervisor')}${many ? ` · ${L(...TRACK[x.track])}` : ''}`, `<select data-sup="${x.track}"><option value="">${L('اختر المشرف', 'Choose the supervisor')}</option>${ppl.map(({ s, n }) => `<option value="${s.id}">${esc(staffT(s.id))} · ${roleName(s.role_code)} · ${L(`${n} من الطلاب`, `${n} student${n === 1 ? '' : 's'}`)}</option>`).join('')}</select>`, 1)));
  }
  if (hasI('programme')) tracks.filter((x) => x.open).forEach((x) => out.push(dtF(`${L('البرنامج', 'Programme')}${many ? ` · ${L(...TRACK[x.track])}` : ''}`, dtPills(`prog:${x.track}`, Object.keys(PROGRAM).filter((k) => k !== 'unspecified').map((k) => [k, L(...PROGRAM[k])])), 1)));
  if (hasI('weekly_plan')) out.push(dtF(L('الجلسات في الأسبوع', 'Sessions a week'), `<div class="dt-s">${Object.entries(SD_SVC).map(([k, x]) => `<span><span>${L(x[0], x[1])}</span><span class="pl-step"><button type="button" data-st="-1" aria-label="−">−</button><input type="number" min="0" max="40" value="0" data-svc="${k}" aria-label="${L(x[0], x[1])}"><button type="button" data-st="1" aria-label="+">＋</button></span></span>`).join('')}</div>${has('GM', 'PD') ? '' : `<p class="muted dt-h">${L('تُرسل إلى مديرة البرامج لاعتمادها.', 'It goes to the Program Director for approval.')}</p>`}`, 1));
  if (hasI('diagnosis')) out.push(dtF(L('التشخيص', 'Diagnosis'), `${dtInp('diagnosis')}<button type="button" class="pl-link" data-fill="diagnosis" data-x="${esc(DT_NODX)}">${L('لا يوجد تشخيص رسمي بعد', 'No formal diagnosis yet')}</button>`), dtF(L('مصدر التشخيص', 'Source of the diagnosis'), dtInp('diagnosis_source', '', 'text', `placeholder="${esc(T('اسم التقرير وتاريخه، أو من أخبرك', 'Report and date, or who told you'))}"`)));
  if (hasI('birth_date')) out.push(dtF(L('تاريخ الميلاد', 'Birth date'), dtInp('birth_date', '', 'date', `max="${today()}"`)));
  if (hasI('joined_on')) out.push(dtF(L('تاريخ الالتحاق', 'Join date'), dtInp('joined_on', '', 'date') + (f.first_seen ? `<p class="muted dt-h">${L('أول ظهور في سجلاتنا', 'First seen in our records')}: ${fmtDate(f.first_seen)}</p>` : '')));
  if (hasI('parent_names')) out.push(dtF(L('اسم الأب', "Father's name"), dtInp('father', f.parents?.father)), dtF(L('اسم الأم', "Mother's name"), dtInp('mother', f.parents?.mother)));
  if (hasI('gender')) out.push(dtF(L('الجنس', 'Gender'), dtPills('gender', [['m', L('ذكر', 'Male')], ['f', L('أنثى', 'Female')]])));
  if (hasI('nationality')) out.push(dtF(L('الجنسية', 'Nationality'), `<select data-nat><option value="">—</option>${DT_NAT.map(([e, r]) => `<option value="${e}">${L(r, e)}</option>`).join('')}<option value="other">${L('جنسية أخرى', 'Another nationality')}</option></select><div hidden style="margin-top:8px">${dtInp('nationality', '', 'text', `aria-label="${esc(T('الجنسية', 'Nationality'))}"`)}</div>`));
  if (hasI('school')) out.push(dtF(L('المدرسة', 'School'), `${dtInp('school')}<button type="button" class="pl-link" data-fill="school" data-x="${esc(DT_NOSCHOOL)}">${L('لم يلتحق بمدرسة بعد', 'Not at school yet')}</button>`));
  if (hasI('parent_phone') || hasI('phone_owner') || a === 'phone') {
    const l = f.numbers || [];
    out.push(dtF(l.length ? L('أرقام الأسرة', "The family's numbers") : L('هاتف ولي الأمر', 'Parent phone'), `<div id="dtnums">${l.length ? l.map((n, i) => dtNum(n, i, true)).join('') : dtNum({}, 0, false)}</div><button type="button" class="pl-link" id="dtadd">＋ ${L('رقم آخر', 'Another number')}</button>`, 1));
  }
  if (hasI('month_charge') && f.enrolments) {
    const en = f.enrolments;
    out.push(`<p class="wide" style="margin:0">${L('رسم شهر', 'Fee for')} <b class="ltr">${esc(f.month)}</b>${f.last_fee ? ` · <span class="muted">${L('آخر رسم مسجل', 'Last fee recorded')}: <span class="ltr">${esc(String(f.last_fee.month).slice(0, 7))}</span> · ${esc(jod(f.last_fee.amount))}</span>` : ''}</p>`,
      en.length > 1 ? dtF(L('البرنامج', 'Programme'), `<select data-k="enrolment_id">${en.map((e) => `<option value="${e.id}">${L(...TRACK[e.track])} · ${L(...PROGRAM[e.program])}</option>`).join('')}</select>`, 1) : `<input type="hidden" data-k="enrolment_id" value="${en[0]?.id || ''}">`,
      dtF(L('المبلغ (دينار)', 'Amount (JOD)'), dtInp('amount', '', 'number', 'min="0" step="0.001" inputmode="decimal"')), dtF(L('الخصم (دينار، إن وجد)', 'Discount (JOD, if any)'), dtInp('discount', '', 'number', 'min="0" step="0.001" inputmode="decimal"')), dtF(L('سبب الخصم', 'Reason for the discount'), dtInp('discount_note'), 1));
  }
  if (a === 'birth') out.push(dtF(L('تاريخ الميلاد الصحيح', 'Correct birth date'), dtInp('birth_date', p.birth_date, 'date', `max="${today()}"`) + `<p class="muted dt-h">${L('المسجل الآن', 'Recorded now')}: ${fmtDate(p.birth_date)}</p>`), dtF(L('كيف تأكدت؟', 'How did you check?'), dtPills('checked', [['certificate', L('شهادة الميلاد', 'Birth certificate')], ['id', L('الهوية أو جواز السفر', 'ID or passport')], ['family', L('سألت الأسرة', 'Asked the family')]]), 1));
  if (a === 'split') {
    const sup = S.staff.filter((s) => s.status !== 'left' && ['IS', 'IH'].includes(s.role_code));
    out.push(`<div class="wide">${(f.children || []).map((c) => `<div class="dt-c"><span><b>${esc(T(c.ar || c.client_no, c.en || c.ar || c.client_no))}</b> <span class="muted ltr">${esc(c.client_no)}</span></span>${c.sup ? `<span>✓ ${esc(staffT(c.sup))}</span>` : `<select data-child="${c.id}" aria-label="${esc(T(c.ar || c.client_no, c.en || c.client_no))}"><option value="">${L('اختر المشرفة', 'Choose the supervisor')}</option>${sup.map((s) => `<option value="${s.id}">${esc(staffT(s.id))}</option>`).join('')}</select>`}</div>`).join('')}</div>`);
  }
  const pn = (x) => esc(T(x.ar || x.en, x.en || x.ar));
  const bankF = (id) => dtF('IBAN', `<input type="text" class="ltr" data-b="${id}|iban" autocomplete="off">`, 1) + dtF(L('البنك', 'Bank'), `<input type="text" data-b="${id}|bank">`) + dtF(L('اسم صاحب الحساب', 'Name on the account'), `<input type="text" data-b="${id}|name">`);
  if (a === 'hire') (f.people || []).forEach((x) => out.push(dtF(`${pn(x)} · ${L('تاريخ التعيين', 'hire date')}`, `<input type="date" data-date="${x.id}" max="${today()}" value="${esc(x.hire_date || '')}">`)));
  if (a === 'bank') (f.people || []).forEach((x) => out.push(`<p class="wide" style="margin:0"><b>${pn(x)}</b>${x.iban_end ? ` <span class="muted">· ${L('الحساب الحالي ينتهي بـ', 'The account on file ends in')} <bdi>${esc(x.iban_end)}</bdi></span>` : ''}</p>${bankF(x.id)}`));
  if (a === 'bank_third') (f.people || []).forEach((x) => out.push(`<div class="wide dt-who" data-person="${x.id}"><b>${pn(x)}</b>${x.holder ? ` <span class="muted">· ${L('الحساب الحالي باسم', 'The account on file is in the name of')} <bdi>${esc(x.holder)}</bdi></span>` : ''}${dtPills(`how:${x.id}`, [['consent', L('وقّع موافقة خطية', 'Signed a written consent')], ['own', L('أعطى حسابًا باسمه', 'Gave an account in their own name')]])}<div data-how="consent" hidden>${dtF(L('تاريخ الموافقة', 'Date of the consent'), `<input type="date" data-b="${x.id}|date" max="${today()}">`)}</div><div class="grid g2" data-how="own" hidden>${bankF(x.id)}</div></div>`));
  if (a === 'contract') { const x = (f.people || [])[0] || {}; out.push(`<p class="wide" style="margin:0">${f.missing ? L('ارفع العقد المصحح والموقّع في ملف الموظف، ثم عد إلى هنا وأغلق المهمة.', "Upload the corrected, signed contract to the employee's file, then come back and close the task.") : L('رُفع عقد جديد. يمكنك إغلاق المهمة.', 'A new contract is uploaded. You can close the task.')}</p><p class="wide" style="margin:0"><a class="btn" data-go href="#/hr/p/${x.id}">${L('فتح ملف', 'Open the file of')} ${pn(x)}</a></p>`); }
  const left = hasI('sessions_booked') ? `<div class="kvr"><span>${L('حجز الجلسات', 'Session booking')}</span><b>${L('لا جلسات قادمة', 'No coming sessions')} · <a data-go href="${dtSched(t.client_id, tracks[0].track)}">${L('فتح الجدول', 'Open the schedule')}</a></b></div>` : '';
  const block = a === 'contract' && f.missing;
  modal(`<h2>${t.client_id ? `<bdi>${esc(dtKid(t))}</bdi>` : esc(T(t.topic, t.topic_en || t.topic))}</h2><p class="muted">${t.client_id ? esc(T(t.topic, t.topic_en || t.topic)) : ''}${t.detail ? `${t.client_id ? '<br>' : ''}${esc(T(t.detail, t.detail_en || t.detail))}` : ''}</p>
    <div class="grid g2 dt-f" id="dtform">${out.join('')}</div>${left}
    ${t.late || t.past ? dtF(L('سبب التأخير، إن وجد', 'Reason for the delay, if any'), dtInp('late_note')) : ''}
    <div class="row" style="margin-top:16px">${block ? '' : `<button class="btn primary" id="dtgo">${a === 'contract' ? LI('إغلاق المهمة', 'Close the task') : LI('حفظ', 'Save')}</button>`}<button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
  const m = $('#mbg'), all = (q, fn) => m.querySelectorAll(q).forEach(fn);
  all('[data-go]', (x) => { x.addEventListener('click', () => closeModal()); });
  all('[data-pick] button', (b) => { b.onclick = () => { const w = b.closest('[data-pick]'); w.querySelectorAll('button').forEach((x) => { const o = x === b; x.classList.toggle('on', o); x.setAttribute('aria-pressed', o); }); const who = b.closest('[data-person]'); if (who) who.querySelectorAll('[data-how]').forEach((x) => { x.hidden = x.dataset.how !== b.dataset.v; }); }; });
  all('[data-fill]', (b) => { b.onclick = () => { m.querySelector(`[data-k="${b.dataset.fill}"]`).value = T(...b.dataset.x.split(' · ')); }; });
  all('[data-st]', (b) => { b.onclick = () => { const i = b.parentNode.querySelector('input'); i.value = Math.max(0, Math.min(40, (+i.value || 0) + +b.dataset.st)); }; });
  all('[data-nat]', (s) => { s.onchange = () => { const o = s.value === 'other', b = s.nextElementSibling; b.hidden = !o; b.firstElementChild.value = o ? '' : s.value; }; });
  const nums = m.querySelector('#dtnums');
  if (nums) { nums.onchange = (e) => { if (e.target.matches('[data-rel]')) e.target.parentNode.querySelector('[data-who]').hidden = e.target.value !== 'other'; };
    m.querySelector('#dtadd').onclick = () => { nums.insertAdjacentHTML('beforeend', dtNum({}, nums.children.length, false)); }; }
  if ($('#dtgo')) $('#dtgo').onclick = async () => {
    const d = {}; const both = (el) => { const s = m.querySelector(`[data-fill="${el.dataset.k}"]`); return s && T(...s.dataset.x.split(' · ')) === el.value.trim() ? s.dataset.x : el.value.trim(); };
    all('[data-k]', (x) => { if (x.value.trim()) d[x.dataset.k] = both(x); });
    all('[data-sup]', (x) => { if (x.value) (d.sup = d.sup || {})[x.dataset.sup] = x.value; });
    all('[data-child]', (x) => { if (x.value) (d.children = d.children || {})[x.dataset.child] = x.value; });
    all('[data-date]', (x) => { if (x.value) (d.dates = d.dates || {})[x.dataset.date] = x.value; });
    all('[data-pick]', (w) => { const v = w.querySelector('.on')?.dataset.v; if (!v) return; const [k, id] = w.dataset.pick.split(':'); if (k === 'prog') (d.program = d.program || {})[id] = v; else if (k === 'how') { d.people = d.people || {}; d.people[id] = { ...d.people[id], how: v }; } else d[k] = v; });
    all('[data-b]', (x) => { const [id, k] = x.dataset.b.split('|'); if (!x.value.trim() || x.closest('[hidden]')) return; if (a === 'bank') (d.bank = d.bank || {})[k] = x.value.trim(); else { d.people = d.people || {}; d.people[id] = { ...d.people[id], [k]: x.value.trim() }; } });
    const sv = [...m.querySelectorAll('[data-svc]')].map((x) => ({ service: x.dataset.svc, n: Math.round(+x.value) || 0 })); if (sv.some((x) => x.n)) d.services = sv;
    if (nums) { const l = [...nums.children].map((x) => ({ phone: x.querySelector('[data-ph]')?.dataset.ph || x.querySelector('[data-tel]')?.value.trim() || '', rel: x.querySelector('[data-rel]').value, name: x.querySelector('[data-who]').value.trim(), main: x.querySelector('[type=radio]').checked, fixed: !!x.querySelector('[data-ph]') })).filter((x) => x.phone);
      /* other fields of the same task can be saved while the numbers wait for an answer */
      const told = l.some((x) => x.rel) || l.some((x) => !x.fixed); if (told) d.numbers = l.map(({ fixed, ...x }) => x); }
    if (d.diagnosis && !d.diagnosis_source && d.diagnosis !== DT_NODX) return toast(L(...ERRORS.SOURCE_REQUIRED), true);
    if (d.diagnosis === DT_NODX && !d.diagnosis_source) d.diagnosis_source = 'لا تقرير بعد · No report yet';
    $('#dtgo').disabled = true;
    try {
      const r = await rpc('data_task_solve', { p_id: t.id, d }); closeModal(); S.cases = null;
      toast(r.status === 'done' ? L('حُفظ واكتملت المهمة.', 'Saved. The task is done.') : r.left?.length ? `${L('حُفظ. بقي', 'Saved. Still needed')}: ${r.left.map((k) => L(...(DT_ITEM[k] || [k, k]))).join(LANG === 'en' ? ', ' : '، ')}` : L('حُفظ. بقي جزء من المهمة.', 'Saved. Part of the task is still open.')); after();
    } catch (e) { if ($('#dtgo')) $('#dtgo').disabled = false; toast(errMsg(e), true); }
  };
}
/* A task can carry a file to complete; the completed copy goes back on the same task (private bucket task-files). */
function dtFiles(t) {
  const a = (p, n, ar, en) => (p ? `<div><a href="#" data-dl="${esc(p)}" data-nm="${esc(n || '')}">${L(ar, en)}</a> <span class="sub" style="display:inline"><bdi>${esc(n || '')}</bdi></span></div>` : '');
  return a(t.file_path, t.file_name, 'تنزيل الملف المطلوب', 'Download the file') + a(t.return_path, t.return_name, 'الملف المرفوع', 'Uploaded file');
}
function dtUpload(t, done) {
  modal(`<h2>${L('رفع الملف المكتمل', 'Upload the completed file')}</h2><p class="muted">${L('أكمل الملف ثم ارفعه هنا. رفع الملف يُنهي المهمة ويسجل وقت التسليم.', 'Complete the file, then upload it here. Uploading finishes the task and records the time.')}</p><div class="field"><label class="lbl">${L('Excel أو Word أو PDF أو صورة، حتى 20 ميغابايت', 'Excel, Word, PDF or image, up to 20 MB')}</label><input type="file" id="dtf" accept=".xlsx,.docx,.pdf,.jpg,.jpeg,.png"></div>
    <div class="row"><button class="btn primary" id="dtfg">${LI('رفع', 'Upload')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
  $('#dtfg').onclick = async (e) => {
    const f = $('#dtf').files[0]; if (!f) return toast(L('اختر الملف', 'Choose the file'), true); if (f.size > 20 * 1024 * 1024) return toast(L('الملف أكبر من 20 ميغابايت', 'The file is over 20 MB'), true);
    const ext = (f.name.split('.').pop() || '').toLowerCase(); const type = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }[ext];
    if (!type) return toast(L('نوع الملف غير مقبول', 'This file type is not accepted'), true);
    e.target.disabled = true; const path = `${t.id}/${Date.now()}.${ext}`;
    try { const up = await sb.storage.from('task-files').upload(path, f, { contentType: type }); if (up.error) throw up.error;
      await rpc('data_task_return', { p_id: t.id, p_path: path, p_name: f.name }); closeModal(); toast(L('رُفع الملف وأُنجزت المهمة.', 'File uploaded and the task is done.')); done();
    } catch (x) { e.target.disabled = false; toast(errMsg(x), true); }
  };
}
