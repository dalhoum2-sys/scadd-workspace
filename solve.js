/* SCADD Workspace — the "Solve" place on the schedule desk (v0.37).
   GM, 27 Dec 2026: the Operations Manager should not search for a solution, he should find it ready beside each problem.
   Everything here is worked out on the loaded week, on a copy of the schedule: nothing changes until it is applied,
   and the database (sched_apply) checks every change again. The rules of a suggested session: inside the child's approved
   team, inside the recorded attendance times, never in school time, not over the child's daily limit, and not over the
   therapist's reference load (6 a day, 30 a week). Existing sessions stay where they are unless "with moves" is chosen. */

const SV = { move: false, skip: new Set(), scope: null, all: {}, one: {}, tab: 'dbl', sel: null, idx: 0, show: false, review: false };
const SV_CARE = ['BT', 'ST', 'TT', 'TE', 'SH'];
const SV_DAY = 6, SV_WEEK = 30, SV_MAX = 150; // the database takes 150 changes at a time; the rest is offered again after
const svRatioKids = (c) => Math.max(1, ...(c?.plan || []).map((p) => { const [s, k] = String(p.ratio || '1:1').split(':').map(Number); return Math.floor(k / s); }));
const svRatioStaff = (c) => Math.max(1, ...(c?.plan || []).map((p) => +String(p.ratio || '1:1').split(':')[0]));
const svHave = (rows, c) => rows.filter((a) => a.kind === 'session' && a.client === c.client_id && (a.track || 'center') === c.track);
const svLen = 50;

