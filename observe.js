/* SCADD Workspace — session observation (form F11, v0.43). GM decision 27 Dec 2026: one form per supervision visit:
   teaching, then data recording, then feedback. The fields live in form_defs; the database calculates the scores
   (data.scores) and locks the record. This file adds what the forms screen needs for it:
   - fields that only show for some answers (show_if), section headings, hints
   - an unsent form is kept in this tab, so a reload during the session loses nothing
   - the result at the top of a sent form, and the observations table on the Evaluation results page. */
function fieldOn(f, data) { return !f.show_if || Object.entries(f.show_if).every(([k, list]) => list.includes((data || {})[k])); }
const fieldHint = (f) => (f.hint_ar ? `<div class="sub fhint">${L(f.hint_ar, f.hint_en)}</div>` : '');
/* Starting values of a new form, from the form definition */
function formDefaults(def) {
  const o = {}; def.fields.forEach((f) => { if (f.default) o[f.key] = f.default === 'today' ? today() : f.default; }); return o;
}
/* Hide fields that do not apply to the current answers. A hidden field is disabled, so it is never required and never sent. */
function wireShowIf(root, def) {
  const cond = def.fields.filter((f) => f.show_if); if (!cond.length) return;
  const keys = [...new Set(cond.flatMap((f) => Object.keys(f.show_if)))];
  const apply = () => {
    const now = Object.fromEntries(keys.map((k) => [k, root.querySelector(`[name="${k}"]`)?.value || '']));
    cond.forEach((f) => {
      const box = root.querySelector(`[data-field="${f.key}"]`); if (!box) return; const on = fieldOn(f, now);
      box.hidden = !on; box.querySelectorAll('input,select,textarea').forEach((x) => (x.disabled = !on));
    });
  };
  keys.forEach((k) => root.querySelector(`[name="${k}"]`)?.addEventListener('change', apply)); apply();
}

/* Unsent F11, kept in this tab only and removed when it is sent */
const obsDraftKey = () => `scadd_f11_${S.ctx.staff.id}`;
function obsDraft() { try { return JSON.parse(sessionStorage.getItem(obsDraftKey()) || 'null'); } catch (e) { return null; } }
function obsDraftClear() { sessionStorage.removeItem(obsDraftKey()); }
function wireObsDraft(root, def) {
  const save = () => { try { sessionStorage.setItem(obsDraftKey(), JSON.stringify(readForm(root, def).data)); } catch (e) { /* storage full or off: the form still works */ } };
  root.addEventListener('input', save); root.addEventListener('change', save);
}

const obsPct = (x) => x == null ? '—' : `<b class="ltr" style="color:${x < 80 ? 'var(--bad)' : 'inherit'}">${x}%</b>`;
function obsResult(s) {
  const r = s.form_code === 'F11' && s.data?.scores; if (!r) return '';
  const tile = (ar, en, val, note) => `<div class="tile"><div>${L(ar, en)}</div><div class="v">${val}</div>${note ? `<div class="n">${note}</div>` : ''}</div>`;
  return `<div class="grid g4 obs-res" style="margin-top:14px">
    ${tile('التطبيق السريري', 'Clinical delivery', obsPct(r.clinical))}${tile('تسجيل البيانات', 'Data recording', obsPct(r.recording))}
    ${tile('الاتفاق (IOA)', 'Agreement (IOA)', obsPct(r.ioa), r.ioa == null ? L('لم يُقَس في هذه الزيارة', 'Not measured on this visit') : `${esc(s.data.ioa_agree)}/${esc(s.data.ioa_total)}`)}
    ${tile('مدة الملاحظة', 'Time observed', `<b>${esc(r.minutes)}</b>`, L('دقيقة', 'minutes'))}</div>
    ${Math.min(r.clinical, r.recording) < 80 ? `<div class="note warn keep">${L('أقل من 80%: أعد التدريب على البنود التي عليها ✗ قبل تغيير خطة الطفل.', "Under 80%: retrain the ✗ items before changing the child's plan.")}</div>` : ''}`;
}

/* Evaluation results page: the observations this person may see, one row per visit, the two sides never mixed */
async function obsTable(box) {
  const { data, error } = await sb.from('submissions').select('id,ref_no,submitted_by,subject_staff,data,status,record_date').eq('form_code', 'F11').order('record_date', { ascending: false }).limit(500);
  if (error) throw error;
  const rows = (data || []).filter((s) => s.data?.scores && s.status !== 'cancelled'); if (!rows.length) { box.innerHTML = ''; return; }
  const nm = (id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : '—'; };
  const by = {}; rows.forEach((r) => (by[r.subject_staff] = by[r.subject_staff] || []).push(r));
  const avg = (list, k) => { const v = list.map((r) => r.data.scores[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  box.innerHTML = `<h3 class="section">${L('ملاحظات الجلسات حسب المعالج', 'Session observations by therapist')}</h3>
    <div class="card"><div class="tbl"><table><tr><th>${L('المعالج', 'Therapist')}</th><th>${L('الزيارات', 'Visits')}</th><th>${L('التطبيق', 'Clinical')}</th><th>${L('التسجيل', 'Data')}</th><th>${L('الاتفاق', 'IOA')}</th></tr>
      ${Object.entries(by).map(([id, l]) => `<tr><td><b>${nm(id)}</b></td><td>${l.length}</td><td>${obsPct(avg(l, 'clinical'))}</td><td>${obsPct(avg(l, 'recording'))}</td><td>${obsPct(avg(l, 'ioa'))}</td></tr>`).join('')}</table></div></div>
    <h3 class="section">${L('كل ملاحظات الجلسات', 'All session observations')}</h3>
    <div class="card"><div class="tbl"><table><tr><th>${L('التاريخ', 'Date')}</th><th>${L('المعالج', 'Therapist')}</th><th>${L('التطبيق', 'Clinical')}</th><th>${L('التسجيل', 'Data')}</th><th>${L('الاتفاق', 'IOA')}</th><th>${L('دقائق', 'Minutes')}</th><th>${L('المشرف', 'Supervisor')}</th><th>${L('الحالة', 'Status')}</th></tr>
      ${rows.map((r) => { const c = r.data.scores; return `<tr class="click" data-obs="${r.id}"><td>${fmtDate(r.data.observation_date)}</td><td>${nm(r.subject_staff)}</td><td>${obsPct(c.clinical)}</td><td>${obsPct(c.recording)}</td><td>${obsPct(c.ioa)}</td><td>${esc(c.minutes)}</td><td>${nm(r.submitted_by)}</td><td>${badge(r.status)}</td></tr>`; }).join('')}</table></div></div>`;
  box.querySelectorAll('[data-obs]').forEach((tr) => (tr.onclick = () => (location.hash = '#/sub/' + tr.dataset.obs)));
}
