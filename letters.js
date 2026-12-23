/* SCADD Workspace v0.31: correspondence register (سجل الصادر والوارد).
   Numbers follow SCADD's rule: ص/خ/YY/xxx external outgoing, ص/د/YY/xxx internal, و/YY/xxx incoming. The database
   (RPC corr_add) gives the next number per kind and year, so two people can never take the same one. A number is never
   deleted: a letter that was not sent is marked void. GM, PD and the Office Manager. */
'use strict';

const CORR_K = { out: ['صادر خارجي', 'External outgoing', 'ص/خ'], internal: ['داخلي', 'Internal', 'ص/د'], in: ['وارد', 'Incoming', 'و'] };
const CR = { k: '', y: '', q: '' };

async function viewLetters(v) {
  if (!has('GM', 'PD', 'AD')) throw new Error('NOT_ALLOWED');
  const { data, error } = await sb.from('correspondence').select('*').order('letter_date', { ascending: false }).order('seq', { ascending: false });
  if (error) throw error;
  const rows = data || []; const years = [...new Set(rows.map((r) => 2000 + r.yr))].sort().reverse();
  v.innerHTML = `<div class="page-head"><div><h1>${L('سجل الصادر والوارد', 'Correspondence register')}</h1><div class="sub">${L('خذ الرقم من هنا قبل توقيع أي كتاب. الرقم لا يُحذف؛ الكتاب الذي لم يُرسل يُعلَّم ملغى.', 'Take the number here before any letter is signed. A number is never deleted; a letter that was not sent is marked void.')}</div></div>
      <div class="row">${Object.entries(CORR_K).map(([k, x]) => `<button class="btn ${k === 'out' ? 'primary' : ''}" data-cn="${k}">${LI('رقم ' + x[0], 'Number: ' + x[1])}</button>`).join('')}</div></div>
    <div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      <input type="search" id="crQ" placeholder="${L('ابحث في الموضوع أو الجهة أو الرقم', 'Search subject, party or number')}" style="max-width:320px" value="${esc(CR.q)}">
      <select id="crK"><option value="">${L('كل الأنواع', 'All kinds')}</option>${Object.entries(CORR_K).map(([k, x]) => `<option value="${k}">${L(x[0], x[1])}</option>`).join('')}</select>
      ${years.length > 1 ? `<select id="crY"><option value="">${L('كل السنوات', 'All years')}</option>${years.map((y) => `<option>${y}</option>`).join('')}</select>` : ''}</div></div><div id="crB"></div>`;
  $('#crK').value = CR.k; if ($('#crY')) $('#crY').value = CR.y;
  const draw = () => {
    const q = CR.q.trim().toLowerCase();
    const l = rows.filter((r) => (!CR.k || r.kind === CR.k) && (!CR.y || 2000 + r.yr === +CR.y) && (!q || [r.ref_no, r.subject, r.party, r.their_ref].some((x) => String(x || '').toLowerCase().includes(q))));
    $('#crB').innerHTML = l.length ? `<div class="tbl"><table><tr><th>${L('الرقم', 'Number')}</th><th>${L('التاريخ', 'Date')}</th><th>${L('الموضوع', 'Subject')}</th><th>${L('الجهة', 'Party')}</th><th>${L('الموقّع', 'Signed by')}</th><th>${L('مكان الحفظ', 'Filed at')}</th></tr>
      ${l.map((r) => `<tr class="click" data-cr="${r.id}" style="${r.status === 'void' ? 'opacity:.55;text-decoration:line-through' : ''}"><td style="white-space:nowrap"><b>${esc(r.ref_no)}</b><div class="sub">${L(CORR_K[r.kind][0], CORR_K[r.kind][1])}</div></td><td class="ltr">${fmtDate(r.letter_date)}</td>
        <td>${esc(r.subject)}${r.note ? `<div class="sub">${esc(r.note)}</div>` : ''}</td><td>${esc(r.party || '—')}${r.their_ref ? `<div class="sub">${L('رقمهم', 'Their ref')}: ${esc(r.their_ref)}</div>` : ''}</td>
        <td>${r.signed_by ? esc(wkName(r.signed_by)) : '—'}</td><td>${esc(r.filed_at || '—')}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا كتب بعد.', 'No letters yet.')}</div>`;
    $('#crB').querySelectorAll('[data-cr]').forEach((tr) => tr.onclick = () => corrEdit(rows.find((r) => r.id === tr.dataset.cr), () => viewLetters(v)));
  };
  $('#crQ').oninput = (e) => { CR.q = e.target.value; draw(); };
  $('#crK').onchange = (e) => { CR.k = e.target.value; draw(); };
  if ($('#crY')) $('#crY').onchange = (e) => { CR.y = e.target.value; draw(); };
  v.querySelectorAll('[data-cn]').forEach((b) => b.onclick = () => corrEdit({ kind: b.dataset.cn, letter_date: today() }, () => viewLetters(v)));
  draw();
}

