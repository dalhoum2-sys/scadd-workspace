/* SCADD Workspace — live session observation (form F11, v0.47). GM decision 27 Dec 2026:
   the supervisor opens a scheduled session, presses Observe, and records with single taps while the session runs.
   Child and therapist come from the calendar. Three screens: list → live → review and send.

   What is recorded, and why:
   - Therapist: one tap per opportunity, ✓ correct or ✗ error, on eight skills. Counting opportunities per skill shows errors
     that a 1–5 rating at the end hides (Bergmann et al. 2023; Morris et al. 2024). Skills follow the York Measure of Quality
     of IBI (Whiteford et al. 2012), rapport (Lugo et al. 2017), assent (Flowers & Dawes 2023) and SCADD's Session Evaluation.
   - Child: responses, communication, refusals and challenging behaviour as counts; engagement and mood by momentary time
     sampling every 2 minutes (LeBlanc et al. 2020; Carnett et al. 2022).
   The database takes the child and therapist from the appointment and calculates every score (data.scores). */
'use strict';

const OBS_SKILLS = [
  ['rapport', 'الألفة والاحترام', 'Rapport and respect', { refusal: ['تجاهل رفض الطفل', "Ignored the child's refusal"], tone: ['نبرة جافة أو حادة', 'Flat or harsh tone'], interest: ['لم يتبع اهتمام الطفل', "Missed the child's interest"] }],
  ['instruction', 'التعليمة (SD)', 'Instruction (SD)', { attention: ['دون انتباه الطفل', 'No attention first'], unclear: ['غير واضحة أو مكررة', 'Unclear or repeated'], wait: ['لم ينتظر الاستجابة', 'Did not wait'] }],
  ['prompt', 'التلقين', 'Prompting', { much: ['مساعدة أكثر من اللازم', 'Too much help'], little: ['قليل أو متأخر', 'Too little or late'], fade: ['لم يُخفَّف', 'Not faded'] }],
  ['reinforce', 'التعزيز', 'Reinforcement', { late: ['متأخر', 'Late'], weak: ['غير محفِّز', 'Not motivating'], wrong: ['عزّز استجابة خاطئة', 'Wrong response reinforced'] }],
  ['correct', 'تصحيح الخطأ', 'Error correction', { none: ['لم يصحح', 'Not corrected'], steps: ['خطوات غير صحيحة', 'Wrong steps'], retry: ['دون محاولة ثانية', 'No second try'] }],
  ['behaviour', 'دعم السلوك', 'Behaviour support', { plan: ['خارج الخطة', 'Not as planned'], prevent: ['لم يستبق السلوك', 'No prevention'], fed: ['عزّز السلوك', 'Reinforced the behaviour'] }],
  ['natural', 'التعليم الطبيعي والتعميم', 'Natural teaching', { missed: ['فرصة ضائعة', 'Missed chance'], same: ['مواد مكررة', 'Same materials only'] }],
  ['data', 'تسجيل البيانات', 'Data recording', { late: ['سجّل متأخرًا', 'Recorded late'], score: ['نتيجة غير صحيحة', 'Wrong score'], level: ['مستوى التلقين ناقص', 'Prompt level missing'] }],
];
const OBS_CHILD = [['ind', 'استجابة مستقلة', 'Independent', 'ok'], ['prm', 'بتلقين', 'Prompted', 'soon'], ['err', 'خطأ أو دون استجابة', 'Error or none', 'bad'],
  ['com', 'تواصل تلقائي', 'Communicated', ''], ['ref', 'رفض أو ابتعد', 'Refused', ''], ['chb', 'سلوك تحدٍّ', 'Challenging', '']];
const OBS_MOOD = [['happy', 'سعيد', 'Happy'], ['calm', 'هادئ', 'Calm'], ['upset', 'منزعج', 'Upset']];
const OBS_ITEMS = [['goals', 'الأهداف وفق خطة هذه الجلسة', "Goals match this session's plan"], ['ready', 'المواد والمعززات جاهزة', 'Materials and reinforcers ready'],
  ['level', 'صعوبة المهام تناسب الطفل', 'Task difficulty suits the child'], ['pace', 'إيقاع الجلسة مناسب', 'Suitable pace'], ['safe', 'المكان آمن والطفل تحت النظر', 'Safe room, child always in view']];
const OBS_BST = [['instruction', 'شرح', 'Explained'], ['modeling', 'نمذجة', 'Modelled'], ['rehearsal', 'تدريب عملي', 'Practised'], ['feedback', 'تغذية راجعة', 'Gave feedback']];
const OBS_EVERY = 120, OBS_FIRST = 60, OBS_WINDOW = 30; // seconds: a check every 2 minutes, answered within 30 seconds or counted as missed

