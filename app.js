/* SCADD Workspace v0.1 — bilingual (Arabic first, English second) role-based staff system */
'use strict';
const CFG = window.SCADD_CONFIG;
/* Act-as testing runs in its own browser tab whose sign-in lives only in that tab (sessionStorage), so the GM's own
   sign-in in his other tabs is never replaced. A tab is an act-as tab if it was opened with ?actas=1 or already marked. */
const AS_TAB = new URLSearchParams(location.search).get('actas') === '1' || sessionStorage.getItem('scadd_actas_tab') === '1';
if (AS_TAB) sessionStorage.setItem('scadd_actas_tab', '1');
const sb = window.supabase.createClient(CFG.url, CFG.key, { auth: AS_TAB
  ? { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage, storageKey: 'scadd-actas-auth', detectSessionInUrl: false }
  : { persistSession: true, autoRefreshToken: true, flowType: 'pkce' } });

const S = { ctx: null, staff: [], depts: {}, roles: {}, forms: {}, user: null };
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* One language on screen at a time (GM decision 19 Dec 2026, Segall "Think Human"); printed forms and documents stay bilingual. */
const LANG = localStorage.getItem('scadd_lang') === 'ar' ? 'ar' : 'en';
document.documentElement.lang = LANG; document.documentElement.dir = LANG === 'en' ? 'ltr' : 'rtl';
const T = (ar, en) => (LANG === 'en' && en ? en : ar);
const L = (ar, en) => esc(T(ar, en));
const LI = (ar, en) => `<span class="inline">${esc(T(ar, en))}</span>`;
/* Older templates write "عربي · English" in option labels and placeholders: show only the chosen side. */
const BI_RE = /([^·<>]*[\u0600-\u06FF][^·<>]*?) · ([A-Za-z][^·\u0600-\u06FF<>]*)/g;
const biPick = (s) => s.replace(BI_RE, (m, ar, en) => (LANG === 'en' ? en.trim() : ar.trim()));
function langFix(root) {
  if (!root || !root.nodeType) return;
  if (root.nodeType === 3) { if (root.nodeValue.includes(' · ')) root.nodeValue = biPick(root.nodeValue); return; }
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) if (n.nodeValue.includes(' · ') && /[\u0600-\u06FF]/.test(n.nodeValue)) n.nodeValue = biPick(n.nodeValue);
  [root, ...root.querySelectorAll('[placeholder],[title]')].forEach((el) => ['placeholder', 'title'].forEach((k) => { const v = el.getAttribute && el.getAttribute(k); if (v && v.includes(' · ')) el.setAttribute(k, biPick(v)); }));
}
new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(langFix))).observe(document.documentElement, { childList: true, subtree: true });
/* SCADD centre and Inclusion keep separate income and payroll (GM, 20 Dec 2026): Money shows one unit at a time. */
let UNIT = localStorage.getItem('scadd_unit') === 'inclusion' ? 'inclusion' : 'centre';
const inUnit = (isInc) => (UNIT === 'inclusion') === !!isInc;
const unitBar = () => `<nav class="seg unit" style="margin:0 0 14px">${[['centre', 'المركز', 'SCADD centre'], ['inclusion', 'الدمج', 'Inclusion']].map(([k, a, e]) => `<a href="#" data-unit="${k}" class="${UNIT === k ? 'on' : ''}">${L(a, e)}</a>`).join('')}</nav>`;
document.addEventListener('click', (e) => { const u = e.target.closest('[data-unit]'); if (!u) return; e.preventDefault(); UNIT = u.dataset.unit; localStorage.setItem('scadd_unit', UNIT); route(); });
function setLang(l) { localStorage.setItem('scadd_lang', l); location.reload(); }
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
/* A child is shown by name where the viewer may see it (GM, PD, OP, AD, the child's own team); the SCADD-C code stays the key. */
const cname = (c, plain) => { const n = c && T(c.name_ar || '', c.name_en || c.name_ar || ''); const code = c ? c.client_no || '' : '';
  return plain ? (n ? `${n} · ${code}` : code) : n ? `${esc(n)} <span class="muted ltr" style="font-size:.85em">${esc(code)}</span>` : `<span class="ltr">${esc(code)}</span>`; };
const fmtDate = (d) => d ? String(d).slice(0, 10) : '—';
const fmtDT = (d) => d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const has = (...r) => (S.ctx?.roles || []).some((x) => r.includes(x));
const isGM = () => has('GM');

const STATUS = {
  submitted: ['مرفوع', 'Submitted'], in_review: ['قيد المراجعة', 'In review'], returned: ['معاد للتعديل', 'Returned'],
  approved: ['معتمد', 'Approved'], rejected: ['مرفوض', 'Rejected'], recorded: ['مسجل', 'Recorded'], closed: ['مغلق', 'Closed'], cancelled: ['ملغى', 'Cancelled'],
};
const DECISION = {
  submit: ['رفع', 'Submitted'], approve: ['اعتماد', 'Approved'], review: ['مراجعة وتمرير', 'Reviewed'], record: ['تسجيل', 'Recorded'],
  acknowledge: ['اطلاع', 'Acknowledged'], complete: ['إنجاز', 'Completed'], reject: ['رفض', 'Rejected'], return: ['إعادة للتعديل', 'Returned'],
  comment: ['تعليق', 'Comment'], resubmit: ['إعادة رفع', 'Resubmitted'], cancel: ['إلغاء', 'Cancelled'], close: ['إغلاق', 'Closed'], stop: ['إيقاف', 'Stopped'],
};
const ACTION_BTN = {
  approve: ['اعتماد', 'Approve'], review: ['مراجعة وتمرير', 'Review and pass on'], record: ['تسجيل', 'Record'],
  acknowledge: ['اطلعت', 'Acknowledge'], complete: ['تم الإنجاز', 'Mark complete'],
};
const CATS = {
  hr: ['الموارد البشرية', 'HR'], admin: ['الطلبات الإدارية', 'Administration'], quality: ['السلامة والجودة', 'Safety & quality'],
  ops: ['التشغيل اليومي', 'Daily operations'], family: ['الأسر', 'Families'], finance: ['المالية', 'Finance'], supervision: ['الإشراف والتطوير', 'Supervision & development'],
};
const badge = (st) => `<span class="badge b-${st}">${LI(...(STATUS[st] || [st, '']))}</span>`;
const staffName = (id) => { const s = S.staff.find((x) => x.id === id); return s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—'; };
const staffNameEn = (id) => { const s = S.staff.find((x) => x.id === id); return s ? (s.full_name_en || '') : ''; };
const roleName = (c) => S.roles[c] ? L(S.roles[c].name_ar, S.roles[c].name_en) : esc(c);
const deptName = (c) => S.depts[c] ? L(S.depts[c].name_ar, S.depts[c].name_en) : esc(c || '—');

function toast(msg, err = false) {
  const t = $('#toast'); t.innerHTML = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => (t.hidden = true), err ? 6000 : 3000);
}
const ERRORS = {
  HAS_COMING_SESSIONS: ['للطالب جلسات قادمة. ألغِها من الجدول أولًا.', 'This student has coming sessions. Cancel them in the schedule first.'], ALREADY_ARCHIVED: ['الملف في الأرشيف بالفعل', 'This file is already in the archive'], NOT_ARCHIVED: ['الملف ليس في الأرشيف', 'This file is not in the archive'],
  FILE_REQUIRED: ['ارفع الملف أولًا', 'Upload the file first'], NOTE_REQUIRED: ['اكتب ملاحظة قصيرة أولًا', 'Write a short note first'],
  DATA_MISSING: ['المعلومات المطلوبة ما زالت ناقصة. أدخلها من زر المهمة.', 'The information is still missing. Enter it with the button on the task.'], TASK_CLOSED: ['هذه المهمة مغلقة. حدّث الصفحة.', 'This task is closed. Refresh the page.'], TASK_NEWER: ['توجد مهمة أحدث للمعلومات نفسها', 'A newer task asks for the same information'],
  NOTHING_ENTERED: ['أدخل المعلومات المطلوبة أولًا', 'Enter the information first'], SOURCE_REQUIRED: ['اذكر مصدر المعلومة أو كيف تأكدت منها', 'Say where this comes from or how you checked it'],
  BAD_BIRTH: ['راجع تاريخ الميلاد', 'Check the birth date'], BAD_DATE: ['راجع التاريخ', 'Check the date'], BAD_TEXT: ['اكتب الاسم بالحروف', 'Write it in letters'],
  BAD_PHONE: ['راجع رقم الهاتف. رقم واحد صحيح على الأقل مطلوب.', 'Check the phone number. At least one correct number is needed.'], NUMBER_OWNER: ['حدّد صاحب كل رقم. إن كان شخصًا آخر فاكتب اسمه.', 'Say whose each number is. For someone else, write their name.'], TOO_MANY_NUMBERS: ['لا يمكن حفظ أكثر من رقمين للشخص الواحد', 'One person can have two numbers at most'],
  BAD_AMOUNT: ['راجع المبلغ والخصم', 'Check the amount and the discount'], FEE_EXISTS: ['سُجّل رسم لهذا الشهر من قبل', 'A fee for this month is already recorded'], BAD_IBAN: ['رقم IBAN غير صحيح. راجعه حرفًا حرفًا.', 'The IBAN is not correct. Check it character by character.'], SAME_IBAN: ['هذا هو الحساب المسجل نفسه', 'This is the same account already on file'],
  BAD_PLAN: ['راجع عدد الجلسات والاسم المختار', 'Check the number of sessions and the person chosen'], SUPERVISOR_TRANSFER: ['نقل الحالة إلى مشرف آخر يتم بطلب نقل', 'Moving a case to another supervisor needs a transfer request'],
  NOT_ALLOWED_TO_SUBMIT: ['لا تملك صلاحية رفع هذا النموذج', 'You cannot submit this form'],
  NOT_YOUR_STEP: ['هذه الخطوة ليست لك', 'This step is not yours'],
  COVER_REQUIRED: ['اختر البديل أو «لا تحتاج إلى تغطية»', 'Choose the cover, or "No cover needed"'], COVER_AWAY: ['البديل غير موجود في هذا الوقت. اختر غيره.', 'The cover is away at this time. Choose someone else.'],
  DP_TIME: ['راجع التاريخ والوقت: يجب أن تكون العودة بعد المغادرة', 'Check the date and times: the end must be after the start'], DP_OVER: ['انتهى وقت المغادرة أو أُغلق الطلب', 'The departure is over or the request is closed'],
  COMMENT_REQUIRED: ['اكتب سببًا عند الرفض أو الإعادة', 'Add a reason when rejecting or returning'],
  SUBJECT_REQUIRED: ['اختر الموظف', 'Choose the staff member'],
  MORNING_BLOCKED: ['التنبيهات ممنوعة لهذا الموقع. اسمح بها من إعدادات المتصفح ثم أعد المحاولة.', 'Notifications are blocked for this site. Allow them in the browser settings, then try again.'],
  MORNING_NOT_READY: ['رسالة الصباح غير جاهزة بعد', 'The morning message is not ready yet'], NO_DEVICE: ['فعّل رسالة الصباح على جهازك أولًا', 'Switch the morning message on for your device first'],
  NOT_ALLOWED: ['غير مسموح', 'Not allowed'], GM_ONLY: ['للمدير العام فقط', 'GM only'],
  CANNOT_VERIFY_SELF: ['لا يمكنك التحقق من بندك بنفسك', 'You cannot verify your own item'],
  DEVICE_NOT_REGISTERED: ['تعذّر التحقق من الجهاز. حدّث الصفحة.', 'The device could not be verified. Refresh the page.'],
  NO_STAFF_PROFILE: ['حسابك غير مربوط بملف موظف', 'Your login is not linked to a staff profile'],
  OBS_SELF: ['لا يمكنك ملاحظة جلستك أنت', 'You cannot observe your own session'],
  OBS_SESSION: ['هذه الجلسة غير متاحة للملاحظة', 'This session cannot be observed'],
  OBS_DONE: ['سجّلت ملاحظة لهذه الجلسة من قبل', 'You already sent an observation of this session'],
  OBS_TIME: ['وقت الملاحظة لا يطابق يوم الجلسة', 'The observation time does not match the session day'],
  OBS_INCOMPLETE: ['الملاحظة غير مكتملة', 'The observation is not complete'],
  OBS_EMPTY: ['سجّل ما شاهدته من أداء المعالج مرة واحدة على الأقل', 'Record what you saw the therapist do at least once'],
  OBS_REASON: ['اختر سببًا لكل مهارة عليها ✗', 'Choose a reason for each skill marked ✗'],
  OBS_FOLLOWUP: ['النتيجة أقل من 90%: اختر موعد ملاحظة خلال 14 يومًا', 'A result is under 90%: choose the next observation within 14 days'],
};
function errMsg(e) {
  const m = (e && (e.message || e.error || e)) + '';
  for (const k in ERRORS) if (m.includes(k)) return `${ERRORS[k][0]} · ${ERRORS[k][1]}`;
  return esc(m);
}
async function rpc(fn, args) { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }

/* ---------------- testing: the GM works inside another account ----------------
   v0.23: the other account opens in a NEW TAB with its own tab-only sign-in. The GM's tabs stay signed in as the GM.
   The red bar always names the account; "End test" signs that tab out and closes it. No password page ever shows in
   an act-as tab, so a test can never change an employee's password. Every switch is written to audit_log (ACT_AS). */
