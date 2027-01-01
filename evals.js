/* SCADD Workspace — evaluation results (v0.26), moved from the old system.scadd.jo supervision module.
   Lists the operational evaluations (OP-EVT therapists, OP-EVS supervisors, OP-INS room/session inspections) that
   the person may see, with a score per evaluation: items marked ✓ out of ✓ + ✗ (N/A not counted), all checklist
   fields together. A summary per person shows how many, the average and the latest. Visibility is the database's
   (can_view), so each role sees only what it already could. */
const EVAL_FORMS = ['OP-EVT', 'OP-EVS', 'OP-INS'];
const EV = { form: '', who: '', from: '' };

function evalScore(def, data) {
  let ok = 0, no = 0;
  (def?.fields || []).filter((f) => f.type === 'checklist').forEach((f) => Object.values((data || {})[f.key] || {}).forEach((x) => { if (x === 'ok') ok++; else if (x === 'no') no++; }));
  return ok + no ? Math.round((100 * ok) / (ok + no)) : null;
}

async function viewEvals(v) {
  const { data, error } = await sb.from('submissions').select('id,ref_no,form_code,submitted_by,subject_staff,data,status,record_date,created_at')
    .in('form_code', EVAL_FORMS).order('record_date', { ascending: false }).limit(1000);
  if (error) throw error;
  const rows = (data || []).filter((s) => s.status !== 'cancelled').map((s) => {
    const who = s.subject_staff || s.data?.staff || null;
    return { ...s, who, score: evalScore(S.forms[s.form_code], s.data) };
  });
  const people = [...new Set(rows.map((r) => r.who).filter(Boolean))].map((id) => (S.staff || []).find((x) => x.id === id)).filter(Boolean);
  const nm = (id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : '—'; };
  const ttl = (code) => { const d = S.forms[code]; return d ? esc(T(d.title_ar, d.title_en)) : esc(code); };
  const canNew = EVAL_FORMS.filter((c) => S.forms[c] && (S.forms[c].submit_roles || []).some((r) => r === 'ALL' || has(r)));
  v.innerHTML = `<div class="page-head"><div><h1>${L('نتائج التقييمات', 'Evaluation results')}</h1>
      <div class="sub">${L('النسبة = البنود المتحققة من مجموع المتحقق وغير المتحقق، دون «لا ينطبق». للمتابعة والتطوير، وليست قرارًا تأديبيًا.', 'Score = items met out of met plus not met, N/A excluded. For follow-up and development, not a disciplinary decision.')}</div></div>
      <div class="row">${canNew.map((c) => `<a class="btn" href="#/forms/${c}">${LI('تقييم جديد', 'New evaluation')}: ${ttl(c)}</a>`).join('')}<a class="btn" href="#/forms/EV-RO">${LI('طلب إعادة فتح', 'Reopen request')}</a></div></div>
    <div class="row" style="margin:6px 0 12px;gap:8px">
      <select id="evF"><option value="">${L('كل النماذج', 'All forms')}</option>${EVAL_FORMS.map((c) => `<option value="${c}" ${EV.form === c ? 'selected' : ''}>${ttl(c)}</option>`).join('')}</select>
      <select id="evW"><option value="">${L('كل الأشخاص', 'Everyone')}</option>${people.map((p) => `<option value="${p.id}" ${EV.who === p.id ? 'selected' : ''}>${esc(T(p.full_name_ar, p.full_name_en || p.full_name_ar))}</option>`).join('')}</select>
      <label class="muted">${L('من', 'From')} <input type="date" id="evD" value="${EV.from}"></label></div>
    <div id="evB"></div><div id="evO"></div>`;
  const draw = () => {
    const list = rows.filter((r) => (!EV.form || r.form_code === EV.form) && (!EV.who || r.who === EV.who) && (!EV.from || String(r.record_date) >= EV.from));
    if (!list.length) { $('#evB').innerHTML = `<div class="card allclear">${L('لا تقييمات هنا بعد.', 'No evaluations here yet.')}</div>`; return; }
    const by = {}; list.filter((r) => r.who).forEach((r) => { const k = r.who + '|' + r.form_code; (by[k] = by[k] || { who: r.who, form: r.form_code, n: 0, sum: 0, sc: 0, last: r }).n++; if (r.score != null) { by[k].sum += r.score; by[k].sc++; } });
    const pct = (x) => x == null ? '—' : `<b style="color:${x < 80 ? 'var(--bad)' : 'inherit'}">${x}%</b>`;
    $('#evB').innerHTML = `${Object.keys(by).length ? `<h3 class="section">${L('حسب الشخص', 'By person')}</h3><div class="card"><div class="tbl"><table><tr><th>${L('الشخص', 'Person')}</th><th>${L('النموذج', 'Form')}</th><th>${L('العدد', 'Count')}</th><th>${L('المتوسط', 'Average')}</th><th>${L('آخر تقييم', 'Latest')}</th></tr>
      ${Object.values(by).sort((a, b) => (a.sc ? a.sum / a.sc : 101) - (b.sc ? b.sum / b.sc : 101)).map((g) => `<tr data-w="${g.who}" style="cursor:pointer"><td><b>${nm(g.who)}</b></td><td>${ttl(g.form)}</td><td>${g.n}</td><td>${pct(g.sc ? Math.round(g.sum / g.sc) : null)}</td><td>${fmtDate(g.last.record_date)} · ${pct(g.last.score)}</td></tr>`).join('')}</table></div></div>` : ''}
      <h3 class="section">${L('كل التقييمات', 'All evaluations')}</h3><div class="card"><div class="tbl"><table><tr><th>${L('التاريخ', 'Date')}</th><th>${L('النموذج', 'Form')}</th><th>${L('الشخص', 'Person')}</th><th>${L('النسبة', 'Score')}</th><th>${L('الحالة', 'Status')}</th><th>${L('المقيّم', 'Evaluator')}</th><th>${L('الرقم', 'No.')}</th></tr>
      ${list.map((r) => `<tr data-id="${r.id}" style="cursor:pointer"><td>${fmtDate(r.record_date)}</td><td>${ttl(r.form_code)}</td><td>${r.who ? nm(r.who) : '—'}</td><td>${pct(r.score)}</td><td>${badge(r.status)}</td><td>${nm(r.submitted_by)}</td><td class="ltr">${esc(r.ref_no)}</td></tr>`).join('')}</table></div></div>
      <p class="muted">${L('الأحمر: أقل من 80%. لم يُعتمد حد رسمي بعد؛ يُحدد بعد خط أساس 30 يومًا.', 'Red: under 80%. No official threshold is approved yet; it is set after a 30-day baseline.')}</p>`;
    $('#evB').querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => (location.hash = '#/sub/' + tr.dataset.id));
    $('#evB').querySelectorAll('tr[data-w]').forEach((tr) => tr.onclick = () => { EV.who = tr.dataset.w; $('#evW').value = EV.who; draw(); });
  };
  $('#evF').onchange = (e) => { EV.form = e.target.value; draw(); };
  $('#evW').onchange = (e) => { EV.who = e.target.value; draw(); };
  $('#evD').onchange = (e) => { EV.from = e.target.value; draw(); };
  draw(); await obsTable($('#evO'));
}