const obsIs = (s) => s.form_code === 'F11' && s.data?.type === 'observation' && Array.isArray(s.data?.taps);
const obsCan = () => !!S.forms.F11 && (S.forms.F11.submit_roles || []).some((r) => has(r));
const obsName = (list, k) => { const x = list.find((y) => y[0] === k); return x ? L(x[1], x[2]) : esc(k); };
const obsWhy = (k, r) => { const x = OBS_SKILLS.find((y) => y[0] === k)?.[3][r]; return x ? L(x[0], x[1]) : ''; };
const obsStaff = (id) => { const x = (S.staff || []).find((y) => y.id === id); return x ? esc(T(x.full_name_ar, x.full_name_en || x.full_name_ar)) : '—'; };
const obsKid = (id, no) => { const c = (S.cases || []).find((x) => x.client_id === id); return c ? esc(T(c.name_ar || '', c.name_en || c.name_ar || '') || c.client_no) : `<span class="ltr">${esc(no || '')}</span>`; };
const obsClock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const obsHM = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const obsDay = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
/* A session can be observed from 15 minutes before it starts until it ends (the database allows 15 minutes more) */
const obsOpen = (a) => { const n = Date.now(); return n >= +new Date(a.start_at) - 9e5 && n < +new Date(a.end_at); };
const obsPct = (ok, no) => (ok + no ? Math.round((100 * ok) / (ok + no)) : null);
const obsShow = (x) => x == null ? '—' : `<b class="ltr" ${x < 80 ? 'style="color:var(--bad)"' : ''}>${x}%</b>`;

/* The observation in progress stays on this device until it is sent, so a locked phone or a reload loses nothing. */
const OBS = {
  key: () => `scadd_obs_${S.ctx.staff.id}`,
  get() { try { return JSON.parse(localStorage.getItem(this.key()) || 'null'); } catch (e) { return null; } },
  set(o) { try { localStorage.setItem(this.key(), JSON.stringify(o)); } catch (e) { /* storage off: the screen still works */ } },
  clear() { localStorage.removeItem(this.key()); },
};

/* Same rules as observation_score() in the database, for the live and review screens */
function obsScore(d) {
  const n = (k, v) => d.taps.filter((t) => t.k === k && (v === undefined || t.v === v)).length;
  const skills = {}; OBS_SKILLS.forEach(([k]) => { const ok = n(k, 1), no = n(k, 0); if (ok + no) skills[k] = { ok, no, pct: obsPct(ok, no) }; });
  const teach = Object.entries(skills).filter(([k]) => k !== 'data').map(([, x]) => x);
  const sum = (f) => teach.reduce((a, x) => a + x[f], 0);
  const child = Object.fromEntries(OBS_CHILD.map(([k]) => [k, n(k)])); const c = d.checks || [];
  return { skills, clinical: obsPct(sum('ok'), sum('no')), recording: skills.data?.pct ?? null, child: { ...child, checks: c.length, independent: obsPct(child.ind, child.prm + child.err),
    engaged: c.length ? Math.round((100 * c.filter((x) => x.e).length) / c.length) : null, happy: c.length ? Math.round((100 * c.filter((x) => x.m === 'happy').length) / c.length) : null, upset: c.length ? Math.round((100 * c.filter((x) => x.m === 'upset').length) / c.length) : null },
    minutes: Math.max(1, Math.round((new Date(d.ended_at) - new Date(d.started_at)) / 60000)) };
}

