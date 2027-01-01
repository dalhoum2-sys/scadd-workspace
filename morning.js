/* SCADD Workspace v0.60, v0.61 — the morning message.
   At 08:00 Amman, Saturday to Thursday, each person who switched it on gets one notification; it opens this page:
   today's weather, their day hour by hour, one line worth thinking about, and what needs them.
   The database picks the line (function _morning_pick) and sends (cron + edge function morning-push). The notification
   itself never names a child; names appear only here, after sign-in. The GM sets it all up at #/morning/setup. */
'use strict';

const mornOn = () => S.ctx?.settings?.morning_on === 'yes';
const mornHere = () => mornOn() || isGM(); // before the GM switches it on, only he sees it
const WX = { storm: ['⛈️', 'عواصف رعدية', 'Thunderstorms'], snow: ['🌨️', 'ثلوج', 'Snow'], rain: ['🌧️', 'مطر', 'Rain'], fog: ['🌫️', 'ضباب', 'Fog'], cloud: ['☁️', 'غائم', 'Cloudy'], clear: ['☀️', 'صحو', 'Clear'] };
function wxAdvice(w) {
  if (w.k === 'snow') return ['قد تتأثر الطرق. راجع أي تعديل على المواعيد قبل الخروج.', 'Roads may be affected. Check for changes to appointments before leaving.'];
  if (w.k === 'storm' || w.k === 'rain') return ['الطريق قد يأخذ وقتًا أطول، وقد يتأخر بعض الأهالي.', 'The road may take longer, and some families may be late.'];
  if (w.k === 'fog') return ['الرؤية ضعيفة على الطريق صباحًا.', 'Low visibility on the road this morning.'];
  if (w.hi >= 35) return ['يوم حار: ماء إضافي للأطفال ولك.', 'A hot day: extra water for the children and for you.'];
  if (w.wind >= 45) return ['رياح قوية: الأنشطة في الداخل أفضل.', 'Strong wind: activities are better indoors.'];
  if (w.lo <= 4) return ['صباح بارد جدًا.', 'A very cold morning.'];
  return null;
}
function wxHtml(w) {
  if (!w || !WX[w.k]) return '';
  const [ic, ar, en] = WX[w.k]; const ad = wxAdvice(w);
  return `<div class="card mo-wx"><span class="mo-ic" aria-hidden="true">${ic}</span><div style="flex:1;min-width:0"><b>${L('عمّان اليوم', 'Amman today')}: ${L(ar, en)}${w.wet_from ? ` ${L('من الساعة', 'from')} <span class="ltr">${esc(w.wet_from)}</span>` : ''}</b>
      ${ad ? `<div>${L(...ad)}</div>` : ''}<div class="mo-src">${L('بين 8 صباحًا و6 مساءً', '8 am to 6 pm')} · <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>)</div></div>
    <b class="mo-t ltr">${Number(w.lo)}–${Number(w.hi)}°</b></div>`;
}
/* First and last hour, and the breaks of half an hour or more between appointments. */
function dayShape(list) {
  if (!list.length) return '';
  const hm = (x) => new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Amman' });
  const s = [...list].sort((a, b) => a.start_at.localeCompare(b.start_at)); let end = new Date(s[0].end_at); const gaps = [];
  s.slice(1).forEach((a) => { const b = new Date(a.start_at); if (b - end >= 18e5) gaps.push(`<span class="ltr">${hm(end)}–${hm(b)}</span>`); if (new Date(a.end_at) > end) end = new Date(a.end_at); });
  return `<p class="muted" style="margin:0 4px 14px">${L('من', 'From')} <span class="ltr">${hm(s[0].start_at)}</span> ${L('إلى', 'to')} <span class="ltr">${hm(end)}</span>${gaps.length ? ` · ${L('بلا مواعيد', 'free')}: ${gaps.join('، ')}` : ''}</p>`;
}