/* ---------- a copy of the week that can be changed while looking for a solution ---------- */
function svWorld({ anyDay } = {}) {
  const D = SD.data; const hours = sdHours(); const days = sdDays(); const t = sdToday(), now = sdLocal(Date.now()).m;
  const at = new Map(), dc = new Map(), wc = new Map(); const apps = new Set(); const slotOk = new Map(), eligible = new Map(); let seq = 0;
  const bump = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  const each = (a, f) => { const who = [...(a.staff || []), ...(a.client ? ['k' + a.client] : [])]; for (const m of hours) if (a.m0 < m + svLen && a.m1 > m) who.forEach((w) => f(w, m)); };
  const W = {
    hours, days, apps,
    add(a) { apps.add(a); each(a, (w, m) => { const k = `${w}|${a.d}|${m}`; const l = at.get(k); if (l && l.length) l.push(a); else { at.set(k, [a]); bump(dc, `${w}|${a.d}`, 1); bump(wc, w, 1); } }); return a; },
    del(a) { apps.delete(a); each(a, (w, m) => { const k = `${w}|${a.d}|${m}`; const l = (at.get(k) || []).filter((x) => x !== a); at.set(k, l); if (!l.length) { bump(dc, `${w}|${a.d}`, -1); bump(wc, w, -1); } }); },
    staffAt: (s, d, m) => at.get(`${s}|${d}|${m}`) || [], kidAt: (c, d, m) => at.get(`k${c}|${d}|${m}`) || [],
    week: (s) => wc.get(s) || 0, day: (s, d) => dc.get(`${s}|${d}`) || 0, kidDay: (c, d) => dc.get(`k${c}|${d}`) || 0,
    /* the child can come at this hour */
    fits(c, d, m) {
      const k = `${c.key}|${d}|${m}`; if (slotOk.has(k)) return slotOk.get(k);
      const wd = sdDow(d); const h = c.hours || []; const inside = (x) => x.d === wd && sdMin(x.f) <= m && sdMin(x.t) >= m + svLen;
      const r = (anyDay || d > t || (d === t && m > now)) && wd !== 5 && m + svLen <= sdClose(d) && h.some((x) => x.k === 'available' && inside(x))
        && !h.some((x) => x.k === 'school' && x.d === wd && sdMin(x.f) < m + svLen && sdMin(x.t) > m);
      slotOk.set(k, r); return r;
    },
    /* who gives this service to this child */
    team(c, svc) {
      const k = `${c.key}|${svc}`; if (eligible.has(k)) return eligible.get(k);
      const r = (c.team || []).filter((id) => { const s = D.S[id]; if (!s || !sdGives(c, id, [svc])) return false; return SV_CARE.includes(s.role) || (c.plan || []).some((p) => p.main === id && p.service === svc); });
      eligible.set(k, r); return r;
    },
    room: (s, d) => !SV_CARE.includes(D.S[s]?.role) || (W.day(s, d) < SV_DAY && W.week(s) < SV_WEEK),
    kidOpen: (c, d, m) => W.fits(c, d, m) && !W.kidAt(c.client_id, d, m).length && W.kidDay(c.client_id, d) < (c.max_day || 9),
    /* 1 = the therapist is free, 2 = the child can join the session the therapist already gives (ratio approved by the PD) */
    open(c, s, svc, d, m) {
      if (!W.kidOpen(c, d, m) || sdOff(s, d)) return 0; const l = W.staffAt(s, d, m); if (!l.length) return W.room(s, d) ? 1 : 0;
      if (svRatioKids(c) < 2 || l.some((a) => a.kind !== 'session' || a.m0 !== m || a.chg === 'pending' || a.staff.length > 1 || !['booked', 'confirmed'].includes(a.status) || a.svc !== svc)) return 0;
      return l.every((a) => svRatioKids(sdCase(a.client, a.track)) > l.length) && svRatioKids(c) > l.length ? 2 : 0;
    },
    virtual: (x) => W.add({ id: 'v' + ++seq, kind: 'session', status: 'booked', chg: 'none', m1: x.m0 + svLen, ...x }),
  };
  D.appts.forEach((a) => { if (a.live) W.add({ ...a, svc: a.kind === 'session' ? sdSvcOf(a)[0] : null, src: a }); });
  return W;
}
const svUniq = (W, c) => new Set(svHave([...W.apps], c).map((a) => `${a.d}|${a.m0}`)).size;
/* what is still missing for the child, by service; never more than the weekly plan as a whole */
function svNeed(W, c) {
  const have = {}; const seen = new Set(); svHave([...W.apps], c).forEach((a) => { const k = `${a.svc}|${a.d}|${a.m0}`; if (!seen.has(k)) { seen.add(k); have[a.svc] = (have[a.svc] || 0) + 1; } });
  let left = sdPlan(c) - svUniq(W, c); const out = {};
  (c.plan || []).map((p) => [p.service, p.n - (have[p.service] || 0)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).forEach(([s, n]) => { const k = Math.min(n, left); if (k > 0) { out[s] = k; left -= k; } });
  return out;
}
/* hours a week the child can attend */
const svCap = (W, c) => W.days.reduce((n, d) => { const k = W.hours.filter((m) => { const wd = sdDow(d); return m + svLen <= sdClose(d) && (c.hours || []).some((x) => x.k === 'available' && x.d === wd && sdMin(x.f) <= m && sdMin(x.t) >= m + svLen) && !(c.hours || []).some((x) => x.k === 'school' && x.d === wd && sdMin(x.f) < m + svLen && sdMin(x.t) > m); }).length; return n + Math.min(k, c.max_day || 9); }, 0);
function svKnown(c) { const n = {}; SD.data.appts.forEach((a) => { if (a.client === c.client_id) (a.staff || []).forEach((s) => (n[s] = (n[s] || 0) + 1)); }); return n; }
function svBest(W, c, svc, known) {
  let best = null, count = 0; const main = (c.plan || []).find((p) => p.service === svc)?.main;
  for (const s of W.team(c, svc)) for (const d of W.days) for (const m0 of W.hours) {
    const o = W.open(c, s, svc, d, m0); if (!o) continue; count++;
    const sc = W.kidDay(c.client_id, d) * 10 + (s === main ? 0 : 6) - Math.min(known[s] || 0, 5) + W.day(s, d) + m0 / 600 + (o === 2 ? 25 : 0);
    if (!best || sc < best.sc) best = { staff: s, d, m0, sc, svc, join: o === 2 };
  }
  return { best, count };
}
const svStart = (d, m) => `${d}T${sdHM(m)}`;
const svAddOp = (c, b) => ({ op: 'add', client: c.client_id, track: c.track, staff: b.staff, start: svStart(b.d, b.m0), minutes: svLen, ...(b.join ? { join: true } : {}) });
const svMoveOp = (rows, staff, d, m0) => ({ op: 'move', ids: rows.map((r) => r.id), staff: rows[0].staff.includes(staff) ? null : staff, start: d === rows[0].d && m0 === rows[0].m0 ? null : svStart(d, m0), was_start: rows[0].src.start, was_staff: rows[0].staff[0] });
const svDropOp = (a) => ({ op: 'cancel', ids: [a.id], reason: 'Scheduling error', was_start: a.start, was_staff: a.staff[0] });
const svPlace = (W, c, b) => W.virtual({ client: c.client_id, track: c.track, staff: [b.staff], d: b.d, m0: b.m0, svc: b.svc });

/* Moves existing sessions out of the way: one session (or group) goes to another therapist of the same child or to another
   hour, and if that place is taken too, the session there moves on to a free place. Never more than two moves for one gain. */
const svFixed = (rows) => !rows.length || rows.some((a) => a.kind !== 'session' || !a.src || a.moved || a.d !== rows[0].d || a.m0 !== rows[0].m0 || a.chg === 'pending' || a.staff.length > 1 || !['booked', 'confirmed'].includes(a.status));
function svPlaces(W, rows) { // every place these sessions could take, free or not
  const o = rows[0], s = o.staff[0]; const kids = rows.map((a) => sdCase(a.client, a.track)); if (kids.some((k) => !k || !k.sup)) return []; const out = [];
  for (const s2 of new Set([s, ...W.team(kids[0], o.svc)])) { if (s2 !== s && !kids.every((k) => W.team(k, o.svc).includes(s2))) continue;
    for (const d of W.days) { if (sdOff(s2, d)) continue; for (const m0 of W.hours) { const same = d === o.d && m0 === o.m0; if (same && s2 === s) continue;
      if (!same && !kids.every((k) => W.fits(k, d, m0) && !W.kidAt(k.client_id, d, m0).length && (d === o.d || W.kidDay(k.client_id, d) < (k.max_day || 9)))) continue;
      out.push({ staff: s2, d, m0, cost: (same ? 0 : 4) + (d === o.d ? 0 : 3) + (s2 === s ? 0 : 1) }); } } }
  return out.sort((x, y) => x.cost - y.cost);
}
function svChain(W, c, svc, known) {
  const spots = []; const memo = new Map(); const places = (rows) => { const k = rows.map((r) => r.id).join(); if (!memo.has(k)) memo.set(k, svPlaces(W, rows)); return memo.get(k); };
  for (const s of W.team(c, svc)) for (const d of W.days) for (const m0 of W.hours) { if (!W.kidOpen(c, d, m0) || sdOff(s, d)) continue; const rows = W.staffAt(s, d, m0); if (svFixed(rows) || rows[0].m0 !== m0) continue;
    spots.push({ rows, s, d, m0, base: (known[s] ? 0 : 3) + (rows.length - 1) * 4 + W.kidDay(c.client_id, d) }); }
  spots.sort((a, b) => a.base - b.base);
  /* tried on the copy and taken back if any limit is broken */
  const go = (steps, s, d, m0) => { const undo = []; let ok = true; for (const x of steps) { x.rows.forEach((a) => W.del(a)); undo.push(() => x.rows.forEach((a) => W.add(a))); }
    const put = []; for (const x of steps) { const kids = x.rows.map((a) => sdCase(a.client, a.track)); if (W.staffAt(x.to.staff, x.to.d, x.to.m0).length || !W.room(x.to.staff, x.to.d) || kids.some((k) => W.kidAt(k.client_id, x.to.d, x.to.m0).length)) { ok = false; break; } x.rows.forEach((a) => { const n = { ...a, staff: [x.to.staff], d: x.to.d, m0: x.to.m0, m1: x.to.m0 + (a.m1 - a.m0), moved: true }; W.add(n); put.push(n); }); }
    if (ok && W.open(c, s, svc, d, m0) === 1) return true; put.forEach((n) => W.del(n)); undo.forEach((f) => f()); return false; };
  const found = (steps, x) => ({ steps: steps.map((z) => ({ ...z, op: svMoveOp(z.rows, z.to.staff, z.to.d, z.to.m0) })), s: x.s, d: x.d, m0: x.m0 });
  for (const x of spots) for (const to of places(x.rows)) if (!W.staffAt(to.staff, to.d, to.m0).length && go([{ rows: x.rows, to }], x.s, x.d, x.m0)) return found([{ rows: x.rows, to }], x);
  for (const x of spots) for (const to of places(x.rows)) { const r2 = W.staffAt(to.staff, to.d, to.m0); if (svFixed(r2) || r2[0].m0 !== to.m0 || r2.some((a) => x.rows.includes(a))) continue;
    for (const to2 of places(r2)) { if (W.staffAt(to2.staff, to2.d, to2.m0).length) continue; const st = [{ rows: r2, to: to2 }, { rows: x.rows, to }]; if (go(st, x.s, x.d, x.m0)) return found(st, x); } }
  return null;
}

/* ---------- problems ---------- */
/* One child with two therapists in one hour. together = the same two or more children with the same therapists: a shared
   group, not a mistake, once its ratio is approved. A ratio that allows two therapists removes the item altogether. */
function svDoubles() {
  const D = SD.data; const t = sdToday(); const by = {}; const pairs = [];
  D.appts.forEach((a) => { if (a.kind !== 'session' || !a.live || a.d < t || !['booked', 'confirmed'].includes(a.status)) return; const k = `${a.client}|${a.d}`; (by[k] = by[k] || []).forEach((b) => { if (b.m0 < a.m1 && a.m0 < b.m1 && b.g !== a.g) pairs.push({ a: b, b: a }); }); by[k].push(a); });
  const share = {}; pairs.forEach((p) => { const k = `${p.a.d}|${[p.a.g, p.b.g].sort().join('|')}`; (share[k] = share[k] || []).push(p); });
  const real = [], groups = {};
  Object.values(share).forEach((l) => {
    const open = l.filter((p) => svRatioStaff(sdCase(p.a.client, p.a.track)) < 2); if (!open.length) return;
    if (l.length < 2) { const p = l[0]; const c = sdCase(p.a.client, p.a.track); if (c) real.push({ id: `dbl|${[p.a.id, p.b.id].sort().join('|')}`, ...p, c, same: sdSvcOf(p.a)[0] === sdSvcOf(p.b)[0] }); return; }
    const staff = [...new Set(l.flatMap((p) => [...p.a.staff, ...p.b.staff]))].sort(), kids = [...new Set(l.map((p) => p.a.client))].sort(); const k = `${staff}|${kids}`;
    (groups[k] = groups[k] || { id: 'grp|' + k, staff, kids: kids.map((id) => sdCase(id, l[0].a.track)).filter(Boolean), svc: sdSvcOf(l[0].a)[0], size: Math.max(...['a', 'b'].map((z) => D.appts.filter((x) => x.g === l[0][z].g && x.d === l[0][z].d).length)), at: [] }).at.push({ d: l[0].a.d, m0: l[0].a.m0 });
  });
  return { real, groups: Object.values(groups) };
}
/* Which of the two to release: the one whose service is already covered, then the one who is not the main therapist. */
function svDropOrder(p) {
  const rows = svHave(SD.data.appts.filter((a) => a.live), p.c); const spare = (a) => { const s = sdSvcOf(a)[0]; const pl = (p.c.plan || []).find((x) => x.service === s); return rows.filter((r) => sdSvcOf(r)[0] === s).length - (pl ? pl.n : 0); };
  const main = (a) => ((p.c.plan || []).some((x) => a.staff.includes(x.main)) ? 1 : 0); const group = (a) => (SD.data.groups.find((g) => g.rows.some((r) => r.id === a.id))?.kids.length > 1 ? 1 : 0);
  return [p.a, p.b].sort((x, y) => (spare(y) - spare(x)) || (main(x) - main(y)) || (group(x) - group(y)));
}
/* The ready answers for one double booking, best first, worked out on the schedule as it is now. */
function svDoubleOpts(p) {
  const W = svWorld(); const c = p.c; const below = sdPlan(c) - svUniq(W, c) > 0; const [x, y] = svDropOrder(p); const out = [];
  if (below) for (const z of [x, y]) { const w = [...W.apps].find((a) => a.id === z.id); W.del(w); const { best } = svBest(W, c, w.svc, svKnown(c)); W.add(w);
    if (best && !best.join) { out.push({ kind: 'move', a: z, to: best, ops: [svMoveOp([w], best.staff, best.d, best.m0)] }); break; } }
  out.push({ kind: 'drop', a: x, keep: y, ops: [svDropOp(x)] }, { kind: 'drop', a: y, keep: x, ops: [svDropOp(y)] }, { kind: 'both' });
  return out;
}
const svShort = (W) => SD.data.cases.map((c) => ({ c, p: sdPlan(c), n: sdPlan(c) ? svUniq(W, c) : 0 })).filter((x) => x.p && x.n < x.p);

/* Fills one child; used by "suggest the missing" and by the plan screen. */
function sdFill(c, o = {}) {
  const W = o.W || svWorld(o); const known = svKnown(c); const need = svNeed(W, c); const items = []; const miss = {};
  if (!c.sup && !o.anyDay) return { key: c.key, items, none: Object.values(need).reduce((a, b) => a + b, 0), miss: need };
  Object.keys(need).sort((a, b) => svBest(W, c, a, known).count - svBest(W, c, b, known).count).forEach((svc) => { for (let i = need[svc]; i > 0; i--) { const { best } = svBest(W, c, svc, known); if (!best) { miss[svc] = i; break; } svPlace(W, c, best); items.push(best); } });
  return { key: c.key, items: items.sort((a, b) => svStart(a.d, a.m0).localeCompare(svStart(b.d, b.m0))), none: Object.values(miss).reduce((a, b) => a + b, 0), miss };
}

/* ---------- the whole week ---------- */
function svSolve({ move, skip, only }) {
  const W = svWorld(); const D = SD.data; const before = svShort(W); const items = new Map(); const ops = []; const dbl = svDoubles();
  const push = (id, c, line, op) => { if (!items.has(id)) items.set(id, { id, c, lines: [] }); items.get(id).lines.push(line); ops.push({ id, op }); };
  dbl.real.filter((p) => !only && p.same && p.c.sup && !skip.has(p.id) && p.a.chg !== 'pending' && p.b.chg !== 'pending').forEach((p) => {
    const find = (a) => [...W.apps].find((z) => z.id === a.id); const [x, y] = svDropOrder(p); if (!find(x) || !find(y)) return; // already released by another pair
    if (sdPlan(p.c) - svUniq(W, p.c) > 0) for (const z of [x, y]) { const w = find(z); W.del(w); const { best } = svBest(W, p.c, w.svc, svKnown(p.c)); if (best && !best.join) { W.add({ ...w, staff: [best.staff], d: best.d, m0: best.m0, m1: best.m0 + svLen, moved: true }); return push(p.id, p.c, { k: 'move', rows: [w], from: w, to: best }, svMoveOp([w], best.staff, best.d, best.m0)); } W.add(w); }
    W.del(find(x)); push(p.id, p.c, { k: 'drop', from: x, keep: y }, svDropOp(x));
  });
  const kids = svShort(W).filter((x) => x.c.sup && (!only || x.c.key === only) && !skip.has('fill|' + x.c.key)).map(({ c }) => ({ c, known: svKnown(c), need: svNeed(W, c) }));
  const dead = new Set(); const cache = new Map();
  for (;;) { // the child and service with the fewest places left goes first
    let pick = null;
    for (const k of kids) for (const svc of Object.keys(k.need)) { if (!k.need[svc]) continue; const id = `${k.c.key}|${svc}`; if (dead.has(id)) continue;
      let r = cache.get(id); if (!r) { r = svBest(W, k.c, svc, k.known); cache.set(id, r); } if (!r.best) { dead.add(id); continue; } if (!pick || r.count < pick.r.count) pick = { k, svc, r }; }
    if (!pick) break; const { k, svc, r } = pick; svPlace(W, k.c, r.best); k.need[svc]--; push('fill|' + k.c.key, k.c, { k: 'add', to: r.best }, svAddOp(k.c, r.best));
    kids.forEach((z) => Object.keys(z.need).forEach((s) => { if (z === k || W.team(z.c, s).includes(r.best.staff)) cache.delete(`${z.c.key}|${s}`); }));
  }
  if (move) for (const k of kids) for (const svc of Object.keys(k.need)) while (k.need[svc] > 0) {
    let r = svBest(W, k.c, svc, k.known).best;
    if (!r) { const x = svChain(W, k.c, svc, k.known); if (!x) break; x.steps.forEach((z) => push('fill|' + k.c.key, k.c, { k: 'shift', rows: z.rows, from: z.rows[0], to: z.to }, z.op)); r = { staff: x.s, d: x.d, m0: x.m0, svc }; }
    svPlace(W, k.c, r); k.need[svc]--; push('fill|' + k.c.key, k.c, { k: 'add', to: r }, svAddOp(k.c, r));
  }
  const after = svShort(W); const sum = (l) => l.reduce((n, x) => n + x.p - x.n, 0);
  const stuck = after.filter((x) => (!only || x.c.key === only) && !skip.has('fill|' + x.c.key)).map((x) => ({ ...x, ...svWhyStuck(W, x.c, x.p - x.n) }));
  return { W, items: [...items.values()], ops, stuck, dbl, short0: sum(before), short1: sum(after), kids0: before.length, dropped: ops.filter((o) => o.op.op === 'cancel').length };
}
/* Why no schedule can reach the plan, and who could help if the Program Director adds them to the team. */
function svWhyStuck(W, c, miss) {
  const cap = svCap(W, c); const need = svNeed(W, c); const help = [];
  if (!c.sup) return { why: 'sup', cap, help };
  if (!(c.hours || []).some((h) => h.k === 'available')) return { why: 'none', cap, help };
  Object.keys(need).forEach((svc) => SD.data.staff.filter((s) => SV_CARE.includes(s.role) && (s.role !== 'SH' || c.track === 'inclusion') && s.svc.includes(svc) && !(c.team || []).includes(s.id)).forEach((s) => {
    let n = 0; W.days.forEach((d) => W.hours.forEach((m) => { if (W.open(c, s.id, svc, d, m) === 1) n++; })); n = Math.min(n, need[svc], SV_WEEK - W.week(s.id)); if (n > 0) help.push({ staff: s.id, svc, n }); }));
  help.sort((a, b) => b.n - a.n || W.week(a.staff) - W.week(b.staff));
  return { why: cap < sdPlan(c) ? 'hours' : Object.keys(need).some((s) => !W.team(c, s).length) ? 'team' : 'full', cap, need, help: help.slice(0, 3) };
}

/* ---------- screen ----------
   GM, 27 Dec 2026 (after using v0.37): each problem must say exactly what is wrong, and the page must not be long. So: one kind of
   problem at a time, a short list on one side, and beside it the chosen problem in plain words with its answers. */
function svCache() { if (SV.data !== SD.data) { SV.data = SD.data; SV.all = {}; SV.P = null; SV.one = {}; } }
function svGet() { svCache(); const k = `${SV.move}|${[...SV.skip].sort()}`; return (SV.all[k] = SV.all[k] || svSolve({ move: SV.move, skip: SV.skip })); }
/* Every problem of the week, by kind. Nothing is solved here, so it is quick enough for the button and the home card. */
function svProblems() {
  svCache(); if (SV.P) return SV.P; const D = SD.data; const W = svWorld(); const dbl = svDoubles(); const byName = (a, b) => sdKid(a.c.client_id, a.c.track).localeCompare(sdKid(b.c.client_id, b.c.track), LANG);
  const P = {
    dbl: dbl.real.map((p) => ({ id: p.id, c: p.c, p })).sort((a, b) => a.p.a.d.localeCompare(b.p.a.d) || a.p.a.m0 - b.p.a.m0 || byName(a, b)),
    short: svShort(W).map((x) => ({ id: 'fill|' + x.c.key, ...x })).sort((a, b) => (b.p - b.n) - (a.p - a.n) || byName(a, b)),
    grp: dbl.groups.map((g) => ({ id: g.id, g })),
    out: D.groups.filter((g) => g.kind === 'session' && g.d >= sdToday() && !g.pending && ['booked', 'confirmed'].includes(g.status) && g.rows.some((r) => !(r.chg === 'approved' && r.needs === 'team') && sdCase(r.client, r.track) && r.staff.some((s) => !sdCase(r.client, r.track).team.includes(s)))).map((g) => ({ id: 'out|' + g.key, g })),
    plan: D.cases.map((c) => ({ id: 'plan|' + c.key, c, p: sdPlan(c), n: svUniq(W, c) })).filter((x) => x.n > x.p).sort((a, b) => (b.n - b.p) - (a.n - a.p) || byName(a, b)),
  };
  P.total = ['dbl', 'short', 'grp', 'out', 'plan'].reduce((n, k) => n + P[k].length, 0); return (SV.P = P);
}
const SV_TABS = [['dbl', 'جلستان في وقت واحد', 'Two sessions at one time'], ['short', 'جلسات ناقصة', 'Missing sessions'], ['grp', 'جلسات مشتركة', 'Shared sessions'], ['out', 'معالج خارج الفريق', 'Not in the team'], ['plan', 'أكثر من الخطة', 'Above the plan']];
const svWhen = (d, m) => `${esc(sdDayName(d))} <bdi>${sdHM(m)}</bdi>`;
const svNames = (rows) => rows.map((r) => `<bdi>${sdKid(r.client, r.track)}</bdi>`).join('، ');
const svSvc = (s) => L(...(SD_SVC[s] || SD_SVC.behaviour));
const svHour = (n) => sdN(n, 'ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة', 'hour', 'hours');
const svWho = (a) => `<bdi>${a.staff.map(sdStaff).join(T('، ', ', '))}</bdi>`;
const svKid = (c) => `<bdi>${sdKid(c.client_id, c.track)}</bdi>`;
const svToPD = () => (has('GM', 'PD') ? '' : ` ${L('يُرسل لمديرة البرامج لاعتماده.', 'It goes to the Program Director for approval.')}`);
/* one change, in words */
function svLine(x) {
  if (x.k === 'add') return `<li class="add"><b>＋</b><span>${L('جلسة جديدة', 'New session')}: ${svWhen(x.to.d, x.to.m0)}، <bdi>${sdStaff(x.to.staff)}</bdi> (${svSvc(x.to.svc)})${x.to.join ? `، ${L('ينضم لمجموعة قائمة', 'joins an existing group')}` : ''}</span></li>`.replace(/،/g, T('،', ','));
  if (x.k === 'drop') return `<li class="drop"><b>−</b><span>${svWhen(x.from.d, x.from.m0)}: ${T(`تبقى جلسة ${svWho(x.keep)}، وتُلغى جلسة ${svWho(x.from)}`, `${svWho(x.keep)} stays, the session with ${svWho(x.from)} is cancelled`)}</span></li>`;
  const f = x.from, t = x.to; const same = f.d === t.d && f.m0 === t.m0; const st = f.staff.includes(t.staff) ? '' : ` ${L('مع', 'with')} <bdi>${sdStaff(t.staff)}</bdi>`;
  return `<li class="move"><b>↔</b><span>${x.k === 'shift' ? `${L('تُنقل جلسة', 'Move the session of')} ${svNames(x.rows)}: ` : ''}${T(`جلسة ${svWho(f)} من ${svWhen(f.d, f.m0)} إلى ${same ? 'الوقت نفسه' : svWhen(t.d, t.m0)}`, `${svWho(f)}'s session on ${svWhen(f.d, f.m0)} ${same ? 'keeps its time' : `moves to ${svWhen(t.d, t.m0)}`}`)}${st}</span></li>`;
}
const svOpt = (attr, title, sub, best) => `<button type="button" ${attr} class="${best ? 'best' : ''}">${best ? `<i>${L('الحل المقترح', 'Suggested')}</i>` : ''}<b>${title}</b><span>${sub}</span></button>`;
const svScope = () => { const wks = sdWeeksLeft(); return wks > 1 ? `<div class="row sv-scope"><span class="muted">${L('يُطبَّق على', 'Apply to')}</span><nav class="seg" style="margin:0">${[['series', 'كل أسبوع', 'Every week'], ['once', 'هذا الأسبوع فقط', 'This week only']].map(([k, ar, en]) => `<a href="javascript:void 0" data-svs="${k}" class="${SV.scope === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav></div>` : ''; };
const svPlanLink = (c, primary) => `<a class="btn ${primary ? 'primary' : ''}" href="#/plan/${c.client_id}/${c.track}">${LI('افتح خطة الطالب', 'Open the student plan')}</a>`;
const svWeekLink = (c) => `<a class="btn" href="#/sched/child/${encodeURIComponent(c.key)}">${LI('افتح جدول الطفل', 'Open the child\'s week')}</a>`;
const svHead = (name, what) => `<button type="button" class="sv-back" data-svback>${LANG === 'en' ? '‹' : '›'} ${L('القائمة', 'List')}</button><h2>${name}</h2><p class="sv-what">${what}</p>`;

function svDetailDbl({ p }) {
  const c = p.c; const n = svUniq(svWorld(), c), pl = sdPlan(c); const card = (a) => `<div class="sv-slot" style="--c:${SD_SVC[sdSvcOf(a)[0]][2]}"><b>${svWho(a)}</b><span>${svSvc(sdSvcOf(a)[0])}${a.room ? ` · ${L('غرفة', 'room')} <bdi>${esc(String(a.room).replace(/^room\s*/i, ''))}</bdi>` : ''}</span><span><bdi>${sdHM(a.m0)}–${sdHM(a.m1)}</bdi></span></div>`;
  const wait = p.a.chg === 'pending' || p.b.chg === 'pending';
  const btn = (o, i) => { const at = `data-dop="${i}"`;
    if (o.kind === 'move') return svOpt(at, T(`انقل جلسة ${svWho(o.a)} إلى ${svWhen(o.to.d, o.to.m0)}${o.a.staff.includes(o.to.staff) ? '' : ` مع <bdi>${sdStaff(o.to.staff)}</bdi>`}`, `Move ${svWho(o.a)}'s session to ${svWhen(o.to.d, o.to.m0)}${o.a.staff.includes(o.to.staff) ? '' : ` with <bdi>${sdStaff(o.to.staff)}</bdi>`}`), L('الوقت متاح، فيأخذ الطفل الجلستين.', 'The time is free, so the child gets both sessions.'), !i);
    if (o.kind === 'drop') return svOpt(at, T(`أبقِ ${svWho(o.keep)}، وألغِ جلسة ${svWho(o.a)}`, `Keep ${svWho(o.keep)}, cancel the session with ${svWho(o.a)}`), T(`تصبح هذه الساعة متاحة عند ${svWho(o.a)} لطفل آخر.`, `This frees the hour for ${svWho(o.a)} to see another child.`), !i && p.same);
    return svOpt(at, L('الحجز صحيح: المعالجان معًا في الجلسة', 'It is correct: both therapists work together'), `${L('تُسجَّل للطفل نسبة معالجين لطفل واحد، ولا تظهر مشكلة بعدها.', 'Records two therapists for one child, and it stops showing as a problem.')}${svToPD()}`); };
  return `${svHead(svKid(c), T(`له جلستان في الوقت نفسه، ${svWhen(p.a.d, p.a.m0)}: واحدة مع ${svWho(p.a)} وواحدة مع ${svWho(p.b)}. لا يستطيع حضور الاثنتين.`, `Has two sessions at the same time, ${svWhen(p.a.d, p.a.m0)}: one with ${svWho(p.a)} and one with ${svWho(p.b)}. The child cannot attend both.`))}
    <div class="sv-slots">${card(p.a)}<em>${L('في الوقت نفسه', 'same time')}</em>${card(p.b)}</div>
    <p class="muted">${pl ? T(`خطته ${sdSess(pl)} في الأسبوع، والمحجوز فعليًا ${n}.`, `The plan is ${sdSess(pl)} a week; ${n} are really booked.`) : L('لا خطة أسبوعية مسجلة له.', 'No weekly plan is recorded.')}</p>
    ${wait ? `<p class="sd-note">${L('إحدى الجلستين بانتظار الموافقة على تغيير سابق.', 'One of the two waits for approval of an earlier change.')}</p>` : `<h3>${p.same ? L('اختر الحل', 'Choose the answer') : L('خدمتان مختلفتان، فاختر المقصود', 'Two different services, so choose what was meant')}</h3>${svScope()}<div class="sv-opts">${svDoubleOpts(p).map(btn).join('')}</div>`}
    ${c.req ? `<p class="muted">${L('خطته المعدّلة بانتظار اعتماد مديرة البرامج.', 'A changed plan is waiting for the Program Director.')}</p>` : ''}`;
}
/* the answers for one child below the plan: without touching anybody, and with moving a few sessions if that gives more */
function svOneChild(c) {
  svCache(); if (SV.one[c.key]) return SV.one[c.key]; const go = (move) => { const R = svSolve({ move, skip: new Set(), only: c.key }); return { ops: R.ops.map((o) => o.op), lines: R.items[0]?.lines || [], n: R.short0 - R.short1, stuck: R.stuck.find((x) => x.c.key === c.key) }; };
  const a = go(false); const b = a.stuck ? go(true) : null; return (SV.one[c.key] = { a, b: b && b.n > a.n ? b : null });
}
function svDetailShort(x) {
  const c = x.c; const need = svNeed(svWorld(), c); const O = svOneChild(c); const end = O.b || O.a; const st = end.stuck; const miss = x.p - x.n;
  const opt = (o, k, title) => `<div class="sv-plan"><b>${title}</b><ul class="sv-lines">${o.lines.map(svLine).join('')}</ul><button type="button" class="btn ${k === 'a' ? 'primary' : ''}" data-fill="${k}">${LI(`احجز ${sdN(o.n, 'جلسة واحدة', 'جلستين', 'جلسات', 'جلسة', '', '')}`, `Book ${sdSess(o.n)}`)}</button></div>`;
  const list = Object.keys(need).map((s) => `${T(...SD_SVC[s])} ${need[s]}`).join(T('، ', ', '));
  const why = !st ? '' : st.why === 'sup' ? L('لا مشرف محدد له، فلا يمكن الحجز قبل تحديده.', 'No supervisor is set, so nothing can be booked yet.') : st.why === 'none' ? L('لا أوقات حضور مسجلة له، فلا يعرف النظام متى يحجز.', 'No attendance times are recorded, so the system does not know when to book.')
    : st.why === 'hours' ? T(`أوقات حضوره المسجلة تتسع لـ${sdSess(st.cap)} فقط، والخطة ${st.p}. تُزاد الأوقات أو تُخفّض الخطة.`, `The recorded attendance times hold only ${sdSess(st.cap)}, and the plan is ${st.p}. Add times or lower the plan.`)
      : st.why === 'team' ? T(`لا أحد في فريقه يقدّم: ${Object.keys(st.need).filter((s) => !svWorld().team(c, s).length).map((s) => T(...SD_SVC[s])).join('، ')}.`, `Nobody in the team gives: ${Object.keys(st.need).filter((s) => !svWorld().team(c, s).length).map((s) => T(...SD_SVC[s])).join(', ')}.`) : L('فريقه مشغول في كل أوقات حضوره.', 'The team is busy at all the child\'s times.');
  return `${svHead(svKid(c), T(`تنقصه ${sdSess(miss)} هذا الأسبوع: الخطة ${x.p}، والمحجوز ${x.n}.`, `${sdSess(miss)} missing this week: the plan is ${x.p}, ${x.n} are booked.`))}
    <div class="sd-meter"><div style="width:${100 * x.n / x.p}%"></div></div><p class="muted">${L('الناقص', 'Missing')}: ${esc(list)}</p>
    ${O.a.n ? `<h3>${L('أوقات متاحة مع فريقه', 'Free times with the team')}</h3>${svScope()}${opt(O.a, 'a', L('دون تغيير أي جلسة قائمة', 'Nothing else changes'))}` : ''}
    ${O.b ? `${O.a.n ? '' : `<h3>${L('يحتاج نقل جلسات أخرى', 'Needs other sessions to move')}</h3>${svScope()}`}${opt(O.b, 'b', T(`${O.a.n ? 'أو ' : ''}مع نقل جلسات أطفال آخرين`, `${O.a.n ? 'Or m' : 'M'}ove other children's sessions too`))}` : ''}
    ${st ? `<h3>${T(`${O.a.n || O.b ? 'ويبقى ' : 'لا وقت لـ'}${sdSess(st.p - st.n)}، والسبب`, `${sdSess(st.p - st.n)} ${O.a.n || O.b ? 'still missing' : 'cannot be booked'}, because`)}</h3><p>${why}</p>
      ${c.req ? `<p class="muted">${L('خطته المعدّلة بانتظار اعتماد مديرة البرامج.', 'A changed plan is waiting for the Program Director.')}</p>` : st.help.length ? `<div class="sv-opts">${st.help.slice(0, 2).map((h) => svOpt(`data-help="${h.staff}"`, T(`أضف <bdi>${sdStaff(h.staff)}</bdi> إلى فريقه`, `Add <bdi>${sdStaff(h.staff)}</bdi> to the team`), `${T(`عنده وقت لـ${sdSess(h.n)} (${T(...SD_SVC[h.svc])}).`, `Has time for ${sdSess(h.n)} (${SD_SVC[h.svc][1]}).`)}${svToPD()}`)).join('')}</div>` : ''}
      <div class="row" style="margin-top:12px">${svPlanLink(c)}${svWeekLink(c)}</div>` : ''}`;
}
function svDetailGrp({ g }) {
  const names = g.kids.map(svKid).join(T('، ', ', ')); const st = g.staff.map((s) => `<bdi>${sdStaff(s)}</bdi>`).join(T(' و', ' and ')); const wait = g.kids.every((c) => c.req);
  return `${svHead(names, T(`${sdN(g.size, 'طفل واحد', 'طفلان', 'أطفال', 'طفلًا', '', '')} مع معالجَين في الجلسة نفسها: ${st}. النظام لا يعرف إن كان هذا مقصودًا.`, `${g.size} children are with ${g.staff.length} therapists in the same session: ${st}. The system does not know if this is meant.`))}
    <p class="muted">${g.at.map((x) => svWhen(x.d, x.m0)).join(T('، ', ', '))}</p>
    ${wait ? `<p class="sd-note">${L('أُرسلت النسبة، وهي بانتظار مديرة البرامج.', 'The ratio was sent and waits for the Program Director.')}</p>` : `<h3>${L('هل هي جلسة مشتركة مقصودة؟', 'Is it a planned shared session?')}</h3><div class="sv-opts">${svOpt('data-grp', T(`نعم، النسبة <bdi>${g.staff.length}:${g.size}</bdi> (معالجون : أطفال)`, `Yes, ratio <bdi>${g.staff.length}:${g.size}</bdi> (therapists : children)`), `${L('تُسجَّل مرة واحدة ولا تظهر مشكلة بعدها.', 'Recorded once, and it stops showing as a problem.')}${svToPD()}`, true)}
      ${g.at.map((x) => svOpt(`data-day2="${x.d}"`, T(`لا، صحّح الحجز يوم ${esc(sdDayName(x.d))}`, `No, correct the booking on ${esc(sdDayName(x.d))}`), L('يفتح جدول المعالجين في ذلك اليوم.', 'Opens the therapists\' board on that day.'))).join('')}</div>`}`;
}
function svDetailOut({ g }) {
  const c = sdCase(g.rows[0].client, g.rows[0].track); const s = g.staff.map((z) => `<bdi>${sdStaff(z)}</bdi>`).join('، ');
  return `${svHead(svNames(g.rows), T(`جلسة ${svWhen(g.d, g.m0)} مع ${s}، وليس من فريقه المعتمد.`, `The session on ${svWhen(g.d, g.m0)} is with ${s}, who is not in the approved team.`))}
    <div class="sv-opts">${svOpt(`data-one="${g.rows[0].id}"`, L('اختر معالجًا من الفريق', 'Choose someone from the team'), L('يعرض المتاحين في الوقت نفسه أولًا.', 'Shows who is free at the same time first.'), true)}${g.staff.length === 1 && !c.req ? svOpt(`data-help="${g.staff[0]}"`, T(`أضف ${s} إلى فريقه`, `Add ${s} to the team`), `${L('تبقى الجلسة كما هي.', 'The session stays as it is.')}${svToPD()}`) : ''}</div>`;
}
function svDetailPlan(x) {
  return `${svHead(svKid(x.c), x.p ? T(`المحجوز ${sdSess(x.n)} والخطة المسجلة ${x.p}: ${sdSess(x.n - x.p)} زيادة.`, `${sdSess(x.n)} booked and the recorded plan is ${x.p}: ${x.n - x.p} more than the plan.`) : T(`محجوز له ${sdSess(x.n)}، ولا خطة أسبوعية مسجلة له.`, `${sdSess(x.n)} booked, but no weekly plan is recorded.`))}
    <p>${L('إن كانت الجلسات صحيحة فصحّح الخطة، وإن كانت الخطة صحيحة فألغِ الزائد من جدول الطفل.', 'If the sessions are right, correct the plan. If the plan is right, cancel the extra ones in the child\'s week.')}</p>
    ${x.c.req ? `<p class="muted">${L('خطته المعدّلة بانتظار اعتماد مديرة البرامج.', 'A changed plan is waiting for the Program Director.')}</p>` : ''}<div class="row">${svPlanLink(x.c, true)}${svWeekLink(x.c)}</div>`;
}
/* all ready answers together, to look through before applying */
function svReview() {
  const R = svGet(); const n = Math.min(SV_MAX, R.ops.length); const D = SD.data; const dbl = (id) => R.dbl.real.find((p) => p.id === id);
  const item = (x) => { const p = dbl(x.id); return `<div class="sv-item"><label><input type="checkbox" data-skip="${esc(x.id)}" checked> <span><b>${svKid(x.c)}</b> <span class="muted">${p ? T(`جلستان في وقت واحد، ${svWhen(p.a.d, p.a.m0)}`, `two sessions at one time, ${svWhen(p.a.d, p.a.m0)}`) : L('جلسات ناقصة', 'missing sessions')}</span></span></label><ul class="sv-lines">${x.lines.map(svLine).join('')}</ul></div>`; };
  const off = [...SV.skip].map((id) => ({ id, c: id.startsWith('fill|') ? D.C[id.slice(5)] : dbl(id)?.c })).filter((x) => x.c);
  return `${svHead(L('كل الحلول الجاهزة', 'All ready answers'), T(`تنخفض الجلسات الناقصة من ${R.short0} إلى ${R.short1}، ضمن الفرق المعتمدة. لا يتغير شيء قبل أن تضغط «طبّق».`, `Missing sessions go from ${R.short0} to ${R.short1}, inside the approved teams. Nothing changes until you press Apply.`))}
    <div class="row sv-scope"><nav class="seg" style="margin:0">${[[0, 'دون نقل جلسات أخرى', 'Move nothing else'], [1, 'مع نقل بعضها', 'Move some']].map(([k, ar, en]) => `<a href="javascript:void 0" data-mv="${k}" class="${+SV.move === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav></div>
    ${n ? R.items.map(item).join('') : `<p>${L('لا حلول جاهزة أخرى هذا الأسبوع.', 'No more ready answers this week.')}</p>`}
    ${off.length ? `<div class="sv-off">${L('استبعدتَ', 'Left out')}: ${off.map((x) => `<button type="button" data-back="${esc(x.id)}">＋ ${svKid(x.c)}</button>`).join('')}</div>` : ''}
    ${n ? `<div class="sv-go">${svScope()}<button class="btn primary" id="svAll">${LI(`طبّق ${sdN(n, 'تغييرًا واحدًا', 'تغييرين', 'تغييرات', 'تغييرًا', '', '')}`, `Apply ${n} ${n === 1 ? 'change' : 'changes'}`)}</button></div>` : ''}`;
}
function svHours() {
  const W = svWorld(); const care = SD.data.staff.filter((s) => SV_CARE.includes(s.role) && sdTherapists().some((x) => x.id === s.id)).map((s) => ({ s, w: W.week(s.id) })).sort((a, b) => a.w - b.w);
  const u = care.length ? Math.round(100 * care.reduce((n, x) => n + Math.min(x.w, SV_WEEK), 0) / (care.length * SV_WEEK)) : 0;
  return `<div class="card sv-free"><p><b>${u}%</b> ${T(`من ساعات المعالجين مستخدمة هذا الأسبوع (${SV_WEEK} ساعة لكل معالج).`, `of therapist hours are used this week (${SV_WEEK} hours each).`)}</p><div>${care.map((x) => `<div><div class="row"><b><bdi>${sdStaff(x.s.id)}</bdi></b><span class="spacer"></span><span class="muted">${x.w < SV_WEEK ? `${svHour(SV_WEEK - x.w)} ${L('متاحة', 'free')}` : L('مكتمل', 'full')}</span></div><div class="sd-meter"><div style="width:${Math.min(100, 100 * x.w / SV_WEEK)}%"></div></div></div>`).join('')}</div></div>`;
}
function svRow(k, x, ready) {
  const tag = (ok, ar, en) => `<i class="${ok ? 'ok' : ''}">${L(ar, en)}</i>`; let name, what, t = '';
  if (k === 'dbl') { name = svKid(x.c); what = `${svWhen(x.p.a.d, x.p.a.m0)}: ${svWho(x.p.a)} ${L('و', 'and ')}${svWho(x.p.b)}`; t = ready.has(x.id) ? tag(1, 'حل جاهز', 'ready') : tag(0, 'قرارك', 'you choose'); }
  if (k === 'short') { name = svKid(x.c); what = T(`محجوز ${x.n} من ${x.p}، تنقصه ${sdSess(x.p - x.n)}`, `${x.n} of ${x.p} booked, ${x.p - x.n} missing`); const n = ready.get(x.id)?.lines.filter((l) => l.k === 'add').length; t = n ? tag(1, `${n} لها وقت`, `${n} can be booked`) : ''; }
  if (k === 'grp') { name = x.g.kids.map(svKid).join(T('، ', ', ')); what = `${x.g.staff.map((s) => `<bdi>${sdStaff(s)}</bdi>`).join(T(' و', ' and '))} · ${x.g.at.length > 1 ? T(sdN(x.g.at.length, '', 'مرتان', 'مرات', 'مرة', '', ''), `${x.g.at.length} times`) : svWhen(x.g.at[0].d, x.g.at[0].m0)}`; }
  if (k === 'out') { name = svNames(x.g.rows); what = `${svWhen(x.g.d, x.g.m0)} · ${x.g.staff.map(sdStaff).join('، ')}`; }
  if (k === 'plan') { name = svKid(x.c); what = x.p ? T(`المحجوز ${x.n}، والخطة ${x.p}`, `${x.n} booked, plan ${x.p}`) : T(`المحجوز ${x.n}، ولا خطة`, `${x.n} booked, no plan`); }
  return `<button type="button" data-prob="${esc(x.id)}" class="${SV.sel === x.id && !SV.review ? 'on' : ''}"><span><b>${name}</b><span>${what}</span></span>${t}</button>`;
}
function svHtml() {
  const P = svProblems(); const R = svGet(); const wks = sdWeeksLeft(); if (!SV.scope || (wks < 2 && SV.scope === 'series')) SV.scope = wks > 1 ? 'series' : 'once';
  if (SV.tab !== 'hours' && !P[SV.tab]?.length) { const was = SV.tab; SV.tab = SV_TABS.find(([k]) => P[k].length)?.[0] || 'hours'; if (was !== SV.tab) SV.show = false; }
  const list = P[SV.tab] || []; let i = list.findIndex((x) => x.id === SV.sel); if (i < 0 && list.length) { i = Math.min(SV.idx || 0, list.length - 1); SV.sel = list[i].id; } SV.idx = Math.max(0, i);
  const ready = new Map(R.items.map((x) => [x.id, x])); const n = Math.min(SV_MAX, R.ops.length); const x = list[SV.idx];
  const detail = SV.review ? svReview() : x ? { dbl: svDetailDbl, short: svDetailShort, grp: svDetailGrp, out: svDetailOut, plan: svDetailPlan }[SV.tab](x) : '';
  return `<div class="sv-top"><nav class="sv-tabs">${SV_TABS.filter(([k]) => P[k].length).map(([k, ar, en]) => `<button type="button" data-tab="${k}" class="${SV.tab === k && !SV.review ? 'on' : ''}">${L(ar, en)} <b>${P[k].length}</b></button>`).join('')}<button type="button" data-tab="hours" class="${SV.tab === 'hours' && !SV.review ? 'on' : ''}">${L('ساعات المعالجين', 'Therapist hours')}</button></nav>
      ${n || SV.skip.size ? `<button type="button" class="btn" id="svRev">${LI(`كل الحلول الجاهزة (${R.items.length})`, `All ready answers (${R.items.length})`)}</button>` : ''}</div>
    ${P.total ? '' : `<div class="card allclear">${L('لا مشكلات في جدول هذا الأسبوع.', 'No problems in this week\'s schedule.')}</div>`}
    ${SV.tab === 'hours' && !SV.review ? svHours() : `<div class="sv-w ${SV.show || SV.review ? 'show' : ''} ${SV.review ? 'solo' : ''}"><div class="sv-list">${list.map((z) => svRow(SV.tab, z, ready)).join('')}</div><section class="sv-d">${detail}</section></div>`}`;
}
function svOps(list) { const wks = sdWeeksLeft(); const s = SV.scope || 'once'; return list.map((o) => (o.op === 'add' ? { ...o, weeks: s === 'series' ? wks : 1 } : { ...o, scope: s })); }
async function svPlanSave(list, msg) {
  const el = $('#sd'); el?.classList.add('wait');
  try { let sent = false; for (const [c, data] of list) { const r = await rpc('student_plan_save', { p_client: c.client_id, p_track: c.track, p_data: data }); sent = sent || r.status === 'sent'; } S.cases = null; await sdReload(); sdSnack(sent ? L('أُرسل إلى مديرة البرامج لاعتماده', 'Sent to the Program Director') : msg); }
  catch (e) { el?.classList.remove('wait'); sdSnack(plErr(e), null, true); }
}
/* Adds a ratio to the plan, on top of what already waits for approval; a wider ratio is never narrowed. */
async function svRatioSave(kids, svc, staff, size, msg) {
  const el = $('#sd'); el?.classList.add('wait');
  try {
    const list = await Promise.all(kids.map(async (c) => { const p = await rpc('student_plan', { p_client: c.client_id, p_track: c.track }); const l = (p.req?.data?.services || p.now.services).map((x) => ({ ...x })); const x = l.find((z) => z.service === svc) || l[0]; if (!x) return null;
      const [s0, k0] = String(x.ratio || '1:1').split(':').map(Number); x.ratio = `${Math.min(3, Math.max(s0, staff))}:${Math.min(6, Math.max(k0, size))}`; return [c, { services: l }]; }));
    await svPlanSave(list.filter(Boolean), msg);
  } catch (e) { el?.classList.remove('wait'); sdSnack(plErr(e), null, true); }
}
function svWire(el) {
  const on = (q, f, ev = 'click') => el.querySelectorAll(q).forEach((x) => x.addEventListener(ev, (e) => f(x, e))); const R = svGet(); const P = svProblems(); const x = (P[SV.tab] || [])[SV.idx];
  const box = el.querySelector('.sv-w'); const phone = matchMedia('(max-width:900px)').matches;
  if (box) box.style.setProperty('--t', `${Math.round(box.getBoundingClientRect().top + scrollY) + 60}px`); // list and answer fill what is left of the window, and scroll inside
  const l = el.querySelector('.sv-list'); if (l) { l.scrollTop = SV.at || 0; l.onscroll = () => { SV.at = l.scrollTop; }; }
  const top = () => { if (phone) $('.sv-w')?.scrollIntoView(); };
  on('[data-tab]', (z) => { SV.tab = z.dataset.tab; SV.sel = null; SV.idx = 0; SV.at = 0; SV.show = SV.review = false; sdPaint(); });
  on('[data-prob]', (z) => { SV.sel = z.dataset.prob; SV.show = true; SV.review = false; sdPaint(); top(); });
  on('[data-svback]', () => { SV.show = SV.review = false; sdPaint(); });
  on('#svRev', () => { SV.review = !SV.review; SV.show = false; sdPaint(); top(); });
  on('[data-mv]', (z) => { SV.move = z.dataset.mv === '1'; sdPaint(); });
  on('[data-svs]', (z) => { SV.scope = z.dataset.svs; sdPaint(); });
  on('[data-skip]', (z) => { SV.skip.add(z.dataset.skip); sdPaint(); }, 'change');
  on('[data-back]', (z) => { SV.skip.delete(z.dataset.back); sdPaint(); });
  const done = () => { SV.show = SV.review = false; };
  on('#svAll', () => { done(); sdApply(svOps(R.ops.slice(0, SV_MAX).map((o) => o.op))); });
  on('[data-dop]', (z) => { const o = svDoubleOpts(x.p)[+z.dataset.dop]; done(); if (o.kind === 'both') svRatioSave([x.c], sdSvcOf(x.p.a)[0], 2, 1, L('حُددت النسبة', 'Ratio set')); else sdApply(svOps(o.ops)); });
  on('[data-fill]', (z) => { const o = svOneChild(x.c)[z.dataset.fill]; done(); sdApply(svOps(o.ops)); });
  on('[data-grp]', () => { done(); svRatioSave(x.g.kids.filter((c) => sdPlan(c)), x.g.svc, x.g.staff.length, x.g.size, L('حُددت النسبة', 'Ratio set')); });
  on('[data-day2]', (z) => { SD.view = 'staff'; sdGo(z.dataset.day2); });
  on('[data-help]', (z) => svTeamAdd(x.c || sdCase(x.g.rows[0].client, x.g.rows[0].track), z.dataset.help));
}
async function svTeamAdd(c, st) {
  const el = $('#sd'); el?.classList.add('wait');
  try { const p = await rpc('student_plan', { p_client: c.client_id, p_track: c.track }); await svPlanSave([[c, { team: [...new Set([...(p.req?.data?.team || p.now.team), st])] }]], L('أُضيف إلى الفريق، والحلول محدّثة', 'Added to the team; the solutions are updated')); }
  catch (e) { el?.classList.remove('wait'); sdSnack(plErr(e), null, true); }
}