/* ---------------- 1. the scheduled sessions ---------------- */
async function viewObserve(v, id) {
  if (!obsCan()) { v.innerHTML = `<div class="card">${L('هذه الشاشة للمشرفين.', 'This screen is for supervisors.')}</div>`; return; }
  await loadCases();
  const live = OBS.get();
  if (id && live && live.appointment_id === id) return live.ended_at ? viewObsReview(v) : viewObsLive(v, live);
  const me = S.ctx.staff.id; const from = new Date(); from.setHours(0, 0, 0, 0); const to = new Date(from); to.setDate(to.getDate() + 1);
  const [ap, sent] = await Promise.all([
    sb.from('appointment').select('id,kind,client_id,staff_ids,supervisor_id,room,start_at,end_at,status').in('kind', ['session', 'supervision']).neq('status', 'cancelled').gte('start_at', from.toISOString()).lt('start_at', to.toISOString()).order('start_at').limit(500),
    sb.from('submissions').select('id,data,status').eq('form_code', 'F11').eq('submitted_by', me).gte('created_at', from.toISOString()).limit(100),
  ]);
  if (ap.error) throw ap.error;
  const all = ap.data || []; const done = Object.fromEntries((sent.data || []).filter((s) => s.status !== 'cancelled' && s.data?.appointment_id).map((s) => [s.data.appointment_id, s.id]));
  const mineKids = new Set((S.cases || []).filter((c) => c.my_role === 'supervisor').map((c) => c.client_id));
  const isMine = (a) => a.supervisor_id === me || mineKids.has(a.client_id);
  const planned = (a) => all.some((b) => b.kind === 'supervision' && b.client_id && b.client_id === a.client_id && b.start_at < a.end_at && b.end_at > a.start_at && ((b.staff_ids || []).includes(me) || b.supervisor_id === me));
  const list = all.filter((a) => a.kind === 'session' && a.client_id && (a.staff_ids || []).length && !a.staff_ids.includes(me));
  if (id) {
    const a = list.find((x) => x.id === id); if (a && !done[id] && obsOpen(a) && !live) return obsStart(a, live);
    toast(L(...(done[id] ? ERRORS.OBS_DONE : live ? ['أرسل الملاحظة المفتوحة أو احذفها أولًا.', 'Send or discard the open observation first.'] : a ? ['تبدأ الملاحظة أثناء الجلسة، أو قبلها بربع ساعة على الأكثر.', 'You can observe during the session, or up to 15 minutes before it.'] : ERRORS.OBS_SESSION)), true);
  }
  const wide = has('GM', 'PD') && list.some((a) => !isMine(a)); let scope = wide && !list.some(isMine) ? 'all' : 'mine', q = '';
  v.innerHTML = `<div class="page-head"><div><h1>${L('ملاحظة جلسة', 'Observe a session')}</h1>
      <p class="muted" style="margin:2px 0 0">${L('اضغط «ابدأ الملاحظة» عند جلسة جارية، وسجّل ما تراه بلمسة واحدة.', 'Press Observe on a running session, then record what you see with one tap.')}</p></div>
      <div class="row"><a class="btn" href="#/forms/F11/other">${LI('تغذية راجعة دون ملاحظة', 'Feedback without an observation')}</a></div></div>
    ${live ? `<div class="card" id="obLive" style="margin-bottom:14px;border-color:#b9cdf2;background:#f6f9ff"><h3>${live.ended_at ? L('ملاحظة لم تُرسل بعد', 'An observation is not sent yet') : L('ملاحظة جارية', 'Observation in progress')}</h3>
      <p style="margin:0">${obsKid(live.client_id, live.client_id_no)} <span class="muted">· ${obsStaff(live.staff)} · <span class="ltr">${obsHM(live.started_at)}</span></span></p>
      <div class="row" style="margin-top:10px"><a class="btn primary" href="#/observe/${live.appointment_id}">${LI('متابعة', 'Continue')}</a><button class="btn bad" id="obDrop">${LI('حذف', 'Discard')}</button></div></div>` : ''}
    ${wide ? `<div class="row" style="margin-bottom:14px"><nav class="seg" style="margin:0"><a href="#" data-sc="mine">${L('أطفالي', 'My children')}</a><a href="#" data-sc="all">${L('كل الجلسات', 'All sessions')}</a></nav><input type="search" id="obQ" style="max-width:260px" placeholder="${esc(T('طفل أو معالج', 'Child or therapist'))}"></div>` : ''}
    <div id="obL"></div>`;
  /* Rows are the ones "My day" uses on the home page */
  const row = (a) => { const can = !done[a.id] && obsOpen(a); const go = `<span class="go">${LANG === 'en' ? '›' : '‹'}</span>`;
    return `<a href="${done[a.id] ? '#/sub/' + done[a.id] : can ? '#/observe/' + a.id : '#/cal'}" ${can ? `data-ob="${a.id}"` : ''} data-row><span class="dot" style="background:${CAL_KINDS.session[2]}"></span><span><b class="ltr">${obsHM(a.start_at)}–${obsHM(a.end_at)}</b> ${obsKid(a.client_id)} <span class="muted">· ${a.staff_ids.map(obsStaff).join(T('، ', ', '))}${a.room ? ` · ${esc(a.room)}` : ''}${planned(a) ? ` · ${L('ملاحظة مخططة', 'observation planned')}` : ''}${done[a.id] ? ` · ${L('تمت الملاحظة', 'observed')}` : ''}</span></span>
      ${can ? `<span class="row" style="margin-inline-start:auto;flex:none"><button class="btn small primary" tabindex="-1">${LI('ابدأ الملاحظة', 'Observe')}</button></span>` : go}</a>`; };
  const draw = () => {
    const t = q.trim().toLowerCase(); const now = Date.now();
    const rows = list.filter((a) => (scope === 'all' || isMine(a)) && (!t || `${obsKid(a.client_id)} ${a.staff_ids.map(obsStaff).join(' ')}`.toLowerCase().includes(t)));
    const g = [[L('الآن', 'Now'), rows.filter((a) => +new Date(a.start_at) <= now && now < +new Date(a.end_at))], [L('لاحقًا اليوم', 'Later today'), rows.filter((a) => +new Date(a.start_at) > now)], [L('انتهت', 'Finished'), rows.filter((a) => +new Date(a.end_at) <= now)]];
    $('#obL').innerHTML = rows.length ? g.filter(([, l]) => l.length).map(([h, l]) => `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${h} <span class="muted" style="font-weight:400">· ${l.length}</span></h2><div class="needs">${l.map(row).join('')}</div></div>`).join('') : `<div class="card allclear">${L('لا جلسات لأطفالك اليوم.', 'No sessions for your children today.')}</div>`;
    v.querySelectorAll('[data-sc]').forEach((x) => x.classList.toggle('on', x.dataset.sc === scope));
    $('#obL').querySelectorAll('[data-ob]').forEach((b) => (b.onclick = (e) => { e.preventDefault(); obsStart(list.find((a) => a.id === b.dataset.ob), live); }));
  };
  v.querySelectorAll('[data-sc]').forEach((x) => (x.onclick = (e) => { e.preventDefault(); scope = x.dataset.sc; draw(); }));
  if ($('#obQ')) $('#obQ').oninput = (e) => { q = e.target.value; draw(); };
  if ($('#obDrop')) $('#obDrop').onclick = (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = '1'; b.innerHTML = LI('اضغط مرة أخرى للحذف', 'Press again to discard'); return; } OBS.clear(); viewObserve(v); };
  draw();
}
function obsStart(a, live) {
  if (live) return toast(L('أرسل الملاحظة المفتوحة أو احذفها أولًا.', 'Send or discard the open observation first.'), true);
  const c = (S.cases || []).find((x) => x.client_id === a.client_id);
  OBS.set({ type: 'observation', appointment_id: a.id, client_id: a.client_id, client_id_no: c?.client_no || null, staff: a.staff_ids[0], started_at: new Date().toISOString(), ended_at: null, taps: [], checks: [], notes: [], items: {}, praise: [], focus: [], bst: [], note: '' });
  if (location.hash === '#/observe/' + a.id) return route();
  if (location.hash.startsWith('#/forms/F11/')) { NAV.pop(); location.replace('#/observe/' + a.id); } else location.hash = '#/observe/' + a.id; // a link that starts an observation is not a step to go back to
}