async function viewMorning(v, arg) {
  if (arg === 'setup') return viewMorningSetup(v);
  if (!mornHere()) { location.hash = '#/home'; return; }
  const me = S.ctx.staff; const sid = arg && isGM() && arg !== me.id ? arg : null; const who = sid || me.id;
  const [d, day, cases, mine] = await Promise.all([rpc('my_morning', sid ? { sid } : {}), homeDay(who), rpc('my_cases', sid ? { sid } : {}).catch(() => []), alertsLoad(sid)]);
  const p = sid ? S.staff.find((x) => x.id === sid) || {} : { full_name_ar: me.name_ar, full_name_en: me.name_en };
  const go = (h) => (sid ? 'href="javascript:void 0" aria-disabled="true"' : `href="${h}"`);
  const h = new Date().getHours(); const f = d.focus;
  v.innerHTML = `${sid ? `<div class="preview-bar"><span>${L(`معاينة صفحة الصباح: ${p.full_name_ar || ''}`, `Morning page preview: ${p.full_name_en || p.full_name_ar || ''}`)}</span><span class="spacer"></span><a class="btn small" href="#/morning/setup">${LI('رجوع للإعداد', 'Back to setup')}</a></div>` : ''}
    <div class="page-head"><div><p class="hello">${esc(h < 12 || sid ? T('صباح الخير', 'Good morning') : T('يومك', 'Your day'))}${LANG === 'en' ? ',' : '،'} ${esc(T((p.full_name_ar || '').split(' ')[0], (p.full_name_en || p.full_name_ar || '').split(' ')[0]))}</p>
      <p class="muted" style="margin:2px 0 0">${esc(new Date().toLocaleDateString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Amman' }))}</p></div>
      ${isGM() && !sid ? `<a class="btn" href="#/morning/setup">${LI('إعداد رسالة الصباح', 'Set up the morning message')}</a>` : ''}</div>
    ${wxHtml(d.weather)}
    ${f ? `<div class="card mo-focus"><p>${L(f.ar, f.en)}</p><div class="muted">${L(f.why_ar, f.why_en)}</div></div>` : ''}
    ${day.length ? homeDayHtml(day, go, cases, !sid) + dayShape(day) : `<div class="card" style="margin-bottom:14px">${L('لا مواعيد محجوزة لك اليوم.', 'You have no appointments booked today.')}</div>`}
    ${alertCard(mine, go)}
    ${sid ? '' : '<div id="moDev" style="margin-top:14px"></div>'}`;
  if (sid) v.querySelectorAll('[aria-disabled]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
  else { day.filter((a) => a.n === 1).forEach((a) => apMarkWire(a, () => route(), v)); morningCard($('#moDev'), true); }
}

/* ---------------- this device ---------------- */
const mornPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const mornIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const mornApp = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const mornDevice = () => (mornIOS() ? 'iPhone/iPad' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'Browser');
async function mornSub() { if (!mornPush()) return null; const r = await navigator.serviceWorker.getRegistration(); return r ? r.pushManager.getSubscription() : null; }
async function mornEnable() {
  const id = S.ctx.settings?.morning_push_id; if (!id) throw new Error('MORNING_NOT_READY');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('MORNING_BLOCKED');
  await navigator.serviceWorker.register('morning-sw.js'); const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe(); // also clears one left by the old scheduler
  const key = Uint8Array.from(atob(id.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const s = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })).toJSON();
  await rpc('morning_device', { p_endpoint: s.endpoint, p_p256dh: s.keys.p256dh, p_auth: s.keys.auth, p_lang: LANG, p_device: mornDevice() });
}
/* Switch off here, and before signing out, so the next person on this device never gets this person's message. */
async function mornDisable() {
  const s = await mornSub().catch(() => null); if (!s) return;
  await rpc('morning_device_off', { p_endpoint: s.endpoint }).catch(() => {}); await s.unsubscribe().catch(() => {});
}
/* The card on the home page (only while it is off on this device) and at the foot of the morning page. */
async function morningCard(el, full = false) {
  if (!el || !mornHere() || AS_TAB || S.leftover) return;
  if (!full && (await rpc('my_morning', { p_open: false }).catch(() => null))?.device) return;
  const until = Number(localStorage.getItem('scadd_morning_later') || 0); if (!full && until > Date.now()) return;
  const sub = await mornSub().catch(() => null); if (!el.isConnected) return;
  const on = sub && Notification.permission === 'granted';
  const install = mornIOS() && !mornApp();
  const body = on ? `<p style="margin:0 0 10px">${L('رسالة الصباح مفعّلة على هذا الجهاز: تنبيه واحد الساعة 8، من السبت إلى الخميس.', 'The morning message is on for this device: one alert at 8:00, Saturday to Thursday.')}</p><button class="btn" id="moOff">${LI('إيقافها على هذا الجهاز', 'Switch it off on this device')}</button>`
    : install ? `<p style="margin:0">${L('على الآيفون: افتح system.scadd.jo في Safari، ثم زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية». افتح التطبيق من الأيقونة الجديدة وفعّل الرسالة من هناك. قد يعدّه النظام جهازًا جديدًا ينتظر اعتماد إدارة النظام مرة واحدة.', 'On iPhone: open system.scadd.jo in Safari, tap Share, then "Add to Home Screen". Open the app from the new icon and switch the message on there. The system may count it as a new device that waits once for approval.')}</p>`
    : !mornPush() ? `<p style="margin:0">${L('هذا المتصفح لا يدعم التنبيهات. استخدم Chrome أو Safari بإصدار حديث.', 'This browser does not support notifications. Use a recent Chrome or Safari.')}</p>`
    : `<p style="margin:0 0 10px">${L('تنبيه واحد الساعة 8 صباحًا: مواعيدك، وطقس عمّان، وما يحتاجك اليوم. لا يظهر اسم أي طفل في التنبيه. يصل إلى جهاز واحد، هو آخر جهاز تفعّله عليه.', 'One alert at 8 am: your appointments, the Amman weather and what needs you today. No child\'s name appears in the alert. It goes to one device, the last one you switch it on for.')}</p><button class="btn primary" id="moGo">${LI('تفعيل على هذا الجهاز', 'Switch on for this device')}</button>`;
  el.innerHTML = `<div class="card" style="margin-bottom:14px"><div class="row"><h2 style="margin:0 0 6px">${L('رسالة الصباح', 'Morning message')}</h2><span class="spacer"></span>${full ? '' : `<button class="btn small" id="moLater">${LI('لاحقًا', 'Later')}</button>`}</div>${body}</div>`;
  const again = () => (full ? morningCard(el, true) : (el.innerHTML = ''));
  const g = $('#moGo', el); if (g) g.onclick = async () => { g.disabled = true; try { await mornEnable(); toast(L('فُعّلت رسالة الصباح على هذا الجهاز', 'The morning message is on for this device')); again(); } catch (e) { g.disabled = false; toast(errMsg(e), true); } };
  const o = $('#moOff', el); if (o) o.onclick = async () => { o.disabled = true; await mornDisable(); toast(L('أُوقفت على هذا الجهاز', 'Switched off on this device')); again(); };
  const l = $('#moLater', el); if (l) l.onclick = () => { localStorage.setItem('scadd_morning_later', Date.now() + 7 * 864e5); el.innerHTML = ''; };
}

