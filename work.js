/* SCADD Workspace v0.31: assigned tasks (T8) and project plans (T9).
   GM, PD and the Operations Manager assign a task to anyone, with a due date and, if it belongs to one, a project.
   A supervisor assigns tasks to the people under them. The person sees the task on their home and here, marks it started
   or done, and can add a note. The one who assigned it (or GM/PD/OP) edits or cancels it.
   RPCs work_task_save, work_task_status, work_project_save; reading is limited by the database (own, assigned by me,
   people I supervise, or GM/PD/OP for all). */
'use strict';

const WT_ST = { open: ['مفتوحة', 'Open'], in_progress: ['قيد العمل', 'In progress'], done: ['تمّت', 'Done'], cancelled: ['أُلغيت', 'Cancelled'] };
const WP_ST = { active: ['جارٍ', 'Active'], paused: ['متوقف', 'Paused'], done: ['منتهٍ', 'Done'], cancelled: ['ملغى', 'Cancelled'] };
const WK = { show: 'mine', st: 'open', proj: '' };
const wkBoss = () => has('GM', 'PD', 'OP');
const wkCanAssign = () => wkBoss() || !!S.ctx?.is_supervisor;
const wkName = (id) => { const s = (S.staff || []).find((x) => x.id === id); return s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—'; };
const wkLate = (t) => t.due_on && ['open', 'in_progress'].includes(t.status) && t.due_on < today();

/* Home counts: my open assigned tasks, and how many are late. */
async function workTaskMine() {
  const me = S.ctx?.staff?.id; if (!me) return { open: 0, late: 0 };
  const { data } = await sb.from('work_task').select('id,status,due_on').eq('assignee_id', me).in('status', ['open', 'in_progress']);
  const l = data || []; const late = l.filter(wkLate).length;
  return { late, open: l.length - late };
}

async function viewWork(v, arg) {
  const me = S.ctx.staff.id;
  if (arg === 'projects') return viewProjects(v);
  if (arg && arg.startsWith('p:')) { WK.proj = arg.slice(2); WK.show = wkBoss() ? 'all' : WK.show; }
  const [{ data: tasks, error }, { data: projs }] = await Promise.all([
    sb.from('work_task').select('*').order('due_on', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false }),
    sb.from('work_project').select('*').order('created_at', { ascending: false })]);
  if (error) throw error;
  const pm = Object.fromEntries((projs || []).map((p) => [p.id, p]));
  const pName = (id) => (pm[id] ? T(pm[id].title_ar, pm[id].title_en || pm[id].title_ar) : '');
  v.innerHTML = `<div class="page-head"><div><h1>${L('المهام', 'Tasks')}</h1><div class="sub">${L('ما كُلّفت به وما كلّفت به غيرك، مع موعد كل مهمة.', 'What you have been given and what you have given others, each with its due date.')}</div></div>
      <div class="row">${wkBoss() || (projs || []).length ? `<a class="btn" href="#/work/projects">${LI('المشاريع', 'Projects')}</a>` : ''}${wkCanAssign() ? `<button class="btn primary" id="wkNew">${LI('مهمة جديدة', 'New task')}</button>` : ''}</div></div>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      <select id="wkS"><option value="mine">${L('مهامي', 'My tasks')}</option><option value="given">${L('ما كلّفت به غيري', 'Tasks I gave')}</option>${wkBoss() || S.ctx.is_supervisor ? `<option value="all">${L('كل ما أراه', 'Everything I can see')}</option>` : ''}</select>
      <select id="wkT"><option value="open">${L('المفتوحة', 'Open')}</option><option value="done">${L('المنتهية', 'Finished')}</option><option value="">${L('الكل', 'All')}</option></select>
      ${(projs || []).length ? `<select id="wkP"><option value="">${L('كل المشاريع', 'All projects')}</option>${projs.map((p) => `<option value="${p.id}">${esc(pName(p.id))}</option>`).join('')}</select>` : ''}</div></div><div id="wkB"></div>`;
  $('#wkS').value = WK.show; $('#wkT').value = WK.st; if ($('#wkP')) $('#wkP').value = WK.proj;
  const draw = () => {
    const rows = (tasks || []).filter((t) => (WK.show === 'mine' ? t.assignee_id === me : WK.show === 'given' ? t.assigned_by === me : true)
      && (!WK.st || (WK.st === 'open' ? ['open', 'in_progress'].includes(t.status) : ['done', 'cancelled'].includes(t.status)))
      && (!WK.proj || t.project_id === WK.proj));
    const wk = new Date(); wk.setDate(wk.getDate() + 7); const w = wk.toISOString().slice(0, 10);
    const groups = WK.st === 'open'
      ? [[L('تجاوزت موعدها', 'Past due'), 'act', rows.filter(wkLate)], [L('خلال أسبوع', 'Within a week'), 'soon', rows.filter((t) => !wkLate(t) && t.due_on && t.due_on <= w)],
        [L('لاحقًا', 'Later'), 'plain', rows.filter((t) => t.due_on && t.due_on > w)], [L('بلا موعد', 'No due date'), 'plain', rows.filter((t) => !t.due_on)]]
      : [['', 'plain', rows]];
    const shown = groups.filter(([, , r]) => r.length);
    $('#wkB').innerHTML = shown.length ? shown.map(([h, c, r]) => `${h ? `<h3><span class="dot ${c}"></span> ${h} · ${r.length}</h3>` : ''}
      <div class="tbl" style="margin-bottom:14px"><table><tr><th>${L('المهمة', 'Task')}</th><th>${L('المكلّف', 'Assigned to')}</th><th>${L('الموعد', 'Due')}</th><th>${L('الحالة', 'Status')}</th><th></th></tr>
      ${r.map((t) => { const mine = t.assignee_id === me; const owner = t.assigned_by === me || wkBoss(); const open = ['open', 'in_progress'].includes(t.status);
        return `<tr><td><b>${esc(t.title)}</b> <span class="sub ltr">${esc(t.ref)}</span>${t.project_id ? `<div class="sub">${esc(pName(t.project_id))}</div>` : ''}${t.detail ? `<div class="sub">${esc(t.detail)}</div>` : ''}${t.note ? `<div class="sub">${L('ملاحظة: ', 'Note: ')}${esc(t.note)}</div>` : ''}</td>
        <td>${esc(wkName(t.assignee_id))}<div class="sub">${L('من', 'From')} ${esc(wkName(t.assigned_by))}</div></td>
        <td class="ltr">${t.due_on ? (wkLate(t) ? `<b class="bad">${fmtDate(t.due_on)}</b>` : fmtDate(t.due_on)) : '—'}</td><td>${L(...WT_ST[t.status])}</td>
        <td style="white-space:nowrap">${open && mine && t.status === 'open' ? `<button class="btn small" data-wst="in_progress" data-id="${t.id}">${LI('بدأت', 'Started')}</button> ` : ''}${open && (mine || owner) ? `<button class="btn small ok" data-wst="done" data-id="${t.id}">${LI('تمّت', 'Done')}</button> ` : ''}${owner && open ? `<button class="btn small" data-wed="${t.id}">${LI('تعديل', 'Edit')}</button> <button class="btn small" data-wst="cancelled" data-id="${t.id}">${LI('إلغاء', 'Cancel')}</button>` : ''}${!open && (mine || owner) ? `<button class="btn small" data-wst="open" data-id="${t.id}">${LI('إعادة فتح', 'Reopen')}</button>` : ''}</td></tr>`; }).join('')}</table></div>`).join('')
      : `<div class="empty">${L('لا مهام هنا.', 'No tasks here.')}</div>`;
    $('#wkB').querySelectorAll('[data-wst]').forEach((b) => b.onclick = () => wkStatus(b.dataset.id, b.dataset.wst, () => viewWork(v)));
    $('#wkB').querySelectorAll('[data-wed]').forEach((b) => b.onclick = () => wkEdit((tasks || []).find((t) => t.id === b.dataset.wed), projs || [], () => viewWork(v)));
  };
  $('#wkS').onchange = (e) => { WK.show = e.target.value; draw(); };
  $('#wkT').onchange = (e) => { WK.st = e.target.value; draw(); };
  if ($('#wkP')) $('#wkP').onchange = (e) => { WK.proj = e.target.value; draw(); };
  if ($('#wkNew')) $('#wkNew').onclick = () => wkEdit({ project_id: WK.proj || null }, projs || [], () => viewWork(v));
  draw();
}

