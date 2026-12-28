/* SCADD Workspace v0.54: follow-up (GM, 28 Dec 2026). Who uses the system, who has started their tasks, who is late.
   The GM sees everyone, the Program Director everyone but the GM and the Financial Manager (RPC follow_board).
   Being late is a recorded fact with dates, not a penalty: the reason the person wrote stands beside it. */
'use strict';

const FO_ST = { never: ['لم يدخل بعد', 'Never signed in', 'var(--bad)', 0], idle: ['دخل ولم يبدأ', 'Signed in, not started', 'var(--warn)', 1], working: ['بدأ العمل', 'Started', 'var(--ok)', 2], no_login: ['بلا حساب', 'No account', 'var(--faint)', 3] };
const FO_HOW = { done: ['أُنجزت متأخرة', 'Done late'], moved: ['غُيّر موعدها بعد فواته', 'Date moved after it passed'], handed_over: ['انتقلت إلى شخص آخر', 'Handed to someone else'] };
const FO = { f: '' };
const foDot = (k) => `<span class="dotc" style="background:${FO_ST[k][2]};width:9px;height:9px"></span>`;
async function viewFollow(v) {
  if (!has('GM', 'PD')) throw new Error('NOT_ALLOWED');
  const d = await rpc('follow_board'); const all = d.people || []; const n = (k) => all.filter((p) => p.state === k).length;
  const when = (x) => (x ? new Date(x).toLocaleString('en-GB', { timeZone: 'Asia/Amman', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
  const lateRows = (l) => `<div class="tbl"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('المهمة', 'Task')}</th><th>${L('موعدها', 'Due')}</th><th>${L('أيام العمل المتأخرة', 'Working days late')}</th><th>${L('الحالة', 'Status')}</th></tr>
    ${l.map((x) => `<tr><td>${esc(T(x.ar, x.en))}</td><td>${esc(T(x.title || 'مهمة عيادية', x.title_en || x.title || 'Clinical task'))}<div class="sub ltr">${esc(x.ref || '')}</div></td><td class="ltr">${fmtDate(x.due)}</td><td><b class="bad">${x.days}</b></td>
      <td>${x.ended ? L(...FO_HOW[x.how]) : `<b class="bad">${L('ما زالت مفتوحة', 'Still open')}</b>`}${x.auto ? `<div class="sub">${L('أغلقها النظام عندما وجد المعلومة، وقد يكون إدخالها أبكر', 'Closed by the system when it found the information, which may have been entered earlier')}</div>` : ''}${x.note ? `<div class="sub">${L('ما كتبه الموظف: ', 'What the person wrote: ')}${esc(x.note)}</div>` : ''}</td></tr>`).join('')}</table></div>`;
  v.innerHTML = `<div class="page-head"><div><h1>${L('المتابعة', 'Follow-up')}</h1><p class="muted" style="margin:2px 0 0">${L('من يستخدم النظام، ومن بدأ مهامه، ومن تأخر.', 'Who uses the system, who has started, and who is late.')}</p></div><div class="row"><a class="btn" href="#/tasks/all">${LI('كل المهام', 'All tasks')}</a></div></div>
    <div class="vital">${Object.entries(FO_ST).map(([k, t]) => `<a href="#" data-fo="${k}"><b class="ltr">${n(k)}</b><span>${foDot(k)} ${L(t[0], t[1])}</span></a>`).join('')}</div>
    <div id="fob"></div>
    <h3 class="section">${L('سجل التأخير', 'Late record')}</h3>
    ${(d.late || []).length ? lateRows(d.late) : `<div class="card"><p style="margin:0">${L(`لا تأخير مسجّل. يبدأ التسجيل بعد نهاية يوم ${fmtDate(d.late_start)}، ولا تُحتسب أيام الجمعة ولا الإجازات المعتمدة.`, `Nothing is recorded as late. Recording starts after the end of ${fmtDate(d.late_start)}. Fridays and approved leave are not counted.`)}</p></div>`}`;
  const draw = () => {
    const rows = all.filter((p) => !FO.f || p.state === FO.f).sort((a, b) => FO_ST[a.state][3] - FO_ST[b.state][3] || b.past - a.past || b.open - a.open);
    v.querySelectorAll('[data-fo]').forEach((a) => { a.style.boxShadow = a.dataset.fo === FO.f ? 'inset 0 0 0 2px var(--accent, #0071e3)' : ''; });
    $('#fob').innerHTML = `<div class="tbl" style="margin-top:14px"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('الحالة', 'Status')}</th><th>${L('آخر ظهور', 'Last seen')}</th><th>${L('جلسات سُجّلت', 'Sessions recorded')}</th><th>${L('مهام مفتوحة', 'Open tasks')}</th><th>${L('سُلّمت في الموعد', 'Done on time')}</th><th>${L('سُلّمت متأخرة', 'Done late')}</th><th>${L('فات موعدها', 'Past due')}</th><th>${L('آخر تذكير', 'Last reminder')}</th></tr>
      ${rows.map((p) => `<tr><td>${esc(T(p.ar, p.en))}<div class="sub">${roleName(p.role)}</div></td><td style="white-space:nowrap">${foDot(p.state)} ${L(FO_ST[p.state][0], FO_ST[p.state][1])}</td><td class="ltr" style="white-space:nowrap">${when(p.last_in)}</td>
        <td>${p.ses_due ? L(`${p.ses_done} من ${p.ses_due}`, `${p.ses_done} of ${p.ses_due}`) : '—'}</td><td>${p.open || '—'}${p.urgent ? `<div class="sub">${L(`عاجلة: ${p.urgent}`, `Urgent: ${p.urgent}`)}</div>` : ''}</td><td>${p.on_time || '—'}</td><td>${p.done_late ? `<b class="bad">${p.done_late}</b>` : '—'}</td><td>${p.past ? `<b class="bad">${p.past}</b>` : '—'}</td><td class="ltr">${when(p.reminded)}</td></tr>`).join('')}</table></div>`;
  };
  v.querySelectorAll('[data-fo]').forEach((a) => a.onclick = (e) => { e.preventDefault(); FO.f = FO.f === a.dataset.fo ? '' : a.dataset.fo; draw(); });
  draw();
}