/* ---------------- GM: switch, people, lines ---------------- */
const MO_GRP = { care: ['المعالجون والفنيون والمعلمون', 'Therapists, technicians and teachers'], lead: ['المشرفون ورؤساء الأقسام ومديرة البرامج', 'Supervisors, department heads and the Program Director'], office: ['الإدارة والعمليات والمالية', 'Administration, operations and finance'] };
const MO_COND = { any: ['أي يوم', 'any day'], child: ['يوم فيه جلسة لطفل', 'a day with a child\'s session'], heavy: ['7 مواعيد فأكثر', '7 appointments or more'], week_start: ['السبت', 'Saturday'], week_end: ['الخميس', 'Thursday'] };
async function viewMorningSetup(v) {
  if (!isGM()) throw new Error('GM_ONLY');
  const d = await rpc('morning_admin'); const on = d.people.filter((p) => p.on).length; const lg = d.people.filter((p) => p.login).length;
  v.innerHTML = `<div class="page-head"><div><h1>${L('إعداد رسالة الصباح', 'Morning message setup')}</h1><p class="muted" style="margin:2px 0 0">${L('تنبيه واحد لكل موظف الساعة 8 صباحًا، من السبت إلى الخميس، ولا يصل لمن هو في إجازة معتمدة.', 'One alert per person at 8 am, Saturday to Thursday, and none to anyone on approved leave.')}</p></div></div>
    <div class="card" style="margin-bottom:14px"><label class="row" style="gap:10px"><input type="checkbox" id="moOn" ${d.on ? 'checked' : ''}><b>${L('الرسالة مفعّلة للموظفين', 'The message is on for staff')}</b></label>
      <div class="row" style="margin-top:12px"><button class="btn" id="moTest">${LI('أرسل لي تجربة الآن', 'Send me a test now')}</button><a class="btn" href="#/morning">${LI('افتح صفحتي', 'Open my page')}</a></div>
      <div class="field" style="margin:14px 0 0"><label class="lbl" for="moHol">${L('أيام عطلة بلا رسالة (مثال: 2027-01-01، 2027-05-01)', 'Holidays without a message (e.g. 2027-01-01, 2027-05-01)')}</label><input type="text" class="ltr" id="moHol" value="${esc(d.off || '')}"></div></div>
    <h3 class="section">${L(`الموظفون: فعّلها ${on} من ${lg} لهم دخول`, `People: ${on} of ${lg} with a login have it on`)}</h3>
    <div class="card"><div class="tbl"><table><tr><th>${L('الموظف', 'Person')}</th><th>${L('الجهاز', 'Device')}</th><th>${L('اليوم', 'Today')}</th><th></th></tr>
      ${d.people.map((p) => `<tr><td><b>${esc(T(p.ar, p.en))}</b><div class="sub">${roleName(p.role)}</div></td><td>${p.on ? esc(p.device || '') : `<span class="muted">${p.login ? L('لم يفعّلها', 'Not switched on') : L('بلا دخول للنظام', 'No login')}</span>`}</td>
        <td>${p.sent ? `${L('أُرسلت', 'Sent')} <span class="ltr">${esc(p.sent.slice(11, 16))}</span>` : p.err ? `<span class="bad">${L('تعذّر الإرسال', 'Not delivered')}</span>` : '<span class="muted">—</span>'}${p.opened ? ` · ${L('فُتحت', 'opened')}` : ''}</td><td><a class="btn small" href="#/morning/${p.id}">${LI('معاينة', 'Preview')}</a></td></tr>`).join('')}</table></div></div>
    <h3 class="section">${L('العبارات', 'The lines')}</h3>
    ${Object.entries(MO_GRP).map(([k, t]) => `<div class="card" style="margin-bottom:12px"><h2 style="margin-top:0">${L(...t)}</h2><div class="tbl"><table><tr><th>${L('العبارة', 'Line')}</th><th>${L('متى', 'When')}</th><th>${L('مفعّلة', 'On')}</th><th></th></tr>
      ${d.lines.filter((l) => l.grp === k).map((l) => `<tr><td>${L(l.ar, l.en)}<div class="sub">${L(l.why_ar, l.why_en)} · <span class="ltr">${esc(l.basis)}</span></div></td><td class="muted">${L(...MO_COND[l.cond])}</td>
        <td><input type="checkbox" data-mol="${esc(l.code)}" ${l.active ? 'checked' : ''} aria-label="${esc(T('مفعّلة', 'On'))}"></td><td><button class="btn small" data-moe="${esc(l.code)}">${LI('تعديل', 'Edit')}</button></td></tr>`).join('')}</table></div></div>`).join('')}`;
  const said = (error) => { toast(error ? errMsg(error) : L('تم الحفظ', 'Saved'), !!error); return !error; };
  const set = async (key, value) => said((await sb.from('settings').update({ value }).eq('key', key)).error);
  $('#moOn').onchange = async (e) => { const c = e.target; if (await set('morning_on', c.checked ? 'yes' : 'no')) S.ctx.settings.morning_on = c.checked ? 'yes' : 'no'; else c.checked = !c.checked; };
  $('#moHol').onchange = async (e) => { const l = e.target.value.split(/[,،\s]+/).filter(Boolean); if (l.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x))) return toast(L('اكتب التاريخ هكذا: 2027-01-01', 'Write dates like 2027-01-01'), true); await set('morning_off', l.join(', ')); };
  $('#moTest').onclick = async () => { try { await rpc('morning_test'); toast(L('أُرسلت. تصل خلال دقيقة إلى الجهاز الذي فعّلتها عليه.', 'Sent. It arrives within a minute on the device you switched it on for.')); } catch (e) { toast(errMsg(e), true); } };
  v.querySelectorAll('[data-mol]').forEach((c) => c.onchange = async () => { if (!said((await sb.from('morning_line').update({ active: c.checked }).eq('code', c.dataset.mol)).error)) c.checked = !c.checked; });
  v.querySelectorAll('[data-moe]').forEach((b) => b.onclick = () => {
    const l = d.lines.find((x) => x.code === b.dataset.moe); const F = [['ar', 'العبارة بالعربية', 'Line in Arabic'], ['en', 'العبارة بالإنجليزية', 'Line in English'], ['why_ar', 'السبب بالعربية', 'Reason in Arabic'], ['why_en', 'السبب بالإنجليزية', 'Reason in English']];
    modal(`<h2>${L('تعديل العبارة', 'Edit the line')}</h2>${F.map(([k, a, e]) => `<div class="field"><label class="lbl">${L(a, e)}</label><textarea id="mo_${k}" rows="2" dir="${k.endsWith('en') ? 'ltr' : 'rtl'}">${esc(l[k])}</textarea></div>`).join('')}
      <p class="muted">${L('تُستبدل {child} باسم الطفل و{time} بساعة الجلسة و{n} بعدد المواعيد.', '{child} becomes the child\'s name, {time} the session time and {n} the number of appointments.')}</p>
      <div class="row"><button class="btn primary" id="moSave">${LI('حفظ', 'Save')}</button><button type="button" class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#moSave').onclick = async () => {
      const p = Object.fromEntries(F.map(([k]) => [k, $('#mo_' + k).value.trim()]));
      if (Object.values(p).some((x) => !x)) return toast(L('املأ الحقول الأربعة', 'Fill in all four fields'), true);
      if (l.cond !== 'child' && /\{(child|time)\}/.test(p.ar + p.en)) return toast(L('هذه العبارة لا ترتبط بطفل، فلا تستخدم {child} أو {time} فيها', 'This line is not tied to a child, so it cannot use {child} or {time}'), true);
      if (said((await sb.from('morning_line').update(p).eq('code', l.code)).error)) { closeModal(); viewMorningSetup(v); }
    };
  });
}