function wkStatus(id, st, done) {
  const ask = st === 'done' || st === 'cancelled';
  const go = async (note) => { try { await rpc('work_task_status', { p_id: id, p_status: st, p_note: note || null }); closeModal(); toast(L('حُفظ', 'Saved')); done(); } catch (e) { toast(errMsg(e), true); } };
  if (!ask) return go();
  modal(`<h2>${st === 'done' ? L('إنهاء المهمة', 'Finish the task') : L('إلغاء المهمة', 'Cancel the task')}</h2>
    <div class="field"><label class="lbl">${st === 'done' ? L('ما الذي أُنجز؟ (اختياري)', 'What was done? (optional)') : L('السبب (اختياري)', 'Reason (optional)')}</label><textarea id="wkN" rows="3"></textarea></div>
    <div class="row"><button class="btn primary" id="wkGo">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('رجوع', 'Back')}</button></div>`);
  $('#wkGo').onclick = () => go($('#wkN').value);
}

function wkEdit(t, projs, done) {
  const me = S.ctx.staff.id;
  const people = (S.staff || []).filter((s) => s.status !== 'left' && (wkBoss() || s.supervisor_id === me || s.id === t.assignee_id))
    .sort((a, b) => T(a.full_name_ar, a.full_name_en || a.full_name_ar).localeCompare(T(b.full_name_ar, b.full_name_en || b.full_name_ar)));
  const live = projs.filter((p) => p.status === 'active' || p.id === t.project_id);
  modal(`<h2>${t.id ? L('تعديل المهمة', 'Edit task') : L('مهمة جديدة', 'New task')}</h2>
    <div class="field"><label class="lbl">${L('المهمة', 'Task')} *</label><input type="text" id="wtT" value="${esc(t.title || '')}"></div>
    <div class="field"><label class="lbl">${L('التفاصيل', 'Details')}</label><textarea id="wtD" rows="3">${esc(t.detail || '')}</textarea></div>
    <div class="grid g2"><div class="field"><label class="lbl">${L('إلى', 'To')} *</label><select id="wtA"><option value="">—</option>${people.map((s) => `<option value="${s.id}" ${s.id === t.assignee_id ? 'selected' : ''}>${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl">${L('الموعد', 'Due date')}</label><input type="date" id="wtU" value="${esc(t.due_on || '')}"></div>
      <div class="field"><label class="lbl">${L('الأولوية', 'Priority')}</label><select id="wtR"><option value="1">${L('عاجل', 'Urgent')}</option><option value="2">${L('عادي', 'Normal')}</option><option value="3">${L('عند الإمكان', 'When possible')}</option></select></div>
      ${live.length ? `<div class="field"><label class="lbl">${L('المشروع', 'Project')}</label><select id="wtP"><option value="">—</option>${live.map((p) => `<option value="${p.id}" ${p.id === t.project_id ? 'selected' : ''}>${esc(T(p.title_ar, p.title_en || p.title_ar))}</option>`).join('')}</select></div>` : ''}</div>
    <div class="row"><button class="btn primary" id="wtGo">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
  $('#wtR').value = String(t.priority || 2);
  $('#wtGo').onclick = async () => {
    const p = { id: t.id || '', title: $('#wtT').value, detail: $('#wtD').value, assignee_id: $('#wtA').value, due_on: $('#wtU').value, priority: $('#wtR').value, project_id: $('#wtP') ? $('#wtP').value : (t.project_id || '') };
    if (!p.title.trim() || !p.assignee_id) { toast(L('اكتب المهمة واختر الشخص', 'Write the task and choose the person'), true); return; }
    try { await rpc('work_task_save', { p }); closeModal(); toast(L('حُفظت المهمة', 'Task saved')); done(); } catch (e) { toast(errMsg(e), true); }
  };
}

/* T9 project plan: each project with its owner, dates and progress (tasks done of all, and late ones). */
async function viewProjects(v) {
  const [{ data: projs, error }, { data: tasks }] = await Promise.all([sb.from('work_project').select('*').order('created_at', { ascending: false }), sb.from('work_task').select('id,project_id,status,due_on')]);
  if (error) throw error;
  const st = (id) => { const l = (tasks || []).filter((t) => t.project_id === id && t.status !== 'cancelled'); return { n: l.length, done: l.filter((t) => t.status === 'done').length, late: l.filter(wkLate).length }; };
  v.innerHTML = `<div class="page-head"><div><h1>${L('المشاريع', 'Projects')}</h1><div class="sub">${L('كل مشروع بمسؤوله ومواعيده وتقدّم مهامه.', 'Each project with its owner, dates and task progress.')}</div></div>
      <div class="row"><a class="btn" href="#/work">${LI('المهام', 'Tasks')}</a>${wkBoss() ? `<button class="btn primary" id="wpNew">${LI('مشروع جديد', 'New project')}</button>` : ''}</div></div>
    ${(projs || []).length ? `<div class="grid g2">${projs.map((p) => { const s = st(p.id); const pc = s.n ? Math.round((s.done / s.n) * 100) : 0; const over = p.end_on && p.status === 'active' && p.end_on < today();
      return `<div class="card"><div class="row"><h2 style="margin:0">${esc(T(p.title_ar, p.title_en || p.title_ar))}</h2><span class="spacer"></span><span class="badge">${L(...WP_ST[p.status])}</span></div>
        ${p.goal ? `<p class="muted" style="margin:6px 0">${esc(p.goal)}</p>` : ''}
        <div class="kvr"><span>${L('المسؤول', 'Owner')}</span><b>${p.owner_id ? esc(wkName(p.owner_id)) : '—'}</b></div>
        <div class="kvr"><span>${L('المدة', 'Dates')}</span><b class="ltr">${fmtDate(p.start_on)} → ${over ? `<span class="bad">${fmtDate(p.end_on)}</span>` : fmtDate(p.end_on)}</b></div>
        <div class="kvr"><span>${L('التقدّم', 'Progress')}</span><b>${s.n ? L(`${s.done} من ${s.n} مهمة (${pc}%)`, `${s.done} of ${s.n} tasks (${pc}%)`) : L('لا مهام بعد', 'No tasks yet')}${s.late ? ` · <span class="bad">${L(`${s.late} متأخرة`, `${s.late} late`)}</span>` : ''}</b></div>
        <div style="height:6px;background:var(--line);border-radius:3px;margin:8px 0"><div style="height:6px;width:${pc}%;background:var(--ok,#34c759);border-radius:3px"></div></div>
        <div class="row"><a class="btn small" href="#/work/p:${p.id}">${LI('المهام', 'Tasks')}</a>${wkBoss() ? `<button class="btn small" data-wpe="${p.id}">${LI('تعديل', 'Edit')}</button>` : ''}</div></div>`; }).join('')}</div>`
      : `<div class="empty">${L('لا مشاريع بعد.', 'No projects yet.')}</div>`}`;
  const edit = (p) => {
    const ppl = (S.staff || []).filter((s) => s.status !== 'left');
    modal(`<h2>${p.id ? L('تعديل المشروع', 'Edit project') : L('مشروع جديد', 'New project')}</h2>
      <div class="field"><label class="lbl">${L('الاسم بالعربية', 'Name in Arabic')} *</label><input type="text" id="wpA" value="${esc(p.title_ar || '')}"></div>
      <div class="field"><label class="lbl">${L('الاسم بالإنجليزية', 'Name in English')}</label><input type="text" id="wpE" value="${esc(p.title_en || '')}"></div>
      <div class="field"><label class="lbl">${L('الهدف', 'Goal')}</label><textarea id="wpG" rows="2">${esc(p.goal || '')}</textarea></div>
      <div class="grid g2"><div class="field"><label class="lbl">${L('المسؤول', 'Owner')}</label><select id="wpO"><option value="">—</option>${ppl.map((s) => `<option value="${s.id}" ${s.id === p.owner_id ? 'selected' : ''}>${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))}</option>`).join('')}</select></div>
        <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select id="wpS">${Object.entries(WP_ST).map(([k, x]) => `<option value="${k}" ${k === (p.status || 'active') ? 'selected' : ''}>${L(...x)}</option>`).join('')}</select></div>
        <div class="field"><label class="lbl">${L('البداية', 'Start')}</label><input type="date" id="wpF" value="${esc(p.start_on || '')}"></div>
        <div class="field"><label class="lbl">${L('النهاية', 'End')}</label><input type="date" id="wpT" value="${esc(p.end_on || '')}"></div></div>
      <div class="row"><button class="btn primary" id="wpGo">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#wpGo').onclick = async () => {
      const x = { id: p.id || '', title_ar: $('#wpA').value, title_en: $('#wpE').value, goal: $('#wpG').value, owner_id: $('#wpO').value, status: $('#wpS').value, start_on: $('#wpF').value, end_on: $('#wpT').value };
      if (!x.title_ar.trim()) { toast(L('اكتب اسم المشروع', 'Write the project name'), true); return; }
      try { await rpc('work_project_save', { p: x }); closeModal(); toast(L('حُفظ', 'Saved')); viewProjects(v); } catch (e) { toast(errMsg(e), true); }
    };
  };
  if ($('#wpNew')) $('#wpNew').onclick = () => edit({});
  v.querySelectorAll('[data-wpe]').forEach((b) => b.onclick = () => edit(projs.find((p) => p.id === b.dataset.wpe)));
}
