/* SCADD Workspace v0.39 — alerts.
   Every attention list on every screen reads one function, my_alerts: only what this person has to act on.
   Someone above them hears about an item only when it is late, one level at a time (direct supervisor, Program
   Director, General Manager; money goes from the Financial Manager to the General Manager only). The rules live in
   the table alert_rule; the GM sees and changes them at #/alerts. */
'use strict';

const ALERT_AREA = { requests: ['الطلبات', 'Requests'], children: ['الأطفال', 'Children'], sessions: ['الجلسات', 'Sessions'], schedule: ['الجداول', 'Schedule'], operations: ['العمليات', 'Operations'],
  tasks: ['المهام', 'Tasks'], families: ['الأسر', 'Families'], people: ['الموظفون', 'People'], mine: ['أمور شخصية', 'Personal'], money: ['المال (المدير المالي والمدير العام فقط)', 'Money (Financial Manager and GM only)'] };
const alertDays = (n) => T(n === 1 ? 'يوم عمل واحد' : n === 2 ? 'يومي عمل' : n <= 10 ? `${n} أيام عمل` : `${n} يوم عمل`, `${n} working day${n === 1 ? '' : 's'}`);
/* list = rows of my_alerts. attr(href) gives the link attribute (a preview gives a dead link). */
function alertRows(list, attr = (h) => `href="${esc(h)}"`) {
  return list.map((a) => {
    const amt = a.amt != null ? ` · ${esc(jod(a.amt))}` : '';
    const who = a.up && a.who ? `<br><span class="muted">${L('عند', 'With')}: ${a.who.map((w) => `<bdi>${esc(T(w.ar, w.en))}</bdi>`).join('، ')}${a.days > 0 ? ` · ${L('متأخر', 'late by')} ${esc(alertDays(a.days))}` : ''}</span>` : '';
    const href = ['ses', 'ses_late', 'sup'].includes(a.code) && /^#\/(home|cal)/.test(a.href || '') ? a.href.replace(/^#\/(home|cal)/, '#/att') : a.href; // sessions to record open the attendance page
    return `<a ${attr(href)}><span class="dot ${a.lvl}"></span><span>${esc(T(a.ar, a.en))}: <b class="ltr">${a.n}</b>${amt}${who}</span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`;
  }).join('');
}
function alertBox(list, attr) {
  return list.length ? `<div class="needs">${alertRows(list, attr)}</div>` : `<div class="allclear">${L('لا شيء ينتظرك. كل شيء على ما يرام.', 'Nothing needs you. All clear.')}</div>`;
}
/* If the list cannot be loaded, say so: an empty list must always mean that nothing is waiting. */
async function alertsLoad(sid) { try { return await rpc('my_alerts', sid ? { sid } : {}); } catch (_) { return null; } }
function alertCard(list, attr, title = ['ما يحتاجك الآن', 'What needs you now']) {
  return `<div class="card"><h2 style="margin-top:0">${L(...title)}</h2>${list ? alertBox(list, attr) : `<p class="bad" style="margin:0">${L('تعذّر تحميل التنبيهات. حدّث الصفحة.', 'The alerts could not be loaded. Refresh the page.')}</p>`}</div>`;
}

