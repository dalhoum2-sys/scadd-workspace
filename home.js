/* SCADD Workspace — a home screen for each kind of job (v0.10).
   Every person opens on one page that holds what matters to them and their job: what needs them now,
   the forms their job uses, their time (leave, attendance), their growth, and, for leaders, their team.
   The GM can preview anyone's screen at #/as/<staff id> ("View as"); nothing can be sent from a preview.
   Clinical measures stay in the session system (owned by the clinical project). */

/* Job families. Each lists the quick forms shown on the screen and the work standard that applies. */
const JOB = {
  abat:    { roles: ['BT'], ar: 'فني تحليل السلوك', en: 'Behaviour technician',
             forms: ['HR-LV', 'HR-DP', 'QM-INC', 'F02'], std: ['المعيار: 6 جلسات يوميًا و30 جلسة أسبوعيًا.', 'Standard: 6 sessions a day, 30 a week.'], sessions: true },
  therapist: { roles: ['ST', 'TT'], ar: 'معالج', en: 'Therapist', forms: ['HR-LV', 'HR-DP', 'QM-INC', 'HR-TRN'], sessions: true },
  teacher: { roles: ['TE'], ar: 'معلم تربية خاصة', en: 'Special education teacher', forms: ['HR-LV', 'HR-DP', 'QM-INC', 'AD-PR'], sessions: true },
  shadow:  { roles: ['SH'], ar: 'معلم ظل', en: 'Shadow teacher', forms: ['HR-LV', 'HR-DP', 'QM-INC', 'F02'] },
  lead:    { roles: ['BA', 'QS', 'SL', 'OT', 'IH', 'IS'], ar: 'مشرف ورئيس قسم', en: 'Supervisor and department head',
             forms: ['F11', 'HR-PRB', 'F06', 'HR-LV'], sessions: true },
  pd:      { roles: ['PD'], ar: 'مدير البرامج', en: 'Program Director', forms: ['F11', 'HR-PRB', 'F06', 'HR-LV'], sessions: true },
  office:  { roles: ['AD'], ar: 'مدير المكتب', en: 'Office Manager', forms: ['A05', 'A16', 'AD-FP', 'A36'] },
  ops:     { roles: ['OP'], ar: 'العمليات والتدريب', en: 'Operations and training', forms: ['F01', 'F04', 'F05', 'F07'] },
  finance: { roles: ['FM'], ar: 'المدير المالي', en: 'Financial Manager', forms: ['HR-LV', 'AD-PR', 'HR-LTR', 'QM-SUG'] },
  gm:      { roles: ['GM'], ar: 'المدير العام', en: 'General Manager', forms: ['F11', 'A36', 'QM-SUG', 'HR-LTR'] },
};
const ROLE_STD = {
  QS: ['المعيار: 10 ساعات مباشرة و20 ساعة إشراف و5 ساعات تقارير أسبوعيًا.', 'Standard: 10 direct, 20 supervision and 5 reporting hours a week.'],
  BA: ['المعيار: 22 حالة لكل محلل.', 'Standard: a caseload of 22 per analyst.'],
};
const jobOf = (role) => Object.entries(JOB).find(([, j]) => j.roles.includes(role))?.[0] || 'teacher';
const HOME_LV = { annual: ['سنوية', 'annual'], sick: ['مرضية', 'sick'], emergency: ['طارئة', 'emergency'], unpaid: ['دون راتب', 'unpaid'], maternity: ['أمومة', 'maternity'],
  paternity: ['أبوة', 'paternity'], bereavement: ['وفاة', 'bereavement'], hajj: ['حج', 'Hajj'], other: ['أخرى', 'other'] };
const REQ_ST = { submitted: ['مُرسل', 'Sent'], in_review: ['قيد المراجعة', 'In review'], returned: ['أُعيد إليك', 'Returned to you'], approved: ['معتمد', 'Approved'],
  rejected: ['مرفوض', 'Rejected'], recorded: ['مسجل', 'Recorded'], closed: ['مغلق', 'Closed'], cancelled: ['ملغى', 'Cancelled'] };