/* Reopen request from an evaluation's own page: goes to the Program Director (form EV-RO). */
function evalReopen(s) {
  modal(`<h2>${L('طلب إعادة فتح التقييم', 'Ask to reopen this evaluation')}</h2><p class="muted ltr">${esc(s.ref_no)}</p>
    <form id="rof" class="form"><div class="field"><label class="lbl">${L('سبب إعادة الفتح', 'Why it should be reopened')} *</label><textarea name="reason" required></textarea></div>
    <p class="muted">${L('عند موافقة مديرة البرامج يعود التقييم إلى من كتبه ليعدّله ويعيد إرساله.', 'Once the Program Director approves, the evaluation goes back to its author to correct and resend.')}</p>
    <div class="row"><button class="btn primary">${LI('إرسال الطلب', 'Send request')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#rof').onsubmit = async (ev) => {
    ev.preventDefault();
    try { const r = await rpc('submit_form', { p_form: 'EV-RO', p_data: { target_ref: s.ref_no, reason: new FormData(ev.target).get('reason') } }); closeModal(); toast(`${L('أُرسل الطلب', 'Request sent')} · ${r.ref_no}`); }
    catch (e) { toast(String(e.message || e).includes('ALREADY_OPEN') ? L('التقييم مفتوح للتعديل أصلًا.', 'The evaluation is already open for changes.') : errMsg(e), true); }
  };
}
