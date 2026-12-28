/* SCADD Workspace — the figures on every job's screen (v0.58, GM 28 Dec 2026).
   One source (RPC role_board): each job gets its own children and people only, never money. Four rules:
   1. A figure is shown with what it is counted from. Nothing recorded reads "not recorded", never 0% and never "all clear".
   2. A goal is judged only from 3 sessions up, by the rules of the clinical standard; before that the screen says what is missing.
   3. The screen says what improves, what declines, and where the information stops, so the person knows what to do first.
   4. What waits for a person comes from alerts.js, not from here. */
'use strict';

const BD_DISC = { ABA: ['السلوك', 'Behaviour'], SP: ['النطق', 'Speech'], OT: ['العلاج الوظيفي', 'Occupational therapy'], TE: ['المعلمون', 'Teachers'] };
const BD_AREA = { MAND: ['الطلب', 'Mand'], TACT: ['التسمية', 'Tact'], LISTENER: ['مهارات المستمع', 'Listener responding'], VP_MTS: ['الإدراك البصري والمطابقة', 'Visual perceptual and matching'], PLAY: ['اللعب', 'Play'], SOCIAL: ['السلوك الاجتماعي', 'Social behaviour'],
  IMITATION: ['التقليد الحركي', 'Motor imitation'], ECHOIC: ['الصدى', 'Echoic'], VOCAL: ['السلوك الصوتي', 'Vocal behaviour'], LRFFC: ['السمة والوظيفة والفئة', 'Feature, function, class'], INTRAVERBAL: ['المحادثة اللفظية', 'Intraverbal'], GROUP: ['مهارات المجموعة', 'Group skills'],
  LINGUISTIC: ['التركيب اللغوي', 'Linguistic structure'], READING: ['القراءة', 'Reading'], WRITING: ['الكتابة', 'Writing'], MATH: ['الرياضيات', 'Math'], COOPERATION: ['التعاون', 'Cooperation'], SELF_CARE: ['العناية بالذات', 'Self-care'], MOTOR_FINE: ['الحركات الدقيقة', 'Fine motor'],
  MOTOR_GROSS: ['الحركات الكبيرة', 'Gross motor'], SAFETY: ['الصحة والسلامة', 'Health and safety'], COMM_AAC: ['التواصل البديل', 'AAC'], sound: ['أصوات الكلام', 'Speech sounds'], rec: ['الفهم', 'Understanding'], exp: ['التعبير', 'Expression'], com: ['التواصل', 'Communication'],
  soc: ['اجتماعي', 'Social'], adl: ['مهارات يومية', 'Daily living'], fine: ['الحركات الدقيقة والكتابة', 'Fine motor and writing'], play: ['اللعب', 'Play'], part: ['المشاركة', 'Taking part'], read: ['القراءة', 'Reading'], write: ['الكتابة', 'Writing'], math: ['الحساب', 'Maths'], rout: ['روتين الصف', 'Classroom routine'] };
const BD_ST = { APPROVED: ['معتمد', 'Approved', 'b-approved'], PENDING: ['بانتظار الاعتماد', 'Waiting for approval', 'b-returned'], RETURNED: ['أُعيد للتعديل', 'Returned for changes', 'b-rejected'], MET: ['تحقق', 'Met', 'b-submitted'] };
/* How a goal moves: [Arabic, English, dot]. The words carry the meaning; the dot only repeats it. */
const BD_J = { lost: ['فقد مهارة كان يتقنها', 'Lost a mastered skill', 'act'], down: ['يتراجع', 'Declining', 'act'], flat: ['لا تقدم', 'Not progressing', 'soon'], held: ['افحصوا دقة التطبيق أولًا', 'Check how it is applied first', 'soon'], up: ['يتقدم', 'Improving', 'ok'], met: ['بلغ المعيار', 'Reached the criterion', 'ok'],
  steady: ['لا اتجاه واضح بعد', 'No clear direction yet', ''], graph: ['يُقرأ من الرسم مع المشرف', 'Read from the graph', ''], few: ['أقل من 3 جلسات، لا يُحكم عليه', 'Under 3 sessions, not judged', ''], none: ['لا بيانات جلسات بعد', 'No session data yet', ''] };
/* One state for a child: the worst goal leads; without a judged goal, the first missing step. */
const BD_KID = { down: ['يتراجع في هدف', 'Declining in a goal', 'act'], flat: ['لا يتقدم في هدف', 'Not progressing in a goal', 'soon'], up: ['يتقدم', 'Improving', 'ok'],
  closed: ['لم يُفتح إدخال البيانات له بعد', 'Data entry is not open yet', ''], nogoal: ['لا أهداف مُدخلة', 'No goals entered', ''], ret: ['أهدافه أُعيدت للتعديل', 'Goals returned for changes', ''], wait: ['أهدافه بانتظار الاعتماد', 'Goals waiting for approval', ''],
  norec: ['أهداف معتمدة دون سجل جلسات', 'Approved goals, no session records', ''], few: ['أقل من 3 جلسات لكل هدف', 'Under 3 sessions for each goal', ''], steady: ['لا اتجاه واضح بعد', 'No clear direction yet', ''] };
