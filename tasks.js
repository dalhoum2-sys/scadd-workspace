/* SCADD Workspace v0.29: student information tasks. Each missing piece of a student's information is a task for the person who owns that kind of
   information (registration: Office Manager; clinical and team: PD or the child's supervisor; fees: Financial Manager), ordered by priority.
   RPC my_data_tasks (own tasks; GM/PD/OP can see all), data_task_close (owner, GM or PD). */
'use strict';

const DT_PRI = { 1: ['عاجل', 'Urgent', 'act'], 2: ['هذا الأسبوع', 'This week', 'soon'], 3: ['لاحقًا', 'Later', 'plain'] };
const DT_OWNER = { AD: ['مديرة المكتب', 'Office Manager'], PD: ['مديرة البرامج', 'Programme Director'], FM: ['المدير المالي', 'Financial Manager'], OP: ['مدير العمليات', 'Operations Manager'], GM: ['المدير العام', 'General Manager'], SUP: ['مشرف الطفل', "Child's supervisor"] };
const DT = { all: false, owner: '', st: 'open' };
async function dataTaskCount() {
  const r = await rpc('my_data_tasks', { p_all: false }).catch(() => []);
  const open = (r || []).filter((t) => t.status === 'open' && t.mine);
  return { urgent: open.filter((t) => t.priority === 1).length, other: open.filter((t) => t.priority !== 1).length };
}
async function viewTasks(v) {
  const canAll = has('GM', 'PD', 'OP');
  await rpc('data_task_sync').catch(() => null); // close tasks whose information has been filled in since
  const list = await rpc('my_data_tasks', { p_all: canAll && DT.all });
  const own = (t) => t.owner_staff_id ? T(staffName(t.owner_staff_id), (S.staff.find((x) => x.id === t.owner_staff_id) || {}).full_name_en || staffName(t.owner_staff_id)) : T(...(DT_OWNER[t.owner_role] || [t.owner_role, t.owner_role]));
  v.innerHTML = `<div class="page-head"><div><h1>${L('معلومات الطلاب الناقصة', 'Missing student information')}</h1><div class="sub">${L('كل مهمة عند صاحب الاختصاص، مرتبة حسب الأولوية. أغلقها بعد إدخال المعلومة في ملف الطالب.', 'Each task sits with the person who owns that information, by priority. Close it once the information is in the student file.')}</div></div></div>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      ${canAll ? `<select id="dta"><option value="0">${L('مهامي', 'My tasks')}</option><option value="1">${L('كل المهام', 'All tasks')}</option></select>` : ''}
      ${canAll && DT.all ? `<select id="dto"><option value="">${L('كل المسؤولين', 'All owners')}</option>${[...new Set(list.map(own))].map((o) => `<option>${esc(o)}</option>`).join('')}</select>` : ''}
      <select id="dts"><option value="open">${L('المفتوحة', 'Open')}</option><option value="closed">${L('المغلقة', 'Closed')}</option><option value="">${L('الكل', 'All')}</option></select></div></div><div id="dtb"></div>`;
  if ($('#dta')) { $('#dta').value = DT.all ? '1' : '0'; $('#dta').onchange = (e) => { DT.all = e.target.value === '1'; DT.owner = ''; viewTasks(v); }; }
  $('#dts').value = DT.st;
  const draw = () => {
    const rows = list.filter((t) => (!DT.st || (DT.st === 'open' ? t.status === 'open' : t.status !== 'open')) && (!DT.owner || own(t) === DT.owner));
    const groups = [1, 2, 3].map((p) => [p, rows.filter((t) => t.priority === p)]).filter(([, r]) => r.length);
    $('#dtb').innerHTML = groups.length ? groups.map(([p, r]) => `<h3><span class="dot ${DT_PRI[p][2]}"></span> ${L(DT_PRI[p][0], DT_PRI[p][1])} · ${r.length}</h3>
      <div class="tbl" style="margin-bottom:14px"><table><tr><th>${L('الطالب', 'Student')}</th><th>${L('المطلوب', 'What is needed')}</th><th>${L('لماذا', 'Why')}</th><th>${L('المسؤول', 'Owner')}</th><th></th></tr>
      ${r.map((t) => `<tr><td>${t.client_id ? `<a href="${has('GM', 'PD', 'AD', 'FM') ? '#/adm/s/' : '#/cases/'}${t.client_id}">${esc(T(t.name_ar || '', t.name_en || t.name_ar || '') || t.client_no || '')}</a><div class="sub ltr">${esc(t.client_no || '')}</div>` : '—'}</td>
        <td><b>${esc(T(t.topic, t.topic_en || t.topic))}</b>${t.detail ? `<div class="sub">${esc(t.detail)}</div>` : ''}${t.answer ? `<div class="sub">${L('الرد: ', 'Answer: ')}${esc(t.answer)}</div>` : ''}</td><td class="sub" style="max-width:260px">${esc(T(t.why || '', t.why_en || t.why || ''))}</td><td>${esc(own(t))}${t.due_on ? `<div class="sub">${fmtDate(t.due_on)}</div>` : ''}</td>
        <td style="white-space:nowrap">${t.status === 'open' && (t.mine || has('GM', 'PD')) ? `<button class="btn small ok" data-done="${t.id}">${LI('تم', 'Done')}</button> <button class="btn small" data-na="${t.id}">${LI('لا ينطبق', 'Not applicable')}</button>` : t.status !== 'open' ? `<span class="badge ${t.status === 'done' ? 'b-approved' : ''}">${t.status === 'done' ? LI('تم', 'Done') : LI('لا ينطبق', 'Not applicable')}</span>` : ''}</td></tr>`).join('')}</table></div>`).join('')
      : `<div class="empty">${L('لا مهام هنا.', 'No tasks here.')}</div>`;
    $('#dtb').querySelectorAll('[data-done],[data-na]').forEach((b) => b.onclick = () => {
      const st = b.dataset.done ? 'done' : 'not_applicable'; const id = b.dataset.done || b.dataset.na;
      modal(`<h2>${st === 'done' ? L('إغلاق المهمة', 'Close the task') : L('لا ينطبق', 'Not applicable')}</h2><div class="field"><label class="lbl">${L('ملاحظة (اختيارية)', 'Note (optional)')}</label><input type="text" id="dtn"></div>
        <div class="row"><button class="btn primary" id="dtg">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
      $('#dtg').onclick = async () => { try { await rpc('data_task_close', { p_id: id, p_status: st, p_answer: $('#dtn').value }); closeModal(); toast(L('تم الحفظ', 'Saved')); viewTasks(v); } catch (e) { toast(errMsg(e), true); } };
    });
  };
  $('#dts').onchange = (e) => { DT.st = e.target.value; draw(); };
  if ($('#dto')) $('#dto').onchange = (e) => { DT.owner = e.target.value; draw(); };
  draw();
}
