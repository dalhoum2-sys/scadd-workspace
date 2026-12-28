/* SCADD Workspace — My file (v0.11).
   Each employee sees their own record: job, contact, bank (masked), and documents. They can upload a photo or PDF
   (licence, certificate, ID copy…); it waits as "pending" until the Office Manager or GM verifies it.
   Files are kept in a private storage bucket under the person's own folder. Bank details: GM and Financial Manager
   see them in full; the employee sees only the first and last four characters. */

const MF_MAX = 10 * 1024 * 1024;
const MF_STATUS = { pending: ['بانتظار التحقق', 'Waiting to be checked', 'in_review'], verified: ['متحقق', 'Checked', 'approved'], rejected: ['مرفوض', 'Not accepted', 'rejected'] };

async function viewMyFile(v, sid) {
  const d = await rpc('my_file', sid ? { sid } : {});
  const p = d.person; const c = d.contact || {}; const canAdmin = has('GM', 'AD');
  const row = (ar, en, val) => `<div class="kvr"><span>${L(ar, en)}</span><b>${val || '<span class="muted">—</span>'}</b></div>`;
  const canAv = d.self || isGM();
  v.innerHTML = `<div class="page-head"><div class="row" style="gap:16px;align-items:center"><button class="avatar ${canAv ? 'can' : ''}" id="mfAv" ${canAv ? '' : 'disabled'} title="${esc(T('صورة الملف', 'Profile picture'))}">${avInner(d.avatar, p)}</button><div><h1>${d.self ? L('ملفي', 'My file') : esc(T(p.name_ar, p.name_en || p.name_ar))}</h1>
      <p class="muted" style="margin:2px 0 0">${L(p.job_ar || '', p.job_en || p.job_ar || '')} · <span class="ltr">${esc(p.staff_no || '')}</span></p></div></div>
      <div class="row"><button class="btn primary" id="mfUp">${LI('رفع وثيقة', 'Upload a document')}</button>${d.self ? `<a class="btn" href="#/forms/HR-UPD">${LI('طلب تحديث بياناتي', 'Ask to update my details')}</a>` : ''}</div></div>
    <div class="grid g2">
      <div class="card"><h2 style="margin-top:0">${L('العمل', 'Job')}</h2>
        ${row('القسم', 'Department', deptName(p.dept))}${row('المشرف', 'Supervisor', p.supervisor ? esc(T(p.supervisor.ar, p.supervisor.en || p.supervisor.ar)) : '')}
        ${row('تاريخ التعيين', 'Hire date', p.hire_date ? fmtDate(p.hire_date) : '')}${row('الحالة', 'Status', p.status === 'trial' ? L(`تجربة حتى ${fmtDate(p.probation_end)}`, `Probation until ${fmtDate(p.probation_end)}`) : p.status === 'active' ? L('مثبت', 'Confirmed') : esc(p.status || ''))}
        ${row('الاسم بالإنجليزية', 'Name in English', esc(p.name_en || ''))}</div>
      <div class="card"><h2 style="margin-top:0">${L('الاتصال', 'Contact')}</h2>
        ${row('الهاتف', 'Phone', c.phone ? `<span class="ltr">${esc(c.phone)}</span>` : '')}${row('البريد الوظيفي', 'Work email', c.work_email ? `<span class="ltr">${esc(c.work_email)}</span>` : '')}
        ${row('البريد الشخصي', 'Personal email', c.personal_email ? `<span class="ltr">${esc(c.personal_email)}</span>` : '')}</div>
    </div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('حساب الراتب', 'Salary account')}</h2>
      ${d.bank_hidden ? `<p class="muted" style="margin:0">${L('بيانات الحساب محجوبة هنا.', 'Account details are not shown here.')}</p>` : d.bank ? `${row('البنك', 'Bank', esc(d.bank.bank || ''))}${d.bank.iban || !d.bank.cliq ? row('رقم الآيبان', 'IBAN', `<span class="ltr">${esc(d.bank.iban || '')}</span>`) : ''}${d.bank.cliq ? row('اسم كليك (CliQ)', 'CliQ alias', `<span class="ltr">${esc(d.bank.cliq)}</span>`) : ''}${d.bank.name_on_account ? row('اسم صاحب الحساب', 'Name on account', esc(d.bank.name_on_account)) : ''}`
        : `<p class="muted" style="margin:0">${L('لا توجد بيانات بنك في ملفك بعد. أرسلها بطلب «تحديث الحساب البنكي».', 'There are no bank details on your file yet. Send them with a "Bank account update" request.')}</p>`}
      ${d.self ? `<p style="margin:10px 0 0"><a class="btn small" href="#/forms/HR-BNK">${LI('تحديث الحساب البنكي', 'Update the bank account')}</a></p>` : ''}
      <p class="muted" style="margin:10px 0 0;font-size:13px">${L('لا يرى هذه البيانات إلا أنت والمدير العام والمدير المالي.', 'Only you, the General Manager and the Financial Manager can see this.')}</p></div>
    <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('وثائقي', 'My documents')}</h2>
      ${d.docs.length ? `<div class="needs">${d.docs.map((x) => `<a href="javascript:void 0" data-doc="${x.id}"><span class="dot ${x.status === 'pending' ? 'soon' : x.status === 'rejected' ? 'act' : ''}"></span>
          <span>${esc(x.title || T(...(DOC_TYPE[x.type] || ['', ''])))} <span class="muted">· ${L(...(DOC_TYPE[x.type] || ['', '']))}${x.expiry ? ` · ${L('تنتهي', 'expires')} ${fmtDate(x.expiry)}` : ''}</span>
            ${x.note && x.status === 'rejected' ? `<div class="muted" style="font-size:13px">${esc(x.note)}</div>` : ''}</span>
          <span class="go" style="font-size:13px">${x.file ? '📎 ' : ''}${L(...MF_STATUS[x.status])}</span></a>`).join('')}</div>`
        : `<p class="muted" style="margin:0">${L('لا وثائق بعد. ارفع رخصتك وشهاداتك وصورة هويتك.', 'No documents yet. Upload your licence, certificates and ID copy.')}</p>`}</div>`;
  $('#mfUp').onclick = () => mfUpload(p.id, d.self && !canAdmin, d.self);
  if (d.self) { v.insertAdjacentHTML('beforeend', '<div id="mfDev"></div>'); myDevicesCard($('#mfDev', v)); }
  avLoad(d.avatar);
  if (canAv) $('#mfAv').onclick = () => avPick(p.id, d.self ? null : sid, () => viewMyFile(v, sid));
  v.querySelectorAll('[data-doc]').forEach((a) => a.onclick = () => mfOpen(d.docs.find((x) => x.id === a.dataset.doc)));
}