const ACTAS = {
  on: () => AS_TAB && !!sessionStorage.getItem('scadd_actas'),
  name: () => sessionStorage.getItem('scadd_actas') || '',
  async start(id) {
    const s = (S.staff || []).find((x) => x.id === id);
    const w = window.open('about:blank', '_blank');
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${CFG.url}/functions/v1/admin-users`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: CFG.key }, body: JSON.stringify({ action: 'act_as', staff_id: id }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) { if (w) w.close(); return toast(errMsg(j.error || r.statusText), true); }
    localStorage.setItem('scadd_actas_pending', JSON.stringify({ token_hash: j.token_hash, name: s ? T(s.full_name_ar, s.full_name_en || s.full_name_ar) : '—', at: Date.now() }));
    const url = `${location.pathname}?actas=1#/home`;
    if (w) w.location.href = url; else { closeModal(); toast(L('اسمح للمتصفح بفتح نافذة جديدة ثم أعد المحاولة.', 'Allow the browser to open a new tab, then try again.'), true); return; }
    closeModal(); toast(L('فُتح حسابه في تبويب جديد. حسابك هنا لم يتغير.', 'Their account opened in a new tab. Your account here is unchanged.'));
  },
  /* In the new tab: take the one-time token (valid 2 minutes), sign in inside this tab only. */
  async claim() {
    const p = JSON.parse(localStorage.getItem('scadd_actas_pending') || 'null');
    localStorage.removeItem('scadd_actas_pending');
    history.replaceState(null, '', location.pathname + (location.hash || '#/home'));
    if (!p || Date.now() - p.at > 120000) return false;
    const { error } = await sb.auth.verifyOtp({ token_hash: p.token_hash, type: 'magiclink' });
    if (error) return false;
    sessionStorage.setItem('scadd_actas', p.name);
    return true;
  },
  async stop() {
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    sessionStorage.removeItem('scadd_actas'); sessionStorage.removeItem('scadd_actas_tab');
    window.close();
    $('#app').innerHTML = `<div class="login"><div class="card">${LOGO}<h2>${L('انتهت التجربة', 'Test ended')}</h2><p>${L('يمكنك إغلاق هذا التبويب والعودة لتبويب حسابك.', 'You can close this tab and go back to your own tab.')}</p></div></div>`;
  },
};
function actAsConfirm(id) {
  const s = (S.staff || []).find((x) => x.id === id) || {};
  modal(`<h2>${L('الدخول بحسابه للتجربة', 'Use their account to test')}</h2><p><b>${esc(T(s.full_name_ar || '', s.full_name_en || s.full_name_ar || ''))}</b></p>
    <p>${L('يُفتح حسابه في تبويب جديد وتراه كما يراه تمامًا، وكل ما ترسله هناك يُسجَّل باسمه. حسابك في هذا التبويب يبقى كما هو. يُسجَّل دخولك في سجل التدقيق، وتنهي التجربة من الشريط الأحمر.', 'Their account opens in a new tab exactly as they see it, and anything you send there is recorded under their name. Your account in this tab stays as it is. The switch is written to the audit log; end the test from the red bar.')}</p>
    <div class="row"><button class="btn primary" id="aaGo">${LI('ادخل بحسابه', 'Use this account')}</button><button class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
  $('#aaGo').onclick = () => { $('#aaGo').disabled = true; ACTAS.start(id); };
}

/* ---------------- boot & auth ---------------- */
function sessAmr(session) {
  try { const p = JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return (p.amr || []).map((x) => x.method); } catch (_) { return []; }
}
async function leaveLeftover() { await mornDisable(); await sb.auth.signOut().catch(() => {}); localStorage.removeItem('scadd_actas_pending'); location.hash = '#/home'; location.reload(); }
async function boot() {
  if (AS_TAB && localStorage.getItem('scadd_actas_pending')) await ACTAS.claim();
  /* Old v0.18–v0.22 act-as left the employee's sign-in in the shared storage: restore the GM if his saved session is here. */
  const legacy = JSON.parse(sessionStorage.getItem('scadd_actas_back') || 'null');
  if (legacy && !AS_TAB) { sessionStorage.removeItem('scadd_actas_back'); sessionStorage.removeItem('scadd_actas'); const { error } = await sb.auth.setSession(legacy); if (error) await sb.auth.signOut(); }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    if (AS_TAB) { sessionStorage.removeItem('scadd_actas_tab'); $('#app').innerHTML = `<div class="login"><div class="card">${LOGO}<h2>${L('انتهت جلسة التجربة', 'The test session has ended')}</h2><p>${L('أغلق هذا التبويب وابدأ التجربة من جديد من شاشة الموظف.', 'Close this tab and start the test again from the employee\'s screen.')}</p></div></div>`; return; }
    return renderLogin();
  }
  S.user = session.user;
  /* A normal tab whose sign-in came from a one-time link (act-as) is a leftover test session from before v0.23:
     show a clear way out instead of the employee's screens or their password page. Staff never sign in by link. */
  if (!AS_TAB && sessAmr(session).some((m) => m === 'otp' || m === 'magiclink')) S.leftover = true;
  await deviceBoot(session);
  try {
    const [ctx, staff, depts, roles, forms] = await Promise.all([
      rpc('my_context'),
      sb.from('staff').select('id,code,full_name_ar,full_name_en,role_code,extra_roles,dept_code,supervisor_id,job_title_ar,job_title_en,status').order('full_name_ar'),
      sb.from('departments').select('*').order('sort'),
      sb.from('roles').select('*').order('sort'),
      sb.from('form_defs').select('*').eq('active', true).order('sort'),
    ]);
    S.ctx = ctx;
    if (!ctx.staff) return renderNoProfile();
    S.staff = staff.data || [];
    (depts.data || []).forEach((d) => (S.depts[d.code] = d));
    (roles.data || []).forEach((r) => (S.roles[r.code] = r));
    (forms.data || []).forEach((f) => (S.forms[f.code] = f));
  } catch (e) { return /DEVICE_NOT_REGISTERED/.test(e?.message) ? renderDeviceBlocked(session) : renderFatal(e); }
  sessionStorage.removeItem('scadd_dev_retry');
  window.addEventListener('hashchange', () => { closeModal(); route(); });
  route();
  liveStart();
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });

/* Sign-in is by Google work account only (GM decision 23 Dec 2026): no usernames or passwords for anyone.
   The GM's password form (?gm=1) was closed on 27 Dec 2026, his decision; the database refuses password sessions too. */
const WORK_DOMAIN = 'scadd.jo';
const LOGO = '<img class="logo" src="logo.svg?v=0.45" alt="">';
const GOOGLE_LOGO = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M47 24.6c0-1.6-.1-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.9 47 24.6z"/><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z"/></svg>';
function loginError() {
  const q = new URLSearchParams(location.search); const h = new URLSearchParams(location.hash.replace(/^#\/?/, ''));
  const code = q.get('error_code') || h.get('error_code') || q.get('error') || h.get('error');
  if (!code) return '';
  const text = q.get('error_description') || h.get('error_description') || code;
  history.replaceState(null, '', location.pathname + '#/home');
  if (/signup|not allowed/i.test(`${code} ${text}`)) return T('هذا الحساب غير مسجل في مساحة العمل. اختر بريدك في سكاد، أو تواصل مع المدير العام.', 'This account is not registered in the Workspace. Choose your SCADD email, or contact the GM.');
  if (/access_denied/i.test(code)) return T('أُلغي الدخول أو رُفض الحساب. استخدم بريدك في سكاد.', 'Sign-in was cancelled or the account was refused. Use your SCADD email.');
  return `${T('تعذر الدخول', 'Sign-in failed')}: ${text}`;
}
function renderLogin() {
  const err = loginError();
  $('#app').innerHTML = `<div class="login"><div class="card">
    ${LOGO}<h1>${L('مساحة عمل سكاد', 'SCADD Workspace')}</h1>
    <p class="sub">${L('سكاد للعلاج السلوكي', 'SCADD Behavioral Therapy')}</p>
    ${err ? `<div class="note" role="alert" style="color:var(--bad)">${esc(err)}</div>` : ''}
    <button class="btn google" id="gg" type="button">${GOOGLE_LOGO}${LI('الدخول بحساب Google', 'Sign in with Google')}</button>
    <p class="hint">${L('استخدم بريد عملك في سكاد.', 'Use your SCADD work email.')} <span class="ltr">(@${WORK_DOMAIN})</span></p>
    <p class="hint"><a href="#" id="lglang" lang="${LANG === 'en' ? 'ar' : 'en'}">${LANG === 'en' ? 'العربية' : 'English'}</a></p>
    </div></div>`;
  $('#lglang').onclick = (e) => { e.preventDefault(); setLang(LANG === 'en' ? 'ar' : 'en'); };
  $('#gg').onclick = async () => {
    $('#gg').disabled = true;
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { hd: WORK_DOMAIN, prompt: 'select_account' } } });
    if (error) { $('#gg').disabled = false; toast(`${L('تعذر الدخول', 'Sign-in failed')}: ${esc(error.message)}`, true); }
  };
}
function renderNoProfile() {
  $('#app').innerHTML = `<div class="login"><div class="card">${LOGO}<h2>${L('هذا الحساب غير مسجل', 'This account is not registered')}</h2>
  <p class="ltr"><b>${esc(S.user?.email || '')}</b></p>
  <p>${L('اخرج ثم اختر بريد عملك في سكاد. إن كان هذا بريد عملك فتواصل مع المدير العام.', 'Sign out, then choose your SCADD work email. If this is your work email, contact the GM.')}</p><button class="btn" id="lo">${LI('خروج', 'Sign out')}</button></div></div>`;
  $('#lo').onclick = () => sb.auth.signOut();
}
function renderFatal(e) { $('#app').innerHTML = `<div class="card" style="margin:30px">${L('حدث خطأ', 'Something went wrong')}: ${errMsg(e)}</div>`; }

/* ---------------- shell: five places (Segall "Think Minimal") ---------------- */
const CLIN_ROLES = ['BT', 'ST', 'TT', 'TE', 'BA', 'QS', 'SL', 'OT', 'IH', 'IS', 'PD'];
function places() {
  const c = S.ctx; const P = [];
  const tdy = [['home', 'اليوم', 'Today'], ['cal', 'التقويم', 'Calendar'], ...(has('GM', 'PD', 'AD', 'OP', 'BT', 'ST', 'TT', 'TE', ...CAL_SUP) ? [['att', 'الحضور', 'Attendance']] : [])];
  if (has('GM', 'PD', 'OP')) tdy.splice(1, 0, ['sched', 'الجداول', 'Schedule']);
  if (has('GM', 'PD', 'OP')) tdy.push(['pd', 'البرامج', 'Programs']);
  if (has('GM', 'PD', 'OP')) tdy.push(['ops', 'سير العمليات', 'Operations']);
  if (has('GM', 'PD')) tdy.push(['follow', 'المتابعة', 'Follow-up']);
  if (has('GM', 'PD', 'AD')) tdy.push(['issues', 'المشكلات', 'Problems']);
  if (has('GM', 'AD', 'FM')) tdy.push(['check', 'للتدقيق', 'To check']);
  if ((c.dashboards || []).length) tdy.push(['dash', 'المؤشرات', 'Indicators']);
  if (!has('GM', 'PD', 'AD', 'OP') && has(...CLIN_ROLES, 'SH')) tdy.push(['cases', 'أطفالي', 'My children']);
  if (!has('GM', 'PD', 'AD', 'FM') && (has('BA', 'QS', 'IS', 'IH', 'SL', 'OT', 'OP'))) tdy.push(['tasks', 'مهام الطلاب', 'Student tasks']);
  P.push({ k: 'today', ic: '☀', cl: 'blue', ar: 'اليوم', en: 'Today', pages: tdy });
  const ppl = [];
  if (has('GM', 'PD', 'AD', 'FM')) ppl.push(['hr', 'الموظفون', 'Staff']);
  if (has('GM', 'PD', 'AD')) ppl.push(['hr/month', 'هذا الشهر', 'This month']);
  if (c.is_supervisor) ppl.push(['team', 'فريقي', 'My team']);
  if (has('OP', 'PD', 'GM', 'AD', 'BA', 'QS', 'SL', 'OT', 'IH')) ppl.push(['absences', 'الغياب والتغطية', 'Absences']);
  if (has('GM', 'PD', 'AD', 'OP')) ppl.push(['cases', 'الحالات', 'Cases']);
  if (isGM()) ppl.push(['roles', 'المناصب', 'Positions']);
  if (c.kpi_collector) ppl.push(['kpi', 'إدخال المؤشرات', 'KPI entry']);
  if (ppl.length) P.push({ k: 'people', ic: '◉', cl: 'violet', ar: 'الموظفون', en: 'People', pages: ppl });
  if (has('GM', 'PD', 'AD')) P.push({ k: 'families', ic: '❀', cl: 'teal', ar: 'الأسر', en: 'Families', pages: [['adm/students', 'الطلاب', 'Students'], ['adm', 'الطلبات', 'Enquiries'], ['adm/archive', 'الأرشيف', 'Archive'], ['tasks', 'مهام الطلاب', 'Student tasks']] });
  else if (has('FM')) P.push({ k: 'families', ic: '❀', cl: 'teal', ar: 'الأسر', en: 'Families', pages: [['adm/students', 'الطلاب', 'Students']] });
  if (has('GM', 'FM')) P.push({ k: 'money', ic: '◈', cl: 'amber', ar: 'المال', en: 'Money', pages: [['pay', 'الرواتب', 'Payroll'], ['inc', 'الرسوم', 'Fees'], ['inc/bank', 'البنك', 'Bank']] });
  P.push({ k: 'requests', ic: '✉', cl: 'blue', ar: 'الطلبات', en: 'Requests', count: c.inbox,
    pages: [['forms', 'طلب جديد', 'New request'], ['inbox', 'بانتظاري', 'Waiting for me'], ['mine', 'طلباتي', 'Mine'], ['work', 'المهام', 'Tasks'], ['records', 'السجلات', 'Records'], ...(has('GM', 'PD', 'AD') ? [['letters', 'الصادر والوارد', 'Correspondence']] : [])] });
  if (has(...CLIN_ROLES)) P.push({ k: 'sessions', ic: '▶', cl: 'teal', ar: 'الجلسات', en: 'Sessions', pages: [...clinPages(), ...(obsCan() ? [['observe', 'ملاحظة جلسة', 'Observe']] : [])] });
  return P;
}
/* Which page key a route belongs to, e.g. #/hr/month/2026-12 → hr/month, #/adm/c/<id> → adm/clients */
function pageKey(page, arg) {
  if (page === 'hr') return ['month', 'attendance', 'leave'].includes(arg) ? 'hr/month' : 'hr';
  if (page === 'adm') return ['students', 's'].includes(arg) ? 'adm/students' : arg === 'archive' ? 'adm/archive' : ['clients', 'c', 'enrolments'].includes(arg) ? 'adm/archive' : 'adm';
  if (page === 'inc') return arg === 'bank' ? 'inc/bank' : 'inc';
  if (page === 'clinical') return ['kids', 'goals', 'consult', 'plans', 'review', 'records'].includes(arg) ? 'clinical/' + arg : arg && arg !== 'open' && !has('PD') ? 'clinical/kids' : 'clinical';
  if (page === 'sub') return 'records';
  if (page === 'forms' && arg === 'F11') return 'observe';
  if (page === 'hours') return 'ops';
  if (page === 'plan') return 'sched';
  if (page === 'role' || page === 'person') return page === 'role' ? 'roles' : 'team';
  if (page === 'me' || page === 'as' || page === 'file' || page === 'alerts' || page === 'morning' || page === 'onb') return 'home';
  if (page === 'dp') return has('GM', 'PD', 'OP') ? 'absences' : 'home';
  return page || 'home';
}
const curPlace = (P, page, arg) => { const key = pageKey(page, arg); return P.find((p) => p.pages.some(([k]) => k === key)) || (page === 'pay' ? P.find((p) => p.k === 'money') : null); };
/* Back and the page switch */
function navHtml(P, cur, page, arg) {
  const key = pageKey(page, arg);
  return `${navIsTop(P) ? '' : `<a class="backbtn" id="bk" href="${esc(navParent(page, arg))}">${LANG === 'en' ? '‹' : '›'} ${L('رجوع', 'Back')}</a>`}${cur && cur.pages.length > 1 ? `<nav class="seg">${cur.pages.map(([k, ar, en]) => `<a class="${k === key ? 'on' : ''}" href="#/${k}">${L(ar, en)}${k === 'inbox' && S.ctx.inbox ? ` <span class="count">${S.ctx.inbox}</span>` : CLIN.n[k] ? ` <span class="count">${CLIN.n[k]}</span>` : ''}</a>`).join('')}</nav>` : ''}`;
}
function navWire() { const bk = $('#bk'); if (bk) bk.onclick = (e) => { if (CLIN.inner && $('#clinf')) { e.preventDefault(); clinSay({ scadd: 'back' }); } else if (NAV.length > 1) { e.preventDefault(); history.back(); } }; }
function renderShell(page, arg) {
  const me = S.ctx.staff; const P = places(); const cur = curPlace(P, page, arg);
  const other = LANG === 'en' ? ['ar', 'العربية'] : ['en', 'English'];
  $('#app').innerHTML = `<div class="topbar"><b>${LOGO}${L('سكاد', 'SCADD')}</b><span class="row" style="gap:6px"><button id="lo2">${LI('خروج', 'Sign out')}</button><button id="mb">☰</button></span></div>
  <div class="shell"><aside class="side" id="side">
    <div class="brand">${LOGO}${L('سكاد', 'SCADD')}</div>
    ${P.map((p) => `<a class="nav place ${cur && cur.k === p.k ? 'active' : ''}" href="#/${p.pages[0][0]}"><span class="pic ${p.cl}">${p.ic}</span><span class="pname">${L(p.ar, p.en)}</span>${p.count ? `<span class="count">${p.count}</span>` : ''}</a>`).join('')}
    <div class="who"><button class="me" id="meb">${esc(T(me.name_ar, me.name_en))}<span>${roleName(me.role)}</span></button>
      <div class="menu" id="mem" hidden>
        <a href="#/file">${L('ملفي', 'My file')}</a>
        <a href="#/me">${L('تطويري الشخصي', 'My development')}</a>
        ${isGM() ? `<a href="#/as">${L('شاشة كل وظيفة', 'Each job\'s screen')}</a>` : ''}
        ${isGM() ? `<a href="#/alerts">${L('من يُنبَّه ولماذا', 'Who is told, and why')}</a>` : ''}
        ${mornHere() ? `<a href="#/morning">${L('رسالة الصباح', 'Morning message')}</a>` : ''}
        <a href="#/library">${L('المكتبة والإعلانات', 'Library and notices')}</a>
        ${isGM() ? `<a href="#/admin">${L('إدارة النظام', 'System administration')}</a>` : ''}
        <a href="#" id="lang">${esc(other[1])}</a>
        <a href="#" id="lo">${L('خروج', 'Sign out')}</a>
        <div class="sub">${esc(CFG.version)}</div></div>
      ${me.status === 'trial' ? `<div class="badge b-returned" style="margin-top:6px">${LI('فترة تجربة', 'Probation')}</div>` : ''}</div>
  </aside><main class="main">${S.leftover ? `<div class="actas-bar"><span>${L(`هذا المتصفح ما زال داخل حساب ${T(me.name_ar, me.name_en || me.name_ar)} من تجربة سابقة، وليس حسابك.`, `This browser is still inside ${T(me.name_ar, me.name_en || me.name_ar)}'s account from an earlier test, not yours.`)}</span><button class="btn small" id="aaOut">${LI('خروج والعودة لحسابي', 'Sign out and back to my account')}</button></div>` : ''}${ACTAS.on() ? `<div class="actas-bar"><span>${L(`تجربة: أنت داخل حساب ${ACTAS.name()} في هذا التبويب فقط. ما ترسله يُسجَّل باسمه. حسابك في التبويبات الأخرى لم يتغير.`, `Test: you are inside ${ACTAS.name()}'s account in this tab only. What you send is recorded under their name. Your own account in other tabs is unchanged.`)}</span><button class="btn small" id="aaBack">${LI('إنهاء التجربة', 'End test')}</button></div>` : ''}<div id="nav">${navHtml(P, cur, page, arg)}</div><div id="view"><div class="boot">…</div></div></main></div>`;
  const ab = $('#aaBack'); if (ab) ab.onclick = () => ACTAS.stop();
  const ao = $('#aaOut'); if (ao) ao.onclick = leaveLeftover;
  navWire();
  $('#lo').onclick = (e) => { e.preventDefault(); if (ACTAS.on()) ACTAS.stop(); else leaveLeftover(); };
  $('#lo2').onclick = () => { if (ACTAS.on()) ACTAS.stop(); else leaveLeftover(); };
  $('#lang').onclick = (e) => { e.preventDefault(); setLang(other[0]); };
  $('#meb').onclick = () => { $('#mem').hidden = !$('#mem').hidden; };
  $('#mb').onclick = () => $('#side').classList.toggle('open');
}
/* Explanations and rules sit behind a small ⓘ instead of filling every page (Segall "Think Phrasal"). */
function tidy(v) {
  if (!v || !v.isConnected) return;
  v.querySelectorAll('.page-head > div > .sub, .note:not(.keep)').forEach((el) => {
    if (el.closest('.card') || el.dataset.tidy) return;
    const d = document.createElement('details'); d.className = 'info'; d.dataset.tidy = '1';
    d.innerHTML = `<summary title="${esc(T('كيف يعمل هذا', 'How this works'))}">ⓘ</summary>`;
    el.parentNode.insertBefore(d, el); d.appendChild(el);
  });
}
/* Back goes up, not sideways (GM 23 Dec). The side menu and the tabs at the top are places, not steps: opening one
   starts a fresh trail and shows no Back button. Inside a place, each deeper page (a person, a child, a form, a record)
   is a step; Back returns along those steps to the place where they started. A page opened directly goes to its
   logical parent. */
const NAV = [];
function navTrack() {
  const h = location.hash || '#/home';
  if (S.ctx && navIsTop(places())) { NAV.length = 0; NAV.push(h); return; }
  if (NAV.length > 1 && NAV[NAV.length - 2] === h) NAV.pop();
  else if (NAV[NAV.length - 1] !== h) NAV.push(h);
}
function navIsTop(P) {
  const h = location.hash || '#/home';
  return ['#/', '#/home', ''].includes(h) || /^#\/(cal|att)(\/|$)/.test(h) || P.some((p) => p.pages.some(([k]) => '#/' + k === h));
}
function navParent(page, arg) {
  const m = { morning: '#/home', sub: '#/mine', forms: '#/forms', records: '#/records', person: '#/team', team: '#/team', file: '#/home', as: '#/as',
    hours: '#/ops', cases: '#/cases', plan: '#/sched', role: '#/roles', work: '#/work', hr: '#/hr', adm: '#/adm', inc: '#/inc', pay: '#/pay', admin: '#/admin', dash: '#/dash', issues: '#/issues', cal: '#/cal', observe: '#/observe', clinical: '#/clinical' };
  if (page === 'adm' && arg === 's') return '#/adm/students';
  if (page === 'adm' && ['c', 'clients', 'enrolments'].includes(arg)) return '#/adm/archive';
  if (page === 'as' && !arg) return '#/home';
  const to = m[page] || '#/home';
  return to === location.hash ? '#/home' : to;
}
async function route() {
  navTrack();
  const [, page, arg, arg2] = (location.hash || '#/home').split('/');
  if (page === 'clinical' && clinKeep(arg)) return;
  document.body.classList.remove('clinmod', 'clinlive');
  renderShell(page || 'home', arg);
  const v = $('#view');
  try {
    switch (page) {
      case 'forms': await (arg === 'F11' && arg2 !== 'other' ? viewObserve(v, arg2) : arg ? viewNewForm(v, arg) : viewForms(v)); break;
      case 'observe': await viewObserve(v, arg); break;
      case 'mine': await viewList(v, 'mine'); break;
      case 'inbox': await viewInbox(v); break;
      case 'records': await viewList(v, 'records', arg); break;
      case 'evals': await viewEvals(v); break;
      case 'tasks': DT.all = arg === 'all'; await viewTasks(v); break;
      case 'work': WK.show = ['all', 'given'].includes(arg) ? arg : 'mine'; await viewWork(v, arg); break;
      case 'morning': await viewMorning(v, arg); break;
      case 'alerts': await viewAlerts(v); break;
      case 'follow': await viewFollow(v); break;
      case 'onb': await viewMyOnb(v); break;
      case 'dp': await viewDp(v); break;
      case 'letters': await viewLetters(v); break;
      case 'sub': await viewSubmission(v, arg); break;
      case 'team': await viewTeam(v, arg); break;
      case 'person': await viewPerson(v, arg); break;
      case 'kpi': await viewKpi(v); break;
      case 'absences': await viewAbsences(v); break;
      case 'dash': await viewDash(v, arg); break;
      case 'library': await viewLibrary(v); break;
      case 'clinical': await viewClinical(v, arg); break;
      case 'admin': await viewAdmin(v, arg, arg2); break;
      case 'hr': await viewHR(v, arg, arg2); break;
      case 'pay': await viewPay(v, arg, arg2); break;
      case 'adm': await viewAdm(v, arg, arg2); break;
      case 'inc': await viewInc(v, arg, arg2); break;
      case 'check': await viewCheck(v); break;
      case 'roles': await viewRoles(v); break;
      case 'role': await viewRole(v, arg); break;
      case 'me': await viewPerson(v, null); break;
      case 'file': await viewMyFile(v, arg); break;
      case 'cases': await viewCases(v, arg); break;
      case 'cal': await viewCal(v, arg); break;
      case 'att': await viewAtt(v, arg); break;
      case 'sched': await viewSched(v, arg, arg2); break;
      case 'plan': await viewPlan(v, arg, arg2); break;
      case 'ops': await viewOps(v); break;
      case 'hours': await viewHours(v, arg); break;
      case 'pd': await viewPD(v, arg || '', arg2); break;
      case 'issues': await viewIssues(v, arg); break;
      case 'as': await (arg ? viewHome(v, arg) : viewAsPicker(v)); break;
      default: await (isGM() ? viewToday(v) : viewHome(v, null));
    }
    tidy(v);
  } catch (e) { if (!v.isConnected) return; v.innerHTML = `<div class="card">${L('حدث خطأ', 'Something went wrong')}: ${errMsg(e)}</div>`; }
}

/* ---------------- personal development dashboard ---------------- */
async function viewPerson(v, sid) {
  const d = await rpc('person_dashboard', sid ? { sid } : {});
  const p = d.profile; const self = !sid || sid === S.ctx.staff.id;
  const onb = d.onboarding || []; const done = onb.filter((o) => o.done_at).length; const ver = onb.filter((o) => o.verified_at).length;
  const req = d.requests || {}; const open = (req.submitted || 0) + (req.in_review || 0) + (req.returned || 0);
  const ann = self ? ((await sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(3)).data || []) : [];
  const trial = p.status === 'trial';
  const hr = new Date().getHours();
  const greet = hr < 12 ? ['صباح الخير', 'Good morning'] : hr < 18 ? ['مساء الخير', 'Good afternoon'] : ['مساء الخير', 'Good evening'];
  const firstAr = (p.name_ar || '').split(' ')[0], firstEn = (p.name_en || '').split(' ')[0];
  const inboxN = S.ctx.inbox || 0; const onbLeft = onb.length - done;
  const overview = self ? `<div class="overview">
    <a class="ov" href="#/inbox"><span class="ic blue">✓</span><span><b>${inboxN}</b>${L('بانتظار إجرائي', 'waiting for my action')}</span></a>
    <a class="ov" href="#/mine"><span class="ic teal">⇄</span><span><b>${open}</b>${L('طلبات مفتوحة لي', 'my open requests')}</span></a>
    ${onb.length ? `<a class="ov" href="javascript:void 0" onclick="document.getElementById('onb').scrollIntoView({behavior:'smooth'})"><span class="ic amber">◔</span><span><b>${onbLeft}</b>${L('بنود تهيئة متبقية', 'onboarding items left')}</span></a>` : ''}
    <a class="ov" href="#/forms"><span class="ic violet">＋</span><span><b>${L('نموذج جديد', 'New form')}</b>${L('إجازة، طلب، ملاحظة…', 'leave, request, note…')}</span></a>
  </div>` : '';
  v.innerHTML = `
  <div class="page-head"><div>${self ? `<p class="hello">${esc(greet[0])}، ${esc(firstAr)}</p><div class="sub ltr" style="text-align:right">${esc(greet[1])}, ${esc(firstEn)} · ${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>` : `<h1>${L(p.name_ar, p.name_en)}</h1>`}
    <div class="sub">${L(p.job_title_ar || '', p.job_title_en || '')} · ${deptName(p.dept)}${p.supervisor ? ` · ${LI('المشرف', 'Supervisor')}: ${esc(p.supervisor.ar)}` : ''}</div></div>
    ${self ? `<div class="row"><a class="btn primary" href="#/forms">${LI('نموذج جديد', 'New form')}</a></div>` : `<div class="row">${isGM() ? `<a class="btn" href="#/as/${p.id}">${LI('شاشته الرئيسية', 'Their home screen')}</a>` : ''}${has('GM', 'AD') ? `<a class="btn" href="#/file/${p.id}">${LI('ملفه', 'Their file')}</a>` : ''}<a class="btn" href="#/team">${LI('رجوع للفريق', 'Back to team')}</a></div>`}</div>
  ${overview}
  ${self && S.ctx.is_supervisor ? '<div id="teamc"></div>' : ''}
  ${ann.map((a) => `<div class="note"><b>${esc(a.title_ar)}</b>${a.title_en ? ` <span class="ltr">· ${esc(a.title_en)}</span>` : ''}<div>${esc(a.body_ar || '')}</div>${a.body_en ? `<div class="ltr">${esc(a.body_en)}</div>` : ''}</div>`).join('')}
  <div class="grid g4">
    <div class="tile"><div class="l">${L('الحالة الوظيفية', 'Employment status')}</div><div class="v">${trial ? LI('تجربة', 'Probation') : LI('مثبت', 'Confirmed')}</div>
      ${trial && p.days_left != null ? `<div class="n">${L(`متبقٍ ${p.days_left} يومًا`, `${p.days_left} days left`)}</div>` : ''}</div>
    <div class="tile"><div class="l">${L('خطة التهيئة', 'Onboarding plan')}</div><div class="v">${onb.length ? Math.round(100 * done / onb.length) + '%' : '—'}</div>
      <div class="n">${L(`${done} من ${onb.length} منجز، ${ver} متحقق`, `${done} of ${onb.length} done, ${ver} verified`)}</div></div>
    <div class="tile"><div class="l">${L('التغذية الراجعة المستلمة', 'Feedback received')}</div><div class="v">${(d.feedback || []).length}</div>
      <div class="n">${d.feedback?.[0] ? L('آخرها ' + fmtDate(d.feedback[0].date), 'latest ' + fmtDate(d.feedback[0].date)) : L('لا يوجد بعد', 'none yet')}</div></div>
    <div class="tile"><div class="l">${L('طلبات مفتوحة', 'Open requests')}</div><div class="v">${open}</div><div class="n"><a href="#/mine">${LI('عرض', 'View')}</a></div></div>
  </div>

  <div class="grid g2" style="margin-top:14px">
    <div class="card"><div class="row"><h2>${L('أهداف التطوير', 'Development goals')}</h2><span class="spacer"></span><button class="btn small" id="addGoal">${LI('هدف جديد', 'New goal')}</button></div>
      ${(d.goals || []).length ? `<div class="tbl"><table><tr><th>${L('الهدف', 'Goal')}</th><th>${L('الموعد', 'Due')}</th><th>${L('الحالة', 'Status')}</th></tr>
        ${d.goals.map((g) => `<tr class="click" data-goal="${g.id}"><td>${esc(g.title)}${g.progress_note ? `<div class="sub">${esc(g.progress_note)}</div>` : ''}</td><td>${fmtDate(g.due_date)}</td><td>${goalBadge(g.status)}</td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لم تحدد أهداف بعد. حدد 3 أهداف مع مشرفك خلال أول أسبوعين.', 'No goals yet. Set 3 goals with your supervisor in the first two weeks.')}</div>`}
    </div>
    <div class="card" id="onb"><h2>${L('خطة التهيئة وفترة التجربة', 'Onboarding and probation plan')}</h2>
      ${onb.length ? `<div class="progress"><div style="width:${Math.round(100 * done / onb.length)}%"></div></div>
      <div class="tbl" style="margin-top:8px;max-height:360px"><table>${onb.map((o) => `<tr><td>${L(o.item_ar, o.item_en)}<div class="sub">${LI('المسؤول', 'Owner')}: ${esc(o.owner_role)} · ${LI('الموعد', 'Due')}: ${fmtDate(o.due_date)}</div></td>
        <td style="white-space:nowrap">${o.verified_at ? `<span class="badge b-approved">${LI('متحقق', 'Verified')}</span>` : o.done_at ? `<span class="badge b-in_review">${LI('منجز', 'Done')}</span>` : (o.due_date < today() ? `<span class="badge b-rejected">${LI('متأخر', 'Overdue')}</span>` : '')}
          <div class="row" style="margin-top:4px">${!o.done_at ? `<button class="btn small" data-onb="${o.id}" data-what="done">${LI('تم', 'Done')}</button>` : ''}
          ${!self && !o.verified_at ? `<button class="btn small ok" data-onb="${o.id}" data-what="verify">${LI('تحقق', 'Verify')}</button>` : ''}</div></td></tr>`).join('')}</table></div>`
      : `<div class="empty">${L('لا توجد خطة تهيئة (الموظف مثبت).', 'No onboarding plan (confirmed staff).')}</div>`}
    </div>
  </div>

  <div class="card" style="margin-top:14px"><h2>${L('مؤشرات أدائي', 'My performance indicators')}</h2>
    <div class="note">${L('المؤشرات للتطوير والتغذية الراجعة. لا مستهدفات ولا مساءلة قبل خط أساس 30 يومًا واعتماد المدير العام. المؤشرات العيادية تأتي من نظام بيانات الجلسات.', 'Indicators are for development and feedback. No targets or accountability before a 30-day baseline and GM approval. Clinical indicators come from the session data system.')}</div>
    ${(d.kpis || []).length ? `<div class="grid g3">${d.kpis.map(kpiTile).join('')}</div>` : `<div class="empty">${L('لا مؤشرات فردية لهذا الدور.', 'No individual indicators for this role.')}</div>`}
  </div>

  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h2>${L('السلوكيات الوظيفية المتوقعة', 'Expected job behaviours')}</h2>
      ${(d.behaviours || []).length ? `<ul style="margin:0;padding-inline-start:18px">${d.behaviours.map((b) => `<li style="margin-bottom:8px">${L(b.text_ar, b.text_en)} ${b.clinical_owned ? `<span class="badge b-clin">${LI('عيادي', 'Clinical')}</span>` : ''}<div class="sub">${esc(b.measure_ar || '')}</div></li>`).join('')}</ul>` : `<div class="empty">—</div>`}
    </div>
    <div class="card"><h2>${L('التغذية الراجعة الإشرافية', 'Supervisory feedback')}</h2>
      ${(d.feedback || []).length ? d.feedback.map((f) => `<div class="card tight" style="margin-bottom:8px"><div class="row"><b>${fmtDate(f.date)}</b> · ${esc(f.by_ar)} <span class="spacer"></span>${badge(f.status)} <a href="#/sub/${f.id}">${esc(f.ref)}</a></div>
        <div style="margin-top:6px"><b>${LI('ما تم بصورة صحيحة', 'Done well')}:</b> ${esc(f.data.well)}</div><div><b>${LI('ما يحتاج تعديل', 'To change')}:</b> ${esc(f.data.change)}</div>
        <div class="sub">${LI('الهدف التالي', 'Next goal')}: ${esc(f.data.next_goal)} · ${fmtDate(f.data.next_date)}</div></div>`).join('')
      : `<div class="empty">${L('لا توجد تغذية راجعة بعد.', 'No feedback yet.')}</div>`}
    </div>
  </div>`;
  $('#addGoal').onclick = () => goalModal(null, p.id, () => route());
  v.querySelectorAll('[data-goal]').forEach((tr) => tr.onclick = () => goalModal(d.goals.find((g) => g.id === tr.dataset.goal), p.id, () => route()));
  v.querySelectorAll('[data-onb]').forEach((b) => b.onclick = async () => {
    try { await rpc('onboarding_mark', { p_id: b.dataset.onb, p_what: b.dataset.what }); toast(L('تم', 'Done')); route(); } catch (e) { toast(errMsg(e), true); }
  });
  const tc = $('#teamc'); if (tc) teamCard(tc);
}
function goalBadge(s) {
  const m = { open: ['مفتوح', 'Open', 'submitted'], in_progress: ['قيد التنفيذ', 'In progress', 'in_review'], done: ['منجز', 'Done', 'approved'], dropped: ['ملغى', 'Dropped', 'cancelled'] }[s] || [s, '', ''];
  return `<span class="badge b-${m[2]}">${LI(m[0], m[1])}</span>`;
}
function kpiTile(k) {
  const vals = k.values || []; const last = vals[vals.length - 1];
  const max = Math.max(kpiAsk(k.code).u ? 1 : 100, ...vals.map((x) => x.v || 0));
  const of = last ? kpiOf(k.code, last.n, last.d) : '';
  return `<div class="tile"><div class="row"><span class="badge">${esc(k.code)}</span>${k.clinical_owned ? `<span class="badge b-clin">${LI('عيادي', 'Clinical')}</span>` : ''}</div>
    <div style="margin-top:6px">${L(k.name_ar, k.name_en)}</div>
    <div class="v">${last ? esc(kpiVal(k.code, last.v)) : '—'}</div>
    <div class="n">${last ? `${LI('الفترة', 'Period')}: ${esc(kpiPeriodName(last.p, kpiEvery(k.period)))}${of ? ' · ' + esc(of) : ''}` : L('بانتظار خط الأساس', 'Awaiting baseline')}${k.target != null ? ` · ${LI('المستهدف', 'Target')} ${esc(kpiVal(k.code, k.target))}` : ''}</div>
    ${vals.length > 1 ? `<div class="spark">${vals.slice(-12).map((x) => `<span style="height:${Math.max(4, 100 * (x.v || 0) / max)}%"></span>`).join('')}</div>` : ''}
    <div class="n">${esc(k.period || '')}</div></div>`;
}
function goalModal(g, staffId, done) {
  const beh = S._beh;
  S.recNext = g && g.id ? { t: 'dev_goals', id: g.id } : null;
  modal(`<h2>${g ? L('تعديل هدف', 'Edit goal') : L('هدف تطوير جديد', 'New development goal')}</h2>
   <form id="gf" class="form">
     <div class="field"><label class="lbl">${L('الهدف (سلوك محدد قابل للقياس)', 'Goal (specific, measurable behaviour)')}</label><input type="text" id="gt" required value="${esc(g?.title || '')}"></div>
     <div class="field"><label class="lbl">${L('التفاصيل وخطة التنفيذ', 'Details and plan')}</label><textarea id="gd">${esc(g?.detail || '')}</textarea></div>
     <div class="grid g2"><div class="field"><label class="lbl">${L('الموعد', 'Due date')}</label><input type="date" id="gdue" value="${esc(g?.due_date || '')}"></div>
     <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select id="gs">${['open', 'in_progress', 'done', 'dropped'].map((s) => `<option value="${s}" ${g?.status === s ? 'selected' : ''}>${{ open: 'مفتوح · Open', in_progress: 'قيد التنفيذ · In progress', done: 'منجز · Done', dropped: 'ملغى · Dropped' }[s]}</option>`).join('')}</select></div></div>
     <div class="field"><label class="lbl">${L('ملاحظة التقدم', 'Progress note')}</label><textarea id="gp">${esc(g?.progress_note || '')}</textarea></div>
     <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>
   </form>`);
  $('#gf').onsubmit = async (ev) => {
    ev.preventDefault();
    const row = { title: $('#gt').value.trim(), detail: $('#gd').value || null, due_date: $('#gdue').value || null, status: $('#gs').value, progress_note: $('#gp').value || null };
    const q = g ? sb.from('dev_goals').update(row).eq('id', g.id) : sb.from('dev_goals').insert({ ...row, staff_id: staffId, created_by: S.ctx.staff.id });
    const { error } = await q; if (error) return toast(errMsg(error), true);
    closeModal(); toast(L('تم الحفظ', 'Saved')); done();
  };
}
function modal(html, rec, isEditor) {
  closeModal(); rec = rec || S.recNext; S.recNext = null;
  const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.id = 'mbg';
  bg.innerHTML = `<div class="modal">${html}${recFooter(rec, isEditor)}</div>`; document.body.appendChild(bg);
  if (rec) recWireFooter(bg, rec);
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) closeModal(); });
}
function closeModal() { const m = $('#mbg'); if (m) m.remove(); }

/* ---------------- forms ---------------- */
function canSubmit(f) { return f.submit_roles.includes('ALL') || has(...f.submit_roles); }
function viewForms(v) {
  const list = Object.values(S.forms).filter(canSubmit);
  const cats = Object.keys(CATS).filter((c) => list.some((f) => f.category === c));
  v.innerHTML = `<div class="page-head"><div><h1>${L('النماذج والطلبات', 'Forms and requests')}</h1>
    <div class="sub">${L('اختر النموذج. يمر كل طلب بمسار الاعتماد المحدد له وتصلك حالته هنا.', 'Pick a form. Each request follows its approval route and you can track it here.')}</div></div></div>
    ${cats.map((c) => `<h2 style="margin-top:18px">${L(...CATS[c])}</h2><div class="grid g3">${list.filter((f) => f.category === c).map((f) => `
      <a class="card" style="text-decoration:none;color:inherit" href="#/forms/${f.code}"><div class="row"><span class="badge">${esc(f.code)}</span>${f.restricted ? `<span class="badge b-returned">${LI('سري', 'Confidential')}</span>` : ''}</div>
      <h3 style="margin-top:6px">${L(f.title_ar, f.title_en)}</h3>
      <div class="sub">${f.route.length ? f.route.map((s) => esc(s.label_en.split(':')[0])).join(' → ') : L('يسجل مباشرة', 'Recorded directly')}</div></a>`).join('')}</div>`).join('')}`;
}
function fieldHtml(f, val) {
  const id = 'f_' + f.key; const req = f.required ? ' required' : '';
  const lab = `<label class="lbl" for="${id}">${L(f.label_ar, f.label_en)}${f.required ? ' <span class="req">*</span>' : ''}</label>`;
  const vv = val ?? '';
  switch (f.type) {
    case 'textarea': return `<div class="field">${lab}<textarea id="${id}" name="${f.key}"${req}>${esc(vv)}</textarea></div>`;
    case 'date': case 'time': case 'number': case 'text':
      return `<div class="field">${lab}<input type="${f.type}" id="${id}" name="${f.key}" value="${esc(vv)}"${f.type === 'number' ? ' step="any"' : ''}${req}></div>`;
    case 'select': return `<div class="field">${lab}<select id="${id}" name="${f.key}"${req}><option value="">—</option>${f.options.map((o) => `<option value="${esc(o.v)}" ${vv === o.v ? 'selected' : ''}>${esc(o.ar)} · ${esc(o.en)}</option>`).join('')}</select></div>`;
    case 'multiselect': return `<div class="field">${lab}<div class="choice" data-multi="${f.key}">${f.options.map((o) => `<label class="${(vv || []).includes(o.v) ? 'on' : ''}"><input type="checkbox" value="${esc(o.v)}" ${(vv || []).includes(o.v) ? 'checked' : ''}>${LI(o.ar, o.en)}</label>`).join('')}</div></div>`;
    case 'bool': return `<div class="field">${lab}<div class="choice" data-bool="${f.key}">${[['true', 'نعم', 'Yes'], ['false', 'لا', 'No']].map(([x, a, e]) => `<label class="${String(vv) === x ? 'on' : ''}"><input type="radio" name="${f.key}" value="${x}" ${String(vv) === x ? 'checked' : ''}${req}>${LI(a, e)}</label>`).join('')}</div></div>`;
    case 'rating5': return `<div class="field">${lab}<div class="rating" data-rating="${f.key}">${[5, 4, 3, 2, 1].map((n) => `<label class="${String(vv) === String(n) ? 'on' : ''}"><input type="radio" name="${f.key}" value="${n}" ${String(vv) === String(n) ? 'checked' : ''}${req}>${n}</label>`).join('')}</div></div>`;
    case 'staff': return `<div class="field">${lab}<select id="${id}" name="${f.key}"${req}><option value="">—</option>${S.staff.filter((s) => s.status !== 'left').map((s) => `<option value="${s.id}" ${vv === s.id ? 'selected' : ''}>${esc(s.full_name_ar)}${s.full_name_en ? ' · ' + esc(s.full_name_en) : ''}</option>`).join('')}</select></div>`;
    case 'client': return `<div class="field">${lab}<select id="${id}" name="${f.key}"${req}><option value="">—</option>${(S.cases || []).map((c) => `<option value="${c.client_id}" ${vv === c.client_id ? 'selected' : ''}>${esc(cname(c, true))}${c.track === 'inclusion' ? ' · ' + T('دمج', 'Inclusion') : ''}${c.supervisor ? ' · ' + T('المشرف', 'supervisor') + ': ' + esc(T(c.supervisor.ar, c.supervisor.en || c.supervisor.ar)) : ''}</option>`).join('')}</select>${(S.cases || []).length ? '' : `<div class="sub">${L('لا أطفال مربوطون بك بعد. تربطهم مديرة البرامج.', 'No children are linked to you yet. The Program Director links them.')}</div>`}</div>`;
    case 'checklist': return `<div class="field">${lab}<div class="checklist" data-check="${f.key}">${f.items.map((it) => `<div class="item"><span>${L(it.ar, it.en)}</span><span class="opts">${[['ok', '✓'], ['no', '✗'], ['na', 'N/A']].map(([x, t]) => `<label class="${x} ${(vv || {})[it.v] === x ? 'on' : ''}"><input type="radio" name="${f.key}_${it.v}" value="${x}" ${(vv || {})[it.v] === x ? 'checked' : ''}>${t}</label>`).join('')}</span></div>`).join('')}</div></div>`;
  }
  return '';
}
function wireChoices(root) {
  root.querySelectorAll('.choice input, .rating input, .checklist input').forEach((i) => i.addEventListener('change', () => {
    const grp = i.type === 'radio' ? root.querySelectorAll(`input[name="${i.name}"]`) : [i];
    grp.forEach((x) => x.parentElement.classList.toggle('on', x.checked));
  }));
}
function readForm(root, def) {
  const data = {}; const missing = [];
  for (const f of def.fields) {
    let val;
    if (f.type === 'multiselect') val = [...root.querySelectorAll(`[data-multi="${f.key}"] input:checked`)].map((x) => x.value);
    else if (f.type === 'bool') { const c = root.querySelector(`[data-bool="${f.key}"] input:checked`); val = c ? c.value === 'true' : null; }
    else if (f.type === 'rating5') { const c = root.querySelector(`[data-rating="${f.key}"] input:checked`); val = c ? Number(c.value) : null; }
    else if (f.type === 'checklist') { val = {}; f.items.forEach((it) => { const c = root.querySelector(`input[name="${f.key}_${it.v}"]:checked`); if (c) val[it.v] = c.value; }); if (!Object.keys(val).length) val = null; }
    else { const el = root.querySelector(`[name="${f.key}"]`); val = el ? el.value.trim() : ''; if (f.type === 'number' && val !== '') val = Number(val); if (val === '') val = null; }
    if (f.required && (val == null || (Array.isArray(val) && !val.length))) missing.push(T(f.label_ar, f.label_en));
    if (f.type === 'checklist' && f.required && val && Object.keys(val).length < f.items.length) missing.push(T(f.label_ar, f.label_en));
    if (val != null) data[f.key] = val;
    if (f.type === 'client' && val) data[f.key + '_no'] = (S.cases || []).find((c) => c.client_id === val)?.client_no || null;
  }
  return { data, missing };
}
function routeSteps(def, step, status) {
  if (!def.route.length) return `<div class="sub">${L('يسجل مباشرة دون مسار اعتماد', 'Recorded directly, no approval route')}</div>`;
  return `<div class="steps">${def.route.map((s, i) => `<span class="step ${step > i || ['approved', 'closed'].includes(status) ? 'done' : (step === i && ['submitted', 'in_review'].includes(status) ? 'now' : '')}">${i + 1}. ${L(s.label_ar, s.label_en)}</span>`).join('')}</div>`;
}
async function viewNewForm(v, code, existing) {
  const def = S.forms[code]; if (!def) { v.innerHTML = `<div class="card">${L('النموذج غير موجود', 'Form not found')}</div>`; return; }
  if (def.fields.some((f) => f.type === 'client')) await loadCases();
  const init = existing?.data || (def.fields.some((f) => f.key === 'date') ? { date: today() } : {});
  v.innerHTML = `<div class="page-head"><div><div class="row"><span class="badge">${esc(def.code)}</span>${def.master_ref ? `<span class="sub">${esc(def.master_ref)}</span>` : ''}</div>
    <h1>${L(def.title_ar, def.title_en)}</h1></div><a class="btn" href="#/forms">${LI('رجوع', 'Back')}</a></div>
    ${def.desc_ar ? `<div class="note ${def.restricted ? 'warn' : ''}">${L(def.desc_ar, def.desc_en)}</div>` : ''}
    <div class="card"><h3>${L('مسار الاعتماد', 'Approval route')}</h3>${routeSteps(def, -1, '')}</div>
    <form class="card form" id="nf" style="margin-top:14px">${def.fields.map((f) => fieldHtml(f, init[f.key])).join('')}
      <div class="row"><button class="btn primary" type="submit">${existing ? LI('إعادة الرفع', 'Resubmit') : LI('رفع', 'Submit')}</button><a class="btn" href="#/forms">${LI('إلغاء', 'Cancel')}</a></div></form>`;
  const root = $('#nf'); wireChoices(root);
  root.onsubmit = async (ev) => {
    ev.preventDefault();
    const { data, missing } = readForm(root, def);
    if (missing.length) return toast(`${L('حقول مطلوبة', 'Required fields')}: ${missing.map(esc).join('، ')}`, true);
    const btn = root.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const s = existing ? await rpc('resubmit', { p_id: existing.id, p_data: data }) : await rpc('submit_form', { p_form: code, p_data: data });
      toast(`${L('تم الرفع', 'Submitted')} · ${esc(s.ref_no)}`); location.hash = '#/sub/' + s.id;
    } catch (e) { btn.disabled = false; toast(errMsg(e), true); }
  };
}

/* ---------------- waiting for me (v0.59): everything that waits for this person, in one place ----------------
   The number on the tab counts exactly what the numbered sections show; the last box lists other reminders without counting them. */
function waitCount(n) {
  const set = (x) => { S.ctx.inbox = x; const p = document.querySelector('.side a.nav[href="#/forms"]'), t = document.querySelector('#nav a[href="#/inbox"]');
    [p, t].forEach((a) => { if (!a) return; a.querySelector('.count')?.remove(); if (x) a.insertAdjacentHTML('beforeend', ` <span class="count">${x}</span>`); }); };
  if (n != null) return set(n);
  rpc('my_context').then((c) => set(c.inbox)).catch(() => {});
}
async function viewInbox(v) {
  const me = S.ctx.staff.id, boss = has('GM', 'PD');
  await rpc('data_task_sync').catch(() => null);
  const [reqs, all, work, plans, chg, al] = await Promise.all([rpc('my_inbox'), rpc('my_data_tasks', { p_all: boss }),
    sb.from('work_task').select('*').eq('assignee_id', me).in('status', ['open', 'in_progress']).order('due_on', { ascending: true, nullsFirst: false }).then((r) => { if (r.error) throw r.error; return r.data; }),
    has('PD') ? rpc('student_plan', {}).then((l) => l.filter((x) => x.req)) : [], isGM() ? [] : rpc('change_requests', {}).then((l) => l.filter((c) => c.can_decide)), alertsLoad()]);
  const tasks = all.filter((t) => t.status === 'open' && t.mine), probs = all.filter((t) => t.status === 'open' && t.answer_it && !t.mine && t.problem_by !== me);
  const n = reqs.length + tasks.length + work.length + plans.length + chg.length + probs.length; waitCount(n);
  const other = (al || []).filter((a) => !a.up && !['req', 'sens', 'task', 'task_late', 'data0', 'data1', 'data2', 'plan', 'chg'].includes(a.code));
  const sec = (ar, en, k, html) => (k ? `<h3 class="section">${L(ar, en)} · ${k}</h3>${html}` : '');
  const go = LANG === 'en' ? '›' : '‹';
  v.innerHTML = `<div class="page-head"><div><h1>${L('بانتظاري', 'Waiting for me')}</h1><div class="sub">${L('كل ما هو مطلوب منك الآن: الطلبات والمهام والخطط وتغييرات الجدول. أنجزه من هنا.', 'Everything needed from you now: requests, tasks, plans and schedule changes. Finish it from here.')}</div></div></div>
    ${n ? '' : `<div class="allclear">${other.length ? L('لا طلبات ولا مهام تنتظرك.', 'No requests or tasks wait for you.') : L('لا شيء ينتظرك. كل شيء على ما يرام.', 'Nothing needs you. All clear.')}</div>`}
    ${sec('الطلبات', 'Requests', reqs.length, subTable(reqs, 'inbox'))}
    ${sec('مشكلات تنتظر ردك', 'Problems waiting for your reply', probs.length, `<div id="ibp">${dtTable(probs)}</div>`)}
    ${sec('مهام الطلاب', 'Student tasks', tasks.length, `<div id="ibt">${dtTable(tasks)}</div>`)}
    ${sec('خطط طلاب تنتظر اعتمادك', 'Student plans waiting for your approval', plans.length, `<div class="card"><div class="needs">${plans.map((x) => `<a href="#/plan/${x.client_id}/${x.track}"><span class="dot act"></span><span><b><bdi>${plName(x)}</bdi></b> <span class="muted">· ${esc(x.client_no)} · ${L(...TRACK[x.track])}</span></span><span class="go">${go}</span></a>`).join('')}</div></div>`)}
    ${sec('تغييرات في الجدول تنتظر موافقتك', 'Schedule changes waiting for your approval', chg.length, `<div class="card" id="ibc">${changesHtml(chg, false)}</div>`)}
    ${sec('مهام كُلّفت بها', 'Tasks given to you', work.length, `<div class="tbl" id="ibw" style="margin-bottom:14px"><table><tr><th>${L('المهمة', 'Task')}</th><th>${L('من', 'From')}</th><th>${L('الموعد', 'Due')}</th><th></th></tr>
      ${work.map((t) => `<tr><td><b>${esc(t.title)}</b> <span class="sub ltr">${esc(t.ref)}</span>${t.detail ? `<div class="sub">${esc(t.detail)}</div>` : ''}</td><td>${esc(wkName(t.assigned_by))}</td><td class="ltr">${wkLate(t) ? `<b class="bad">${fmtDate(t.due_on)}</b>` : fmtDate(t.due_on)}</td>
        <td><div class="dt-b">${t.href ? `<a class="btn small primary" href="${esc(t.href)}">${LI('فتح الشاشة', 'Open the screen')}</a>` : ''}${t.status === 'open' ? `<button class="btn small" data-wst="in_progress" data-id="${t.id}">${LI('بدأت', 'Started')}</button>` : ''}<button class="btn small ok" data-wst="done" data-id="${t.id}">${LI('تمّت', 'Done')}</button></div></td></tr>`).join('')}</table></div>`)}
    ${al ? (other.length ? `<h3 class="section">${L('تنبيهات أخرى لك', 'Other reminders for you')}</h3><div class="card">${alertBox(other)}</div>` : '') : `<p class="bad">${L('تعذّر تحميل التنبيهات. حدّث الصفحة.', 'The alerts could not be loaded. Refresh the page.')}</p>`}`;
  const again = () => { if (v.isConnected) viewInbox(v).then(() => tidy(v)).catch((e) => toast(errMsg(e), true)); };
  v.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => (location.hash = '#/sub/' + tr.dataset.id));
  if ($('#ibp')) dtWire($('#ibp'), probs, again); if ($('#ibt')) dtWire($('#ibt'), tasks, again); if ($('#ibc')) changesWire($('#ibc'), again);
  v.querySelectorAll('[data-wst]').forEach((b) => b.onclick = () => wkStatus(b.dataset.id, b.dataset.wst, again));
}

/* ---------------- lists ---------------- */
function subTable(rows, mode) {
  return `<div class="tbl"><table><tr><th>${L('المرجع', 'Ref')}</th><th>${L('النموذج', 'Form')}</th>${mode !== 'mine' ? `<th>${L('مقدم الطلب', 'From')}</th>` : ''}<th>${L('التاريخ', 'Date')}</th><th>${L('الحالة', 'Status')}</th><th>${L('الخطوة الحالية', 'Current step')}</th></tr>
      ${rows.map((r) => { const f = dpRoute(S.forms[r.form_code] || { route: [], title_ar: r.form_code, title_en: '' }, r); const st = f.route[r.step];
        return `<tr class="click" data-id="${r.id}"><td class="ltr">${esc(r.ref_no)}</td><td>${L(f.title_ar, f.title_en)}</td>${mode !== 'mine' ? `<td>${L(staffName(r.submitted_by), staffNameEn(r.submitted_by))}</td>` : ''}
        <td>${fmtDate(r.record_date)}</td><td>${badge(dpAuth(r))}</td><td>${st && ['submitted', 'in_review'].includes(r.status) ? L(st.label_ar, st.label_en) : '—'}</td></tr>`; }).join('')}</table></div>`;
}
async function viewList(v, mode, formFilter) {
  const me = S.ctx.staff.id;
  let q = sb.from('submissions').select('*').order('created_at', { ascending: false }).limit(300);
  if (mode === 'mine') q = q.eq('submitted_by', me);
  else { q = q.neq('submitted_by', me); if (formFilter) q = q.eq('form_code', formFilter); }
  const { data: rows, error } = await q; if (error) throw error;
  const title = { mine: ['طلباتي', 'My requests'], records: ['السجلات المتاحة لي', 'Records I can see'] }[mode];
  const formsSeen = mode === 'records' ? Object.values(S.forms) : [];
  v.innerHTML = `<div class="page-head"><div><h1>${L(...title)}</h1>
    <div class="sub">${mode === 'records' ? L('سجلات الآخرين التي يسمح دورك بالاطلاع عليها.', 'Other people\'s records your role is allowed to see.') : ''}</div></div>
    ${mode === 'records' ? `<select id="ff" style="max-width:320px"><option value="">${esc('كل النماذج · All forms')}</option>${formsSeen.map((f) => `<option value="${f.code}" ${formFilter === f.code ? 'selected' : ''}>${esc(f.code)} · ${esc(f.title_ar)}</option>`).join('')}</select>` : ''}</div>
    ${rows.length ? subTable(rows, mode)
    : `<div class="empty">${L('لا يوجد شيء هنا.', 'Nothing here.')}</div>`}`;
  v.querySelectorAll('tr[data-id]').forEach((tr) => tr.onclick = () => (location.hash = '#/sub/' + tr.dataset.id));
  const ff = $('#ff'); if (ff) ff.onchange = () => (location.hash = '#/records/' + ff.value);
}

/* ---------------- submission detail ---------------- */
function showVal(f, val, data) {
  if (val == null || val === '') return '—';
  switch (f.type) {
    case 'select': { const o = f.options.find((x) => x.v === val); return o ? L(o.ar, o.en) : esc(val); }
    case 'multiselect': return (val || []).map((x) => { const o = f.options.find((y) => y.v === x); return o ? LI(o.ar, o.en) : esc(x); }).join('، ');
    case 'bool': return val ? LI('نعم', 'Yes') : LI('لا', 'No');
    case 'staff': return L(staffName(val), staffNameEn(val));
    case 'client': { const c = (S.cases || []).find((x) => x.client_id === val); return c ? cname(c) : `<span class="ltr">${esc((data || {})[f.key + '_no'] || '')}</span>`; }
    case 'rating5': return `${esc(val)} / 5`;
    case 'checklist': { const ok = Object.values(val || {}).filter((x) => x === 'ok').length, no = Object.values(val || {}).filter((x) => x === 'no').length;
      return `${ok + no ? `<p style="margin:0 0 4px"><b>${Math.round(100 * ok / (ok + no))}%</b> <span class="muted">${L(`(${ok} من ${ok + no}، دون «لا ينطبق»)`, `(${ok} of ${ok + no}, not counting N/A)`)}</span></p>` : ''}<ul style="margin:0;padding-inline-start:16px">${f.items.map((it) => `<li>${esc(it.ar)} <span class="en" style="display:inline">${esc(it.en)}</span>: <b>${{ ok: '✓', no: '✗', na: 'N/A' }[val[it.v]] || '—'}</b></li>`).join('')}</ul>`; }
    case 'textarea': return esc(val).replace(/\n/g, '<br>');
  }
  return esc(val);
}
async function viewSubmission(v, id) {
  const [{ data: s, error }, { data: acts }, canAct] = await Promise.all([
    sb.from('submissions').select('*').eq('id', id).maybeSingle(),
    sb.from('submission_actions').select('*').eq('submission_id', id).order('created_at'),
    rpc('can_act_id', { p_id: id }),
  ]);
  if (error) throw error;
  if (!s) { v.innerHTML = `<div class="card">${L('غير موجود أو لا تملك صلاحية الاطلاع', 'Not found or not visible to you')}</div>`; return; }
  const def = dpRoute(S.forms[s.form_code], s); const st = def.route[s.step]; const dpOp = canAct && s.form_code === 'HR-DP' && st?.role === 'OP'; let dpGo = null; const mine = s.submitted_by === S.ctx.staff.id;
  if (mine && s.status === 'returned' && location.hash.endsWith('/edit')) return obsIs(s) ? viewObsReview(v, s) : viewNewForm(v, s.form_code, s);
  const canReject = st && ['approve', 'review'].includes(st.action);
  v.innerHTML = `<div class="page-head"><div><div class="row"><span class="badge ltr">${esc(s.ref_no)}</span>${badge(dpAuth(s))}</div>
    <h1>${L(def.title_ar, def.title_en)}</h1>
    <div class="sub">${LI('مقدم الطلب', 'Submitted by')}: ${esc(staffName(s.submitted_by))} · ${fmtDT(s.created_at)}${s.subject_staff ? ` · ${LI('الموظف المعني', 'About')}: ${esc(staffName(s.subject_staff))}` : ''}</div></div>
    <div class="row no-print"><button class="btn" onclick="window.print()">${LI('طباعة', 'Print')}</button><a class="btn" href="javascript:history.back()">${LI('رجوع', 'Back')}</a></div></div>
    <div class="card"><h3>${L('مسار الاعتماد', 'Approval route')}</h3>${routeSteps(def, s.step, s.status)}</div>
    ${canAct ? `<div class="card no-print" style="margin-top:14px;border-color:#b9cdf2;background:#f6f9ff"><h3>${L('إجراؤك مطلوب', 'Your action is needed')}: ${L(st.label_ar, st.label_en)}</h3>
      ${dpOp ? '<div id="dpBox"></div>' : ''}<textarea id="cm" placeholder="${esc(T('ملاحظة أو قرار', 'Note or decision') + (canReject ? T(' (مطلوبة عند الرفض أو الإعادة)', ' (required to reject or return)') : ''))}"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn ok" data-act="${st.action}">${LI(...(s.form_code === 'HR-DP' && st.action === 'review' ? ['لا مانع', 'No objection'] : ACTION_BTN[st.action]))}</button>
      ${canReject ? `<button class="btn" data-act="return">${LI('إعادة للتعديل', 'Return for changes')}</button><button class="btn bad" data-act="reject">${LI('رفض', 'Reject')}</button>` : ''}</div></div>` : ''}
    ${mine && s.status === 'returned' ? `<div class="note warn no-print">${L('أعيد الطلب للتعديل. راجع الملاحظة في السجل أدناه.', 'This request was returned. See the note in the history below.')} <a class="btn small" href="#/sub/${s.id}/edit">${LI('تعديل وإعادة الرفع', 'Edit and resubmit')}</a></div>` : ''}
    ${obsIs(s) ? obsResult(s) : `<div class="card" style="margin-top:14px"><div class="kv">${def.fields.map((f) => `<div class="k">${L(f.label_ar, f.label_en)}</div><div>${showVal(f, s.data[f.key], s.data)}</div>`).join('')}${dpCoverLine(s)}</div>
      ${dpCanStop(s) ? `<div class="row no-print" style="margin-top:12px"><button class="btn bad" id="dpStopB">${LI('إيقاف المغادرة', 'Stop the departure')}</button></div>` : ''}</div>`}
    <div class="card" style="margin-top:14px"><h3>${L('السجل', 'History')}</h3><ul class="timeline">${(acts || []).map((a) => `<li><b>${LI(...(DECISION[a.decision] || [a.decision, '']))}</b> · ${esc(staffName(a.actor))} · <span class="sub">${fmtDT(a.created_at)}</span>${a.comment ? `<div>${esc(a.comment)}</div>` : ''}</li>`).join('')}</ul>
      <div class="row no-print" style="margin-top:10px"><input type="text" id="cmt" placeholder="تعليق · Comment"><button class="btn" id="addc">${LI('إضافة تعليق', 'Add comment')}</button>
      ${mine && ['submitted', 'returned'].includes(s.status) && (s.step === 0 || (s.step === 1 && s.data?.sup_skip)) ? `<button class="btn bad" id="cancel">${LI('إلغاء الطلب', 'Cancel request')}</button>` : ''}
      ${typeof EVAL_FORMS !== 'undefined' && [...EVAL_FORMS, 'F11'].includes(s.form_code) && s.status !== 'returned' && S.forms['EV-RO'] && (S.forms['EV-RO'].submit_roles || []).some((r) => has(r)) ? `<button class="btn" id="reopen">${LI('طلب إعادة فتح', 'Ask to reopen')}</button>` : ''}</div></div>`;
  v.querySelectorAll('[data-act]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try {
      if (dpOp && b.dataset.act === 'approve') { if (!dpGo || !(await dpGo($('#cm').value))) { b.disabled = false; return; } }
      else await rpc('act_on', { p_id: id, p_decision: b.dataset.act, p_comment: $('#cm').value || null });
      toast(L('تم', 'Done')); S.ctx = await rpc('my_context'); route(); }
    catch (e) { b.disabled = false; toast(errMsg(e), true); }
  });
  if (dpOp) dpGo = await dpDecideBox($('#dpBox'), s, () => {});
  if ($('#dpStopB')) $('#dpStopB').onclick = () => dpStop(id, () => route());
  $('#addc').onclick = async () => { if (!$('#cmt').value.trim()) return; try { await rpc('act_on', { p_id: id, p_decision: 'comment', p_comment: $('#cmt').value }); route(); } catch (e) { toast(errMsg(e), true); } };
  if ($('#reopen')) $('#reopen').onclick = () => evalReopen(s);
  const c = $('#cancel'); if (c) c.onclick = async () => { try { await rpc('cancel_submission', { p_id: id }); route(); } catch (e) { toast(errMsg(e), true); } };
}

/* ---------------- absences ---------------- */
async function viewAbsences(v) {
  const from = today(), to = addDays(today(), 30);
  const rows = await rpc('ops_absences', { p_from: from, p_to: to });
  v.innerHTML = `<div class="page-head"><div><h1>${L('الغياب والتغطية', 'Absences and cover')}</h1>
    <div class="sub">${L('الإجازات المقدمة والمعتمدة للثلاثين يومًا القادمة: الأسماء والتواريخ فقط، دون نوع الإجازة أو سببها.', 'Leave requested or approved for the next 30 days: names and dates only, no leave type or reason.')}</div></div>
    ${has('OP', 'PD', 'GM') ? `<a class="btn primary" href="#/forms/F07">${LI('إجراء تغطية F07', 'Coverage action F07')}</a><a class="btn" href="#/dp">${LI('المغادرات', 'Departures')}</a>` : ''}</div>
    ${rows.length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Staff')}</th><th>${L('القسم', 'Dept')}</th><th>${L('من', 'From')}</th><th>${L('إلى', 'To')}</th><th>${L('الحالة', 'Status')}</th></tr>
      ${rows.map((r) => `<tr><td>${L(r.name_ar, r.name_en)}</td><td>${deptName(r.dept_code)}</td><td>${fmtDate(r.from_date)}</td><td>${fmtDate(r.to_date)}</td><td>${badge(r.status)}</td></tr>`).join('')}</table></div>`
    : `<div class="empty">${L('لا غياب مسجل.', 'No absences recorded.')}</div>`}`;
}

/* ---------------- management dashboards ---------------- */
async function viewDash(v, code) {
  const list = S.ctx.dashboards || []; code = code || list[0]?.code;
  const from = sessionStorage.dfrom || addDays(today(), -30), to = sessionStorage.dto || today();
  v.innerHTML = `<div class="page-head"><div><h1>${L('لوحات الإدارة', 'Management dashboards')}</h1></div>
    <div class="row"><input type="date" id="df" value="${from}"><input type="date" id="dt" value="${to}"><button class="btn" id="dgo">${LI('تحديث', 'Update')}</button></div></div>
    <div class="row" style="margin-bottom:14px">${list.map((d) => `<a class="btn ${d.code === code ? 'primary' : ''}" href="#/dash/${d.code}">${LI(d.ar, d.en)}</a>`).join('')}</div><div id="dbody"><div class="boot">…</div></div>`;
  $('#dgo').onclick = () => { sessionStorage.dfrom = $('#df').value; sessionStorage.dto = $('#dt').value; route(); };
  const d = await rpc('dashboard', { p_code: code, p_from: from, p_to: to });
  $('#dbody').innerHTML = DASH[code] ? DASH[code](d) : `<pre>${esc(JSON.stringify(d, null, 2))}</pre>`;
}
const tile = (ar, en, val, note) => `<div class="tile"><div class="l">${L(ar, en)}</div><div class="v">${val ?? '—'}</div>${note ? `<div class="n">${note}</div>` : ''}</div>`;
const pct = (n, d) => (d > 0 ? Math.round(100 * n / d) + '%' : '—');
const DASH = {
  'DB-OPS': (d) => `<div class="grid g4">
    ${tile('جاهزية اليوم (الجولات)', 'Readiness (rounds)', d.rounds.days, L(`${d.rounds.before_first} قبل أول جلسة`, `${d.rounds.before_first} before first session`))}
    ${tile('الجلسات المنفذة كاملة', 'Sessions delivered in full', pct(d.eod.full || 0, d.eod.planned || 0), `${d.eod.full ?? 0} / ${d.eod.planned ?? 0}`)}
    ${tile('دقائق الخدمة المنفذة', 'Service minutes delivered', pct(d.eod.min_delivered || 0, d.eod.min_planned || 0), `${d.eod.min_delivered ?? 0} / ${d.eod.min_planned ?? 0}`)}
    ${tile('تقارير نهاية اليوم', 'End-of-day reports', d.eod.reports)}
    ${tile('المشكلات المفتوحة', 'Open issues', Object.values(d.issues_open).reduce((a, b) => a + b, 0), Object.entries(d.issues_open).map(([k, n]) => `${esc(k)}: ${n}`).join(' · '))}
    ${tile('مشكلات أغلقت', 'Issues closed', d.issues_closed)}
    ${tile('إجراءات التغطية', 'Coverage actions', d.coverage.total, L(`${d.coverage.approved} معتمدة، ${d.coverage.pending} معلقة`, `${d.coverage.approved} approved, ${d.coverage.pending} pending`))}
    ${tile('إشغال الغرف', 'Room use', pct(d.rooms.slots_used || 0, d.rooms.slots_planned || 0), `${d.rooms.entries} ${LI('إدخال', 'entries')}`)}
    ${tile('مهام تشغيلية مفتوحة', 'Open operational tasks', d.tasks_open)}</div>
    <div class="card" style="margin-top:14px"><h3>${L('الغياب في الفترة', 'Absences in period')}</h3>${d.absences.length ? `<div class="tbl"><table>${d.absences.map((a) => `<tr><td>${L(a.ar, a.en)}</td><td>${deptName(a.dept)}</td><td>${esc(a.from)} → ${esc(a.to)}</td><td>${badge(a.status)}</td></tr>`).join('')}</table></div>` : `<div class="empty">—</div>`}</div>`,
  'DB-HR': (d) => `<div class="grid g4">
    ${tile('الكادر على رأس العمل', 'Headcount', d.headcount.reduce((a, b) => a + b.n, 0), Object.entries(d.by_status).map(([k, n]) => `${esc(k)}: ${n}`).join(' · '))}
    ${tile('طلبات الإجازة', 'Leave requests', d.leave.requests, L(`${d.leave.approved} معتمد، ${d.leave.pending} معلق، ${d.leave.days ?? 0} يوم`, `${d.leave.approved} approved, ${d.leave.pending} pending, ${d.leave.days ?? 0} days`))}
    ${tile('التهيئة (موظفو التجربة)', 'Onboarding (probation staff)', pct(d.onboarding.done, d.onboarding.items), L(`${d.onboarding.overdue} متأخر`, `${d.onboarding.overdue} overdue`))}
    ${tile('طلبات الموارد البشرية والإدارة', 'HR and admin requests', d.admin_requests.total, L(`${d.admin_requests.open} مفتوح`, `${d.admin_requests.open} open`))}
    ${d.grievances_open === undefined ? '' : tile('تظلمات مفتوحة', 'Open grievances', d.grievances_open)}
    ${d.resignations === undefined ? '' : tile('استقالات', 'Resignations', d.resignations)}</div>
    <div class="grid g2" style="margin-top:14px"><div class="card"><h3>${L('الكادر حسب القسم والدور', 'Headcount by department and role')}</h3><div class="tbl"><table>${d.headcount.map((h) => `<tr><td>${deptName(h.dept)}</td><td>${roleName(h.role)}</td><td><b>${h.n}</b></td></tr>`).join('')}</table></div></div>
    <div class="card">${!d.feedback ? '' : `<h3>${L('التغذية الراجعة حسب المشرف', 'Feedback by supervisor')}</h3>`}${!d.feedback ? '' : d.feedback.length ? `<div class="tbl"><table>${d.feedback.map((f) => `<tr><td>${L(f.ar, f.en)}</td><td><b>${f.n}</b></td></tr>`).join('')}</table></div>` : '<div class="empty">—</div>'}
    <h3 style="margin-top:12px">${L('نهاية فترات التجربة خلال 60 يومًا', 'Probation ends in the next 60 days')}</h3>${d.due_60.length ? `<div class="tbl"><table>${d.due_60.map((x) => `<tr><td>${L(x.ar, x.en)}</td><td>${fmtDate(x.date)}</td></tr>`).join('')}</table></div>` : '<div class="empty">—</div>'}</div></div>`,
  'DB-SRV': (d) => `${d.dept ? `<p class="muted">${L('تعرض هذه اللوحة بيانات قسمك فقط: ', 'This dashboard shows your department only: ')}<b>${deptName(d.dept)}</b></p>` : ''}${d.family ? `<div class="grid g4">
    ${tile('رضا الأسرة (من 5)', 'Family satisfaction (of 5)', d.family.avg, L(`${d.family.surveys} استبيان`, `${d.family.surveys} surveys`))}
    ${tile('الشكاوى', 'Complaints', d.complaints.total, L(`${d.complaints.open} مفتوحة`, `${d.complaints.open} open`))}
    ${tile('استفسارات الأسر', 'Family inquiries', d.inquiries.total, L(`${pct(d.inquiries.replied_1day, d.inquiries.total)} رد خلال يوم`, `${pct(d.inquiries.replied_1day, d.inquiries.total)} replied within a day`))}</div>` : ''}
    ${d.sessions_by_dept ? `<div class="card" style="margin-top:14px"><h3>${L('الجلسات حسب القسم (F06)', 'Sessions by department (F06)')}</h3>${d.sessions_by_dept.length ? `<div class="tbl"><table><tr><th>${L('القسم', 'Dept')}</th><th>${L('كاملة/مخططة', 'Full/planned')}</th><th>%</th><th>${L('متأخرة', 'Late')}</th><th>${L('دقائق منفذة', 'Minutes delivered')}</th><th>${L('فاقد التغطية', 'Lost to cover')}</th></tr>
      ${d.sessions_by_dept.map((r) => `<tr><td>${deptName(r.dept)}</td><td>${r.full_ ?? 0}/${r.planned ?? 0}</td><td>${pct(r.full_ || 0, r.planned || 0)}</td><td>${r.late ?? 0}</td><td>${pct(r.min_delivered || 0, r.min_planned || 0)}</td><td>${r.min_lost ?? 0}</td></tr>`).join('')}</table></div>` : `<div class="empty">${L('لا تقارير F06 في هذه الفترة.', 'No F06 reports in this period.')}</div>`}</div>` : ''}
    ${d.dept && d.kpis.length ? `<div class="card" style="margin-top:14px"><h3>${L('مؤشرات القسم', 'Department indicators')}</h3><div class="tbl"><table>${d.kpis.map((k) => `<tr><td>${L(k.ar, k.en)}</td><td>${fmtDate(k.p)}</td><td><b>${esc(kpiVal(k.code, k.v))}</b></td></tr>`).join('')}</table></div></div>` : ''}
    ${d.family_by_program ? `<div class="card" style="margin-top:14px"><h3>${L('رضا الأسرة حسب البرنامج', 'Family satisfaction by program')}</h3>${Object.keys(d.family_by_program).length ? Object.entries(d.family_by_program).map(([k, a]) => `<span class="badge" style="margin:3px">${esc(k)}: ${a}</span>`).join('') : '<div class="empty">—</div>'}</div>` : ''}`,
  'DB-FIN': (d) => `<div class="grid g4">${tile('العهدة النثرية', 'Petty cash', d.petty_cash.total ?? 0, L(`${d.petty_cash.entries} مصروف، ${d.petty_cash.pending} بانتظار المراجعة`, `${d.petty_cash.entries} expenses, ${d.petty_cash.pending} pending`))}
    ${tile('طلبات الشراء', 'Purchase requests', d.purchases.total, L(`${d.purchases.open} مفتوح`, `${d.purchases.open} open`))}</div>
    <div class="card" style="margin-top:14px"><h3>${L('مؤشرات المالية', 'Finance indicators')}</h3>${d.kpis.length ? `<div class="tbl"><table>${d.kpis.map((k) => `<tr><td>${esc(k.code)}</td><td>${L(k.ar, k.en)}</td><td>${fmtDate(k.p)}</td><td><b>${esc(kpiVal(k.code, k.v))}</b></td><td>${esc(k.note || '')}</td></tr>`).join('')}</table></div>` : `<div class="empty">${L('تدخل من شاشة المؤشرات بواسطة المالية.', 'Entered by Finance from the KPI screen.')}</div>`}</div>`,
  'DB-GOV': (d) => `<div class="grid g4">${d.snapshot.map((g) => tile(g.label_ar, g.label_en, `${g.done}/${g.total}`, esc(g.note || '') + ` · ${esc(g.master_version || '')}`)).join('')}
    ${tile('موظفون في النظام', 'Staff in system', d.system.staff, L(`${d.system.logins} لديهم دخول`, `${d.system.logins} with a login`))}
    ${tile('نماذج مفعلة', 'Active forms', d.system.forms)}${tile('سجلات في الفترة', 'Records in period', d.system.records_period)}
    ${tile('حوادث السلامة', 'Safety incidents', d.safety.incidents)}${tile('حوادث البيانات', 'Data incidents', d.safety.data_incidents)}</div>`,
  'DB-CLN': (d) => `<div class="note">${L('ملخص من سجلات الجلسات. لا تُعدَّل المعايير هنا.', 'Summary from the session records. Standards are not edited here.')}
    ${d.clinical_app_url ? ` <a href="#/clinical">${LI('فتح إدخال البيانات', 'Open data entry')}</a>` : ''}</div>
    <div class="grid g3">${d.kpis.map((k) => tile(k.ar, k.en + ' · ' + k.code, k.v != null ? k.v + '%' : '—', `${k.target != null ? LI('المستهدف', 'Target') + ' ' + k.target + '% · ' : ''}${esc(k.target_note || '')}${k.p ? ' · ' + fmtDate(k.p) : ''}`)).join('')}</div>`,
};

/* ---------------- library ---------------- */
async function viewLibrary(v) {
  const [{ data: docs }, { data: ann }] = await Promise.all([
    sb.from('documents').select('*').order('category').order('title_ar'),
    sb.from('announcements').select('*').order('created_at', { ascending: false }).limit(30),
  ]);
  const canAnn = has('GM', 'PD', 'AD'); const canDoc = has('GM', 'AD');
  v.innerHTML = `<div class="page-head"><div><h1>${L('المكتبة والإعلانات', 'Library and notices')}</h1></div>
    <div class="row">${canAnn ? `<button class="btn" id="na">${LI('إعلان جديد', 'New notice')}</button>` : ''}${canDoc ? `<button class="btn" id="nd">${LI('إضافة وثيقة', 'Add document')}</button>` : ''}</div></div>
    <div class="grid g2"><div class="card"><h2>${L('الوثائق والسياسات', 'Documents and policies')}</h2>${(docs || []).length ? `<div class="tbl"><table>${docs.map((d) => `<tr${canDoc ? ` class="click" data-rec="documents:${d.id}"` : ''}><td>${d.code ? `<span class="badge">${esc(d.code)}</span> ` : ''}${L(d.title_ar, d.title_en)}<div class="sub">${esc(d.version || '')}</div></td><td>${d.url ? `<a class="btn small" href="${esc(d.url)}" target="_blank" rel="noopener">${LI('فتح', 'Open')}</a>` : ''}</td></tr>`).join('')}</table></div>` : `<div class="empty">—</div>`}</div>
    <div class="card"><h2>${L('الإعلانات', 'Notices')}</h2>${(ann || []).length ? ann.map((a) => `<div class="card tight" style="margin-bottom:8px">${canAnn ? `<button class="btn small" style="float:inline-end" data-editann="${a.id}">${LI('تعديل', 'Edit')}</button>` : ''}<b>${esc(a.title_ar)}</b>${a.title_en ? `<span class="en">${esc(a.title_en)}</span>` : ''}<div>${esc(a.body_ar || '')}</div>${a.body_en ? `<div class="ltr sub">${esc(a.body_en)}</div>` : ''}<div class="sub">${fmtDT(a.created_at)}</div></div>`).join('') : `<div class="empty">—</div>`}</div></div>`;
  v.querySelectorAll('[data-editann]').forEach((b) => b.onclick = () => recEdit('announcements', b.dataset.editann));
  const na = $('#na'); if (na) na.onclick = () => {
    modal(`<h2>${L('إعلان جديد', 'New notice')}</h2><form id="af" class="form">
      <div class="field"><label class="lbl">${L('العنوان بالعربية', 'Title (Arabic)')}</label><input type="text" id="t1" required></div>
      <div class="field"><label class="lbl">${L('العنوان بالإنجليزية', 'Title (English)')}</label><input type="text" id="t2" class="ltr"></div>
      <div class="field"><label class="lbl">${L('النص بالعربية', 'Text (Arabic)')}</label><textarea id="b1"></textarea></div>
      <div class="field"><label class="lbl">${L('النص بالإنجليزية', 'Text (English)')}</label><textarea id="b2" class="ltr"></textarea></div>
      <div class="row"><button class="btn primary">${LI('نشر', 'Publish')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#af').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.from('announcements').insert({ title_ar: $('#t1').value, title_en: $('#t2').value || null, body_ar: $('#b1').value || null, body_en: $('#b2').value || null, created_by: S.ctx.staff.id }); if (error) return toast(errMsg(error), true); closeModal(); route(); };
  };
  const nd = $('#nd'); if (nd) nd.onclick = () => {
    modal(`<h2>${L('إضافة وثيقة', 'Add document')}</h2><form id="df2" class="form">
      <div class="grid g2"><div class="field"><label class="lbl">${L('الرمز', 'Code')}</label><input type="text" id="dc"></div><div class="field"><label class="lbl">${L('الإصدار', 'Version')}</label><input type="text" id="dv"></div></div>
      <div class="field"><label class="lbl">${L('العنوان بالعربية', 'Title (Arabic)')}</label><input type="text" id="d1" required></div>
      <div class="field"><label class="lbl">${L('العنوان بالإنجليزية', 'Title (English)')}</label><input type="text" id="d2" class="ltr"></div>
      <div class="field"><label class="lbl">${L('الرابط', 'Link')}</label><input type="text" id="du" class="ltr" placeholder="https://"></div>
      <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
    $('#df2').onsubmit = async (e) => { e.preventDefault(); const { error } = await sb.from('documents').insert({ code: $('#dc').value || null, version: $('#dv').value || null, title_ar: $('#d1').value, title_en: $('#d2').value || null, url: $('#du').value || null }); if (error) return toast(errMsg(error), true); closeModal(); route(); };
  };
}

/* ---------------- clinical link ---------------- */
/* The data entry window: the clinical system framed inside this page. The person is already signed in here, so this page
   asks the database for a one-time ticket and hands it to the frame, which signs in with it. Workspace draws everything around
   the entry fields itself (page switch, Back, messages, the shade behind a dialog), so the window looks like any other page.
   To the frame: ticket, language, page to open, and the names and numbers of children and staff as Workspace shows them.
   From the frame: which page is open, how many items wait, messages to show. */
const CLIN = { child: null, ready: false, inner: false, views: null, n: {} };
const CLIN_PG = { '': 'home', kids: 'student', goals: 'targets', consult: 'consult', plans: 'dx-goals', review: 'dx-review', records: 'sessions' };
const clinDef = () => (has('PD') ? 'student' : 'home');
function clinPages() {
  /* Speech, occupational therapy and teachers: their goals, and what waits for the person who reviews them. Shown only once the window offers them. */
  const own = [['clinical/plans', 'الأهداف', 'Goals', 'dx-goals'], ['clinical/review', 'للمراجعة', 'To review', 'dx-review']].filter((p) => CLIN.views?.includes(p[3]));
  const all = has('PD') ? [['clinical', 'معلومات الأطفال', 'Child information', 'student'], ['clinical/goals', 'الأهداف', 'Goals', 'targets'], ['clinical/consult', 'الاستشارات', 'Consultations', 'consult'], ...own, ['clinical/records', 'السجلات', 'Records', 'sessions']]
    : [['clinical', 'الجلسات', 'Sessions', 'home'], ...(has('BA', 'QS', 'SL', 'OT', 'IH', 'IS') ? [['clinical/kids', 'أطفالي', 'My children', 'student'], ...own, ['clinical/records', 'السجلات', 'Records', 'sessions']] : own)];
  return all.filter((p) => p[0] === 'clinical' || !CLIN.views || CLIN.views.includes(p[3]));
}
/* A page that is not in this person's list opens the first page instead. */
const clinPage = (arg) => (!CLIN.views && /^dx-/.test(CLIN_PG[arg]) && CLIN_PG[arg]) || (clinPages().some((p) => p[3] === CLIN_PG[arg]) && CLIN_PG[arg]) || clinDef();
const clinHash = (page) => '#/' + (clinPages().find((p) => p[3] === page) || ['clinical'])[0];
function clinSay(m) { const f = $('#clinf'); if (f) f.contentWindow.postMessage(m, new URL(f.src).origin); }
function clinNav() { const [, page, arg] = location.hash.split('/'); const P = places(); $('#nav').innerHTML = navHtml(P, curPlace(P, page, arg), page, arg); navWire(); }
/* Moving between the pages of the window keeps it open: nothing is loaded again. */
function clinKeep(arg) {
  if (!CLIN.ready || !$('#clinf') || (arg && arg !== 'open' && !CLIN_PG[arg])) return false;
  CLIN.inner = false; $('#side').classList.remove('open'); clinNav(); clinSay({ scadd: 'open', page: clinPage(arg) }); return true;
}
window.addEventListener('message', async (e) => {
  const f = $('#clinf'); if (!f || e.source !== f.contentWindow || e.origin !== new URL(f.src).origin) return;
  const m = e.data || {}; const to = e.origin;
  if (m.scadd === 'go' && m.to === '#/forms/F11') { location.hash = m.to + (/^[0-9a-f-]{36}$/i.test(m.appointment || '') ? '/' + m.appointment : ''); return; }
  if (m.scadd === 'toast') { toast(esc(String(m.text || '').slice(0, 300)), !!m.bad); return; }
  if (m.scadd === 'modal') { document.body.classList.toggle('clinmod', !!m.on); return; }
  if (m.scadd === 'at') { clinAt(m); return; }
  if (m.scadd !== 'ready') return;
  CLIN.ready = false; let ticket = null; let error = null;
  try { ticket = await rpc('clinical_ticket_new'); await loadCases(); } catch (x) { error = navigator.onLine ? 'FAILED' : 'NET'; }
  const names = Object.fromEntries([...(S.cases || []).map((c) => [c.client_no, c.name_ar || '', c.name_en || c.name_ar || '']), ...S.staff.map((s) => [s.code, s.full_name_ar || '', s.full_name_en || s.full_name_ar || ''])].filter((x) => x[0] && x[1]).map(([k, ar, en]) => [k, T(ar, en)]));
  if (f.isConnected) f.contentWindow.postMessage({ scadd: 'ticket', ticket, error, lang: LANG, child: CLIN.child, page: clinPage(location.hash.split('/')[2]), names }, to);
});
/* A record opened inside the window is a step like any other: it gets an address and a Back button. */
function clinAt(m) {
  CLIN.ready = true; CLIN.inner = !!m.inner; CLIN.views = Array.isArray(m.views) ? m.views : null;
  CLIN.n = Object.fromEntries(clinPages().filter((p) => Number(m.n?.[p[3]]) > 0).map((p) => [p[0], Number(m.n[p[3]])]));
  const h = location.hash; const top = navIsTop(places());
  if (m.deep && top) { history.pushState(null, '', h + '/open'); NAV.push(h + '/open'); }
  else if (!m.deep && h !== clinHash(m.page)) { history.replaceState(null, '', clinHash(m.page)); NAV.length = 0; NAV.push(location.hash); }
  document.body.classList.toggle('clinlive', !!m.live); clinNav();
}
async function viewClinical(v, id) {
  const url = S.ctx.settings?.clinical_app_url;
  if (ACTAS.on()) return viewClinRead(v, id); // board.js: entry stays closed in a test; the information opens read only
  if (!url) { v.innerHTML = `<div class="card">${L('إدخال البيانات غير متاح الآن.', 'Data entry is not available right now.')}</div>`; return; }
  CLIN.ready = false; CLIN.inner = false;
  CLIN.child = id && id !== 'open' && !CLIN_PG[id] ? (await loadCases(), (S.cases || []).find((c) => c.client_id === id)?.client_no || null) : null;
  v.innerHTML = `<iframe id="clinf" class="clinf" title="${esc(T('إدخال البيانات', 'Data entry'))}" allow="screen-wake-lock; clipboard-write; fullscreen" src="${esc(url)}"></iframe>`;
}


/* ---------------- GM: executive overview & position dashboards ---------------- */
const ROLE_ICON = { GM: '★', FM: '¤', PD: '◆', OP: '⚙', AD: '✉', BA: '◎', QS: '◉', SL: '❝', OT: '✋', IH: '⌂', IS: '⌂', BT: '●', ST: '❞', TT: '✋', TE: '✎', TR: '▲' };
async function viewRoles(v) {
  const d = await rpc('gm_overview');
  v.innerHTML = `<div class="page-head"><div><h1>${L('لوحات المناصب', 'Position dashboards')}</h1>
    <div class="sub">${L('اختر منصبًا لترى لوحته: موظفوه ومؤشراته وسلوكياته ونماذجه، ثم افتح لوحة أي موظف كما يراها.', 'Pick a position to see its dashboard: people, indicators, behaviours and forms; then open anyone\'s dashboard as they see it.')}</div></div></div>
    <div class="overview">${d.positions.map((r) => `<a class="ov" href="#/role/${r.code}"><span class="ic ${r.people ? 'blue' : 'amber'}">${ROLE_ICON[r.code] || '•'}</span><span><b>${L(r.name_ar, r.name_en)}</b><span class="sub">${L(`${r.people} موظف · ${r.kpis} مؤشر · ${r.behaviours} سلوك`, `${r.people} staff · ${r.kpis} KPIs · ${r.behaviours} behaviours`)}</span></span></a>`).join('')}</div>`;
}
async function viewRole(v, code) {
  const d = await rpc('role_dashboard', { p_role: code });
  const r = d.role || { code, name_ar: code, name_en: code }; const ppl = d.people || [];
  const onbT = ppl.reduce((a, p) => a + p.onb_total, 0), onbD = ppl.reduce((a, p) => a + p.onb_done, 0);
  v.innerHTML = `<div class="page-head"><div><h1>${L(r.name_ar, r.name_en)}</h1>
    <div class="sub">${r.scope_ar ? L(r.scope_ar, r.scope_en || '') : L('لوحة المنصب', 'Position dashboard')}</div></div>
    <a class="btn" href="#/roles">${LI('كل المناصب', 'All positions')}</a></div>
  <div class="grid g4">
    ${tile('الموظفون', 'People', ppl.length, L(`${ppl.filter((p) => p.status === 'trial').length} في التجربة · ${ppl.filter((p) => p.has_login).length} لديهم دخول`, `${ppl.filter((p) => p.status === 'trial').length} on probation · ${ppl.filter((p) => p.has_login).length} with login`))}
    ${tile('التهيئة', 'Onboarding', onbT ? Math.round(100 * onbD / onbT) + '%' : '—', L(`${ppl.reduce((a, p) => a + p.onb_overdue, 0)} بند متأخر`, `${ppl.reduce((a, p) => a + p.onb_overdue, 0)} items overdue`))}
    ${tile('تغذية راجعة (90 يومًا)', 'Feedback (90 days)', ppl.reduce((a, p) => a + p.feedback_90d, 0), L(`${ppl.filter((p) => !p.feedback_90d).length} بلا تغذية راجعة`, `${ppl.filter((p) => !p.feedback_90d).length} without feedback`))}
    ${tile('أهداف مفتوحة', 'Open goals', ppl.reduce((a, p) => a + p.goals_open, 0), L(`${ppl.reduce((a, p) => a + p.requests_open, 0)} طلبات مفتوحة`, `${ppl.reduce((a, p) => a + p.requests_open, 0)} open requests`))}
  </div>
  <div class="card" style="margin-top:16px"><h2>${L('الموظفون في هذا المنصب', 'People in this position')}</h2>
    ${ppl.length ? `<div class="tbl"><table><tr><th>${L('الموظف', 'Staff')}</th><th>${L('الحالة', 'Status')}</th><th>${L('المشرف', 'Supervisor')}</th><th>${L('التهيئة', 'Onboarding')}</th><th>${L('آخر تغذية راجعة', 'Last feedback')}</th><th>${L('أهداف', 'Goals')}</th><th>${L('الدخول', 'Login')}</th><th></th></tr>
      ${ppl.map((p) => `<tr><td>${L(p.name_ar, p.name_en)}${p.main_role !== code ? `<div class="sub">${roleName(p.main_role)}</div>` : ''}</td>
        <td>${p.status === 'trial' ? `<span class="badge b-returned">${LI('تجربة', 'Probation')}</span>` : `<span class="badge b-approved">${LI('مثبت', 'Confirmed')}</span>`}</td>
        <td>${esc(p.supervisor_ar || '—')}</td><td>${p.onb_total ? `${p.onb_done}/${p.onb_total}${p.onb_overdue ? ` <span class="badge b-rejected">${p.onb_overdue}</span>` : ''}` : '—'}</td>
        <td>${fmtDate(p.last_feedback)}</td><td>${p.goals_open}</td><td>${p.has_login ? (p.last_sign_in ? fmtDate(p.last_sign_in) : LI('لم يدخل بعد', 'Not yet')) : '—'}</td>
        <td><a class="btn small" href="#/person/${p.id}">${LI('لوحته', 'Their dashboard')}</a></td></tr>`).join('')}</table></div>`
    : `<div class="empty">${L('لا يوجد موظفون في هذا المنصب بعد. أضفهم من إدارة النظام.', 'No one in this position yet. Add staff in System administration.')}</div>`}</div>
  <div class="card" style="margin-top:16px"><h2>${L('مؤشرات المنصب', 'Position indicators')}</h2>
    <div class="note">${L('متوسط كل الموظفين في المنصب لكل فترة. لا مستهدفات قبل خط أساس 30 يومًا واعتمادك.', 'Average of everyone in the position per period. No targets before a 30-day baseline and your approval.')}</div>
    ${(d.kpis || []).length ? `<div class="grid g3">${d.kpis.map(kpiTile).join('')}</div>` : `<div class="empty">${L('لا مؤشرات لهذا المنصب.', 'No indicators for this position.')}</div>`}</div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h2>${L('السلوكيات المتوقعة', 'Expected behaviours')}</h2>
      ${(d.behaviours || []).length ? `<ul style="margin:0;padding-inline-start:18px">${d.behaviours.map((b) => `<li style="margin-bottom:8px">${L(b.text_ar, b.text_en)} ${b.clinical_owned ? `<span class="badge b-clin">${LI('عيادي', 'Clinical')}</span>` : ''}</li>`).join('')}</ul>` : `<div class="empty">—</div>`}</div>
    <div class="card"><h2>${L('نماذج المنصب', 'Forms this position uses')}</h2>
      <div class="tbl"><table><tr><th>${L('النموذج', 'Form')}</th><th>${L('آخر 30 يومًا', 'Last 30 days')}</th></tr>
      ${(d.forms || []).map((f) => `<tr class="click" onclick="location.hash='#/records/${f.code}'"><td><span class="badge">${esc(f.code)}</span> ${L(f.title_ar, f.title_en)}</td><td>${f.used_30d}</td></tr>`).join('')}</table></div></div>
  </div>`;
}

/* ---------------- admin (GM) ---------------- */
async function viewAdmin(v, tab = 'staff', arg2) {
  if (!isGM()) throw new Error('GM_ONLY');
  tab = tab || 'staff';
  const tabs = [['staff', 'الموظفون والحسابات', 'Staff and logins'], ['devices', 'الأجهزة', 'Devices'], ['lists', 'القوائم', 'Lists'], ['access', 'صلاحيات اللوحات', 'Dashboard access'], ['settings', 'الإعدادات', 'Settings'], ['audit', 'سجل التدقيق', 'Audit log']];
  v.innerHTML = `<div class="page-head"><div><h1>${L('إدارة النظام', 'System administration')}</h1></div></div>
   <div class="row" style="margin-bottom:14px">${tabs.map(([k, a, e]) => `<a class="btn ${k === tab ? 'primary' : ''}" href="#/admin/${k}">${LI(a, e)}</a>`).join('')}</div><div id="ab"></div>`;
  const ab = $('#ab');
  if (tab === 'staff') {
    await adminStaff(ab);
  } else if (tab === 'devices') {
    await adminDevices(ab);
  } else if (tab === 'lists') {
    await adminLists(ab, arg2);
  } else if (tab === 'access') {
    const { data } = await sb.from('dashboard_access').select('*').order('sort');
    const roles = Object.keys(S.roles);
    ab.innerHTML = `<div class="note">${L('قرار المدير العام 27/12/2026: كل إدارة ترى ما يخصها فقط. رئيس القسم يرى قسمه، والإدارة لا ترى التظلمات والاستقالات. لوحة المالية للمدير العام والمالية فقط.', 'GM decision 27/12/2026: each department sees its own part only. A department head sees that department, and Admin does not see grievances or resignations. Finance is for the GM and the Financial Manager only.')}</div>
     <div class="tbl"><table><tr><th>${L('اللوحة', 'Dashboard')}</th>${roles.map((r) => `<th>${esc(r)}</th>`).join('')}</tr>
     ${data.map((d) => `<tr><td>${L(d.name_ar, d.name_en)}</td>${roles.map((r) => `<td><input type="checkbox" data-d="${d.code}" data-r="${r}" ${d.roles.includes(r) ? 'checked' : ''} ${r === 'GM' ? 'disabled' : ''}></td>`).join('')}</tr>`).join('')}</table></div>`;
    ab.querySelectorAll('input[data-d]').forEach((c) => c.onchange = async () => {
      const d = data.find((x) => x.code === c.dataset.d); d.roles = c.checked ? [...new Set([...d.roles, c.dataset.r])] : d.roles.filter((r) => r !== c.dataset.r);
      const { error } = await sb.from('dashboard_access').update({ roles: d.roles }).eq('code', d.code); toast(error ? errMsg(error) : L('تم الحفظ', 'Saved'), !!error);
    });
  } else if (tab === 'settings') {
    const { data } = await sb.from('settings').select('*').order('key');
    ab.innerHTML = `<div class="card form">${data.map((s) => `<div class="field"><label class="lbl">${L(s.label_ar || s.key, s.label_en)}</label><div class="row"><input type="text" value="${esc(s.value || '')}" data-k="${s.key}" class="ltr" style="flex:1"><button class="btn small" data-save="${s.key}">${LI('حفظ', 'Save')}</button></div></div>`).join('')}</div>`;
    ab.querySelectorAll('[data-save]').forEach((b) => b.onclick = async () => {
      const val = ab.querySelector(`input[data-k="${b.dataset.save}"]`).value;
      const { error } = await sb.from('settings').update({ value: val }).eq('key', b.dataset.save); toast(error ? errMsg(error) : L('تم الحفظ', 'Saved'), !!error);
    });
  } else if (tab === 'audit') {
    const { data } = await sb.from('audit_log').select('id,at,actor,table_name,row_id,action').order('id', { ascending: false }).limit(200);
    ab.innerHTML = `<div class="tbl"><table><tr><th>#</th><th>${L('الوقت', 'Time')}</th><th>${L('الجدول', 'Table')}</th><th>${L('العملية', 'Action')}</th><th>${L('السجل', 'Row')}</th></tr>${(data || []).map((a) => `<tr><td>${a.id}</td><td>${fmtDT(a.at)}</td><td>${esc(a.table_name)}</td><td>${esc(a.action)}</td><td class="ltr sub">${esc(a.row_id)}</td></tr>`).join('')}</table></div>`;
  }
}
/* v0.29 Admin > Staff and logins: same order as the Staff page (HR number), with search, filters and sorting,
   and the real login state from the server (RPC admin_staff_list, GM only). */
const ADM = { q: '', role: '', dept: '', st: 'current', login: '', sort: 'no' };
async function adminStaff(ab) {
  const list = await rpc('admin_staff_list');
  const LOGIN = { none: ['لا يوجد دخول', 'No login'], never: ['لم يدخل بعد', 'Never signed in'], ok: ['يدخل', 'Active'], off: ['موقوف', 'Disabled'] };
  const lst = (x) => !x.has_login ? 'none' : x.disabled ? 'off' : !x.last_sign_in_at ? 'never' : 'ok';
  const roles = [...new Set(list.map((x) => x.role_code))]; const depts = [...new Set(list.map((x) => x.dept_code).filter(Boolean))];
  ab.innerHTML = `<div class="card tight" style="margin-bottom:12px"><div class="row" style="gap:8px;flex-wrap:wrap">
      <input type="search" id="aq" value="${esc(ADM.q)}" placeholder="${esc(T('بحث بالاسم أو الرمز أو البريد', 'Search name, code or email'))}" style="flex:2;min-width:200px">
      <select id="ast"><option value="current">${L('الحاليون', 'Current')}</option><option value="left">${L('السابقون', 'Left')}</option><option value="">${L('الكل', 'All')}</option></select>
      <select id="arl"><option value="">${L('كل الأدوار', 'All roles')}</option>${roles.map((r) => `<option value="${r}">${roleName(r)}</option>`).join('')}</select>
      <select id="adp"><option value="">${L('كل الأقسام', 'All departments')}</option>${depts.map((d) => `<option value="${d}">${deptName(d)}</option>`).join('')}</select>
      <select id="alg"><option value="">${L('كل حالات الدخول', 'Any login state')}</option>${Object.entries(LOGIN).map(([k, t]) => `<option value="${k}">${L(...t)}</option>`).join('')}</select>
      <select id="aso">${[['no', 'الرقم الوظيفي', 'Staff number'], ['name', 'الاسم', 'Name'], ['role', 'الدور', 'Role'], ['dept', 'القسم', 'Department'], ['seen', 'آخر دخول', 'Last sign-in']].map(([k, a, e]) => `<option value="${k}">${L('ترتيب: ', 'Sort: ')}${L(a, e)}</option>`).join('')}</select>
      <span class="spacer"></span><button class="btn primary" id="ns">${LI('موظف جديد', 'New staff member')}</button></div></div><div id="atb"></div>`;
  [['#ast', 'st'], ['#arl', 'role'], ['#adp', 'dept'], ['#alg', 'login'], ['#aso', 'sort']].forEach(([id, k]) => { $(id).value = ADM[k]; });
  const nameOf = (x) => T(x.full_name_ar, x.full_name_en || x.full_name_ar);
  const draw = () => {
    const q = ADM.q.trim().toLowerCase();
    let rows = list.filter((x) => (!ADM.st || (ADM.st === 'left' ? x.status === 'left' : x.status !== 'left')) && (!ADM.role || x.role_code === ADM.role) && (!ADM.dept || x.dept_code === ADM.dept)
      && (!ADM.login || lst(x) === ADM.login) && (!q || `${x.full_name_ar} ${x.full_name_en || ''} ${x.code || ''} ${x.staff_no || ''} ${x.email || ''}`.toLowerCase().includes(q)));
    const cmp = { no: (a, b) => String(a.staff_no || 'z').localeCompare(String(b.staff_no || 'z')), name: (a, b) => nameOf(a).localeCompare(nameOf(b), LANG === 'en' ? 'en' : 'ar'),
      role: (a, b) => roleName(a.role_code).localeCompare(roleName(b.role_code)) || nameOf(a).localeCompare(nameOf(b)), dept: (a, b) => deptName(a.dept_code).localeCompare(deptName(b.dept_code)) || nameOf(a).localeCompare(nameOf(b)),
      seen: (a, b) => String(b.last_sign_in_at || '').localeCompare(String(a.last_sign_in_at || '')) }[ADM.sort];
    rows = [...rows].sort(cmp);
    $('#atb').innerHTML = `<div class="sub" style="margin-bottom:6px">${L(`${rows.length} من ${list.length}`, `${rows.length} of ${list.length}`)}</div><div class="tbl"><table><tr><th>${L('الرقم', 'No.')}</th><th>${L('الاسم', 'Name')}</th><th>${L('الدور', 'Role')}</th><th>${L('القسم', 'Dept')}</th><th>${L('المشرف', 'Supervisor')}</th><th>${L('البريد', 'Email')}</th><th>${L('الدخول', 'Login')}</th><th></th></tr>
     ${rows.map((x) => { const k = lst(x); return `<tr><td class="ltr">${esc(x.staff_no || '')}<div class="sub">${esc(x.code || '')}</div></td><td>${esc(nameOf(x))}${x.status === 'left' ? ` <span class="badge">${LI('غادر', 'Left')}</span>` : x.status === 'trial' ? ` <span class="badge b-returned">${LI('تجربة', 'Probation')}</span>` : ''}</td>
       <td>${roleName(x.role_code)}${(x.extra_roles || []).length ? `<div class="sub">+ ${esc(x.extra_roles.join(', '))}</div>` : ''}</td><td>${deptName(x.dept_code)}</td><td>${esc(x.supervisor_id ? (() => { const sp = S.staff.find((y) => y.id === x.supervisor_id); return sp ? T(sp.full_name_ar, sp.full_name_en || sp.full_name_ar) : ''; })() : '')}</td>
       <td class="ltr">${esc(x.email || '')}</td><td><span class="badge ${k === 'ok' ? 'b-approved' : k === 'off' ? 'b-rejected' : k === 'none' ? '' : 'b-returned'}">${LI(...LOGIN[k])}</span>${x.last_sign_in_at ? `<div class="sub">${fmtDT(x.last_sign_in_at)}</div>` : ''}</td>
       <td style="white-space:nowrap"><button class="btn small" data-edit="${x.id}">${LI('تعديل', 'Edit')}</button>
       ${k === 'none' ? `<button class="btn small ok" data-acc="create_login" data-id="${x.id}">${LI('إنشاء دخول', 'Create login')}</button>` : k === 'off' ? `<button class="btn small ok" data-acc="enable_login" data-id="${x.id}">${LI('إعادة تفعيل الدخول', 'Enable login')}</button>` : ''}</td></tr>`; }).join('')}</table></div>`;
    const priv = (id) => { const x = list.find((y) => y.id === id); return { email: x.email, phone: x.phone, hire_date: x.hire_date, probation_end: x.probation_end, has_login: x.has_login }; };
    $('#atb').querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => staffModal(S.staff.find((x) => x.id === b.dataset.edit), priv(b.dataset.edit)));
    $('#atb').querySelectorAll('[data-acc]').forEach((b) => b.onclick = () => accountAction(b.dataset.acc, b.dataset.id, priv(b.dataset.id)));
  };
  $('#aq').oninput = (e) => { ADM.q = e.target.value; draw(); };
  [['#ast', 'st'], ['#arl', 'role'], ['#adp', 'dept'], ['#alg', 'login'], ['#aso', 'sort']].forEach(([id, k]) => { $(id).onchange = (e) => { ADM[k] = e.target.value; draw(); }; });
  $('#ns').onclick = () => staffModal(null, {});
  draw();
}
async function accountAction(action, id, priv, confirmed) {
  const s = S.staff.find((x) => x.id === id);
  let email = priv.email;
  if (!confirmed) {
    const titles = { create_login: ['إنشاء حساب دخول', 'Create login'], disable_login: ['إيقاف الدخول', 'Disable login'], enable_login: ['إعادة تفعيل الدخول', 'Enable login'] }[action] || [action, action];
    modal(`<h2>${L(titles[0], titles[1])}</h2><p>${L(s.full_name_ar, s.full_name_en || '')}</p>
      ${action === 'create_login' ? `<div class="field"><label class="lbl">${L('البريد الإلكتروني للدخول', 'Login email')}</label><input type="email" id="acEmail" class="ltr" value="${esc(email || '')}"></div>` : ''}
      <div class="row"><button class="btn primary" id="acGo">${LI('تأكيد', 'Confirm')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#acGo').onclick = () => {
      const em = $('#acEmail') ? $('#acEmail').value.trim() : email;
      if (action === 'create_login' && !em.toLowerCase().endsWith('@' + WORK_DOMAIN)) return toast(L('اكتب بريد العمل المنتهي بـ @scadd.jo؛ الدخول بحساب Google للعمل فقط.', 'Enter the work email ending in @scadd.jo; sign-in is by Google work account only.'), true);
      closeModal(); accountAction(action, id, { ...priv, email: em }, true);
    };
    return;
  }
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${CFG.url}/functions/v1/admin-users`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: CFG.key }, body: JSON.stringify({ action, staff_id: id, email }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) return toast(errMsg(j.error || r.statusText), true);
  toast(action === 'create_login' ? L('تم. يستطيع الدخول الآن بحساب Google للعمل.', 'Done. They can now sign in with their Google work account.') : L('تم', 'Done'));
  route();
}
function staffModal(s, priv) {
  s = s || {}; const rs = Object.values(S.roles);
  modal(`<h2>${s.id ? L('تعديل موظف', 'Edit staff member') : L('موظف جديد', 'New staff member')}</h2><form id="sf" class="form">
    <div class="grid g2">
      <div class="field"><label class="lbl">${L('الاسم بالعربية', 'Name (Arabic)')} *</label><input type="text" name="full_name_ar" required value="${esc(s.full_name_ar || '')}"></div>
      <div class="field"><label class="lbl">${L('الاسم بالإنجليزية', 'Name (English)')}</label><input type="text" name="full_name_en" class="ltr" value="${esc(s.full_name_en || '')}"></div>
      <div class="field"><label class="lbl">${L('الدور الرئيسي', 'Main role')} *</label><select name="role_code" required>${rs.map((r) => `<option value="${r.code}" ${s.role_code === r.code ? 'selected' : ''}>${esc(r.code)} · ${esc(r.name_ar)}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl">${L('أدوار إضافية', 'Extra roles')}</label><div class="choice" data-multi="extra_roles">${rs.map((r) => `<label class="${(s.extra_roles || []).includes(r.code) ? 'on' : ''}"><input type="checkbox" value="${r.code}" ${(s.extra_roles || []).includes(r.code) ? 'checked' : ''}>${esc(r.code)}</label>`).join('')}</div></div>
      <div class="field"><label class="lbl">${L('القسم', 'Department')}</label><select name="dept_code"><option value="">—</option>${Object.values(S.depts).map((d) => `<option value="${d.code}" ${s.dept_code === d.code ? 'selected' : ''}>${esc(d.name_ar)}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl">${L('المشرف المباشر', 'Direct supervisor')}</label><select name="supervisor_id"><option value="">—</option>${S.staff.filter((x) => x.id !== s.id).map((x) => `<option value="${x.id}" ${s.supervisor_id === x.id ? 'selected' : ''}>${esc(x.full_name_ar)}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl">${L('المسمى بالعربية', 'Job title (Arabic)')}</label><input type="text" name="job_title_ar" value="${esc(s.job_title_ar || '')}"></div>
      <div class="field"><label class="lbl">${L('المسمى بالإنجليزية', 'Job title (English)')}</label><input type="text" name="job_title_en" class="ltr" value="${esc(s.job_title_en || '')}"></div>
      <div class="field"><label class="lbl">${L('البريد', 'Email')}</label><input type="email" name="email" class="ltr" value="${esc(priv.email || '')}"></div>
      <div class="field"><label class="lbl">${L('الهاتف', 'Phone')}</label><input type="text" name="phone" class="ltr" value="${esc(priv.phone || '')}"></div>
      <div class="field"><label class="lbl">${L('تاريخ التعيين', 'Hire date')}</label><input type="date" name="hire_date" value="${esc(priv.hire_date || '')}"></div>
      <div class="field"><label class="lbl">${L('نهاية فترة التجربة', 'Probation end')}</label><input type="date" name="probation_end" value="${esc(priv.probation_end || '')}"></div>
      <div class="field"><label class="lbl">${L('الحالة', 'Status')}</label><select name="status">${[['trial', 'تجربة · Probation'], ['active', 'مثبت · Confirmed'], ['suspended', 'موقوف · Suspended'], ['left', 'غادر · Left']].map(([k, t]) => `<option value="${k}" ${(s.status || 'trial') === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label class="lbl">${L('الرمز الوظيفي', 'Staff code')}</label><input type="text" name="code" class="ltr" value="${esc(s.code || '')}"></div>
      <div class="field"><label class="lbl">${L('رمز الموظف في النظام العيادي', 'Clinical system staff code')}</label><input type="text" name="clinical_app_code" class="ltr" value="${esc(s.clinical_app_code || '')}"></div>
    </div>
    <div class="note">${L('الموظف الجديد بحالة "تجربة" تنشأ له خطة تهيئة تلقائيًا من تاريخ التعيين.', 'A new staff member in probation gets an onboarding plan automatically from the hire date.')}</div>
    <div class="row"><button class="btn primary">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div></form>`);
  const f = $('#sf'); wireChoices(f);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const p = Object.fromEntries(new FormData(f).entries()); p.id = s.id || null;
    p.extra_roles = [...f.querySelectorAll('[data-multi="extra_roles"] input:checked')].map((x) => x.value);
    try { await rpc('admin_save_staff', { p }); closeModal(); toast(L('تم الحفظ', 'Saved')); location.reload(); } catch (err) { toast(errMsg(err), true); }
  };
}

boot();
