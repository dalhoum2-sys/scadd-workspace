/* SCADD Workspace — registered devices (GM decision 27/12/2026): one phone and one laptop or tablet for each employee.
   The browser makes a private key that cannot be read or copied out, and signs its own sign-in with it. The server ties
   the sign-in to that browser; the GM approves each new device at #/admin/devices. Until he turns blocking on, devices
   are only recorded. The rule itself is enforced by the database on every request, not by this file. */
'use strict';

const DEV_SLOT = { phone: ['هاتف', 'Phone'], computer: ['لابتوب أو آيباد', 'Laptop or tablet'] };
const DEV_ST = { approved: ['مسجّل', 'Registered', 'approved'], pending: ['بانتظار موافقة المدير العام', 'Waiting for the GM', 'in_review'], removed: ['مُزال', 'Removed', 'rejected'] };

function devDb() {
  return new Promise((ok, no) => { const r = indexedDB.open('scadd-device', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
}
const devReq = (db, mode, f) => new Promise((ok, no) => { const r = f(db.transaction('k', mode).objectStore('k')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function devKey() {
  const db = await devDb(); let k = await devReq(db, 'readonly', (s) => s.get('key'));
  if (!k) {
    const made = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    /* two tabs opened together: the first key saved wins */
    await devReq(db, 'readwrite', (s) => s.add(made, 'key')).catch(() => {});
    k = await devReq(db, 'readonly', (s) => s.get('key'));
  }
  return k;
}
const devB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const devSid = (session) => { try { return JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).session_id; } catch (_) { return ''; } };

/* Tell the server which browser this sign-in is on. Returns { status, enforce, label, code, mine }, or null if it could not be done. */
async function deviceCheck(session) {
  try {
    const k = await devKey(); const id = devSid(session);
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(`scadd-device:${id}`));
    const pub = await crypto.subtle.exportKey('spki', k.publicKey);
    const r = await fetch(`${CFG.url}/functions/v1/device`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, apikey: CFG.key },
      body: JSON.stringify({ pub: devB64(pub), sig: devB64(sig), touch: navigator.maxTouchPoints > 1, app: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined });
    if (!r.ok) return null;
    const d = await r.json(); localStorage.setItem('scadd_dev_sid', id); return d;
  } catch (_) { return null; }
}
/* The first page after a sign-in waits for the check; later pages do it in the background. The GM's test tabs are skipped. */
async function deviceBoot(session) {
  if (AS_TAB || S.leftover) return;
  const p = deviceCheck(session);
  if (localStorage.getItem('scadd_dev_sid') !== devSid(session)) await p;
}
async function renderDeviceBlocked(session, d) {
  d = d || await deviceCheck(session);
  if (d && (!d.enforce || d.status === 'approved')) { if (!sessionStorage.getItem('scadd_dev_retry')) { sessionStorage.setItem('scadd_dev_retry', '1'); return location.reload(); } }
  sessionStorage.removeItem('scadd_dev_retry');
  const mine = d?.mine || [];
  $('#app').innerHTML = `<div class="login"><div class="card">${LOGO}<h2>${L('هذا الجهاز غير مسجّل لحسابك', 'This device is not registered to your account')}</h2>
    <p class="ltr"><b>${esc(S.user?.email || '')}</b></p>
    ${!d ? `<p>${L('تعذّر التحقق من الجهاز. افتح الصفحة في نافذة عادية (ليست خاصة) ثم أعد المحاولة.', 'The device could not be checked. Open the page in a normal window (not a private one) and try again.')}</p>`
      : d.status === 'removed' ? `<p>${L('أزال المدير العام هذا الجهاز من حسابك.', 'The General Manager removed this device from your account.')}</p>`
      : `<p>${L('وصل الطلب إلى المدير العام. أعطه هذا الرمز ليوافق على جهازك:', 'The request has reached the General Manager. Give him this code so he can approve your device:')}</p><p class="ltr" style="font-size:34px;letter-spacing:6px;margin:6px 0"><b>${esc(d.code || '')}</b></p>`}
    ${mine.length ? `<p class="muted">${L('أجهزتك المسجّلة', 'Your registered devices')}: ${mine.map((x) => `<bdi>${esc(x.label)}</bdi>`).join('، ')}</p>` : ''}
    <div class="row" style="justify-content:center"><button class="btn primary" id="dvAgain">${LI('تحقق مرة أخرى', 'Check again')}</button><button class="btn" id="dvOut">${LI('خروج', 'Sign out')}</button></div></div></div>`;
  $('#dvAgain').onclick = () => location.reload();
  $('#dvOut').onclick = () => sb.auth.signOut({ scope: 'local' });
}

/* My file: the employee's own devices. */
async function myDevicesCard(el) {
  const l = await rpc('my_devices').catch(() => null); if (!l || !l.length || !el) return;
  el.innerHTML = `<div class="card" style="margin-top:14px"><h2 style="margin-top:0">${L('أجهزتي', 'My devices')}</h2>
    <p class="muted" style="margin:0 0 8px">${L('لكل موظف جهازان: هاتف، ولابتوب أو آيباد. يوافق المدير العام على كل جهاز جديد.', 'Each employee has two devices: a phone, and a laptop or tablet. The General Manager approves every new device.')}</p>
    <div class="needs">${l.map((x) => `<a href="javascript:void 0"><span class="dot ${x.status === 'pending' ? 'soon' : ''}"></span><span><bdi>${esc(x.label)}</bdi> <span class="muted">· ${L(...DEV_SLOT[x.slot])}${x.app ? ` · ${L('التطبيق المثبّت', 'installed app')}` : ''}</span></span><span class="go" style="font-size:13px">${L(...DEV_ST[x.status])}${x.status === 'pending' ? ` · ${L('الرمز', 'code')} <b class="ltr">${esc(x.code)}</b>` : ''}</span></a>`).join('')}</div></div>`;
}

/* Admin > Devices (GM only) */
const DVF = { q: '' };
async function adminDevices(ab) {
  const d = await rpc('admin_devices'); const nm = (x) => T(x.ar, x.en || x.ar);
  const staff = d.people.filter((p) => p.role !== 'GM');
  const live = (p) => p.devices.filter((x) => x.status !== 'removed');
  const wait = staff.flatMap((p) => p.devices.filter((x) => x.status === 'pending').map((x) => ({ ...x, p })));
  const none = staff.filter((p) => !p.devices.some((x) => x.status === 'approved'));
  const info = (x) => `<b><bdi>${esc(x.label)}</bdi></b> <span class="muted">· ${L(...DEV_SLOT[x.slot])}${x.app ? ` · ${L('التطبيق المثبّت', 'installed app')}` : ''}</span>
      <div class="sub">${L('الرمز', 'Code')} <b class="ltr">${esc(x.code)}</b> · ${L('آخر استخدام', 'last used')} ${fmtDT(x.last_seen)}${x.ip ? ` · <span class="ltr">IP ${esc(x.ip)}</span>` : ''}</div>
      ${x.shared ? `<div style="font-size:13px;color:var(--bad)">${L('الجهاز نفسه يُستخدم أيضًا بحساب', 'The same device is also used with the account of')}: ${x.shared.map((o) => `<bdi>${esc(nm(o))}</bdi>`).join('، ')}</div>` : ''}`;
  ab.innerHTML = `<div class="card"><h2 style="margin-top:0">${d.enforce ? L('المنع يعمل', 'Blocking is on') : L('تسجيل فقط، لا يُمنع أحد الآن', 'Recording only, nobody is blocked now')}</h2>
      <p style="margin:0 0 10px">${d.enforce ? L('لا يفتح النظام إلا على جهاز وافقت عليه، حتى لو كان البريد وكلمة المرور صحيحين.', 'The system opens only on a device you approved, even with the correct email and password.')
        : L('تُسجَّل الأجهزة وتنتظر موافقتك. عند تشغيل المنع لا يفتح النظام إلا على جهاز وافقت عليه.', 'Devices are recorded and wait for your approval. Once blocking is on, the system opens only on a device you approved.')}
        ${none.length ? `<br><span class="muted">${L(`موظفون بلا جهاز موافق عليه: ${none.length} من ${staff.length}`, `Staff with no approved device: ${none.length} of ${staff.length}`)}</span>` : ''}</p>
      <button class="btn ${d.enforce ? '' : 'primary'}" id="dvSw">${d.enforce ? LI('أوقف المنع', 'Turn blocking off') : LI('شغّل المنع', 'Turn blocking on')}</button></div>
    ${wait.length ? `<h3 class="section">${L('تنتظر موافقتك', 'Waiting for you')}: ${wait.length}</h3><p class="muted" style="margin:0 4px 10px">${L('قارن الرمز بالرمز الظاهر على جهاز الموظف قبل الموافقة. يظهر له في «ملفي» أو في شاشة المنع.', 'Before approving, compare the code with the one on the employee\'s device. They see it in "My file" or on the blocked screen.')}</p>
      ${wait.map((x) => { const old = x.p.devices.filter((y) => y.status === 'approved' && y.slot === x.slot);
        return `<div class="card tight" style="margin-bottom:10px"><div class="row" style="gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:230px"><b>${esc(nm(x.p))}</b> <span class="muted">· ${roleName(x.p.role)}</span><div>${info(x)}</div>
          ${old.length ? `<div class="sub">${L('لديه مسجّل من النوع نفسه', 'Already registered, same type')}: ${old.map((y) => `<bdi>${esc(y.label)}</bdi>`).join('، ')}</div>` : ''}</div>
          <div class="row" style="gap:6px;flex-wrap:wrap">${old.length ? `<button class="btn small primary" data-dv="${x.id}" data-a="replace">${LI('بدّل القديم بهذا', 'Replace the old one')}</button><button class="btn small" data-dv="${x.id}" data-a="add">${LI('هو الجهاز نفسه، متصفح آخر', 'Same device, other browser')}</button>`
            : `<button class="btn small primary" data-dv="${x.id}" data-a="add">${LI('موافق', 'Approve')}</button>`}<button class="btn small" data-dv="${x.id}" data-a="remove">${LI('ارفض', 'Refuse')}</button></div></div></div>`; }).join('')}` : ''}
    <h3 class="section">${L('أجهزة الموظفين', 'Staff devices')}</h3>
    <div class="tbl"><table><tr><th>${L('الموظف', 'Employee')}</th><th>${L('الأجهزة', 'Devices')}</th></tr>
      ${d.people.map((p) => `<tr><td>${esc(nm(p))}<div class="sub">${roleName(p.role)}</div></td><td>${live(p).length ? live(p).map((x) => `<div class="row" style="gap:8px;margin-bottom:6px"><div style="flex:1">${info(x)}</div><span class="badge b-${DEV_ST[x.status][2]}">${LI(DEV_ST[x.status][0], DEV_ST[x.status][1])}</span>${p.role !== 'GM' && x.status === 'approved' ? `<button class="btn small" data-dv="${x.id}" data-a="remove">${LI('أزل', 'Remove')}</button>` : ''}</div>`).join('') : `<span class="muted">${L('لم يفتح النظام بعد', 'Has not opened the system yet')}</span>`}
        ${p.devices.filter((x) => x.status === 'removed').map((x) => `<div class="row sub" style="gap:8px"><span style="flex:1"><bdi>${esc(x.label)}</bdi> · ${L('مُزال', 'removed')}</span>${p.role !== 'GM' ? `<button class="btn small" data-dv="${x.id}" data-a="add">${LI('أعده', 'Restore')}</button>` : ''}</div>`).join('')}</td></tr>`).join('')}</table></div>
    <p class="muted" style="margin-top:10px">${L('حسابك أنت لا يُمنع من أي جهاز، حتى لا يُقفل النظام عليك، لكن أجهزتك تظهر هنا.', 'Your own account is never blocked on any device, so you cannot be locked out, but your devices are listed here.')}</p>`;
  ab.querySelectorAll('[data-dv]').forEach((b) => b.onclick = async () => {
    b.disabled = true;
    try { await rpc('device_decide', { p_id: b.dataset.dv, p_action: b.dataset.a }); toast(L('تم الحفظ', 'Saved')); await adminDevices(ab); } catch (e) { b.disabled = false; toast(errMsg(e), true); }
  });
  $('#dvSw').onclick = () => {
    modal(`<h2>${d.enforce ? L('إيقاف المنع', 'Turn blocking off') : L('تشغيل المنع', 'Turn blocking on')}</h2>
      <p>${d.enforce ? L('سيفتح النظام على أي جهاز ببريد سكاد صحيح. يستمر تسجيل الأجهزة.', 'The system will open on any device with a valid SCADD email. Devices are still recorded.')
        : L('يُمنع فورًا كل جهاز لم توافق عليه، ويرى صاحبه رمزًا يعطيك إياه.', 'Every device you have not approved is blocked at once, and its user sees a code to give you.')}</p>
      ${!d.enforce && none.length ? `<p style="color:var(--bad)">${L('هؤلاء بلا جهاز موافق عليه وسيُمنعون الآن', 'These people have no approved device and will be blocked now')}: ${none.map((p) => `<bdi>${esc(nm(p))}</bdi>`).join('، ')}</p>` : ''}
      <div class="row"><button class="btn primary" id="dvGo">${d.enforce ? LI('أوقف المنع', 'Turn blocking off') : LI('شغّل المنع', 'Turn blocking on')}</button><button class="btn" data-close>${LI('إلغاء', 'Cancel')}</button></div>`);
    $('#dvGo').onclick = async () => { $('#dvGo').disabled = true; try { await rpc('device_enforce', { p_on: !d.enforce }); closeModal(); toast(L('تم الحفظ', 'Saved')); await adminDevices(ab); } catch (e) { toast(errMsg(e), true); } };
  };
}
