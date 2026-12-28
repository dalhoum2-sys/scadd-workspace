/* SCADD Workspace — live link with session data (v0.56, GM 28 Dec 2026: "always connected, moment by moment").
   The database says on a private channel only that something changed; the open page then reads it again under the usual rules.
   Without the channel (weak network) the page reads again every minute and when it comes back to the front. */
const LIVE = { ch: null, t: null, on: false };
function liveStart() {
  if (LIVE.ch || !has('GM', ...CLIN_ROLES, 'OP')) return;
  if (typeof sb.channel !== 'function') return;
  LIVE.ch = sb.channel('clinical', { config: { private: true } }).on('broadcast', { event: 'changed' }, () => liveSoon(300)).subscribe((st) => { const back = st === 'SUBSCRIBED' && !LIVE.on; LIVE.on = st === 'SUBSCRIBED'; if (back) liveSoon(300); });
  setInterval(() => { if (!document.hidden && !LIVE.on) liveSoon(0); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) liveSoon(300); });
}
function liveSoon(ms) { clearTimeout(LIVE.t); LIVE.t = setTimeout(liveRefresh, ms); }
/* Never under somebody's hands: an open dialog or a field in use postpones it. */
const liveBusy = () => !!document.querySelector('.modal') || !!document.activeElement?.closest?.('#view input, #view textarea, #view select');
async function liveRefresh() {
  const [, page, arg] = location.hash.split('/'); const v = $('#view'); if (!v) return;
  if (page !== 'pd' && page !== 'cases') return;
  if (liveBusy()) return liveSoon(5000);
  try {
    if (page === 'pd' && $('#pdtab')) { const y = window.scrollY; await viewPD(v); tidy(v); window.scrollTo(0, y); }
    if (page === 'cases' && arg && $('#cclin')) await caseClin(arg);
  } catch (_) { /* what is on the page stays; the next signal or minute tries again */ }
}

/* The child's page: goals and records as they are now, then every goal, read only (board.js). */
async function caseClin(id) {
  const d = await rpc('clinical_child_now', { p_client: id }); const box = $('#cclin'); if (!box || box.dataset.c !== id) return;
  if (!d) { box.innerHTML = ''; return; }
  const c = d.child; const at = d.at ? new Date(d.at) : null; const old = !at || Date.now() - at > 30 * 60e3;
  const when = at ? at.toLocaleString(LANG === 'en' ? 'en-GB' : 'ar-JO-u-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const row = (ar, en, n, bad) => `<div class="kvr"><span>${L(ar, en)}</span><b${bad ? ' class="bad"' : ''}><bdi>${esc(String(n))}</bdi></b></div>`;
  box.innerHTML = c ? row('أهداف معتمدة', 'Approved goals', +c.approved || 0) + row('أهداف بانتظار الاعتماد', 'Goals waiting for approval', +c.waiting || 0)
      + (+c.returned ? row('أهداف أُعيدت للتعديل', 'Goals returned for changes', +c.returned, true) : '') + (+c.met ? row('أهداف تحققت', 'Goals met', +c.met) : '')
      + row('سجلات الجلسات خلال 30 يومًا', 'Session records in 30 days', +c.records_30 || 0) + row('آخر سجل جلسة', 'Last session record', fmtDate(c.last_day))
    : `<p style="margin:0">${L('لم يُفتح إدخال البيانات لهذا الطفل بعد.', 'Data entry is not open for this child yet.')}</p>`;
  box.innerHTML += `<p class="${old ? 'bad' : 'muted'}" style="margin:8px 0 14px;font-size:13px">${old ? L('التحديث متوقف منذ', 'Not updated since') : L('مُحدَّث حتى', 'Up to date as of')} <bdi>${esc(when)}</bdi></p>`;
  const g = await rpc('child_board', { p_client: id }).catch(() => null); if (!g || $('#cclin') !== box) return;
  const R = bdChild(g); box.innerHTML += `${c && (c.goals || []).length ? `<h3 style="margin:4px 0 6px">${L('الأهداف', 'Goals')}</h3>${R.goals}` : ''}<div style="margin:8px 0 14px">${R.facts}</div>${R.info ? `<details class="bd-step" style="margin-bottom:14px"><summary><span>${L('معلومات الطفل كما أُدخلت', 'Child information as entered')}</span></summary><div style="padding-top:8px">${R.info}</div></details>` : ''}`;
}
