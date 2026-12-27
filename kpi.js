/* KPI entry in plain words.
   The employee answers a question about the work ("how many sessions?", "how many of them started on time?").
   Behind the screen the answers are stored as numerator and denominator, and the approved definition does not change.
   Kinds: share (part of a total, shown as %), cases (one duration per case, the median is calculated),
          num (one number), yes (done or not, stored as 1 or 0 of 1). */
const KU = { d: ['يوم', 'أيام', 'day'], wd: ['يوم عمل', 'أيام عمل', 'working day'], h: ['ساعة', 'ساعات', 'hour'], wh: ['ساعة عمل', 'ساعات عمل', 'working hour'], m: ['دقيقة', 'دقائق', 'minute'], five: ['من 5', 'من 5', 'out of 5'], inc: ['حادث', 'حوادث', 'incident'] };
const kpiUnit = (u, n) => T(n >= 3 && n <= 10 && n % 1 === 0 ? KU[u][1] : KU[u][0], KU[u][2] + (u === 'five' || n === 1 ? '' : 's'));
const ON_TIME = { k: 'share', all: ['كم جلسة نُفذت؟', 'How many sessions were delivered?'], part: ['كم منها بدأت خلال 10 دقائق من موعدها؟', 'How many of them started within 10 minutes of the planned time?'] };
const CLOSE = { k: 'num', u: 'wd', all: ['بعد كم يوم عمل من نهاية الشهر اعتُمد الإقفال؟', 'How many working days after month end was the close approved?'], hint: ['المهلة 7 أيام عمل.', 'The limit is 7 working days.'] };
const KPI_ASK = {
  'IND-BT-01': { ...ON_TIME, tag: ['الفنيون', 'Technicians'] },
  'IND-TH-01': { ...ON_TIME, tag: ['الأخصائيون والمعلمون', 'Therapists and teachers'] },
  'IND-TH-04': { k: 'share', all: ['كم تقريرًا كان مستحقًا؟', 'How many reports were due?'], part: ['كم منها سُلّم للمراجعة ضمن المهلة؟', 'How many of them were submitted for review on time?'], hint: ['المهلة 5 أيام عمل لتقرير التقدم و10 أيام عمل لتقرير التقييم.', 'The limit is 5 working days for a progress report and 10 for an assessment report.'] },
  'IND-TH-05': { k: 'share', all: ['كم تقريرًا روجع؟', 'How many reports were reviewed?'], part: ['كم منها اعتُمد دون إعادة جوهرية؟', 'How many of them were approved without a major return?'] },
  'IND-OP-01': { k: 'share', all: ['كم مسودة جدول كانت مستحقة؟', 'How many schedule drafts were due?'], part: ['كم منها قُدّم كاملًا لمديرة البرامج في موعده؟', 'How many of them reached the Program Director complete and on time?'] },
  'IND-OP-02': { k: 'share', all: ['كم جلسة في المسودة المقدمة؟', 'How many sessions were in the submitted draft?'], part: ['كم منها بلا تعارض غير مصرح به؟', 'How many of them had no unauthorised conflict?'] },
  'IND-OP-03': { k: 'share', all: ['كم يوم عمل في هذه الفترة؟', 'How many working days were in this period?'], part: ['في كم يوم منها اكتملت الجولة الصباحية قبل أول جلسة بـ15 دقيقة؟', 'On how many of them was the morning round complete 15 minutes before the first session?'] },
  'IND-OP-04': { k: 'share', all: ['كم مشكلة سُجلت؟', 'How many problems were recorded?'], part: ['كم منها جرت الاستجابة له ضمن الزمن المحدد لخطورته؟', 'How many of them got a response within the time set for their severity?'] },
  'IND-OP-05': { k: 'cases', u: 'm', all: ['في كل مرة نقص فيها الكادر: كم دقيقة مرت من الإشعار بالنقص حتى عرض البدائل على مديرة البرامج؟', 'Each time staff were short: how many minutes passed from the notice until the options reached the Program Director?'] },
  'IND-OP-06': { k: 'share', all: ['كم يوم عمل في هذه الفترة؟', 'How many working days were in this period?'], part: ['في كم يوم منها سُلّم تقرير نهاية اليوم مكتملًا قبل نهاية الدوام بـ30 دقيقة؟', 'On how many of them was the end-of-day report handed in complete 30 minutes before closing?'] },
  'IND-AD-01': { k: 'share', all: ['كم استفسارًا من الأسر سُجل؟', 'How many family enquiries were recorded?'], part: ['كم منها رُد عليه خلال يوم عمل؟', 'How many of them were answered within one working day?'] },
  'IND-AD-02': { k: 'yes', all: ['هل سُلّم تقرير البصمة مكتملًا حتى يوم 20؟', 'Was the attendance report delivered complete by the 20th?'], x: [['fixes', 'كم تصحيحًا احتاج بعد التسليم؟', 'How many corrections did it need afterwards?']] },
  'IND-AD-03': { k: 'share', all: ['كم طلبًا إداريًا استُلم؟', 'How many administrative requests were received?'], part: ['كم منها أُنجز خلال 3 أيام عمل؟', 'How many of them were done within 3 working days?'] },
  'IND-AD-04': { k: 'share', all: ['كم مصروفًا دُفع من العهدة؟', 'How many expenses were paid from petty cash?'], part: ['كم منها له مستند صحيح؟', 'How many of them have a valid document?'] },
  'IND-FM-01': CLOSE,
  'IND-FM-02': { k: 'share', all: ['كم مقبوضًا سُجل؟', 'How many receipts were recorded?'], part: ['كم منها جرت مطابقته؟', 'How many of them were matched?'], x: [['oldest_days', 'كم يومًا عمر أقدم فرق مفتوح؟', 'How many days old is the oldest open difference?']] },
  'IND-PD-01': { k: 'cases', u: 'h', all: ['لكل مسودة جدول أو طلب تغطية: كم ساعة مرت من التقديم حتى قرار مديرة البرامج؟', 'For each schedule draft or cover request: how many hours passed from submission to the Program Director’s decision?'] },
  'IND-PD-02': { k: 'cases', u: 'wd', all: ['لكل تقرير: كم يوم عمل مر من استلامه حتى اعتماده؟', 'For each report: how many working days passed from receipt to approval?'] },
  'SUP-01': { k: 'share', dec: 1, over: 1, all: ['كم ساعة إشراف كانت مخططة لفريق المشرف؟', 'How many supervision hours were planned for the supervisor’s team?'], part: ['كم ساعة نُفذت ووُثقت؟', 'How many hours were done and documented?'] },
  'SUP-03': { k: 'share', all: ['كم ملاحظة أداء نُفذت؟', 'How many observations were done?'], part: ['كم منها قُدمت تغذيتها الراجعة مكتوبة خلال يومي عمل؟', 'How many of them got written feedback within 2 working days?'] },
  'SUP-05': { k: 'share', all: ['كم خطة كانت مستحقة للمراجعة؟', 'How many plans were due for review?'], part: ['كم منها روجع خلال 3 أشهر من آخر مراجعة؟', 'How many of them were reviewed within 3 months of the last review?'] },
  'SUP-06': { k: 'share', all: ['كم فجوة كفاءة سُجلت في الفريق؟', 'How many competency gaps were recorded in the team?'], part: ['كم منها أُغلق في موعده بإثبات ملاحظة؟', 'How many of them were closed on time with an observation as proof?'] },
  'SUP-07': { k: 'share', dec: 1, all: ['كم ساعة كانت مخططة للفريق؟', 'How many hours were planned for the team?'], part: ['كم ساعة فعلية نُفذت ضمن السعة المعتمدة؟', 'How many actual hours were within the approved capacity?'], x: [['over_hours', 'كم ساعة تجاوزت السعة؟', 'How many hours went over the capacity?']] },
  'DEP-01': { k: 'share', all: ['كم جلسة كانت في الخطة الأصلية؟', 'How many sessions were in the original plan?'], part: ['كم منها نُفذت كاملة؟', 'How many of them were delivered in full?'], hint: ['احسب الجلسات الملغاة ضمن الخطة الأصلية.', 'Count cancelled sessions in the original plan.'] },
  'DEP-02': { k: 'share', all: ['كم دقيقة خدمة كانت مخططة؟', 'How many service minutes were planned?'], part: ['كم دقيقة منها قُدمت فعلًا؟', 'How many of them were actually delivered?'] },
  'DEP-03': { k: 'share', all: ['كم دقيقة كانت مخططة في الجلسات التي تأثرت بنقص الكادر؟', 'How many minutes were planned in the sessions affected by missing staff?'], part: ['كم دقيقة منها ضاعت؟', 'How many of them were lost?'] },
  'DEP-06': { k: 'share', all: ['كم دقيقة كانت الغرف متاحة؟', 'For how many minutes were the rooms available?'], part: ['كم دقيقة منها كانت الغرف مشغولة فعلًا؟', 'For how many of them were the rooms actually in use?'] },
  'DEP-07': { k: 'cases', u: 'd', all: ['لكل مشكلة أُغلقت: كم يومًا مر من اكتشافها حتى إغلاقها؟', 'For each closed problem: how many days passed from finding it to closing it?'], x: [['new', 'كم مشكلة جديدة ظهرت؟', 'How many new problems appeared?'], ['repeat', 'كم منها تكرار لمشكلة سابقة؟', 'How many of them repeat an earlier problem?']] },
  'DEP-08': { k: 'share', dec: 1, all: ['كم كان متوسط عدد الموظفين في الفترة؟', 'What was the average number of staff in the period?'], part: ['كم موظفًا ترك العمل؟', 'How many staff left?'], x: [['resigned', 'كم منهم استقال؟', 'How many of them resigned?'], ['ended', 'كم منهم أُنهيت خدمته؟', 'How many of them were terminated?']] },
  'PRG-04': { k: 'cases', u: 'd', all: ['لكل طفل بدأ الخدمة: كم يومًا مر من اكتمال تسجيله حتى أول جلسة؟', 'For each child who started: how many days passed from completed registration to the first session?'], x: [['waiting', 'كم طفلًا اكتمل تسجيله وما زال ينتظر؟', 'How many registered children are still waiting?']] },
  'PRG-05': { k: 'share', all: ['كم لقاء مراجعة تقدم كان مستحقًا؟', 'How many progress review meetings were due?'], part: ['كم منها عُقد في موعده؟', 'How many of them were held on time?'], hint: ['الموعد المعتاد كل 4 أشهر.', 'The usual interval is every 4 months.'] },
  'PRG-06': { k: 'num', u: 'five', max: 5, min: 1, all: ['كم كان متوسط تقييم الأسر في الاستبيان، من 1 إلى 5؟', 'What was the families’ average survey score, from 1 to 5?'], x: [['sent', 'كم استبيانًا أُرسل؟', 'How many surveys were sent?'], ['returned', 'كم استبيانًا وصل رده؟', 'How many were answered?']] },
  'PRG-07': { k: 'share', all: ['كم طفلًا كان نشطًا في الخدمة؟', 'How many children were active?'], part: ['كم طفلًا انسحب قبل إتمام خطته؟', 'How many children withdrew before finishing their plan?'], hint: ['اكتب سبب الانسحاب في الملاحظة، دون أسماء.', 'Write the reason for withdrawal in the note, without names.'] },
  'PRG-08': { k: 'cases', u: 'wh', all: ['لكل شكوى رُد عليها: كم ساعة عمل مرت من استلامها حتى الرد الرسمي؟', 'For each answered complaint: how many working hours passed from receipt to the formal reply?'], hint: ['الهدف في دليل الأسرة 48 ساعة عمل.', 'The Family Guide aims for 48 working hours.'], x: [['late_open', 'كم شكوى متأخرة ما زالت بلا رد؟', 'How many overdue complaints still have no reply?']] },
  'ORG-01': { k: 'share', all: ['كم دقيقة علاجية كانت مخططة في كل الأقسام؟', 'How many therapy minutes were planned across all departments?'], part: ['كم دقيقة منها نُفذت؟', 'How many of them were delivered?'] },
  'ORG-02': { k: 'share', dec: 1, all: ['كم دينارًا بلغت المقبوضات المسجلة؟', 'What was the total of recorded receipts, in JOD?'], part: ['كم دينارًا منها جرت مطابقته؟', 'How much of it was matched, in JOD?'], x: [['oldest_days', 'كم يومًا عمر أقدم مبلغ لم يُحصّل؟', 'How many days old is the oldest unpaid amount?']] },
  'ORG-03': CLOSE,
  'ORG-04': { k: 'share', dec: 1, all: ['كم كان متوسط عدد الموظفين في الفترة؟', 'What was the average number of staff in the period?'], part: ['كم موظفًا ترك العمل؟', 'How many staff left?'], x: [['fill_days', 'كم يومًا استغرق ملء الشاغر في المعتاد (الوسيط)؟', 'How many days did filling a vacancy usually take (median)?']] },
  'ORG-05': { k: 'num', u: 'inc', int: 1, all: ['كم حادثًا سُجل؟', 'How many incidents were recorded?'], x: [['critical', 'كم منها حرج؟', 'How many of them were critical?'], ['refer_hours', 'كم ساعة استغرقت إحالة الحادث في المعتاد (الوسيط)؟', 'How many hours did referral usually take (median)?'], ['fixed', 'كم حادثًا ثبت تصحيح سببه؟', 'For how many was the correction verified?']] },
  'ORG-06': { k: 'share', all: ['كم حسابًا كان مستحقًا للمراجعة؟', 'How many accounts were due for review?'], part: ['كم منها روجع في موعده؟', 'How many of them were reviewed on time?'], x: [['incidents', 'كم حادث بيانات وقع؟', 'How many data incidents happened?'], ['contain_hours', 'كم ساعة استغرق احتواء الحادث في المعتاد (الوسيط)؟', 'How many hours did containment usually take (median)?']] },
  'ORG-07': { k: 'share', all: ['كم اختبار قبول في الخطة؟', 'How many acceptance tests are in the plan?'], part: ['كم منها نُفذ وله نتيجة وإثبات؟', 'How many of them were done with a result and evidence?'], def: 189, x: [['paths', 'كم مسار عمل فُعّل من أصل 37؟', 'How many of the 37 workflows are active?']] },
  'ORG-08': { k: 'share', all: ['كم مقعدًا في الدورة؟', 'How many seats does the course have?'], part: ['كم مقعدًا تأكد حجزه قبل البداية؟', 'How many seats were confirmed before the start?'] },
};
/* clinical wording belongs to the clinical project: its definition is shown and the questions stay general */
const KPI_ANY = { k: 'share', dec: 1, over: 1, all: ['كم العدد الكلي حسب التعريف أعلاه؟', 'What is the total, following the definition above?'], part: ['كم منها تحقق فيه المطلوب؟', 'How many of them met it?'] };
const kpiAsk = (c) => KPI_ASK[c] || KPI_ANY;
const kpiNum = (n) => n == null ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
/* a value as people read it: "90%", "3 working days", "Yes" */
function kpiVal(code, v) {
  if (v == null) return '—';
  const a = kpiAsk(code);
  if (a.k === 'yes') return v >= 100 ? T('نعم', 'Yes') : v <= 0 ? T('لا', 'No') : `${v}%`;
  return a.u ? `${kpiNum(v)} ${kpiUnit(a.u, Number(v))}` : `${kpiNum(v)}%`;
}
const kpiOf = (code, n, d) => kpiAsk(code).k === 'share' && n != null && d != null ? T(`${kpiNum(n)} من ${kpiNum(d)}`, `${kpiNum(n)} of ${kpiNum(d)}`) : '';
const kpiMedian = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) * 50) / 100; };