/* GM: who is told about what, when it goes up, and what each person has right now. */
async function viewAlerts(v) {
  if (!isGM()) throw new Error('GM_ONLY');
  const d = await rpc('alerts_matrix'); const rm = Object.fromEntries(d.rules.map((r) => [r.code, r]));
  const areas = Object.keys(ALERT_AREA).filter((k) => d.rules.some((r) => r.area === k));
  const people = [...d.people].sort((a, b) => (S.roles[a.role]?.sort ?? 99) - (S.roles[b.role]?.sort ?? 99));
  v.innerHTML = `<div class="page-head"><div><h1>${L('من يُنبَّه ولماذا', 'Who is told, and why')}</h1>
      <p class="muted" style="margin:2px 0 0;max-width:760px">${L('كل تنبيه يصل صاحبه وحده. إذا تأخر يصعد درجة واحدة كل مرة حسب خط المسؤولية: المشرف المباشر، ثم مديرة البرامج، ثم المدير العام. أمور المال تنتقل من المدير المالي إلى المدير العام فقط. يوم الجمعة لا يُحسب.', 'Each alert reaches its owner alone. If it is late it goes up one level at a time along the reporting line: direct supervisor, Program Director, General Manager. Money goes from the Financial Manager to the General Manager only. Fridays do not count.')}</p></div></div>
    <h3 class="section">${L('ما عند كل شخص الآن', 'What each person has now')}</h3>
    <div class="card"><div class="tbl"><table><tr><th>${L('الشخص', 'Person')}</th><th>${L('عليه هو', 'Theirs to do')}</th><th>${L('وصله لأنه تأخر عند غيره', 'Reached them because it is late')}</th></tr>
      ${people.map((p) => { const t = (up) => p.lines.filter((l) => l.up === up).map((l) => `<div>${esc(T(up ? rm[l.code].up_ar || rm[l.code].ar : rm[l.code].ar, up ? rm[l.code].up_en || rm[l.code].en : rm[l.code].en))}: <b class="ltr">${l.n}</b></div>`).join('') || '<span class="muted">—</span>';
        return `<tr><td><b>${esc(T(p.ar, p.en))}</b><div class="sub">${roleName(p.role)}${p.login ? '' : ` · ${L('بلا دخول للنظام، فتذهب تنبيهاته إلى من فوقه', 'no login, so what is theirs goes to the person above')}`}</div></td><td>${t(false)}</td><td>${t(true)}</td></tr>`; }).join('')}</table></div></div>
    <h3 class="section">${L('القواعد', 'The rules')}</h3>
    <p class="muted" style="margin:0 4px 10px">${L('أيام الصعود: أيام العمل بعد الموعد قبل أن يصل التنبيه إلى الأول فوقه، ثم الثاني، ثم الثالث. اتركها فارغة كي لا يصعد. يبدأ احتساب التأخر من ', 'Days before going up: working days late before the first person above is told, then the second, then the third. Leave empty so it never goes up. Lateness counts from ')}<span style="white-space:nowrap">${fmtDate(d.start)}</span>.</p>
    ${areas.map((k) => `<div class="card" style="margin-bottom:12px"><h2 style="margin-top:0">${L(...ALERT_AREA[k])}</h2><div class="tbl"><table><tr><th>${L('التنبيه', 'Alert')}</th><th>${L('يصل إلى', 'Goes to')}</th><th>${L('أيام الصعود', 'Days before going up')}</th><th>${L('مفعّل', 'On')}</th></tr>
      ${d.rules.filter((r) => r.area === k).map((r) => `<tr><td>${L(r.ar, r.en)}</td><td class="muted">${L(r.owner_ar, r.owner_en)}</td>
        <td>${r.up_ar ? `<input type="text" class="ltr" data-esc="${r.code}" value="${r.esc.join(', ')}" style="width:96px" aria-label="${esc(T('أيام الصعود', 'Days before going up'))}">` : `<span class="muted">${L('لا يصعد', 'Never goes up')}</span>`}</td>
        <td><input type="checkbox" data-on="${r.code}" ${r.active ? 'checked' : ''} aria-label="${esc(T('مفعّل', 'On'))}"></td></tr>`).join('')}</table></div></div>`).join('')}`;
  const save = async (code, patch) => { const { error } = await sb.from('alert_rule').update(patch).eq('code', code); toast(error ? errMsg(error) : L('تم الحفظ', 'Saved'), !!error); return !error; };
  v.querySelectorAll('[data-esc]').forEach((i) => i.onchange = async () => {
    const p = i.value.split(/[,،\s]+/).filter(Boolean).map(Number); const old = rm[i.dataset.esc].esc;
    if (p.length > 3 || p.some((n, k) => !Number.isInteger(n) || n < 0 || n > 60 || (k && n < p[k - 1]))) { i.value = old.join(', '); return toast(L('اكتب حتى 3 أرقام تصاعدية، مثل: 3, 7', 'Write up to 3 rising numbers, such as 3, 7'), true); }
    if (await save(i.dataset.esc, { esc: p })) rm[i.dataset.esc].esc = p; else i.value = old.join(', ');
  });
  v.querySelectorAll('[data-on]').forEach((c) => c.onchange = async () => { if (!(await save(c.dataset.on, { active: c.checked }))) c.checked = !c.checked; });
}

/* Onboarding items of new staff that are this person's to do (RPC my_onboarding shows nothing else about the new person); the GM and PD also see the late ones. */
async function viewMyOnb(v) {
  const list = await rpc('my_onboarding');
  v.innerHTML = `<div class="page-head"><div><h1>${L('بنود التهيئة', 'Onboarding items')}</h1></div></div>
    <div class="card">${list.length ? list.map((o) => `<div class="row" style="padding:10px 0;border-bottom:1px solid var(--line);flex-wrap:nowrap"><div style="flex:1;min-width:0"><b>${L(o.ar, o.en)}</b>
      <div class="muted">${esc(T(o.who_ar, o.who_en))}${o.mine ? '' : ` · ${L('عند', 'with')} ${esc(T(o.by_ar, o.by_en))}`} · ${L('الموعد', 'due')} ${o.due < today() ? `<b class="bad">${fmtDate(o.due)}</b>` : fmtDate(o.due)}</div></div><button class="btn small ok" data-od="${o.id}">${LI('تم', 'Done')}</button></div>`).join('')
    : `<div class="allclear">${L('لا بنود عليك.', 'No items for you.')}</div>`}</div>`;
  v.querySelectorAll('[data-od]').forEach((b) => b.onclick = async () => { b.disabled = true; try { await rpc('onboarding_mark', { p_id: b.dataset.od, p_what: 'done' }); toast(L('تم', 'Done')); viewMyOnb(v); } catch (e) { b.disabled = false; toast(errMsg(e), true); } });
}