const BD_CHAIN = ['closed', 'nogoal', 'ret', 'wait', 'norec', 'few', 'steady'];

const bdGo = () => `<span class="go">${LANG === 'en' ? '›' : '‹'}</span>`;
const bdNm = (x) => T(x.ar || x.en || x.no || '', x.en || x.ar || x.no || '');
const bdKid = (k) => `<b><bdi>${esc(bdNm(k))}</bdi></b> <span class="muted ltr bd-nw">${esc(k.no || '')}</span>`;
const bdDay = (d) => (d ? fmtDate(String(d).slice(0, 10)) : '—');
const bdMove = (g) => (g.st !== 'APPROVED' ? null : g.m ? g.m.j : 'none');
const bdDot = (c) => `<i class="bd-dot ${c}"></i>`;
function bdState(k) {
  const c = k.clin; if (!c) return 'closed';
  const j = (c.goals || []).map(bdMove).filter(Boolean);
  if (j.some((x) => x === 'down' || x === 'lost')) return 'down';
  if (j.some((x) => x === 'flat' || x === 'held')) return 'flat';
  if (j.some((x) => x === 'up' || x === 'met')) return 'up';
  if (!j.length) return +c.waiting ? 'wait' : +c.returned ? 'ret' : +c.met ? 'up' : 'nogoal';
  return j.every((x) => x === 'none') ? 'norec' : j.some((x) => x === 'steady' || x === 'graph') ? 'steady' : 'few';
}
/* Sessions whose time is over: what is recorded, and what is not. */
const bdSes = (s) => { const rec = +s.held + +s.absent + +s.cancelled; return { ...s, rec, all: rec + +s.open }; };
const bdSum = (l) => bdSes(l.reduce((a, x) => { ['held', 'absent', 'cancelled', 'open', 'data', 'nodata'].forEach((k) => (a[k] = (a[k] || 0) + +(x.ses || {})[k] || 0)); return a; }, {}));
const bdOf = (n, of) => (+of ? T(`${n} من ${of}`, `${n} of ${of}`) : T('لا يوجد ما يُعدّ بعد', 'nothing to count yet'));
/* "n of N" with a bar. Without anything to count there is no bar and no percentage. */
const bdBar = (ar, en, n, of, none) => `<div class="bd-bar"><span>${L(ar, en)}</span><b>${esc(+of ? bdOf(n, of) : none || bdOf(n, of))}</b><i>${+of ? `<u style="width:${Math.round(100 * n / of)}%"></u>` : ''}</i></div>`;
const bdOld = (d) => !d || Date.now() - new Date(d + 'T00:00:00') > 183 * 864e5;
/* The last sessions of one goal, oldest on the left. The numbers are in the text beside it. */
function bdLine(m) {
  if (!m || (m.s || []).length < 2) return '';
  const top = m.u === '%' ? 100 : Math.max(...m.s, 1), X = (i) => 3 + i * 66 / (m.s.length - 1), Y = (v) => 21 - 18 * Math.min(v, top) / top;
  const tx = m.s.map((v) => v + (m.u === '%' ? '%' : '')).join(' → ');
  return `<svg class="bd-line" viewBox="0 0 72 24" width="72" height="24" role="img" aria-label="${esc(tx)}"><title>${esc(tx)}</title><path d="M3 21.5H69" stroke="var(--line-2)" stroke-width="1"/><polyline points="${m.s.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--brand)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(m.s.length - 1)}" cy="${Y(m.s[m.s.length - 1])}" r="3" fill="var(--brand)"/></svg>`;
}
const bdUnit = (u) => (u === '%' ? '%' : u === 'min' ? ' ' + T('د', 'min') : '');
function bdGoal(g, kid, by, go) {
  const j = bdMove(g), J = j && BD_J[j], [cv, ck] = (g.c || '').split('|'); const val = (cv || '').replace(/n$|min$/, (u) => (u === 'min' ? ' ' + T('د', 'min') : ' ' + T('مرات', 'times')));
  const sub = [L(...(BD_DISC[g.d] || [g.d, g.d])), g.k === 'RED' ? L('سلوك يُخفَّض', 'Behaviour to reduce') : BD_AREA[g.a] ? L(...BD_AREA[g.a]) : '', by ? `<bdi>${esc(by)}</bdi>` : '', cv ? L(`المعيار ${val} في ${ck} جلسات متتالية`, `criterion ${val} in ${ck} sessions in a row`) : ''].filter(Boolean).join(' · ');
  const S = BD_ST[g.st] || [g.st, g.st, ''];
  const tag = kid ? `<a ${go('#/cases/' + kid.id)}>` : '<div class="bd-row">';
  return `${tag}<span class="dot ${J ? J[2] : g.st === 'RETURNED' ? 'soon' : ''}"></span><span class="bd-g">${kid ? `${bdKid(kid)}<br>` : ''}<span dir="auto">${esc(T(g.ar || g.en || '—', g.en || g.ar || '—'))}</span><br><span class="muted">${sub}</span></span>
    <span class="bd-end"><span class="badge ${S[2]}">${L(S[0], S[1])}</span>${J ? `<span class="bd-mv">${g.m ? bdLine(g.m) : ''}<span>${L(J[0], J[1])}${g.m ? `<small>${L(`آخر نتيجة ${g.m.v}${bdUnit(g.m.u)} · ${g.m.n} جلسات`, `last ${g.m.v}${bdUnit(g.m.u)} · ${g.m.n} session${g.m.n === 1 ? '' : 's'}`)}</small>` : ''}</span></span>` : ''}</span>${kid ? bdGo() + '</a>' : '</div>'}`;
}
/* Time of the last comparison. Old figures are named as old. */
function bdWhen(at) {
  const old = !at || Date.now() - new Date(at) > 30 * 60e3;
  return `<p class="${old ? 'bad' : 'muted'}" style="margin:10px 0 0;font-size:13px">${old ? L('توقف التحديث، والأرقام كما كانت', 'Updating has stopped; the figures are from') : L('مُحدَّث حتى', 'Up to date as of')} <bdi>${at ? esc(new Date(at).toLocaleString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : '—'}</bdi></p>`;
}
const boardLoad = (sid) => rpc('role_board', sid ? { sid } : {});