/* ---- the period in words, from the approved frequency ---- */
const kpiEvery = (p) => /أسبوع/.test(p || '') ? 'w' : /4/.test(p || '') ? 4 : /ربع|3/.test(p || '') ? 3 : /^(عند|لكل)/.test(p || '') ? 'e' : 1;
function kpiPeriodName(iso, ev) {
  const d = new Date(iso + 'T00:00'); const loc = T('ar-JO-u-nu-latn', 'en-GB');
  const f = (x, o) => x.toLocaleDateString(loc, o);
  if (ev === 'e') return f(d, { day: 'numeric', month: 'long', year: 'numeric' });
  if (ev === 'w') { const e = dAdd(d, 6); return T(`من ${f(d, { day: 'numeric', month: 'long' })} إلى ${f(e, { day: 'numeric', month: 'long' })}`, `${f(d, { day: 'numeric', month: 'short' })} to ${f(e, { day: 'numeric', month: 'short' })}`); }
  if (ev === 1) return f(d, { month: 'long', year: 'numeric' });
  const e = new Date(d.getFullYear(), d.getMonth() + ev - 1, 1);
  return T(`من ${f(d, { month: 'long' })} إلى ${f(e, { month: 'long', year: 'numeric' })}`, `${f(d, { month: 'long' })} to ${f(e, { month: 'long', year: 'numeric' })}`);
}
/* the current period first, then earlier ones; the last finished one is preselected */
function kpiPeriods(ev) {
  const n = new Date(); n.setHours(0, 0, 0, 0);
  if (ev === 'w') { const s = dAdd(n, -n.getDay()); return { list: Array.from({ length: 9 }, (_, i) => dIso(dAdd(s, -7 * i))), at: n.getDay() >= 4 ? 0 : 1 }; }
  const m = Math.floor(n.getMonth() / ev) * ev;
  return { list: Array.from({ length: ev === 1 ? 13 : 5 }, (_, i) => dIso(new Date(n.getFullYear(), m - ev * i, 1))), at: 1 };
}