function corrEdit(r, done) {
  const k = CORR_K[r.kind]; const inc = r.kind === 'in';
  const signers = (S.staff || []).filter((s) => s.status !== 'left' && ['GM', 'PD', 'AD', 'FM', 'OP', 'BA', 'QS'].includes(s.role_code));
  modal(`<h2>${r.id ? esc(r.ref_no) : L(`رقم ${k[0]} جديد`, `New ${k[1].toLowerCase()} number`)}</h2>
    ${r.id ? '' : `<p class="muted">${L(`سيأخذ الكتاب الرقم التالي بصيغة ${k[2]}/سنة/تسلسل عند الحفظ.`, `The letter takes the next number in the form ${k[2]}/YY/xxx when saved.`)}</p>`}
    <div class="grid g2"><div class="field"><label class="lbl">${L('التاريخ', 'Date')}</label><input type="date" id="crD" value="${esc(r.letter_date || today())}" ${r.id ? 'disabled' : ''}></div>
      <div class="field"><label class="lbl">${inc ? L('من', 'From') : L('إلى', 'To')}</label><input type="text" id="crP" value="${esc(r.party || '')}"></div></div>
    <div class="field"><label class="lbl">${L('الموضوع', 'Subject')} *</label><input type="text" id="crS" value="${esc(r.subject || '')}"></div>
    ${inc ? `<div class="field"><label class="lbl">${L('رقم الكتاب لدى المرسل', 'Sender\'s reference')}</label><input type="text" id="crR" value="${esc(r.their_ref || '')}"></div>` : ''}
    <div class="grid g2">${inc ? '' : `<div class="field"><label class="lbl">${L('الموقّع', 'Signed by')}</label><select id="crG"><option value="">—</option>${signers.map((s) => `<option value="${s.id}" ${s.id === r.signed_by ? 'selected' : ''}>${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))}</option>`).join('')}</select></div>`}
      <div class="field"><label class="lbl">${L('مكان حفظ النسخة', 'Where the copy is filed')}</label><input type="text" id="crF" value="${esc(r.filed_at || '')}"></div></div>
    <div class="field"><label class="lbl">${L('ملاحظة', 'Note')}</label><input type="text" id="crN" value="${esc(r.note || '')}"></div>
    <div class="row"><button class="btn primary" id="crGo">${r.id ? LI('حفظ', 'Save') : LI('احجز الرقم', 'Take the number')}</button>${r.id && r.status !== 'void' ? `<button class="btn" id="crV">${LI('لم يُرسل: علّمه ملغى', 'Not sent: mark void')}</button>` : ''}<button type="button" class="btn" data-close>${LI('إغلاق', 'Close')}</button></div>`);
  const val = () => ({ kind: r.kind, letter_date: $('#crD').value, party: $('#crP').value, subject: $('#crS').value, their_ref: $('#crR') ? $('#crR').value : '', signed_by: $('#crG') ? $('#crG').value : '', filed_at: $('#crF').value, note: $('#crN').value });
  $('#crGo').onclick = async () => {
    const p = val(); if (!p.subject.trim()) { toast(L('اكتب الموضوع', 'Write the subject'), true); return; }
    try {
      if (r.id) { await rpc('corr_update', { p_id: r.id, p }); closeModal(); toast(L('حُفظ', 'Saved')); }
      else { const no = await rpc('corr_add', { p }); closeModal(); toast(L(`رقم الكتاب: ${no}`, `Letter number: ${no}`)); }
      done();
    } catch (e) { toast(errMsg(e), true); }
  };
  if ($('#crV')) $('#crV').onclick = async () => { try { await rpc('corr_update', { p_id: r.id, p: { ...val(), status: 'void' } }); closeModal(); toast(L('عُلّم ملغى', 'Marked void')); done(); } catch (e) { toast(errMsg(e), true); } };
}