/* ---------------- parts of a screen ---------------- */
function bdCount(d) { const n = {}; d.kids.forEach((k) => { const s = bdState(k); (n[s] = n[s] || []).push(k); }); const c = (k) => (n[k] || []).length; const judged = c('down') + c('flat') + c('up'); return { n, c, judged, all: d.kids.length }; }
/* The four numbers. A group with nobody judged shows a dash, because 0 would read as a result. */
function bdVitals(d, href) {
  const C = bdCount(d); const v = (k) => (C.judged ? C.c(k) : '—');
  const one = (k, n, ar, en, cls) => `<a ${href(k)}><b class="${n && n !== '—' ? cls : ''}">${n}</b><span>${L(ar, en)}</span></a>`;
  return `<div class="vital">${one('down', v('down'), 'يتراجعون في هدف', 'declining in a goal', 'bad')}${one('flat', v('flat'), 'لا يتقدمون في هدف', 'not progressing in a goal', 'bd-warn')}${one('up', v('up'), 'يتقدمون', 'improving', 'bd-ok')}
    ${one('unk', C.all - C.judged, `من ${C.all} لا يمكن الحكم على تقدمهم بعد`, `of ${C.all} cannot be judged yet`, '')}</div>`;
}
/* Where the information stops: the missing step for every child who cannot be judged yet. */
function bdStops(d, href) {
  const C = bdCount(d); const rows = BD_CHAIN.filter((k) => C.c(k));
  if (!rows.length) return '';
  return `<div class="needs">${rows.map((k) => `<a ${href(k)}><span class="dot"></span><span>${L(...BD_KID[k])}</span><b style="margin-inline-start:auto">${C.c(k)}</b><span class="go" style="margin-inline-start:0">${LANG === 'en' ? '›' : '‹'}</span></a>`).join('')}</div>`;
}
/* Can the figures be relied on? Every bar is a count of what is there against what should be. */
function bdTrust(d) {
  const S = bdSum(d.kids), all = d.kids.length, cl = d.kids.filter((k) => k.clin), G = cl.flatMap((k) => k.clin.goals || []).filter((g) => g.st === 'APPROVED');
  const info = d.kids.filter((k) => k.info && +k.info.need), F = info.filter((k) => +k.info.need && +k.info.got >= +k.info.need).length;
  return `<div class="bd-bars">${bdBar('جلسات سُجل حضورها أو غيابها، 14 يومًا', 'Sessions with attendance recorded, 14 days', S.rec, S.all)}
    ${bdBar('جلسات تمت ولها سجل بيانات', 'Sessions held that have a data record', S.data, S.held, T('لم تُسجَّل أي جلسة «تمّت»', 'no session marked done yet'))}
    ${d.scope === 'ops' ? '' : `${bdBar('طلاب لهم هدف معتمد', 'Students with an approved goal', cl.filter((k) => +k.clin.approved || +k.clin.met).length, all)}
    ${bdBar('أهداف معتمدة لها 3 جلسات أو أكثر', 'Approved goals with 3 sessions or more', G.filter((g) => g.m && g.m.n >= 3).length, G.length, T('لا أهداف معتمدة بعد', 'no approved goals yet'))}
    ${info.length ? bdBar('ملفات معلومات مكتملة', 'Information files complete', F, info.length) : ''}
    ${bdBar('طلاب لهم تقييم VB-MAPP خلال 6 أشهر', 'Students with a VB-MAPP in the last 6 months', cl.filter((k) => k.clin.vb && !bdOld(k.clin.vb.date)).length, all)}`}</div>`;
}
/* The table of students. pick: a state, 'unk' for all who cannot be judged, or nothing for everyone. */
function bdKids(d, pick, go) {
  const ord = Object.keys(BD_KID); const L0 = d.kids.map((k) => ({ ...k, s: bdState(k) })).filter((k) => !pick || (pick === 'unk' ? BD_CHAIN.includes(k.s) : k.s === pick)).sort((a, b) => ord.indexOf(a.s) - ord.indexOf(b.s));
  if (!L0.length) return `<div class="empty">${L('لا أحد هنا.', 'Nobody here.')}</div>`;
  const own = d.scope === 'own';
  return `<div class="tbl"><table><tr><th>${L('الطالب', 'Student')}</th><th>${L('الحال', 'State')}</th><th>${L('أهداف معتمدة', 'Approved goals')}</th><th>${L('تنتظر أو أُعيدت', 'Waiting or returned')}</th>${own ? '' : `<th>${L('ملف المعلومات', 'Information file')}</th><th>VB-MAPP</th>`}<th>${L('جلسات سُجلت، 14 يومًا', 'Sessions recorded, 14 days')}</th><th>${L('آخر سجل بيانات', 'Last data record')}</th></tr>
    ${L0.map((k) => { const c = k.clin || {}, s = bdSes(k.ses || {}), st = BD_KID[k.s]; const vb = c.vb;
      return `<tr><td><a ${go('#/cases/' + k.id)}>${bdKid(k)}</a>${(k.sup || []).length ? `<div class="muted">${k.sup.map((x) => `<bdi>${esc(bdNm(x))}</bdi>`).join(L('، ', ', '))}</div>` : d.scope === 'all' ? `<div class="bad">${L('بلا مشرف', 'No supervisor')}</div>` : ''}</td><td>${bdDot(st[2])} ${L(st[0], st[1])}</td><td>${k.clin ? +c.approved || 0 : '—'}</td><td>${k.clin ? (+c.waiting || 0) + (+c.returned || 0) : '—'}</td>
        ${own ? '' : `<td>${k.info && +k.info.need ? `<bdi>${k.info.got}/${k.info.need}</bdi>` : `<span class="muted">—</span>`}</td><td>${vb ? `${bdDay(vb.date)}${bdOld(vb.date) ? `<div class="bd-warn">${L('مضى عليه أكثر من 6 أشهر', 'over 6 months old')}</div>` : ''}` : `<span class="muted">${L('لا تقييم', 'none')}</span>`}</td>`}
        <td>${s.all ? `<bdi>${s.rec}/${s.all}</bdi>` : '<span class="muted">—</span>'}</td><td>${c.last_day ? bdDay(c.last_day) : `<span class="muted">${L('لا سجل', 'none')}</span>`}</td></tr>`; }).join('')}</table></div>`;
}
/* Goals of all students in view, with a filter by state. Without goals it says so, and shows who still has to hand in theirs. */
function bdGoals(d, f, go) {
  const all = d.kids.flatMap((k) => ((k.clin || {}).goals || []).map((g) => ({ g, k })));
  const who = Object.fromEntries(d.people.map((p) => [p.code, bdNm(p)])); const files = d.people.filter((p) => p.file); const back = files.filter((p) => p.file.back);
  const fl = files.length ? `<div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('ملفات الأهداف المطلوبة من الموظفين', 'Goal files asked from staff')}</h2><p style="margin:0 0 8px">${L(`وصل ${back.length} من ${files.length}. الموعد ${bdDay(files[0].file.due)}.`, `${back.length} of ${files.length} received. Due ${bdDay(files[0].file.due)}.`)}</p>
      ${back.length < files.length ? `<p class="muted" style="margin:0">${L('لم يصل بعد من', 'Not received yet from')}: ${files.filter((p) => !p.file.back).map((p) => `<bdi>${esc(bdNm(p))}</bdi>`).join(L('، ', ', '))}</p>` : ''}</div>` : '';
  if (!all.length) return `<div class="card"><p style="margin:0;font-size:17px"><b>${L('لا يوجد أي هدف مُدخل بعد.', 'No goal has been entered yet.')}</b></p><p class="muted" style="margin:6px 0 0">${L(`هذا نقص في الإدخال، وليس نتيجة. يظهر كل هدف هنا فور كتابته وإرساله للاعتماد، ويُحكم على تقدمه بعد 3 جلسات.`, 'This is missing data, not a result. Each goal shows here as soon as it is written and sent for approval, and is judged after 3 sessions.')}</p></div>${fl}`;
  const F = [['', 'الكل', 'All', () => 1], ['att', 'يحتاج متابعة', 'Needs attention', (x) => ['down', 'lost', 'flat', 'held'].includes(bdMove(x.g))], ['up', 'يتقدم', 'Improving', (x) => ['up', 'met'].includes(bdMove(x.g))], ['PENDING', 'بانتظار الاعتماد', 'Waiting for approval', (x) => x.g.st === 'PENDING'],
    ['RETURNED', 'أُعيد للتعديل', 'Returned', (x) => x.g.st === 'RETURNED'], ['nodata', 'لا يُحكم عليه بعد', 'Not judged yet', (x) => ['none', 'few', 'steady', 'graph'].includes(bdMove(x.g))], ['MET', 'تحقق', 'Met', (x) => x.g.st === 'MET']];
  const cur = F.find((x) => x[0] === f) || F[0]; const list = all.filter(cur[3]);
  const w = (x) => ['lost', 'down', 'flat', 'held'].indexOf(bdMove(x.g)); list.sort((a, b) => (w(a) < 0) - (w(b) < 0) || w(a) - w(b));
  return `<div class="row" style="margin-bottom:10px"><select data-bdf aria-label="${esc(T('تصفية', 'Filter'))}">${F.map(([k, ar, en, t]) => `<option value="${k}" ${k === cur[0] ? 'selected' : ''}>${esc(T(ar, en))} (${all.filter(t).length})</option>`).join('')}</select></div>
    <div class="card">${list.length ? `<div class="needs">${list.slice(0, 150).map((x) => bdGoal(x.g, x.k, who[x.g.by] || x.g.by, go)).join('')}</div>${list.length > 150 ? `<p class="muted">${L(`تظهر أول 150 من ${list.length}. استعمل التصفية.`, `The first 150 of ${list.length}. Use the filter.`)}</p>` : ''}` : `<div class="empty">${L('لا أهداف هنا.', 'No goals here.')}</div>`}</div>${fl}`;
}
const bdPct = (n, of) => (of ? Math.round(100 * n / of) + '%' : '—');
/* Therapists and teachers. Skill scores come from observed sessions only and carry their number. */
function bdStaff(d, list, go) {
  const clin = d.scope !== 'ops';
  if (!list.length) return `<div class="empty">${L('لا أحد هنا.', 'Nobody here.')}</div>`;
  return `<div class="tbl"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('أطفال', 'Children')}</th><th>${L('جلسات مضت، 14 يومًا', 'Past sessions, 14 days')}</th><th>${L('سُجل حضورها', 'Attendance recorded')}</th><th>${L('تمت ولها بيانات', 'Held with data')}</th>${clin ? `<th>${L('ملاحظات المشرف، 30 يومًا', 'Observed, 30 days')}</th><th>${L('أداء المهارات', 'Skills')}</th><th>${L('دقة التسجيل', 'Recording')}</th><th>${L('أهداف كتبها', 'Goals written')}</th>` : ''}</tr>
    ${list.map((p) => { const s = bdSes(p.ses || {}), o = p.obs || {}, g = p.goals || {}; const gn = (+g.approved || 0) + (+g.waiting || 0) + (+g.returned || 0) + (+g.met || 0);
      return `<tr><td>${d.scope === 'all' ? `<a ${go('#/person/' + p.id)}><b>${esc(bdNm(p))}</b></a>` : `<b>${esc(bdNm(p))}</b>`}<div class="muted">${roleName(p.role)}${p.login ? '' : ` · <span class="bd-warn">${L('بلا حساب دخول', 'no login')}</span>`}</div></td><td>${p.kids}</td><td>${s.all}</td><td>${s.all ? `<bdi>${s.rec}</bdi> <span class="muted">(${bdPct(s.rec, s.all)})</span>` : '—'}</td><td>${+s.held ? `<bdi>${s.data}/${s.held}</bdi>` : `<span class="muted">${L('لم تُسجَّل', 'not recorded')}</span>`}</td>
        ${clin ? `<td>${+o.n || `<span class="muted">${L('لا ملاحظة', 'none')}</span>`}</td><td>${o.clinical != null ? o.clinical + '%' : '—'}</td><td>${o.recording != null ? o.recording + '%' : '—'}</td><td>${gn ? `${gn} <span class="muted">· ${L(`${+g.waiting || 0} تنتظر`, `${+g.waiting || 0} waiting`)}</span>` : 0}</td>` : ''}</tr>`; }).join('')}</table></div>
    <p class="muted" style="margin:8px 0 0;font-size:13px">${L('الشرطة تعني أنه لا يوجد ما يُحسب منه، وليست نتيجة ضعيفة.', 'A dash means there is nothing to count from; it is not a low result.')}${clin ? ' ' + L('أداء المهارات ودقة التسجيل من جلسات لاحظها المشرف فقط.', 'Skills and recording come only from sessions a supervisor observed.') : ''}</p>`;
}
function bdSupers(d, go) {
  const list = d.people.filter((p) => +p.sup_kids || ['BA', 'QS', 'SL', 'OT', 'IH', 'IS'].includes(p.role));
  return `<div class="tbl"><table><tr><th>${L('المشرف', 'Supervisor')}</th><th>${L('طلابه', 'Students')}</th><th>${L('منهم لهم هدف معتمد', 'With an approved goal')}</th><th>${L('يتراجع أو لا يتقدم', 'Declining or stalled')}</th><th>${L('جلسات إشراف، 30 يومًا', 'Supervision, 30 days')}</th><th>${L('ساعات إشراف', 'Hours')}</th><th>${L('لم تُسجَّل نتيجتها', 'Outcome not recorded')}</th><th>${L('ملاحظات أجراها', 'Observations made')}</th><th>${L('آخر إشراف', 'Last')}</th></tr>
    ${list.map((p) => { const ks = d.kids.filter((k) => (k.sup || []).some((x) => x.id === p.id)), sv = p.sv || {}; const jd = ks.filter((k) => ['down', 'flat', 'up'].includes(bdState(k))).length, bad = ks.filter((k) => ['down', 'flat'].includes(bdState(k))).length;
      return `<tr><td><a ${go('#/team/' + p.id)}><b>${esc(bdNm(p))}</b></a><div class="muted">${roleName(p.role)}</div></td><td>${ks.length}</td><td>${ks.length ? `<bdi>${ks.filter((k) => k.clin && (+k.clin.approved || +k.clin.met)).length}/${ks.length}</bdi>` : '—'}</td><td>${jd ? `${bad} <span class="muted">${L(`من ${jd}`, `of ${jd}`)}</span>` : `<span class="muted">${L('لا بيانات', 'no data')}</span>`}</td>
        <td>${+sv.held || (+sv.open ? `<span class="muted">${L('لم تُسجَّل', 'not recorded')}</span>` : 0)}</td><td>${+sv.held ? sv.hours : '—'}</td><td>${+sv.open ? `<b class="bad">${sv.open}</b>` : 0}</td><td>${+p.given || 0}</td><td>${bdDay(sv.last)}</td></tr>`; }).join('')}</table></div>
    <p class="muted" style="margin:8px 0 0;font-size:13px">${L('لا يوجد بعد عدد معتمد لجلسات الإشراف المطلوبة، لذلك لا يُحكم هنا بالنجاح أو التقصير.', 'There is no approved required number of supervision sessions yet, so nothing here is judged as pass or fail.')}</p>`;
}