async function mfOpen(x) {
  if (!x.file) return toast(L('لا يوجد ملف مرفق بهذه الوثيقة.', 'No file is attached to this document.'), true);
  const { data, error } = await sb.storage.from('staff-files').createSignedUrl(x.file, 300);
  if (error) return toast(errMsg(error), true);
  window.open(data.signedUrl, '_blank', 'noopener');
}

function mfUpload(personId, waits, self) {
  let pending = waits;
  modal(`<h2>${L('رفع وثيقة', 'Upload a document')}</h2><form id="mff" class="form"><div class="grid g2">
    <div class="field"><label class="lbl">${L('النوع', 'Type')}</label><select name="doc_type">${Object.entries(DOC_TYPE).filter(([k]) => isGM() || pending || (self && k === 'pay_doc') || !/^(contract|pay_doc)/.test(k)).map(([k, t]) => `<option value="${k}">${esc(T(t[0], t[1]))}</option>`).join('')}</select></div>
    <div class="field"><label class="lbl">${L('العنوان', 'Title')}</label><input type="text" name="title" placeholder="${esc(T('مثل: رخصة مزاولة المهنة 2027', 'e.g. Practice licence 2027'))}"></div>
    <div class="field"><label class="lbl">${L('تاريخ الإصدار', 'Issue date')}</label><input type="date" name="issue_date"></div>
    <div class="field"><label class="lbl">${L('تاريخ الانتهاء', 'Expiry date')}</label><input type="date" name="expiry_date"></div>
    <div class="field" style="grid-column:1/-1"><label class="lbl">${L('الملف (صورة أو PDF، حتى 10 ميغابايت)', 'File (photo or PDF, up to 10 MB)')} *</label>
      <input type="file" name="file" required accept="image/jpeg,image/png,image/heic,image/webp,application/pdf" capture="environment"></div></div>
    ${pending ? `<p class="muted" style="margin:4px 0 0">${L('ستراجعها مديرة المكتب ثم تُعتمد في ملفك. لأي وثيقة فيها راتب أو حساب بنكي اختر «وثيقة راتب أو بنك»، فلا يراها إلا المدير المالي والمدير العام.', 'The Office Manager will check it before it is added to your file. For anything showing pay or a bank account choose "Salary or bank document": only the Financial Manager and the General Manager will see it.')}</p>` : ''}
    <div class="row" style="margin-top:10px"><button class="btn primary" id="mfGo">${LI('رفع', 'Upload')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  $('#mff').onsubmit = async (ev) => {
    ev.preventDefault(); const f = new FormData(ev.target); const file = f.get('file');
    if (!file || !file.size) return toast(L('اختر ملفًا.', 'Choose a file.'), true);
    if (file.size > MF_MAX) return toast(L('الملف أكبر من 10 ميغابايت.', 'The file is larger than 10 MB.'), true);
    pending = waits || (!isGM() && f.get('doc_type') === 'pay_doc'); // Finance checks it, not the uploader
    const btn = $('#mfGo'); btn.disabled = true;
    const safe = file.name.replace(/[^\w.\-]+/g, '_').slice(-80);
    const path = `${personId}/${Date.now()}-${safe}`;
    const up = await sb.storage.from('staff-files').upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) { btn.disabled = false; return toast(errMsg(up.error), true); }
    const row = { person_id: personId, doc_type: f.get('doc_type'), title: f.get('title') || null, issue_date: f.get('issue_date') || null, expiry_date: f.get('expiry_date') || null,
      file_path: path, file_name: file.name, mime: file.type, uploaded_by: S.ctx.staff.id, review_status: pending ? 'pending' : 'verified' };
    if (!pending) Object.assign(row, { verified_on: today(), verified_by: S.ctx.staff.id });
    const { error } = await sb.from('hr_document').insert(row);
    if (error) { btn.disabled = false; return toast(errMsg(error), true); }
    closeModal(); toast(pending ? L('رُفعت. بانتظار التحقق.', 'Uploaded. Waiting to be checked.') : L('رُفعت وأُضيفت إلى الملف.', 'Uploaded and added to the file.')); route();
  };
}

/* rows for the "To check" list: documents employees uploaded themselves */
async function mfPendingRows(who) {
  if (!has('GM', 'AD', 'PD', 'FM')) return [];
  const { data } = await sb.from('hr_document').select('id,person_id,doc_type,title,file_path,expiry_date,created_at').eq('review_status', 'pending').order('created_at');
  return (data || []).map((x) => ({ area: 'people', ref: fmtDate(x.created_at), about: who(x.person_id), topic: T('وثيقة رفعها الموظف', 'Document uploaded by the employee'),
    what: `${T(...(DOC_TYPE[x.doc_type] || ['', '']))}${x.title ? ' · ' + x.title : ''}${x.expiry_date ? ' · ' + T('تنتهي', 'expires') + ' ' + fmtDate(x.expiry_date) : ''}`, status: 'open',
    act: `<button class="btn small" data-mfo="${x.id}" data-path="${esc(x.file_path || '')}">${LI('فتح', 'Open')}</button> ${has('GM', 'AD') || (has('FM') && x.doc_type === 'pay_doc') ? `<button class="btn small ok" data-mfv="${x.id}">${LI('تحقق', 'Checked')}</button> <button class="btn small" data-mfr="${x.id}">${LI('رفض', 'Not accepted')}</button>` : ''}` }));
}
function mfWire(el) {
  el.querySelectorAll('[data-mfo]').forEach((b) => b.onclick = () => mfOpen({ file: b.dataset.path }));
  el.querySelectorAll('[data-mfv]').forEach((b) => b.onclick = async () => {
    const { error } = await sb.from('hr_document').update({ review_status: 'verified', verified_on: today(), verified_by: S.ctx.staff.id }).eq('id', b.dataset.mfv);
    if (error) return toast(errMsg(error), true); toast(L('تم', 'Done')); route(); });
  el.querySelectorAll('[data-mfr]').forEach((b) => b.onclick = async () => {
    modal(`<h2>${L('رفض الوثيقة', 'Not accepted')}</h2><form id="mfrf" class="form"><div class="field"><label class="lbl">${L('السبب (يراه الموظف)', 'Reason (the employee will see it)')}</label><input type="text" name="note" required></div>
      <div class="row" style="margin-top:10px"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#mfrf').onsubmit = async (ev) => { ev.preventDefault();
      const { error } = await sb.from('hr_document').update({ review_status: 'rejected', review_note: new FormData(ev.target).get('note') }).eq('id', b.dataset.mfr);
      if (error) return toast(errMsg(error), true); closeModal(); toast(L('تم', 'Done')); route(); }; });
}