async function viewKpi(v) {
  const [{ data: defs }, { data: vals }] = await Promise.all([
    sb.from('kpi_defs').select('*').order('sort'),
    sb.from('kpi_values').select('*').order('period_start', { ascending: false }).limit(200),
  ]);
  const by = Object.fromEntries(defs.map((k) => [k.code, k]));
  const mine = defs.filter((k) => has(...k.collector_roles) && (!k.clinical_owned || isGM()));
  const same = {}; defs.forEach((k) => { same[k.name_ar] = (same[k.name_ar] || 0) + 1; });
  const name = (k) => { const t = kpiAsk(k.code).tag; return T(k.name_ar.replace('لـ PD', 'لمديرة البرامج'), k.name_en.replace(/\bPD\b/, 'the Program Director')) + (same[k.name_ar] > 1 ? ` (${t ? T(...t) : k.role_label || k.code})` : ''); };
  const groups = [['IND', 'أداء الموظفين', 'Staff'], ['SUP', 'الإشراف', 'Supervision'], ['DEP', 'الأقسام', 'Departments'], ['PRG', 'البرامج والأسر', 'Programs and families'], ['ORG', 'المركز كله', 'The whole centre']];
  v.innerHTML = `<div class="page-head"><div><h1>${L('إدخال المؤشرات', 'KPI entry')}</h1>
    <div class="sub">${L('اختر المؤشر ثم أجب عن السؤال كما حدث فعلًا. النظام يحسب النتيجة.', 'Choose the indicator, then answer the question with what actually happened. The system works out the result.')}</div></div></div>
    <form class="card form ke" id="kf" novalidate>
      <div class="field"><label class="lbl" for="kc">${L('ماذا تريد أن تسجل؟', 'What do you want to record?')}</label><select id="kc"><option value="">${L('اختر المؤشر', 'Choose an indicator')}</option>
        ${groups.map(([g, a, e]) => { const o = mine.filter((k) => k.level === g); return o.length ? `<optgroup label="${L(a, e)}">${o.map((k) => `<option value="${k.code}">${esc(name(k))}</option>`).join('')}</optgroup>` : ''; }).join('')}</select></div>
      <div id="kb"></div></form>
    <h2 style="margin-top:22px">${L('آخر ما سُجل', 'Recorded lately')}</h2>
    ${vals.length ? `<div class="tbl"><table><tr><th>${L('المؤشر', 'Indicator')}</th><th>${L('عن', 'About')}</th><th>${L('الفترة', 'Period')}</th><th>${L('النتيجة', 'Result')}</th><th>${L('ملاحظة', 'Note')}</th></tr>
      ${vals.map((x) => { const k = by[x.kpi_code]; const o = kpiOf(x.kpi_code, x.numerator, x.denominator); return `<tr><td>${esc(k ? name(k) : x.kpi_code)}</td><td>${x.staff_id ? esc(staffName(x.staff_id)) : x.dept_code ? deptName(x.dept_code) : k && ['DEP', 'PRG'].includes(k.level) ? L('كل الأقسام', 'All departments') : L('المركز', 'The centre')}</td><td>${esc(kpiPeriodName(x.period_start, kpiEvery(k?.period)))}</td><td><b>${esc(kpiVal(x.kpi_code, x.value))}</b>${o ? `<div class="sub">${esc(o)}</div>` : ''}</td><td>${esc(x.note || '')}</td></tr>`; }).join('')}</table></div>` : `<div class="empty">${L('لم يُسجل شيء بعد.', 'Nothing recorded yet.')}</div>`}`;
  const kc = $('#kc'); const box = $('#kb'); let cases = [];
  const num = (id, q, o = {}) => `<div class="field"><label class="lbl" for="${id}">${L(...q)}</label><input type="number" inputmode="decimal" id="${id}" min="${o.min ?? 0}" ${o.max ? `max="${o.max}"` : ''} step="${o.int ? 1 : 'any'}" ${o.val != null ? `value="${o.val}"` : ''}></div>`;

  const draw = () => {
    const k = by[kc.value]; cases = [];
    if (!k) { box.innerHTML = ''; return; }
    const a = kpiAsk(k.code), ev = kpiEvery(k.period); let who = '';
    if (['IND', 'SUP'].includes(k.level)) {
      const cand = S.staff.filter((s) => s.status !== 'left' && [s.role_code, ...(s.extra_roles || [])].some((r) => k.role_codes.includes(r)));
      const pick = cand.length === 1 ? cand[0].id : cand.find((s) => s.id === S.ctx.staff.id)?.id;
      who = `<div class="field"><label class="lbl" for="ks">${L('عن أي موظف؟', 'About which employee?')}</label><select id="ks"><option value="">${L('اختر الموظف', 'Choose an employee')}</option>${cand.map((s) => `<option value="${s.id}" ${s.id === pick ? 'selected' : ''}>${esc(staffName(s.id))}</option>`).join('')}</select></div>`;
    } else if (k.level !== 'ORG') {
      who = `<div class="field"><label class="lbl" for="kdp">${L('عن أي قسم؟', 'About which department?')}</label><select id="kdp"><option value="">${L('كل الأقسام', 'All departments')}</option>${Object.values(S.depts).map((d) => `<option value="${d.code}">${L(d.name_ar, d.name_en)}</option>`).join('')}</select></div>`;
    }
    const P = ev === 'e' ? null : kpiPeriods(ev);
    const when = P ? `<select id="kp">${P.list.map((p, i) => `<option value="${p}" ${i === P.at ? 'selected' : ''}>${esc(kpiPeriodName(p, ev))}${i ? '' : ` (${L('لم تنته بعد', 'not finished')})`}</option>`).join('')}</select>` : `<input type="date" id="kp" value="${dIso(new Date())}">`;
    const whenQ = ev === 'w' ? ['أي أسبوع؟', 'Which week?'] : ev === 1 ? ['أي شهر؟', 'Which month?'] : ev === 'e' ? (k.level === 'ORG' ? ['متى بدأت الدورة؟', 'When did the course start?'] : ['ما تاريخ التسوية؟', 'What is the settlement date?']) : ['أي فترة؟', 'Which period?'];
    const o = { int: a.k === 'share' ? !a.dec : a.int };
    const q = a.k === 'share' ? `<div class="grid g2">${num('kd', a.all, { ...o, val: a.def })}${num('kn', a.part, o)}</div>`
      : a.k === 'num' ? num('kn', a.all, { ...o, min: a.min, max: a.max })
        : a.k === 'yes' ? `<div class="field"><span class="lbl">${L(...a.all)}</span><div class="ke-yes"><label><input type="radio" name="ky" value="1"> ${L('نعم', 'Yes')}</label><label><input type="radio" name="ky" value="0"> ${L('لا', 'No')}</label></div></div>`
          : `<div class="field"><label class="lbl" for="kn">${L(...a.all)}</label><div class="row ke-add"><input type="number" inputmode="decimal" id="kn" min="0" step="any"><span class="sub">${esc(kpiUnit(a.u))}</span><button type="button" class="btn" id="kadd">${L('إضافة', 'Add')}</button></div><div class="chips" id="kch"></div></div>`;
    box.innerHTML = `<div class="grid g2">${who}<div class="field"><label class="lbl" for="kp">${L(...whenQ)}</label>${when}</div></div>
      ${k.clinical_owned ? `<p class="ke-def">${esc(k.definition_ar || '')}</p>` : ''}${q}
      ${a.hint ? `<p class="ke-hint">${L(...a.hint)}</p>` : ''}
      <div class="ke-res" id="kr" aria-live="polite" hidden></div>
      ${a.x ? `<details class="ke-more"><summary>${L('تفاصيل إضافية إن وجدت', 'More details, if any')}</summary><div class="grid g2">${a.x.map(([id, ar, en]) => num('kx_' + id, [ar, en])).join('')}</div></details>` : ''}
      <div class="field"><label class="lbl" for="kno">${L('ملاحظة (اختياري)', 'Note (optional)')}</label><input type="text" id="kno"></div>
      <div class="ke-msg" id="km" role="alert" hidden></div>
      <div class="row"><button class="btn primary">${L('حفظ', 'Save')}</button></div>
      <details class="ke-more"><summary>${L('التعريف المعتمد لهذا المؤشر', 'The approved definition')}</summary><p>${esc(k.definition_ar || '')}</p><p class="sub">${esc(k.code)} · ${L('المصدر', 'Source')}: ${esc(k.source || '—')}</p></details>`;
    if (a.k === 'cases') {
      $('#kadd').onclick = () => { addCase(); $('#kn').focus(); };
      $('#kn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addCase(); } };
    }
    ['ks', 'kdp', 'kp'].forEach((i) => { const el = $('#' + i); if (el) el.onchange = fill; });
    box.oninput = () => { say(''); result(); };
    fill();
  };
  const say = (t) => { const m = $('#km'); if (m) { m.textContent = t; m.hidden = !t; } };
  const val = (id) => { const e = $('#' + id); return !e || e.value === '' ? null : Number(e.value); };
  const addCase = () => { const n = val('kn'); if (n == null) return true; if (n < 0) { say(T('المدة لا تكون أقل من صفر.', 'A duration cannot be below zero.')); return false; } cases.push(n); $('#kn').value = ''; say(''); chips(); return true; };
  const chips = () => {
    const u = kpiAsk(kc.value).u;
    $('#kch').innerHTML = cases.map((c, i) => `<span class="chip">${esc(kpiNum(c))} ${esc(kpiUnit(u, c))} <button type="button" data-i="${i}" aria-label="${L('حذف', 'Remove')}">×</button></span>`).join('');
    document.querySelectorAll('#kch [data-i]').forEach((b) => { b.onclick = () => { cases.splice(+b.dataset.i, 1); chips(); }; });
    result();
  };
  /* the answers as stored: numerator, denominator, and the detail behind them */
  const read = () => {
    const a = kpiAsk(kc.value); let n = null, d = null;
    if (a.k === 'share') { n = val('kn'); d = val('kd'); if (d === 0 && n == null) n = 0; }
    else if (a.k === 'yes') { const r = document.querySelector('[name=ky]:checked'); if (r) { n = +r.value; d = 1; } }
    else if (a.k === 'cases') n = cases.length ? kpiMedian(cases) : null;
    else n = val('kn');
    return { a, n, d };
  };
  const wrong = ({ a, n, d }) => {
    if (a.k === 'cases') return n == null ? T('أضف مدة حالة واحدة على الأقل.', 'Add the duration of at least one case.') : '';
    if (n == null || (a.k === 'share' && d == null)) return a.k === 'share' ? T('أجب عن السؤالين.', 'Answer both questions.') : T('أجب عن السؤال.', 'Answer the question.');
    if (n < 0 || d < 0) return T('العدد لا يكون أقل من صفر.', 'The number cannot be below zero.');
    if ((a.k === 'share' && !a.dec) || a.int) if (n % 1 || (d || 0) % 1) return T('اكتب عددًا صحيحًا دون كسور.', 'Enter a whole number.');
    if (a.k === 'share' && n > d && !a.over) return T(`العدد الثاني (${kpiNum(n)}) أكبر من العدد الأول (${kpiNum(d)}). راجع الرقمين.`, `The second number (${kpiNum(n)}) is larger than the first (${kpiNum(d)}). Check both.`);
    if (a.k === 'share' && d === 0 && n > 0) return T('العدد الأول صفر، فلا يمكن أن يكون الثاني أكبر منه.', 'The first number is zero, so the second cannot be larger.');
    if (a.max && (n > a.max || n < a.min)) return T(`اكتب رقمًا من ${a.min} إلى ${a.max}.`, `Enter a number from ${a.min} to ${a.max}.`);
    return '';
  };
  const result = () => {
    const r = read(), el = $('#kr'); let t = '';
    if (!wrong(r)) {
      if (r.a.k === 'share') t = r.d === 0 ? T('لم يكن هناك ما يُحسب في هذه الفترة.', 'There was nothing to count in this period.') : T(`النتيجة: ${kpiOf(kc.value, r.n, r.d)}، أي `, `Result: ${kpiOf(kc.value, r.n, r.d)}, which is `) + `${Math.round(1000 * r.n / r.d) / 10}%`;
      else if (r.a.k === 'cases') t = T(`المدة المعتادة (الوسيط): ${kpiVal(kc.value, r.n)}، من ${cases.length === 1 ? 'حالة واحدة' : cases.length === 2 ? 'حالتين' : cases.length < 11 ? cases.length + ' حالات' : cases.length + ' حالة'}`, `Usual duration (median): ${kpiVal(kc.value, r.n)}, from ${cases.length} case${cases.length > 1 ? 's' : ''}`);
    }
    el.textContent = t; el.hidden = !t;
  };
  /* what is already recorded for the same person and period comes back, so saving corrects it */
  let turn = 0;
  const key = () => ({ kpi_code: kc.value, staff_id: $('#ks')?.value || null, dept_code: $('#kdp')?.value || null, period_start: $('#kp').value });
  const fill = async () => {
    const my = ++turn, r = key(); if (!r.period_start || ($('#ks') && !r.staff_id)) return put(null);
    const { data } = await sb.from('kpi_values').select('*').eq('kpi_code', r.kpi_code).eq('period_start', r.period_start);
    if (my === turn && $('#kr')) put((data || []).find((x) => (x.staff_id || null) === r.staff_id && (x.dept_code || null) === r.dept_code));
  };
  let had = false;
  const put = (x) => {
    if (!x && !had) return; had = !!x;
    const a = kpiAsk(kc.value), set = (id, y) => { const e = $('#' + id); if (e) e.value = y ?? ''; };
    cases = []; if (a.k === 'cases') { cases = [...(x?.detail?.cases || [])]; chips(); }
    else if (a.k === 'yes') document.querySelectorAll('[name=ky]').forEach((e) => { e.checked = !!x && +e.value === +x.numerator; });
    else { set('kn', x?.numerator); set('kd', x ? x.denominator : a.def); }
    (a.x || []).forEach(([id]) => set('kx_' + id, x?.detail?.[id]));
    set('kno', x?.note); result();
    say(x ? T('هذه الفترة مسجلة من قبل. الحفظ يعدل ما سُجل.', 'This period is already recorded. Saving changes the record.') : '');
  };
  kc.onchange = () => { had = false; draw(); };
  if (S.kpiLast && mine.some((k) => k.code === S.kpiLast)) { kc.value = S.kpiLast; S.kpiLast = null; draw(); }
  $('#kf').onsubmit = async (e) => {
    e.preventDefault(); const k = by[kc.value]; if (!k) return;
    const a = kpiAsk(k.code), r0 = key();
    if ($('#ks') && !r0.staff_id) return say(T('اختر الموظف.', 'Choose the employee.'));
    if (!r0.period_start) return say(T('اختر التاريخ.', 'Choose the date.'));
    if (a.k === 'cases' && !addCase()) return;
    const r = read(), bad = wrong(r); if (bad) return say(bad);
    const detail = {}; if (a.k === 'cases') detail.cases = cases;
    for (const [id] of a.x || []) { const n = val('kx_' + id); if (n != null) { if (n < 0) return say(T('العدد لا يكون أقل من صفر.', 'The number cannot be below zero.')); detail[id] = n; } }
    const b = e.submitter; if (b) b.disabled = true;
    const { error } = await sb.from('kpi_values').upsert({ ...r0, numerator: r.n, denominator: r.d, detail: Object.keys(detail).length ? detail : null, note: $('#kno').value.trim() || null, entered_by: S.ctx.staff.id, source: k.clinical_owned ? 'clinical_import' : 'manual' }, { onConflict: 'kpi_code,staff_id,dept_code,period_start' });
    if (error) { if (b) b.disabled = false; return toast(errMsg(error), true); }
    S.kpiLast = k.code; toast(T('تم الحفظ', 'Saved')); route(); // stay on the same indicator for the next employee
  };
}