/* ---------------- the card on a home screen ---------------- */
/* go(href) gives the link attribute; a preview gives a dead link. */
async function boardCard(el, { sid = null, go = (h) => `href="${h}"`, full = false } = {}) {
  let d; try { d = await boardLoad(sid); } catch (_) { el.innerHTML = `<div class="card bad" style="margin-bottom:14px">${L('تعذّر تحميل أرقام الطلاب. حدّث الصفحة.', 'The student figures could not be loaded. Refresh the page.')}</div>`; return; }
  if (!d) { el.innerHTML = ''; return; }
  const all = d.scope === 'all', own = d.scope === 'own'; const me = d.people.find((p) => p.id === d.me);
  if (d.scope === 'ops') {
    el.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="row"><h2 style="margin:0">${L('هل سُجلت الجلسات؟', 'Are the sessions recorded?')}</h2><span class="spacer"></span><a class="btn small" ${go('#/pd/staff')}>${LI('حسب الموظف', 'By person')}</a></div>${bdTrust(d)}${bdOutcome(bdSum(d.kids))}${bdWhen(d.at)}</div>`; return;
  }
  if (!d.kids.length) { el.innerHTML = ''; return; }
  const C = bdCount(d); const href = (k) => go(all ? '#/pd/students/' + k : '#/cases');
  const lead = C.judged ? L(`يمكن الحكم على تقدم ${C.judged} من ${C.all} طلاب.`, `Progress can be judged for ${C.judged} of ${C.all} students.`)
    : L(`لا يمكن الحكم على تقدم أي من ${C.all} طلاب بعد. هذا نقص في البيانات، وليس نتيجة.`, `Progress cannot be judged for any of the ${C.all} students yet. This is missing data, not a result.`);
  const mySes = me && bdSes(me.ses || {});
  el.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="row"><h2 style="margin:0">${all ? L('تقدم الطلاب', 'Student progress') : L('تقدم طلابي', 'My students\' progress')}</h2><span class="spacer"></span>${all ? `<a class="btn small" ${go('#/pd')}>${LI('البرامج', 'Programs')}</a>` : ''}</div>
      <p style="margin:6px 0 0">${lead}</p>${bdVitals(d, href)}
      ${C.all - C.judged ? `<h3 style="margin:16px 0 2px">${L('أين تتوقف المعلومات', 'Where the information stops')}</h3>${bdStops(d, href)}` : ''}
      ${full && !all ? `<h3 style="margin:16px 0 8px">${L('طالبًا طالبًا', 'Student by student')}</h3>${bdKids(d, '', go)}` : ''}${bdWhen(d.at)}</div>
    ${mySes && mySes.all ? `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${L('جلساتي في آخر 14 يومًا', 'My sessions in the last 14 days')}</h2><div class="bd-bars">${bdBar('سُجل حضورها أو غيابها', 'Attendance recorded', mySes.rec, mySes.all)}${bdBar('تمت ولها سجل بيانات', 'Held, with a data record', mySes.data, mySes.held, T('لم تُسجَّل أي جلسة «تمّت»', 'no session marked done yet'))}</div>${bdOutcome(mySes)}
      ${me.obs && +me.obs.n ? `<div class="kvr"><span>${L('ملاحظات مشرفي، 30 يومًا', 'Observed by my supervisor, 30 days')}</span><b>${me.obs.n}</b></div><div class="kvr"><span>${L('أداء المهارات', 'Skills')}</span><b>${me.obs.clinical != null ? me.obs.clinical + '%' : '—'}</b></div><div class="kvr"><span>${L('دقة التسجيل', 'Recording')}</span><b>${me.obs.recording != null ? me.obs.recording + '%' : '—'}</b></div>` : own ? `<p class="muted" style="margin:8px 0 0">${L('لا ملاحظة من المشرف خلال 30 يومًا، فلا نتيجة للمهارات.', 'No supervisor observation in 30 days, so there is no skills result.')}</p>` : ''}</div>` : ''}
    ${d.scope === 'lead' && d.people.length > 1 ? `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${L('فريق طلابي', 'The team of my students')}</h2>${bdStaff(d, d.people.filter((p) => p.id !== d.me), go)}</div>` : ''}`;
}
/* What happened to the sessions that were recorded. The base is named, so a partial record is not read as the whole. */
function bdOutcome(s) {
  if (!s.all) return `<p class="muted" style="margin:8px 0 0">${L('لا جلسات مضت خلال هذه المدة.', 'No past sessions in this period.')}</p>`;
  if (!s.rec) return `<p style="margin:10px 0 0"><b>${L(`${s.open} جلسة مضت ولم يُسجَّل ما حدث فيها.`, `${s.open} past sessions have no outcome recorded.`)}</b> <span class="muted">${L('لذلك لا نسبة حضور ولا غياب.', 'So there is no attendance rate.')}</span></p>`;
  return `<p style="margin:10px 0 0">${L(`من ${s.rec} جلسة مسجلة: ${s.held} تمت، ${s.absent} غاب الطالب، ${s.cancelled} ألغاها المركز.`, `Of ${s.rec} recorded: ${s.held} held, ${s.absent} student absent, ${s.cancelled} cancelled by the centre.`)}${+s.open ? ` <b class="bad">${L(`${s.open} لم تُسجَّل، فالصورة ناقصة.`, `${s.open} not recorded, so this is incomplete.`)}</b>` : ''}</p>`;
}

/* The office: which details of the current students are missing. */
const BD_MISS = { name: ['الاسم بالعربية والإنجليزية', 'Name in Arabic and English'], dob: ['تاريخ الميلاد', 'Date of birth'], phone: ['هاتف ولي الأمر', 'Guardian phone'], prog: ['تأكيد التسجيل والبرنامج', 'Enrolment and programme confirmed'], joined: ['تاريخ الالتحاق', 'Joining date'] };
async function officeCard(el, go = (h) => `href="${h}"`) {
  let l; try { l = await rpc('office_board'); } catch (_) { el.innerHTML = ''; return; }
  if (!l || !l.length) { el.innerHTML = ''; return; }
  const full = l.filter((x) => !x.miss.length).length, bad = l.filter((x) => x.miss.length);
  el.innerHTML = `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${L('اكتمال بيانات الطلاب الحاليين', 'How complete the current students\' details are')}</h2><p style="margin:0 0 4px">${L(`${full} من ${l.length} بياناتهم الأساسية مكتملة.`, `${full} of ${l.length} have all the basic details.`)}</p>
    <div class="bd-bars">${Object.entries(BD_MISS).map(([k, [ar, en]]) => bdBar(ar, en, l.filter((x) => !x.miss.includes(k)).length, l.length)).join('')}</div>
    ${bad.length ? `<details style="margin-top:12px"><summary>${L(`من ينقصه ماذا (${bad.length})`, `Who is missing what (${bad.length})`)}</summary><div class="needs">${bad.map((x) => `<a ${go('#/adm/s/' + x.id)}><span class="dot soon"></span><span>${bdKid(x)}<br><span class="muted">${x.miss.map((m) => L(...BD_MISS[m])).join(L('، ', ', '))}</span></span>${bdGo()}</a>`).join('')}</div></details>` : ''}</div>`;
}

/* ---------------- one child, read only ---------------- */
function bdChild(d) {
  const c = d.clin, g = (c && c.goals) || [], s = bdSes(d.ses || {}); const by = (x) => { const p = (d.staff || {})[x]; return p ? T(p.ar || p.en, p.en || p.ar) : x || ''; };
  const goals = !c ? `<p style="margin:0">${L('لم يُفتح إدخال البيانات لهذا الطالب بعد.', 'Data entry is not open for this student yet.')}</p>`
    : g.length ? `<div class="needs">${g.map((x) => bdGoal(x, null, by(x.by))).join('')}</div>` : `<p style="margin:0"><b>${L('لا أهداف مُدخلة لهذا الطالب بعد.', 'No goals entered for this student yet.')}</b> <span class="muted">${+c.draft ? L(`يوجد ${c.draft} قيد الكتابة لم تُرسل للاعتماد.`, `${c.draft} being written, not sent for approval yet.`) : ''}</span></p>`;
  const vb = c && c.vb;
  const facts = `<div class="kvr"><span>VB-MAPP</span><b>${vb ? `${bdDay(vb.date)} · <bdi>${esc(String(vb.score ?? '—'))}/170</bdi>${+vb.n < 170 ? ` <span class="muted">${L(`(سُجل ${vb.n} بندًا من 170)`, `(${vb.n} of 170 items scored)`)}</span>` : ''}${bdOld(vb.date) ? ` <span class="bd-warn">${L('مضى عليه أكثر من 6 أشهر', 'over 6 months old')}</span>` : ''}` : L('لا تقييم مسجل', 'no assessment on file')}</b></div>
    <div class="kvr"><span>${L('جلسات آخر 30 يومًا', 'Sessions in the last 30 days')}</span><b>${s.all ? L(`${s.all} مضت · ${s.held} تمت · ${s.absent} غياب · ${s.open} لم تُسجَّل`, `${s.all} past · ${s.held} held · ${s.absent} absent · ${s.open} not recorded`) : L('لا جلسات', 'none')}</b></div>
    <div class="kvr"><span>${L('آخر سجل بيانات', 'Last data record')}</span><b>${c && c.last_day ? bdDay(c.last_day) : L('لا سجل', 'none')}</b></div>`;
  const I = d.info; const t = I ? I.steps.reduce((a, x) => [a[0] + x.got, a[1] + x.need], [0, 0]) : [0, 0];
  const ST = { DRAFT: ['لم يُرسل بعد', 'Not sent yet'], SUBMITTED: ['بانتظار المراجعة', 'Waiting for review'], RETURNED: ['أُعيد للتعديل', 'Returned for changes'], REVIEWED: ['روجع', 'Reviewed'], APPROVED: ['معتمد', 'Approved'] };
  const info = !d.may_info ? '' : !I ? `<p style="margin:0">${L('لا ملف معلومات لهذا الطالب بعد.', 'No information file for this student yet.')}</p>`
    : `<p style="margin:0 0 6px"><b>${t[0] ? L(`${t[0]} من ${t[1]} سؤالًا مطلوبًا مُجاب عنه`, `${t[0]} of ${t[1]} required questions answered`) : L(`لم يُملأ منه شيء بعد (${t[1]} سؤالًا مطلوبًا)`, `Nothing filled in yet (${t[1]} required questions)`)}</b> · ${L(...(ST[I.status] || [I.status, I.status]))}</p>
      ${I.steps.map((x) => `<details class="bd-step"><summary><span>${L(x.ar, x.en)}</span><b class="${x.need && x.got >= x.need ? 'bd-ok' : ''}"><bdi>${x.need ? `${x.got}/${x.need}` : ''}</bdi></b></summary>${x.qa.length ? x.qa.map((q) => `<div class="kvr"><span>${L(q[1], q[0])}</span><b dir="auto">${esc(T(q[3], q[2]))}</b></div>`).join('') : `<p class="muted" style="margin:4px 0 10px">${L('لا إجابات بعد.', 'No answers yet.')}</p>`}</details>`).join('')}
      ${(I.docs || []).length ? `<div class="kvr"><span>${L('الوثائق المرفوعة', 'Uploaded documents')}</span><b>${I.docs.map((x) => `${L(x.ar, x.en)}: <bdi>${esc(x.name)}</bdi>`).join('<br>')}</b></div>` : `<p class="muted" style="margin:8px 0 0">${L('لا وثائق مرفوعة.', 'No documents uploaded.')}</p>`}`;
  return { goals, facts, info };
}
/* Inside another person's account (test) entry stays closed, because records are saved under the owner's name. What they would see about the children opens here, read only. */
async function viewClinRead(v, id) {
  const bar = `<div class="note keep">${L('للقراءة فقط. الإدخال مغلق وأنت داخل حساب موظف آخر، لأن السجلات تُحفظ باسمه.', 'Read only. Entry is closed while you are in another person\'s account, because records are saved under their name.')}</div>`;
  const page = CLIN_PG[id] || (!id || id === 'open' ? 'student' : null); const go = (h) => `href="${h.replace('#/cases/', '#/clinical/')}"`;
  if (!page) {
    const [d] = await Promise.all([rpc('child_board', { p_client: id }), loadCases()]); const c = (S.cases || []).find((x) => x.client_id === id); const R = bdChild(d);
    v.innerHTML = `<div class="page-head"><div><h1 style="text-align:start">${c ? cname(c) : L('الطالب', 'Student')}</h1></div><div class="row"><a class="btn" href="#/clinical">${LI('رجوع', 'Back')}</a></div></div>${bar}
      <div class="card"><h2 style="margin-top:0">${L('الأهداف', 'Goals')}</h2>${R.goals}</div><div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('التقييم والجلسات', 'Assessment and sessions')}</h2>${R.facts}${bdWhen(d.at)}</div>
      ${R.info ? `<div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('معلومات الطالب', 'Child information')}</h2>${R.info}</div>` : ''}`; return;
  }
  const d = await boardLoad();
  if (['targets', 'dx-goals', 'dx-review'].includes(page)) {
    let f = page === 'dx-review' ? 'PENDING' : ''; const draw = () => { v.innerHTML = `<div class="page-head"><div><h1>${L('الأهداف', 'Goals')}</h1></div></div>${bar}<div style="margin-top:14px">${bdGoals(d, f, go)}</div>`; const x = v.querySelector('[data-bdf]'); if (x) x.onchange = () => { f = x.value; draw(); }; };
    draw(); return;
  }
  const none = { consult: ['الاستشارات', 'Consultations'], sessions: ['السجلات', 'Records'] }[page];
  v.innerHTML = `<div class="page-head"><div><h1>${L('معلومات الأطفال', 'Child information')}</h1></div></div>${bar}${none ? `<p class="muted">${L(`صفحة ${none[0]} لا تُعرض في وضع التجربة. هذه معلومات الطلاب وأهدافهم.`, `The ${none[1]} page is not shown during a test. These are the students' information and goals.`)}</p>` : ''}
    <div class="card" style="margin-top:14px">${d.kids.length ? bdKids(d, '', go) : `<div class="empty">${L('لا طلاب مرتبطون بهذا الحساب.', 'No students are linked to this account.')}</div>`}${bdWhen(d.at)}</div>`;
}