async function viewHome(v, sid) {
  const preview = !!sid && sid !== S.ctx.staff.id;
  if (preview && !isGM()) throw new Error('GM_ONLY');
  const d = await rpc('my_home', preview ? { sid } : {});
  const p = d.profile; const job = jobOf(p.role); const J = JOB[job];
  const go = (href) => (preview ? 'href="javascript:void 0" aria-disabled="true"' : `href="${href}"`);

  const [payM, feeM] = job === 'finance' ? await Promise.all([latestMonth('pay_line', 'pay_month'), latestMonth('fin_charge', 'service_month')]) : [];
  /* role data the person can already see in the app; fetched only for the jobs that use it */
  const [adm, units, forms, cases, myDay, mine] = await settle([
    ['office', 'pd'].includes(job) ? rpc('adm_summary') : null,
    job === 'finance' ? rpc('money_by_unit', { p_pay_month: payM, p_fee_month: feeM }) : null,
    sb.from('form_defs').select('code,title_ar,title_en').in('code', J.forms).then((r) => r.data || []),
    rpc('my_cases', preview ? { sid } : {}),
    homeDay(p.id),
    alertsLoad(preview ? sid : null),
  ]);

  /* What needs you now: one source for every job (alerts.js). The Operations Manager's schedule card above already lists these. */
  const onCard = !preview && job === 'ops' ? ['clash', 'plan_low', 'cover'] : [];
  const items = mine && mine.filter((a) => a.up || !onCard.includes(a.code));
  const t = d.team;

  /* Greeting and header */
  const h = new Date().getHours();
  const greet = h < 12 ? T('صباح الخير', 'Good morning') : T('مساء الخير', h < 18 ? 'Good afternoon' : 'Good evening');
  const first = T((p.name_ar || '').split(' ')[0], (p.name_en || p.name_ar || '').split(' ')[0]);
  const clin = S.ctx.settings?.clinical_app_url; // the data entry window (#/clinical) is set up
  const fm = Object.fromEntries((forms || []).map((f) => [f.code, f]));
  const quick = J.forms.filter((c) => fm[c]).map((c) => `<a class="ov" ${go('#/forms/' + c)}><span class="ic violet">＋</span><span><b>${L(fm[c].title_ar, fm[c].title_en)}</b></span></a>`).join('');
  const std = ROLE_STD[p.role] || J.std;

  /* My work: one card that differs by job */
  let work = '';
  const doors = ['abat', 'therapist', 'teacher', 'shadow'].includes(job) ? `<div class="doors">
      <a class="door teal" ${go('#/clinical')}><span class="ic">▶</span><b>${L('جدولي وبدء الجلسة', 'My schedule and start a session')}</b><span>${L('إدخال بيانات الجلسات', 'Session data entry')}</span></a>
      <a class="door violet" ${go('#/file')}><span class="ic">◉</span><b>${L('ملفي', 'My file')}</b><span>${L('بياناتي ووثائقي وطلباتي', 'My details, documents and requests')}</span></a></div>` : '';
  const caseHtml = Array.isArray(cases) && (J.sessions || job === 'shadow') ? casesCard(cases, p.id, go) : '';
  if (J.sessions) work += `<p style="margin:0 0 10px">${L('سجّل جلساتك وأكمل معلومات أطفالك في صفحة نظام الجلسات.', 'Record your sessions and complete your children\'s information on the Session system page.')}</p>
    ${clin ? `<a class="btn" ${go('#/clinical')}>${LI('افتح نظام الجلسات', 'Open the session system')}</a>` : ''}`;
  if (std) work += `<p class="muted" style="margin:12px 0 0">${L(...std)}</p>`;
  if (caseHtml) work += `<div style="margin-top:${work ? 14 : 0}px">${caseHtml}</div>`;
  if (job === 'shadow') work += `<p style="margin:0">${L('ترافق الطفل في الصف وتنقل ملاحظاتك إلى مشرفك. أي حادث يُبلَّغ عنه في اليوم نفسه.', 'You support the child in class and pass your notes to your supervisor. Report any incident the same day.')}</p>`;
  if (job === 'office' && adm) work += `<div class="vital" style="margin-top:0">
      <a ${go('#/adm')}><b class="ltr">${num(adm.enquiries_open ?? adm.enquiries_follow_up ?? 0)}</b><span>${L('طلبات قبول قيد المتابعة', 'enquiries being followed up')}</span></a>
      <a ${go('#/adm/students')}><b class="ltr">${num(adm.active)}</b><span>${L('أطفال مسجلون', 'children enrolled')}</span></a>
      <a ${go('#/hr/month')}><b class="ltr">${L('البصمة', 'Fingerprint')}</b><span>${L('استيراد الحضور وتسجيل طلبات موظفي الخدمات', 'import attendance and record service staff requests')}</span></a></div>`;
  if (job === 'ops') work += `<a class="btn primary" ${go('#/ops')} style="margin-bottom:10px">${L('سير العمليات: أين يقف كل طلب', 'Operations: where each request stands')}</a><p style="margin:0">${L('جولة الصباح، ثم ملخص الجولات، ثم تقرير نهاية اليوم. أنت تُعدّ وتنسّق وتسجّل؛ القرار للمدير المختص.', 'Morning round, then the rounds summary, then the end-of-day report. You prepare, coordinate and record; decisions stay with the responsible manager.')}</p>`;
  if (job === 'finance' && units) work += `<div class="vital" style="margin-top:0">${Object.entries(units).map(([u, x]) => `
      <a ${go('#/pay')}><b class="ltr">${num(x.pay?.lines) ? jd(x.pay.net) : '—'}</b><span>${u === 'inclusion' ? L('صافي رواتب الدمج', 'Inclusion net payroll') : L('صافي رواتب المركز', 'Centre net payroll')} · ${monthName(payM)}${num(x.pay?.lines) ? '' : ` · ${L('لم تُدخل', 'not entered')}`}</span></a>
      <a ${go('#/inc')}><b class="ltr">${num(x.fees?.net) > 0 ? Math.round(100 * num(x.fees.paid) / num(x.fees.net)) + '%' : '—'}</b><span>${u === 'inclusion' ? L('من رسوم الدمج محصّلة', 'of Inclusion fees collected') : L('من رسوم المركز محصّلة', 'of centre fees collected')} · ${monthName(feeM)}${num(x.fees?.net) > 0 ? '' : ` · ${L('لم تُدخل', 'not entered')}`}</span></a>`).join('')}</div>`;
  if (t) work += `<div class="vital" style="margin-top:${work ? 14 : 0}px">
      <a ${go(preview ? '#/team/' + p.id : '#/team')}><b class="ltr">${t.direct}</b><span>${L('في فريقك مباشرة', 'report to you directly')}</span></a>
      ${t.trial ? `<a ${go(preview ? '#/team/' + p.id : '#/team')}><b class="ltr">${t.trial}</b><span>${L('في فترة التجربة', 'on probation')}</span></a>` : ''}
      ${t.off_today ? `<a ${go('#/absences')}><b class="ltr">${t.off_today}</b><span>${L('في إجازة اليوم', 'on leave today')}</span></a>` : ''}</div>`;

  /* My time */
  const lv = d.leave; const at = d.attendance || {};
  const time = `<div class="card"><h2 style="margin-top:0">${L('وقتي', 'My time')}</h2>
    ${lv ? `<p style="margin:0 0 6px"><b style="font-size:26px" class="ltr">${num(lv.remaining)}</b> ${L(`يوم إجازة سنوية متبقٍ من ${num(lv.entitlement)}`, `annual leave days left of ${num(lv.entitlement)}`)}</p>
      ${!p.hire_date ? `<p class="muted" style="margin:0">${L('تاريخ تعيينك غير مسجّل بعد، فالرصيد تقديري.', 'Your hire date is not on file yet, so this balance is an estimate.')}</p>` : ''}
      ${!lv.eligible ? `<p class="muted" style="margin:0">${L('تبدأ الإجازة السنوية بعد إتمام 3 أشهر من الخدمة.', 'Annual leave starts after 3 months of service.')}</p>` : ''}` : `<p class="muted">${L('لا يوجد ملف موارد بشرية مرتبط بعد.', 'No HR file is linked yet.')}</p>`}
    ${d.leave_next.map((x) => `<p style="margin:6px 0 0">${L(`إجازة ${HOME_LV[x.type]?.[0] || ''} من ${fmtDate(x.from)} إلى ${fmtDate(x.to)}${x.status === 'requested' ? ' (بانتظار الموافقة)' : ''}`,
      `${HOME_LV[x.type]?.[1] || ''} leave ${fmtDate(x.from)} to ${fmtDate(x.to)}${x.status === 'requested' ? ' (waiting for approval)' : ''}`)}</p>`).join('')}
    ${num(at.days) || num(at.absent) ? `<p class="muted" style="margin:10px 0 0">${L(`هذا الشهر: ${num(at.days)} يوم حضور${num(at.late_days) ? `، تأخير في ${num(at.late_days)} أيام (${num(at.late_min)} دقيقة)` : ''}${num(at.absent) ? `، غياب ${num(at.absent)} يوم` : ''}.`,
      `This month: ${num(at.days)} days present${num(at.late_days) ? `, late on ${num(at.late_days)} days (${num(at.late_min)} min)` : ''}${num(at.absent) ? `, ${num(at.absent)} days absent` : ''}.`)}</p>` : ''}
    <div class="row" style="margin-top:12px"><a class="btn" ${go('#/forms/HR-LV')}>${LI('اطلب إجازة', 'Request leave')}</a><a class="btn" ${go('#/forms/HR-DP')}>${LI('اطلب مغادرة', 'Request a short leave')}</a></div></div>`;

  /* My growth */
  const fb = d.feedback;
  const growth = `<div class="card"><h2 style="margin-top:0">${L('تطوّري', 'My growth')}</h2>
    ${d.goals.length ? `<div class="needs">${d.goals.slice(0, 3).map((g) => `<a ${go('#/me')}><span class="dot"></span><span>${esc(g.title)}${g.due ? ` <span class="muted">· ${fmtDate(g.due)}</span>` : ''}</span></a>`).join('')}</div>`
      : `<p class="muted" style="margin:0">${L('لا أهداف بعد. حدّد هدفين أو ثلاثة مع مشرفك.', 'No goals yet. Set two or three with your supervisor.')}</p>`}
    ${fb ? `<p style="margin:10px 0 0">${L(`آخر تغذية راجعة ${fmtDate(fb.date)}. الهدف التالي: ${esc(fb.next_goal || '—')}`, `Latest feedback ${fmtDate(fb.date)}. Next goal: ${esc(fb.next_goal || '—')}`)}</p>` : ''}
    <div class="row" style="margin-top:12px"><a class="btn" ${go('#/me')}>${LI('صفحة تطوّري', 'My development page')}</a><a class="btn" ${go('#/forms/HR-TRN')}>${LI('اطلب تدريبًا', 'Request training')}</a></div></div>`;

  /* My requests */
  const reqs = `<div class="card"><div class="row"><h2 style="margin:0">${L('طلباتي', 'My requests')}</h2><span class="spacer"></span><a class="btn small" ${go('#/mine')}>${LI('عرض الكل', 'See all')}</a></div>
    ${d.requests.length ? `<div class="needs" style="margin-top:8px">${d.requests.map((r) => `<a ${go('#/sub/' + r.id)}><span class="dot ${r.status === 'returned' ? 'act' : ''}"></span><span>${L(r.ar, r.en)} <span class="muted">· ${fmtDate(r.date)}</span></span><span class="go" style="font-size:13px">${L(...(REQ_ST[r.status] || [r.status, r.status]))}</span></a>`).join('')}</div>`
      : `<p class="muted" style="margin:8px 0 0">${L('لا طلبات مفتوحة.', 'No open requests.')}</p>`}</div>`;

  v.innerHTML = `${preview ? `<div class="preview-bar"><span>${L(`معاينة الشاشة الرئيسية: ${esc(p.name_ar)}. التنبيهات هنا هي تنبيهاته الفعلية الآن، ولا يُرسل شيء.`, `Home screen preview: ${esc(p.name_en || p.name_ar)}. The alerts are the ones they really have now, and nothing is sent.`)}</span>
      <span class="spacer"></span>${p.has_login !== false ? `<button class="btn small primary" id="aaStart">${LI('ادخل بحسابه للتجربة', 'Use this account to test')}</button>` : ''}<a class="btn small" href="#/as">${LI('شاشة أخرى', 'Another screen')}</a><a class="btn small" href="#/home">${LI('رجوع لشاشتي', 'Back to mine')}</a></div>` : ''}
    <div class="page-head"><div><p class="hello">${esc(greet)}${LANG === 'en' ? ',' : '،'} ${esc(first)}</p>
      <p class="muted" style="margin:2px 0 0">${L(p.job_title_ar || '', p.job_title_en || p.job_title_ar || '') || roleName(p.role)}${p.supervisor ? ` · ${L('مشرفك', 'Your supervisor')}: ${esc(T(p.supervisor.ar, p.supervisor.en || p.supervisor.ar))}` : ''}</p></div>
      <div class="row"><a class="btn primary" ${go('#/forms')}>${LI('طلب جديد', 'New request')}</a><a class="btn" ${go('#/mine')}>${LI('طلباتي', 'My requests')}</a><a class="btn" ${go('#/file')}>${LI('ملفي', 'My file')}</a></div></div>
    ${job === 'ops' ? `<div id="hsched">${preview ? `<div class="card" style="margin-bottom:14px"><a class="btn primary" ${go('#/sched')}>${LI('افتح تنسيق الجداول', 'Open the schedule desk')}</a></div>` : ''}</div>` : ''}<div id="hmorn"></div><div id="hnews"></div>
    ${homeDayHtml(myDay, go, cases, !preview)}${doors}
    ${items && !items.length && mine.length ? '' : alertCard(items, go)}
    <div id="hboard" style="margin-top:14px"></div>
    <div id="hchg" style="margin-top:14px"></div>${job === 'pd' ? '<div id="hdp"></div>' : ''}
    <div class="row" style="margin:20px 4px 10px"><h3 class="section" style="margin:0">${L('نماذج عملك', 'Forms for your job')}</h3><span class="spacer"></span><a class="btn small" ${go('#/forms')}>${LI('كل النماذج', 'All forms')}</a></div>
    <div class="overview">${quick}</div>
    ${work ? `<div class="card" style="margin-bottom:14px"><h2 style="margin-top:0">${t && !J.sessions ? L('فريقي', 'My team') : L('عملي', 'My work')}</h2>${work}</div>` : ''}
    <div class="grid g2">${time}${growth}</div>
    <div style="margin-top:14px">${reqs}</div>
    ${d.notices.filter((a) => Date.now() - new Date(a.date) < 14 * 864e5).map((a) => `<div class="card tight" style="margin-top:14px"><b>${esc(T(a.ar, a.en || a.ar))}</b><div class="muted">${esc(T(a.body_ar || '', a.body_en || a.body_ar || ''))}</div></div>`).join('')}`;
  if (!preview) morningCard($('#hmorn'));
  /* the figures of the job (board.js); they arrive after the page, so nobody waits for them */
  const hb = $('#hboard');
  if (['abat', 'therapist', 'teacher', 'shadow', 'lead', 'pd', 'ops'].includes(job)) boardCard(hb, { sid: preview ? sid : null, go, full: true }).then(() => preview && deadLinks(hb));
  if (job === 'office') officeCard(hb, go).then(() => preview && deadLinks(hb));
  if (!preview && ['lead', 'pd'].includes(job) && $('#hchg')) changesCard($('#hchg'));
  if (!preview && job === 'pd' && $('#hdp')) dpCard($('#hdp'));
  if (!preview && job === 'ops' && $('#hsched')) schedHomeCard($('#hsched'));
  if (!preview && J.sessions && $('#hnews')) schedNewsCard($('#hnews'));
  if (!preview && Array.isArray(myDay)) myDay.filter((a) => a.n === 1).forEach((a) => apMarkWire(a, () => route(), v));
  if (preview && $('#aaStart')) $('#aaStart').onclick = () => actAsConfirm(sid);
  if (preview) deadLinks(v);
}
const deadLinks = (el) => el.querySelectorAll('[aria-disabled]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); toast(L('هذه معاينة؛ لا يُرسل شيء.', 'This is a preview; nothing is sent.')); }));

/* GM: pick whose screen to see, one person per job (and everyone underneath). */
async function viewAsPicker(v) {
  if (!isGM()) throw new Error('GM_ONLY');
  /* staff.user_id is hidden from the browser; the GM-only RPC says who has a login instead */
  const st = (await rpc('admin_staff_list')).filter((s) => s.status !== 'left').sort((x, y) => x.full_name_ar.localeCompare(y.full_name_ar, 'ar'));
  const groups = Object.entries(JOB).filter(([k]) => k !== 'gm').map(([k, j]) => [k, j, st.filter((s) => j.roles.includes(s.role_code))]).filter(([, , l]) => l.length);
  v.innerHTML = `<div class="page-head"><div><h1>${L('شاشة كل وظيفة', 'Each job\'s screen')}</h1>
      <p class="muted" style="margin:2px 0 0">${L('اختر شخصًا لمعاينة شاشته الرئيسية. ولترى كل ما يراه بالضبط، اضغط «ادخل بحسابه للتجربة» داخل المعاينة.', 'Pick a person to preview their home screen. To see exactly everything they see, press "Use this account to test" inside the preview.')}</p></div></div>
    <div class="grid g2">${groups.map(([k, j, l]) => `<div class="card"><h2 style="margin-top:0">${L(j.ar, j.en)}</h2>
      <div class="needs">${l.map((s) => `<a href="#/as/${s.id}"><span class="dot ${s.has_login ? '' : 'soon'}"></span><span>${esc(T(s.full_name_ar, s.full_name_en || s.full_name_ar))} <span class="muted">· ${roleName(s.role_code)}</span></span><span class="go">${LANG === 'en' ? '›' : '‹'}</span></a>`).join('')}</div></div>`).join('')}</div>
    <p class="muted" style="margin-top:12px">${L('النقطة البرتقالية: لا دخول للنظام بعد.', 'Orange dot: no login yet.')}</p>`;
}


/* v0.27 "My day" (master plan, tier 2): the person's own appointments today from the Workspace calendar, which holds
   all bookings since 23 Dec. Shown for every job that has any; group sessions count once. */
async function homeDay(sid) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
  const { data } = await sb.from('appointment').select('id,kind,title,start_at,end_at,client_id,status,room,source_ref,staff_ids,supervisor_id,cancel_reason').contains('staff_ids', [sid])
    .gte('start_at', d0.toISOString()).lt('start_at', d1.toISOString()).order('start_at');
  const seen = new Map();
  (data || []).filter((a) => a.status !== 'cancelled').forEach((a) => { const k = a.source_ref || a.id; const g = seen.get(k); if (g) g.n++; else seen.set(k, { ...a, n: 1 }); });
  return [...seen.values()];
}
function homeDayHtml(list, go, cases, canMark = false) {
  if (!Array.isArray(list) || !list.length) return '';
  const kids = Object.fromEntries((Array.isArray(cases) ? cases : []).map((c) => [c.client_id, cname(c, true)]));
  const t = (x) => new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); // 24-hour in both languages: ص/م scrambles a right-to-left range
  return `<div class="card" style="margin-bottom:14px"><div class="row"><h2 style="margin:0">${L(`يومي: ${list.length === 1 ? 'موعد واحد' : list.length === 2 ? 'موعدان' : list.length <= 10 ? `${list.length} مواعيد` : `${list.length} موعدًا`}`, `My day: ${list.length} appointment${list.length > 1 ? 's' : ''}`)}</h2><span class="spacer"></span><a class="btn small" ${go('#/cal')}>${LI('التقويم', 'Calendar')}</a></div>
    <div class="needs" style="margin-top:8px">${list.map((a) => { const k = CAL_KINDS[a.kind] || CAL_KINDS.other;
      const mk = canMark && a.n === 1 && apCanMark(a); const marked = a.status === 'done' || a.status === 'no_show';
      return `<a ${go('#/cal')}><span class="dot" style="background:${k[2]}"></span><span><b class="ltr">${t(a.start_at)}–${t(a.end_at)}</b> ${esc(a.title || T(k[0], k[1]))}${a.n > 1 ? ` · ${L(`${a.n} أطفال`, `${a.n} children`)}` : a.client_id && kids[a.client_id] ? ` · <bdi>${esc(kids[a.client_id])}</bdi>` : ''}${a.room ? ` <span class="muted">· ${esc(a.room)}</span>` : ''}${marked ? ` <span class="muted">· ${L(...CAL_ST[a.status])}</span>` : ''}</span>
        ${mk && !marked ? `<span class="row" style="gap:4px;flex-wrap:wrap;margin-inline-start:auto"><button class="btn small" data-mk="done" data-ap-id="${a.id}">${LI('تمّت', 'Done')}</button><button class="btn small" data-mk="no_show" data-ap-id="${a.id}">${LI('غاب', 'Absent')}</button><button class="btn small" data-mk="cancelled" data-ap-id="${a.id}">${LI('أُلغيت', 'Cancelled')}</button>
          <span data-why="${a.id}" hidden><select>${`<option value="">${L('السبب', 'Reason')}</option>`}${CAL_CANCEL.map(([ar, en]) => `<option value="${esc(en)}">${esc(T(ar, en))}</option>`).join('')}</select> <button class="btn small primary">${LI('حفظ', 'Save')}</button></span></span>` : ''}</a>`; }).join('')}</div></div>`;
}
