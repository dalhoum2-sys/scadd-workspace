/* SCADD Workspace v0.29, v0.54: tasks on student files. Each missing piece of a student's information is a task for the person who owns that kind of
   information (registration: Office Manager; clinical and team: PD or the child's supervisor; fees: Financial Manager), ordered by priority.
   RPC my_data_tasks (own tasks; GM/PD/OP can see all), data_task_close (owner, GM or PD). */
'use strict';

const DT_PRI = { 0: ['طارئ', 'Emergency', 'act'], 1: ['عاجل', 'Urgent', 'act'], 2: ['هذا الأسبوع', 'This week', 'soon'], 3: ['لاحقًا', 'Later', 'plain'] };
const DT_OWNER = { AD: ['مديرة المكتب', 'Office Manager'], PD: ['مديرة البرامج', 'Programme Director'], FM: ['المدير المالي', 'Financial Manager'], OP: ['مدير العمليات', 'Operations Manager'], GM: ['المدير العام', 'General Manager'], SUP: ['مشرف الطفل', "Child's supervisor"] };
const DT_KIND = { info: ['معلومات الملف', 'File information'], clinical_note: ['ملاحظات عيادية', 'Clinical notes'], goal_file: ['ملفات الأهداف', 'Goal files'] };
const DT = { all: false, owner: '', st: 'open', kind: '' };
async function viewTasks(v) {
  const canAll = has('GM', 'PD', 'OP');
  await rpc('data_task_sync').catch(() => null); // close tasks whose information has been filled in since
  const list = await rpc('my_data_tasks', { p_all: canAll && DT.all });
  const own = (t) => t.owner_staff_id ? T(staffName(t.owner_staff_id), (S.staff.find((x) => x.id === t.owner_staff_id) || {}).full_name_en || staffName(t.owner_staff_id)) : T(...(DT_OWNER[t.owner_role] || [t.owner_role, t.owner_role]));
  v.innerHTML = `<div class="page-head"><div><h1>${L('مهام الطلاب', 'Student tasks')}</h1><div class="sub">${L('كل مهمة عند المسؤول عنها، من الطارئ إلى الأقل أهمية، ولها موعد. أغلقها بعد إنجازها. المهمة التي تبقى مفتوحة بعد موعدها تُسجَّل متأخرة، ويمكنك كتابة السبب عند إغلاقها.', 'Each task sits with the person responsible, from emergency to least important, with a due date. Close it once it is done. A task still open after its date is recorded as late, and you can write the reason when you close it.')}</div></div></div>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      ${canAll ? `<select id="dta"><option value="0">${L('مهامي', 'My tasks')}</option><option value="1">${L('كل المهام', 'All tasks')}</option></select>` : ''}
      ${canAll && DT.all ? `<select id="dto"><option value="">${L('كل المسؤولين', 'All owners')}</option>${[...new Set(list.map(own))].map((o) => `<option>${esc(o)}</option>`).join('')}</select>` : ''}
      ${new Set(list.map((t) => t.kind || 'info')).size > 1 ? `<select id="dtk"><option value="">${L('كل الأنواع', 'All kinds')}</option>${Object.entries(DT_KIND).map(([k, t]) => `<option value="${k}" ${DT.kind === k ? 'selected' : ''}>${L(...t)}</option>`).join('')}</select>` : ''}
      <select id="dts"><option value="open">${L('المفتوحة', 'Open')}</option><option value="closed">${L('المغلقة', 'Closed')}</option><option value="">${L('الكل', 'All')}</option></select></div></div><div id="dtb"></div>`;
  if ($('#dta')) { $('#dta').value = DT.all ? '1' : '0'; $('#dta').onchange = (e) => { DT.all = e.target.value === '1'; DT.owner = ''; viewTasks(v); }; }
  $('#dts').value = DT.st;
  const draw = () => {
    const rows = list.filter((t) => (!DT.st || (DT.st === 'open' ? t.status === 'open' : t.status !== 'open')) && (!DT.owner || own(t) === DT.owner) && (!DT.kind || (t.kind || 'info') === DT.kind));
    const groups = [0, 1, 2, 3].map((p) => [p, rows.filter((t) => t.priority === p)]).filter(([, r]) => r.length);
    $('#dtb').innerHTML = groups.length ? groups.map(([p, r]) => `<h3><span class="dot ${DT_PRI[p][2]}"></span> ${L(DT_PRI[p][0], DT_PRI[p][1])} · ${r.length}</h3>
      <div class="tbl" style="margin-bottom:14px"><table><tr><th>${L('الطالب', 'Student')}</th><th>${L('المطلوب', 'What is needed')}</th><th>${L('لماذا', 'Why')}</th><th>${L('المسؤول والموعد', 'Owner and due date')}</th><th></th></tr>
      ${r.map((t) => `<tr><td>${t.client_id ? `<a href="${has('GM', 'PD', 'AD', 'FM') ? '#/adm/s/' : '#/cases/'}${t.client_id}">${esc(T(t.name_ar || '', t.name_en || t.name_ar || '') || t.client_no || '')}</a><div class="sub ltr">${esc(t.client_no || '')}</div>` : '—'}</td>
        <td><b>${esc(T(t.topic, t.topic_en || t.topic))}</b>${t.detail ? `<div class="sub">${esc(t.detail)}</div>` : ''}${dtFiles(t)}${t.answer && t.answer !== 'AUTO' ? `<div class="sub">${L('الرد: ', 'Answer: ')}${esc(t.answer)}</div>` : ''}</td><td class="sub" style="max-width:260px">${esc(T(t.why || '', t.why_en || t.why || ''))}</td><td>${esc(own(t))}${t.due_on ? `<div class="sub">${t.past ? `<b class="bad">${fmtDate(t.due_on)}</b>` : fmtDate(t.due_on)}</div>` : ''}${t.late ? `<div class="sub"><b class="bad">${L('مسجّلة متأخرة', 'Recorded late')}: ${alertDays(t.late)}</b></div>` : ''}</td>
        <td style="white-space:nowrap">${t.needs_file && t.status !== 'not_applicable' && (t.mine || has('GM', 'PD')) ? `<button class="btn small ${t.return_path ? '' : 'primary'}" data-up="${t.id}">${t.return_path ? LI('استبدال الملف', 'Replace the file') : LI('رفع الملف المكتمل', 'Upload the completed file')}</button> ` : ''}${t.status === 'open' && (t.mine || has('GM', 'PD')) ? `${t.needs_file && !t.return_path ? '' : `<button class="btn small ok" data-done="${t.id}">${LI('تم', 'Done')}</button> `}<button class="btn small" data-na="${t.id}">${LI('لا ينطبق', 'Not applicable')}</button>` : t.status !== 'open' ? `<span class="badge ${t.status === 'done' ? 'b-approved' : ''}">${t.status === 'done' ? LI('تم', 'Done') : LI('لا ينطبق', 'Not applicable')}</span>` : ''}</td></tr>`).join('')}</table></div>`).join('')
      : `<div class="empty">${L('لا مهام هنا.', 'No tasks here.')}</div>`;
    $('#dtb').querySelectorAll('[data-dl]').forEach((a) => a.onclick = async (e) => { e.preventDefault(); const { data, error } = await sb.storage.from('task-files').createSignedUrl(a.dataset.dl, 300, { download: a.dataset.nm || true }); if (error) return toast(errMsg(error), true); location.href = data.signedUrl; });
    $('#dtb').querySelectorAll('[data-up]').forEach((b) => b.onclick = () => dtUpload(list.find((t) => t.id === b.dataset.up), () => viewTasks(v)));
    $('#dtb').querySelectorAll('[data-done],[data-na]').forEach((b) => b.onclick = () => {
      const st = b.dataset.done ? 'done' : 'not_applicable'; const id = b.dataset.done || b.dataset.na; const t = list.find((x) => x.id === id);
      if (st === 'done' && t.needs_file && !t.return_path) return toast(L('ارفع الملف أولًا', 'Upload the file first'), true);
      modal(`<h2>${st === 'done' ? L('إغلاق المهمة', 'Close the task') : L('لا ينطبق', 'Not applicable')}</h2><div class="field"><label class="lbl">${st === 'not_applicable' ? L('لماذا لا ينطبق؟', 'Why does it not apply?') + ' *' : t.late || t.past ? L('سبب التأخير، إن وجد', 'Reason for the delay, if any') : L('ملاحظة (اختيارية)', 'Note (optional)')}</label><input type="text" id="dtn"></div>
        <div class="row"><button class="btn primary" id="dtg">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
      $('#dtg').onclick = async () => { if (st === 'not_applicable' && !$('#dtn').value.trim()) return toast(L('اكتب السبب', 'Write the reason'), true); try { await rpc('data_task_close', { p_id: id, p_status: st, p_answer: $('#dtn').value }); closeModal(); toast(L('تم الحفظ', 'Saved')); viewTasks(v); } catch (e) { toast(errMsg(e), true); } };
    });
  };
  $('#dts').onchange = (e) => { DT.st = e.target.value; draw(); };
  if ($('#dtk')) $('#dtk').onchange = (e) => { DT.kind = e.target.value; draw(); };
  if ($('#dto')) $('#dto').onchange = (e) => { DT.owner = e.target.value; draw(); };
  draw();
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