/* v0.20 profile picture: a photo or an emoji, shown only on the person's own profile page (not in lists or team boxes).
   The person sets it themselves (the GM can too while testing). Photos stay in the private staff-files bucket. */
const AV_EMOJI = ['😀', '😊', '😎', '🙂', '🤓', '🧕', '👩‍⚕️', '👨‍⚕️', '👩‍🏫', '👨‍🏫', '👩‍💼', '👨‍💼', '🧑‍🎓', '🌟', '🌸', '🌿', '🌻', '🦋', '🐢', '🦁', '🐬', '☕', '📚', '🎨', '⚽', '🎵', '💡', '❤️'];
const avInner = (a, p) => (a && a.emoji && !a.path ? `<span class="em">${esc(a.emoji)}</span>` : `<span class="ini">${esc(((LANG === 'en' ? p.name_en : p.name_ar) || p.name_ar || '?').trim().charAt(0))}</span>`);
async function avLoad(a) {
  if (!a || !a.path) return;
  const { data } = await sb.storage.from('staff-files').createSignedUrl(a.path, 3600);
  const el = $('#mfAv'); if (data && data.signedUrl && el) el.innerHTML = `<img src="${esc(data.signedUrl)}" alt="">`;
}
function avPick(pid, sid, after) {
  modal(`<h2>${L('صورة الملف', 'Profile picture')}</h2><p class="muted">${L('تظهر في ملفك الشخصي فقط.', 'It shows on your profile only.')}</p>
    <div class="avgrid">${AV_EMOJI.map((e) => `<button type="button" data-em="${e}">${e}</button>`).join('')}</div>
    <div class="row" style="margin-top:14px"><label class="btn primary" style="cursor:pointer">${LI('اختر صورة', 'Choose a photo')}<input type="file" id="avF" accept="image/jpeg,image/png,image/webp" hidden></label>
      <button class="btn" id="avX">${LI('بلا صورة', 'No picture')}</button><button class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
  const save = async (emoji, path) => { try { await rpc('set_avatar', { p_emoji: emoji, p_path: path, sid }); closeModal(); toast(L('حُفظت الصورة', 'Picture saved')); after(); } catch (e) { toast(errMsg(e), true); } };
  document.querySelectorAll('[data-em]').forEach((b) => b.onclick = () => save(b.dataset.em, null));
  $('#avX').onclick = () => save(null, null);
  $('#avF').onchange = async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    if (f.size > 3 * 1024 * 1024) return toast(L('الصورة أكبر من 3 ميغابايت.', 'The photo is larger than 3 MB.'), true);
    const ext = (f.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
    const path = `${pid}/avatar-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('staff-files').upload(path, f, { contentType: f.type });
    if (error) return toast(errMsg(error), true);
    save(null, path);
  };
}