/* ---------------- 2. the live screen ---------------- */
function viewObsLive(v, o) {
  const secs = () => Math.max(0, (Date.now() - new Date(o.started_at)) / 1000);
  v.innerHTML = `<div class="ob-live" role="region" aria-label="${esc(T('ملاحظة مباشرة', 'Live observation'))}">
    <div class="page-head"><a class="btn small ob-back" href="#/observe" aria-label="${esc(T('رجوع', 'Back'))}">${LANG === 'en' ? '‹' : '›'}</a><div class="ob-who"><h1>${obsKid(o.client_id, o.client_id_no)}</h1><p class="muted" style="margin:2px 0 0">${obsStaff(o.staff)} · <span class="ltr" id="obT">00:00</span></p></div>
      <div class="row"><button class="btn" id="obN">${LI('ملاحظة', 'Note')}</button><button class="btn primary" id="obEnd">${LI('إنهاء', 'Finish')}</button></div></div>
    <div class="card ob-check" id="obC"><b id="obCl"></b><span class="spacer"></span><div class="bk-chips">${[['1', 'مندمج', 'Engaged'], ['0', 'غير مندمج', 'Not engaged']].map(([k, a, e]) => `<button data-e="${k}">${L(a, e)}</button>`).join('')}</div><div class="bk-chips">${OBS_MOOD.map(([k, a, e]) => `<button data-m="${k}">${L(a, e)}</button>`).join('')}</div></div>
    <div class="grid g2 ob-cols"><section class="card ob-pane"><h2 style="margin-top:0">${L('المعالج', 'Therapist')}</h2><div class="checklist">${OBS_SKILLS.map(([k, a, e]) => `<div class="item"><span>${L(a, e)}</span><span class="opts"><button class="btn no" data-k="${k}" data-v="0" aria-label="${esc(T(a + ': خطأ', e + ': error'))}">✗ <b></b></button><button class="btn ok" data-k="${k}" data-v="1" aria-label="${esc(T(a + ': صحيح', e + ': correct'))}">✓ <b></b></button></span></div>`).join('')}</div></section>
      <section class="ob-kid"><div class="vital">${OBS_CHILD.map(([k, a, e]) => `<button data-k="${k}"><b>0</b><span>${L(a, e)}</span></button>`).join('')}</div></section></div>
    <div class="card ob-foot"><div id="obW" class="bk-chips"></div><button class="btn" id="obU" disabled>${LI('تراجع', 'Undo')}</button></div></div>`;
  $('.ob-live', v).style.setProperty('--ob-bar', ($('.topbar')?.offsetHeight || 0) + 'px'); // phone: what the page header takes
  const box = $('.ob-live', v); let part = {}, lock = null; const save = () => OBS.set(o);
  const paint = () => {
    box.querySelectorAll('[data-k]').forEach((b) => { const n = o.taps.filter((t) => t.k === b.dataset.k && (b.dataset.v === undefined || t.v === +b.dataset.v)).length; $('b', b).textContent = n || (b.dataset.v === undefined ? '0' : ''); b.classList.toggle('on', n > 0 && b.dataset.v !== undefined); });
    $('#obU').disabled = !o.taps.length;
    const last = o.taps[o.taps.length - 1]; const why = last && last.v === 0 ? OBS_SKILLS.find((x) => x[0] === last.k)[3] : null;
    $('#obW').innerHTML = why ? `<span class="muted">${obsName(OBS_SKILLS, last.k)}:</span>${Object.entries(why).map(([r, t]) => `<button data-r="${r}" class="${last.r === r ? 'on' : ''}">${L(...t)}</button>`).join('')}` : `<span class="muted hint">${o.taps.length ? '' : L('المس ✓ أو ✗ عند كل موقف تراه', 'Tap ✓ or ✗ each time you see it')}</span>`;
    $('#obW').querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { last.r = last.r === b.dataset.r ? undefined : b.dataset.r; save(); paint(); }));
  };
  box.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
    o.taps.push({ s: Math.round(secs()), k: b.dataset.k, ...(b.dataset.v === undefined ? {} : { v: +b.dataset.v }) }); save(); paint();
    b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); if (navigator.vibrate) navigator.vibrate(12);
  }));
  $('#obU').onclick = () => { o.taps.pop(); save(); paint(); };
  /* momentary time sample: what the child is doing at the moment of the prompt */
  const slot = () => { const s = secs() - OBS_FIRST; if (s < 0) return null; const i = Math.floor(s / OBS_EVERY); return { i, late: s - i * OBS_EVERY }; };
  const due = () => { const x = slot(); return x && x.late < OBS_WINDOW && !o.checks.some((c) => c.i === x.i) ? x.i : null; };
  let was = null;
  const tick = () => {
    if (!box.isConnected) { clearInterval(timer); if (lock) lock.release().catch(() => {}); return; }
    $('#obT').textContent = obsClock(secs()); const d = due();
    if (d !== was) { part = {}; was = d; if (d !== null && navigator.vibrate) navigator.vibrate([60, 60, 60]); }
    $('#obC').classList.toggle('due', d !== null); $('#obC').querySelectorAll('button').forEach((b) => { b.disabled = d === null; b.classList.toggle('on', d !== null && (b.dataset.e !== undefined ? part.e === +b.dataset.e : part.m === b.dataset.m)); });
    const x = slot(); const next = x ? OBS_EVERY - x.late : OBS_FIRST - secs();
    $('#obCl').innerHTML = d !== null ? L('الطفل الآن', 'The child right now') : `${L('النظرة التالية إلى الطفل بعد', 'Next look at the child in')} <span class="ltr">${obsClock(Math.max(0, next))}</span>`;
  };
  $('#obC').querySelectorAll('button').forEach((b) => (b.onclick = () => {
    const i = due(); if (i === null) return; if (b.dataset.e !== undefined) part.e = +b.dataset.e; else part.m = b.dataset.m;
    if (part.e !== undefined && part.m) { o.checks.push({ i, s: Math.round(secs()), e: part.e, m: part.m }); save(); } tick();
  }));
  const timer = setInterval(tick, 500);
  $('#obN').onclick = () => {
    const at = Math.round(secs());
    modal(`<h2>${L('ملاحظة', 'Note')} <span class="muted ltr">${obsClock(at)}</span></h2><textarea id="obNt" placeholder="${esc(T('ما شاهدته أو سمعته', 'What you saw or heard'))}"></textarea><div class="row" style="margin-top:10px"><button class="btn primary" id="obNs">${LI('حفظ', 'Save')}</button><button class="btn" id="obNx">${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#obNt').focus(); $('#obNx').onclick = closeModal; $('#obNs').onclick = () => { const t = $('#obNt').value.trim(); if (t) { o.notes.push({ s: at, t }); save(); } closeModal(); };
  };
  $('#obEnd').onclick = () => {
    if (!o.taps.some((t) => t.v !== undefined)) return toast(L(...ERRORS.OBS_EMPTY), true);
    o.ended_at = new Date().toISOString(); const sc = obsScore(o); const w = Object.entries(sc.skills);
    o.praise = w.filter(([, x]) => x.pct >= 90 && x.ok >= 3).map(([k]) => k).slice(0, 3); o.focus = w.filter(([, x]) => x.pct < 90).sort((a, b) => a[1].pct - b[1].pct).map(([k]) => k).slice(0, 2);
    save(); clearInterval(timer); if (lock) lock.release().catch(() => {}); viewObsReview(v);
  };
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => {});
  paint(); tick();
}

/* ---------------- 3. review and send ---------------- */
function viewObsReview(v, existing) {
  const o = existing ? { items: {}, praise: [], focus: [], bst: [], notes: [], checks: [], note: '', ...structuredClone(existing.data) } : OBS.get();
  if (!o) return viewObserve(v);
  const save = () => { if (!existing) OBS.set(o); }; const day = obsDay(o.started_at);
  const render = () => {
    const sc = obsScore(o); const low = [sc.clinical, sc.recording].some((x) => x !== null && x < 90);
    const need = Object.entries(sc.skills).filter(([k, x]) => x.no && !o.taps.some((t) => t.k === k && t.v === 0 && t.r)).map(([k]) => k);
    if (!o.next_date || (low && o.next_date > addDays(day, 14))) o.next_date = addDays(day, low ? 14 : 30);
    const pick = (name, list, sel) => `<div class="choice">${list.map(([k, a, e]) => `<label class="${sel.includes(k) ? 'on' : ''}"><input type="checkbox" data-p="${name}" value="${k}" ${sel.includes(k) ? 'checked' : ''}>${L(a, e)}</label>`).join('')}</div>`;
    const seen = OBS_SKILLS.filter(([k]) => sc.skills[k]);
    v.innerHTML = `<div class="page-head"><div><h1>${L('راجع وأرسل', 'Review and send')}</h1><p class="muted" style="margin:2px 0 0">${obsKid(o.client_id, o.client_id_no)} · ${obsStaff(o.staff)} · <span class="ltr">${day} ${obsHM(o.started_at)}–${obsHM(o.ended_at)}</span></p></div>
        ${existing ? '' : `<div class="row"><button class="btn" id="obB">${LI('العودة إلى الملاحظة', 'Back to observing')}</button></div>`}</div>
      ${obsTiles(sc)}
      <div class="grid g2 ob-2"><div>
        <div class="card"><h2 style="margin-top:0">${L('أداء المعالج', 'Therapist performance')}</h2>${obsBars(sc, o)}
          ${need.map((k) => `<div class="note warn keep ob-need"><p style="margin:0 0 8px">${L('ما الخطأ؟', 'What went wrong?')} <b>${obsName(OBS_SKILLS, k)}</b></p><div class="bk-chips">${Object.entries(OBS_SKILLS.find((x) => x[0] === k)[3]).map(([r, t]) => `<button data-need="${k}" data-r="${r}">${L(...t)}</button>`).join('')}</div></div>`).join('')}
          <details class="bk-more ob-log"><summary>${L(`كل ما سُجّل (${o.taps.length})`, `Everything recorded (${o.taps.length})`)}</summary>${o.taps.map((t, i) => `<div class="kvr"><span class="ltr">${obsClock(t.s)}</span><b>${t.v === undefined ? obsName(OBS_CHILD, t.k) : `${obsName(OBS_SKILLS, t.k)} ${t.v ? '✓' : '✗'} ${t.r ? obsWhy(t.k, t.r) : ''}`}</b><button class="btn small" data-del="${i}">${LI('حذف', 'Remove')}</button></div>`).join('')}</details></div>
        <div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('الجلسة عمومًا', 'The session overall')}</h2><div class="checklist">${OBS_ITEMS.map(([k, a, e]) => `<div class="item"><span>${L(a, e)}</span><span class="opts">${[['ok', '✓'], ['no', '✗'], ['na', T('لم أره', 'Not seen')]].map(([x, t]) => `<label class="${x} ${o.items[k] === x ? 'on' : ''}"><input type="radio" name="it_${k}" data-it="${k}" value="${x}">${t}</label>`).join('')}</span></div>`).join('')}</div></div></div>
      <div class="card form"><h2 style="margin:0">${L('التغذية الراجعة للمعالج', 'Feedback to the therapist')}</h2>
        <div class="field"><label class="lbl">${L('أحسنت في', 'Done well')}</label>${pick('praise', seen, o.praise)}</div>
        <div class="field"><label class="lbl">${L('نعمل على', 'Work on next')}</label>${pick('focus', seen, o.focus)}</div>
        <div class="field"><label class="lbl">${L('كيف درّبته الآن', 'How you trained it today')}</label>${pick('bst', OBS_BST, o.bst)}</div>
        <div class="field"><label class="lbl" for="obX">${L('كلمة للمعالج (اختياري)', 'A word to the therapist (optional)')}</label><textarea id="obX">${esc(o.note || '')}</textarea></div>
        <div class="field"><label class="lbl" for="obD">${L('الملاحظة التالية', 'Next observation')}</label><input type="date" id="obD" min="${day}" ${low ? `max="${addDays(day, 14)}"` : ''} value="${o.next_date}">${low ? `<div class="sub" style="margin-top:4px">${L('خلال 14 يومًا لأن النتيجة أقل من 90%.', 'Within 14 days, because a result is under 90%.')}</div>` : ''}</div>
        <div class="row"><button class="btn primary" id="obS">${LI('إرسال إلى المعالج', 'Send to the therapist')}</button></div></div></div>`;
    v.querySelectorAll('[data-need]').forEach((b) => (b.onclick = () => { o.taps.find((t) => t.k === b.dataset.need && t.v === 0).r = b.dataset.r; save(); render(); }));
    v.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { o.taps.splice(+b.dataset.del, 1); save(); render(); $('.ob-log', v).open = true; }));
    v.querySelectorAll('[data-it]').forEach((x) => (x.onchange = () => { o.items[x.dataset.it] = x.value; save(); x.closest('.opts').querySelectorAll('label').forEach((l) => l.classList.toggle('on', l.contains(x))); }));
    v.querySelectorAll('[data-p]').forEach((x) => (x.onchange = () => { const l = o[x.dataset.p]; if (x.checked) l.push(x.value); else l.splice(l.indexOf(x.value), 1); save(); x.closest('label').classList.toggle('on', x.checked); }));
    $('#obX').oninput = (e) => { o.note = e.target.value; save(); }; $('#obD').onchange = (e) => { o.next_date = e.target.value; save(); };
    if ($('#obB')) $('#obB').onclick = () => { o.ended_at = null; save(); viewObsLive(v, o); };
    $('#obS').onclick = async (e) => {
      const b = e.currentTarget; if (need.length) { toast(L(...ERRORS.OBS_REASON), true); $('.ob-need', v).scrollIntoView({ block: 'center' }); return; }
      if (sc.clinical === null && sc.recording === null) return toast(L(...ERRORS.OBS_EMPTY), true);
      if (OBS_ITEMS.some(([k]) => !o.items[k])) { toast(L('أجب عن بنود «الجلسة عمومًا»', 'Answer the items under "The session overall"'), true); $('.checklist', v).scrollIntoView({ block: 'center' }); return; }
      b.disabled = true; const { scores, ...data } = o; data.observation_date = day; data.date = existing ? o.date : today();
      try { const s = existing ? await rpc('resubmit', { p_id: existing.id, p_data: data }) : await rpc('submit_form', { p_form: 'F11', p_data: data }); if (!existing) OBS.clear();
        toast(L('أُرسلت الملاحظة إلى المعالج', 'Observation sent to the therapist')); location.hash = '#/sub/' + s.id;
      } catch (x) { b.disabled = false; toast(errMsg(x), true); }
    };
  };
  render(); window.scrollTo(0, 0);
}

/* ---------------- result, shown to the supervisor and the therapist ---------------- */
function obsTiles(sc) {
  const show = (x) => x === null ? '—' : `<span class="ltr" ${x < 80 ? 'style="color:var(--bad)"' : ''}>${x}%</span>`; const t = (ar, en, val, note) => `<div class="tile"><div class="l">${L(ar, en)}</div><div class="v">${val}</div><div class="n">${note}</div></div>`; const c = sc.child;
  return `<div class="grid g4 ob-tiles">${t('أداء المعالج', 'Therapist performance', show(sc.clinical), L('الصحيح من كل ما سُجّل', 'correct of all recorded'))}${t('تسجيل البيانات', 'Data recording', show(sc.recording), sc.recording === null ? L('لم يُلاحظ', 'not observed') : L('الصحيح من كل ما سُجّل', 'correct of all recorded'))}
    ${t('اندماج الطفل', 'Child engaged', c.engaged === null ? '—' : `<span class="ltr">${c.engaged}%</span>`, `${L('عدد النظرات', 'Checks')}: ${c.checks}`)}${t('استجابات مستقلة', 'Independent responses', c.independent === null ? '—' : `<span class="ltr">${c.independent}%</span>`, `${L('عدد الاستجابات', 'Responses')}: ${c.ind + c.prm + c.err}`)}</div>`;
}
function obsBars(sc, d) {
  return OBS_SKILLS.filter(([k]) => sc.skills[k]).map(([k, a, e]) => { const x = sc.skills[k]; const why = [...new Set(d.taps.filter((t) => t.k === k && t.v === 0 && t.r).map((t) => t.r))];
    return `<div class="ob-bar"><div><b>${L(a, e)}</b><span class="ltr">${x.ok}/${x.ok + x.no}</span>${obsShow(x.pct)}</div><div class="progress"><div style="width:${x.pct}%"></div></div>${why.length ? `<div class="sub">✗ ${why.map((r) => obsWhy(k, r)).join(T('، ', ', '))}</div>` : ''}</div>`; }).join('');
}
function obsResult(s) {
  const d = s.data, sc = d.scores || obsScore(d), c = sc.child; const names = (list, l) => (l || []).map((k) => obsName(list, k)).join(T('، ', ', ')) || '—';
  const kv = (ar, en, val) => `<div class="kvr"><span>${L(ar, en)}</span><b>${val}</b></div>`; const pc = (x) => x === null || x === undefined ? '—' : `<span class="ltr">${x}%</span>`;
  return `<div style="margin-top:14px">${obsTiles(sc)}</div>
    ${[sc.clinical, sc.recording].some((x) => x !== null && x < 80) ? `<div class="note warn keep">${L('أقل من 80%: درّب المعالج على المهارات المطلوبة قبل تغيير خطة الطفل.', "Under 80%: train these skills before changing the child's plan.")}</div>` : ''}
    <div class="grid g2 ob-2"><div><div class="card"><h2 style="margin-top:0">${L('أداء المعالج', 'Therapist performance')}</h2>${obsBars(sc, d)}</div>
      <div class="card"><h2 style="margin-top:0">${L('التغذية الراجعة', 'Feedback')}</h2>${kv('أحسنت في', 'Done well', names(OBS_SKILLS, d.praise))}${kv('نعمل على', 'Work on next', names(OBS_SKILLS, d.focus))}${kv('كيف دُرّب', 'How it was trained', names(OBS_BST, d.bst))}${kv('الملاحظة التالية', 'Next observation', `<span class="ltr">${fmtDate(d.next_date)}</span>`)}${d.note ? `<p>${esc(d.note).replace(/\n/g, '<br>')}</p>` : ''}</div></div>
      <div><div class="card"><h2 style="margin-top:0">${L('الجلسة', 'Session')}</h2>${kv('الطفل', 'Child', obsKid(d.client_id, d.client_id_no))}${kv('المعالج', 'Therapist', obsStaff(d.staff))}${kv('وقت الملاحظة', 'Observed', `<span class="ltr">${fmtDate(d.observation_date)} ${obsHM(d.started_at)}–${obsHM(d.ended_at)}</span>`)}${kv('المدة', 'Length', L(`${sc.minutes} دقيقة`, `${sc.minutes} min`))}
        ${OBS_ITEMS.map(([k, a, e]) => kv(a, e, { ok: '✓', no: '<span style="color:var(--bad)">✗</span>', na: L('لم يُلاحظ', 'Not seen') }[d.items?.[k]] || '—')).join('')}</div>
      <div class="card"><h2 style="margin-top:0">${L('الطفل', 'Child')}</h2>${OBS_CHILD.map(([k, a, e]) => kv(a, e, c[k])).join('')}${kv('سعيد', 'Happy', pc(c.happy))}${kv('منزعج', 'Upset', pc(c.upset))}</div>
      ${(d.notes || []).length ? `<div class="card"><h2 style="margin-top:0">${L('ملاحظات أثناء الجلسة', 'Notes during the session')}</h2>${d.notes.map((n) => `<p style="margin:6px 0"><span class="ltr muted">${obsClock(n.s)}</span> ${esc(n.t)}</p>`).join('')}</div>` : ''}</div></div>`;
}

/* Evaluation results page: one row per therapist, then one per visit */
async function obsTable(box) {
  const { data, error } = await sb.from('submissions').select('id,form_code,submitted_by,subject_staff,data,status,record_date').eq('form_code', 'F11').order('record_date', { ascending: false }).limit(500);
  if (error) throw error;
  const rows = (data || []).filter((s) => obsIs(s) && s.data.scores && s.status !== 'cancelled'); if (!rows.length) { box.innerHTML = ''; return; }
  const by = {}; rows.forEach((r) => (by[r.subject_staff] = by[r.subject_staff] || []).push(r));
  const avg = (l, f) => { const x = l.map(f).filter((y) => y !== null && y !== undefined); return x.length ? Math.round(x.reduce((a, b) => a + b, 0) / x.length) : null; };
  const weak = (l) => { const x = OBS_SKILLS.map(([k]) => { const ok = l.reduce((a, r) => a + (r.data.scores.skills[k]?.ok || 0), 0), no = l.reduce((a, r) => a + (r.data.scores.skills[k]?.no || 0), 0); return [k, obsPct(ok, no)]; }).filter((y) => y[1] !== null && y[1] < 90).sort((a, b) => a[1] - b[1])[0]; return x ? `${obsName(OBS_SKILLS, x[0])} ${obsShow(x[1])}` : '—'; };
  const H = (l) => `<tr>${l.map((x) => `<th>${L(...x)}</th>`).join('')}</tr>`; const A = ['المعالج', 'Therapist'], P = ['الأداء', 'Performance'], D = ['تسجيل البيانات', 'Data'], E = ['اندماج الطفل', 'Child engaged'];
  box.innerHTML = `<h3 class="section">${L('ملاحظات الجلسات حسب المعالج', 'Session observations by therapist')}</h3><div class="card"><div class="tbl"><table>${H([A, ['الزيارات', 'Visits'], P, D, ['أضعف مهارة', 'Weakest skill']])}
      ${Object.entries(by).map(([id, l]) => `<tr><td><b>${obsStaff(id)}</b></td><td>${l.length}</td><td>${obsShow(avg(l, (r) => r.data.scores.clinical))}</td><td>${obsShow(avg(l, (r) => r.data.scores.recording))}</td><td>${weak(l)}</td></tr>`).join('')}</table></div></div>
    <h3 class="section">${L('كل ملاحظات الجلسات', 'All session observations')}</h3><div class="card"><div class="tbl"><table>${H([['التاريخ', 'Date'], A, P, D, E, ['المشرف', 'Supervisor'], ['الحالة', 'Status']])}
      ${rows.map((r) => { const c = r.data.scores; return `<tr class="click" data-obs="${r.id}"><td class="ltr" style="white-space:nowrap">${fmtDate(r.data.observation_date)}</td><td>${obsStaff(r.subject_staff)}</td><td>${obsShow(c.clinical)}</td><td>${obsShow(c.recording)}</td><td>${c.child.engaged === null ? '—' : `<span class="ltr">${c.child.engaged}%</span>`}</td><td>${obsStaff(r.submitted_by)}</td><td>${badge(r.status)}</td></tr>`; }).join('')}</table></div></div>`;
  box.querySelectorAll('[data-obs]').forEach((tr) => (tr.onclick = () => (location.hash = '#/sub/' + tr.dataset.obs)));
}
