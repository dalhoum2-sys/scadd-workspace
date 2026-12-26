/* SCADD Workspace — the "Solve" place on the schedule desk (v0.37).
   GM, 27 Dec 2026: the Operations Manager should not search for a solution, he should find it ready beside each problem.
   Everything here is worked out on the loaded week, on a copy of the schedule: nothing changes until it is applied,
   and the database (sched_apply) checks every change again. The rules of a suggested session: inside the child's approved
   team, inside the recorded attendance times, never in school time, not over the child's daily limit, and not over the
   therapist's reference load (6 a day, 30 a week). Existing sessions stay where they are unless "with moves" is chosen. */

const SV = { move: false, skip: new Set(), scope: null, all: {} };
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
function svSolve({ move, skip }) {
  const W = svWorld(); const D = SD.data; const before = svShort(W); const items = new Map(); const ops = []; const dbl = svDoubles();
  const push = (id, c, line, op) => { if (!items.has(id)) items.set(id, { id, c, lines: [] }); items.get(id).lines.push(line); ops.push({ id, op }); };
  dbl.real.filter((p) => p.same && p.c.sup && !skip.has(p.id) && p.a.chg !== 'pending' && p.b.chg !== 'pending').forEach((p) => {
    const find = (a) => [...W.apps].find((z) => z.id === a.id); const [x, y] = svDropOrder(p); if (!find(x) || !find(y)) return; // already released by another pair
    if (sdPlan(p.c) - svUniq(W, p.c) > 0) for (const z of [x, y]) { const w = find(z); W.del(w); const { best } = svBest(W, p.c, w.svc, svKnown(p.c)); if (best && !best.join) { W.add({ ...w, staff: [best.staff], d: best.d, m0: best.m0, m1: best.m0 + svLen, moved: true }); return push(p.id, p.c, { k: 'move', rows: [w], from: w, to: best }, svMoveOp([w], best.staff, best.d, best.m0)); } W.add(w); }
    W.del(find(x)); push(p.id, p.c, { k: 'drop', from: x, keep: y }, svDropOp(x));
  });
  const kids = svShort(W).filter((x) => x.c.sup && !skip.has('fill|' + x.c.key)).map(({ c }) => ({ c, known: svKnown(c), need: svNeed(W, c) }));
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
  const stuck = after.filter((x) => !skip.has('fill|' + x.c.key)).map((x) => ({ ...x, ...svWhyStuck(W, x.c, x.p - x.n) }));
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

/* ---------- screen ---------- */
function svGet() { const k = `${SV.move}|${[...SV.skip].sort()}`; if (SV.data !== SD.data) { SV.data = SD.data; SV.all = {}; } return (SV.all[k] = SV.all[k] || svSolve({ move: SV.move, skip: SV.skip })); }
/* How many problems the week has, for the button on the desk and the home card. */
function svCount() { const d = svDoubles(); return { real: d.real.length, groups: d.groups.length, short: svShort(svWorld()) }; }
const svWhen = (d, m) => `${esc(sdDayName(d))} <bdi>${sdHM(m)}</bdi>`;
const svNames = (rows) => rows.map((r) => `<bdi>${sdKid(r.client, r.track)}</bdi>`).join('، ');
const svSvc = (s) => L(...(SD_SVC[s] || SD_SVC.behaviour));
const svHour = (n) => sdN(n, 'ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة', 'hour', 'hours');
function svLine(x) {
  if (x.k === 'add') return `<li class="add"><b>＋</b> ${svWhen(x.to.d, x.to.m0)} · ${sdStaff(x.to.staff)} · ${svSvc(x.to.svc)}${x.to.join ? ` · ${L('ينضم لمجموعة', 'joins a group')}` : ''}</li>`;
  if (x.k === 'drop') return `<li class="drop"><b>−</b> ${svWhen(x.from.d, x.from.m0)} · ${L(`يبقى ${x.keep.staff.map(sdStaff).join('، ')} ويتحرر ${x.from.staff.map(sdStaff).join('، ')}`, `keep ${x.keep.staff.map(sdStaff).join(', ')}, release ${x.from.staff.map(sdStaff).join(', ')}`)}</li>`;
  const f = x.from, t = x.to; const st = f.staff.includes(t.staff) ? '' : ` ${L('مع', 'with')} ${sdStaff(t.staff)}`; const same = f.d === t.d && f.m0 === t.m0;
  return `<li class="move"><b>↔</b> ${x.k === 'shift' ? `${svNames(x.rows)}: ` : ''}${svWhen(f.d, f.m0)} ${f.staff.map(sdStaff).join('، ')} ← ${same ? `${L('الوقت نفسه', 'same time')}` : svWhen(t.d, t.m0)}${st}</li>`.replace('←', LANG === 'en' ? '→' : '←');
}
const svToPD = () => (has('GM', 'PD') ? '' : ` · ${L('يُرسل لمديرة البرامج', 'goes to the Program Director')}`);
function svOptBtn(p, o, i) {
  const s = (a) => a.staff.map(sdStaff).join('، ');
  const t = o.kind === 'move' ? [`${L('انقل', 'Move')} ${s(o.a)} ${L('إلى', 'to')} ${svWhen(o.to.d, o.to.m0)}${o.a.staff.includes(o.to.staff) ? '' : ` ${L('مع', 'with')} ${sdStaff(o.to.staff)}`}`, L('تزيد جلسة للطفل', 'one more session for the child')]
    : o.kind === 'drop' ? [`${L('أبقِ', 'Keep')} ${s(o.keep)}`, `${L('تتحرر ساعة من', 'frees an hour of')} ${s(o.a)}`] : [L('مقصود: معالجان معًا', 'Meant: two therapists together'), `${L('نسبة 2:1 للطفل', 'ratio 2:1 for the child')}${svToPD()}`];
  return `<button type="button" data-dop="${esc(p.id)}#${i}" class="${i ? '' : 'best'}"><b>${t[0]}</b><span>${t[1]}</span></button>`;
}
function svHtml() {
  const R = svGet(); const D = SD.data; const wks = sdWeeksLeft(); if (!SV.scope || (wks < 2 && SV.scope === 'series')) SV.scope = wks > 1 ? 'series' : 'once';
  const care = D.staff.filter((s) => SV_CARE.includes(s.role) && (sdTherapists().some((x) => x.id === s.id))); const W0 = svWorld();
  const util = (W) => { const u = care.reduce((n, s) => n + Math.min(W.week(s.id), SV_WEEK), 0); return care.length ? Math.round(100 * u / (care.length * SV_WEEK)) : 0; };
  const stat = (a, b, ar, en, unit = '') => `<div class="sv-stat"><span>${L(ar, en)}</span><b><bdi>${a}${unit}</bdi>${a !== b ? ` <i>${LANG === 'en' ? '→' : '←'}</i> <em><bdi>${b}${unit}</bdi></em>` : ''}</b></div>`;
  const mixed = R.dbl.real.filter((p) => !p.same || !p.c.sup); const over = D.cases.filter((c) => sdPlan(c) && svUniq(W0, c) > sdPlan(c)); const noPlan = D.cases.filter((c) => !sdPlan(c) && svUniq(W0, c));
  const out = D.groups.filter((g) => g.kind === 'session' && g.d >= sdToday() && !g.pending && ['booked', 'confirmed'].includes(g.status) && g.rows.some((r) => !(r.chg === 'approved' && r.needs === 'team') && sdCase(r.client, r.track) && r.staff.some((s) => !sdCase(r.client, r.track).team.includes(s))));
  const offIds = [...SV.skip].map((id) => ({ id, c: id.startsWith('fill|') ? D.C[id.slice(5)] : R.dbl.real.find((p) => p.id === id)?.c })).filter((x) => x.c);
  const item = (x) => { const dbl = x.id.startsWith('dbl|') ? R.dbl.real.find((p) => p.id === x.id) : null; const adds = x.lines.filter((l) => l.k === 'add').length;
    const n = dbl ? (x.lines[0].k === 'drop' ? L('حجز مزدوج', 'double booking') : L('حجز مزدوج يصبح جلستين', 'double booking becomes two sessions')) : L(`${sdSess(adds)} ناقصة`, `${adds} missing`);
    return `<div class="sv-item"><label><input type="checkbox" data-skip="${esc(x.id)}" checked> <b><bdi>${sdKid(x.c.client_id, x.c.track)}</bdi></b> <span class="muted">${n}</span></label><ul>${x.lines.map(svLine).join('')}</ul>${dbl ? `<details data-alt="${esc(x.id)}"><summary>${L('حلول أخرى', 'Other options')}</summary><div class="sv-btns"></div></details>` : ''}</div>`; };
  const plan = (c, ar, en) => `<a class="btn small" href="#/plan/${c.client_id}/${c.track}">${LI(ar || 'خطة الطالب', en || 'Student plan')}</a>`;
  const why = (x) => { const m = sdSess(x.p - x.n);
    if (x.why === 'sup') return L(`ينقصه ${m}. لا مشرف محدد له.`, `${m} missing. No supervisor is set.`);
    if (x.why === 'none') return L(`ينقصه ${m}. لا أوقات حضور مسجلة له.`, `${m} missing. No attendance times are recorded.`);
    if (x.why === 'hours') return L(`خطته ${x.p}، وأوقات حضوره تتسع لـ${x.cap} فقط.`, `The plan is ${x.p}, but the attendance times hold only ${x.cap}.`);
    if (x.why === 'team') return L(`ينقصه ${m}. لا أحد في فريقه يقدّم: ${Object.keys(x.need).map((s) => T(...SD_SVC[s])).join('، ')}.`, `${m} missing. Nobody in the team gives: ${Object.keys(x.need).map((s) => T(...SD_SVC[s])).join(', ')}.`);
    return L(`ينقصه ${m}. فريقه مشغول في أوقات حضوره.`, `${m} missing. The team is busy at the child's times.`); };
  const nOps = Math.min(SV_MAX, R.ops.length); const sec = (t, n, h, sub) => (n ? `<section class="card sv-sec"><h2>${t} <span class="muted">${n}</span></h2>${sub ? `<p class="muted">${sub}</p>` : ''}${h}</section>` : '');
  const free = care.map((s) => ({ s, w: R.W.week(s.id), n: Math.max(0, SV_WEEK - R.W.week(s.id)), k: R.stuck.map((x) => ({ x, h: x.help.find((h) => h.staff === s.id) })).filter((z) => z.h).sort((a, b) => b.h.n - a.h.n)[0] })).sort((a, b) => b.n - a.n);
  return `<div class="sv-stats">${stat(R.short0, R.short1, 'جلسات ناقصة عن الخطط', 'sessions below the plans')}${stat(R.dbl.real.length, R.dbl.real.length - R.items.filter((x) => x.id.startsWith('dbl|')).length, 'طفل مع معالجَين في ساعة واحدة', 'child with two therapists in one hour')}${stat(util(W0), util(R.W), 'استخدام ساعات المعالجين', 'therapist hours in use', '%')}</div>
    <section class="card sv-main"><div class="row"><h2 style="margin:0">${nOps ? L('حلول جاهزة ضمن الفرق المعتمدة', 'Ready solutions inside the approved teams') : L('لا حلول جاهزة أخرى لهذا الأسبوع', 'No more ready solutions this week')}</h2><span class="spacer"></span>
        <nav class="seg" style="margin:0">${[[0, 'دون نقل جلسات قائمة', 'Move nothing'], [1, 'مع نقل بعض الجلسات', 'Move some sessions']].map(([k, ar, en]) => `<a href="javascript:void 0" data-mv="${k}" class="${+SV.move === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav></div>
      ${nOps ? `<div class="sv-items">${R.items.map(item).join('')}</div>` : ''}
      ${offIds.length ? `<div class="sv-off">${L('استبعدتَ', 'Left out')}: ${offIds.map((x) => `<button type="button" data-back="${esc(x.id)}">＋ <bdi>${sdKid(x.c.client_id, x.c.track)}</bdi></button>`).join('')}</div>` : ''}
      ${nOps ? `<div class="sv-go"><button class="btn primary" id="svAll">${LI(`اعتمد الكل: ${sdN(nOps, 'تغيير واحد', 'تغييران', 'تغييرات', 'تغييرًا', 'change', 'changes')}`, `Apply all: ${nOps} ${nOps === 1 ? 'change' : 'changes'}`)}</button>
        ${wks > 1 ? `<nav class="seg" style="margin:0">${[['series', 'كل أسبوع', 'Every week'], ['once', 'هذا الأسبوع فقط', 'This week only']].map(([k, ar, en]) => `<a href="javascript:void 0" data-svs="${k}" class="${SV.scope === k ? 'on' : ''}">${L(ar, en)}</a>`).join('')}</nav>` : ''}
        <span class="muted">${L('ألغِ علامة أي حل لا يناسبك، فيُعاد الحساب دونه. يمكنك التراجع بعد التطبيق.', 'Untick anything you do not want and the rest is worked out again. You can undo after applying.')}</span></div>` : ''}</section>
    <div class="sv-cols"><div>
    ${sec(L('تحتاج اختيارك', 'Your choice'), mixed.length, `<div class="sv-list">${mixed.map((p) => `<div class="sv-pick"><div><b><bdi>${sdKid(p.c.client_id, p.c.track)}</bdi></b> <span class="muted">${svWhen(p.a.d, p.a.m0)} · ${p.a.staff.map(sdStaff).join('، ')} (${svSvc(sdSvcOf(p.a)[0])}) ${L('و', 'and ')}${p.b.staff.map(sdStaff).join('، ')} (${svSvc(sdSvcOf(p.b)[0])})${p.c.req ? ` · ${L('خطته المعدّلة بانتظار الاعتماد', 'its changed plan is waiting')}` : ''}</span></div><div class="sv-btns">${svDoubleOpts(p).map((o, i) => svOptBtn(p, o, i)).join('')}</div></div>`).join('')}</div>`, L('خدمتان مختلفتان في ساعة واحدة: قد تكون جلسة مشتركة أو خطأ في الحجز.', 'Two different services in one hour: a joint session or a booking mistake.'))}
    ${sec(L('مجموعات بمعالجَين', 'Groups with two therapists'), R.dbl.groups.length, `<div class="sv-list">${R.dbl.groups.map((g) => { const wait = g.kids.every((c) => c.req); return `<div class="sv-pick"><div><b>${g.kids.map((c) => `<bdi>${sdKid(c.client_id, c.track)}</bdi>`).join('، ')}</b><br><span class="muted">${g.staff.map(sdStaff).join('، ')} · ${g.at.map((x) => svWhen(x.d, x.m0)).join('، ')}</span></div>${wait ? `<span class="muted">${L('أُرسلت النسبة، بانتظار مديرة البرامج', 'Ratio sent, waiting for the Program Director')}</span>` : `<div class="sv-btns"><button type="button" class="best" data-grp="${esc(g.id)}"><b>${L(`اعتمد النسبة ${g.staff.length}:${g.size}`, `Set the ratio ${g.staff.length}:${g.size}`)}</b><span>${L('معالجون : أطفال', 'therapists : children')}${svToPD()}</span></button></div>`}</div>`; }).join('')}</div>`, L('الأطفال أنفسهم مع المعالجين أنفسهم، فالأغلب أنها مقصودة. حدّد نسبتها مرة واحدة فلا تظهر تعارضًا بعدها.', 'The same children with the same therapists, so probably meant. Set the ratio once and it stops showing as a clash.'))}
    ${sec(L('لا يحلها الجدول', 'The schedule cannot solve these'), R.stuck.length, `<div class="sv-list">${R.stuck.map((x) => `<div class="sv-pick"><div><b><bdi>${sdKid(x.c.client_id, x.c.track)}</bdi></b> <span class="muted">${why(x)}</span></div><div class="sv-btns row">${x.c.req ? `<span class="muted">${L('خطة معدّلة بانتظار الاعتماد', 'a changed plan is waiting')}</span>` : x.help.slice(0, 2).map((h) => `<button type="button" data-help="${x.c.key}|${h.staff}"><b>${L('أضف', 'Add')} ${sdStaff(h.staff)}</b><span>${L(`يعطيه ${sdSess(h.n)} ${T(...SD_SVC[h.svc])}`, `gives ${h.n} ${SD_SVC[h.svc][1]}`)}${svToPD()}</span></button>`).join('')}${plan(x.c)}</div></div>`).join('')}</div>`, L('تحتاج تعديل الخطة أو أوقات الحضور أو الفريق.', 'They need a change to the plan, the attendance times or the team.'))}
    ${sec(L('جلسات مع معالج خارج الفريق', 'Sessions with someone outside the team'), out.length, `<div class="sv-list">${out.map((g) => `<div class="sv-pick"><div><b>${svNames(g.rows)}</b> <span class="muted">${svWhen(g.d, g.m0)} · ${g.staff.map(sdStaff).join('، ')}</span></div><div class="sv-btns row"><button type="button" class="btn small" data-one="${g.rows[0].id}">${LI('اختر بديلًا', 'Choose another')}</button></div></div>`).join('')}</div>`)}
    </div><div>
    ${sec(L('المحجوز لا يطابق الخطة', 'Bookings above the plan'), over.length + noPlan.length, `<div class="sv-list">${[...over, ...noPlan].map((c) => `<div class="sv-pick row"><span><b><bdi>${sdKid(c.client_id, c.track)}</bdi></b> <span class="muted">${sdPlan(c) ? L(`الخطة ${sdPlan(c)}، المحجوز ${svUniq(W0, c)}`, `plan ${sdPlan(c)}, booked ${svUniq(W0, c)}`) : L(`لا خطة، المحجوز ${svUniq(W0, c)}`, `no plan, booked ${svUniq(W0, c)}`)}</span></span><span class="spacer"></span>${plan(c)}</div>`).join('')}</div>`, L('الأغلب أن الخطة المسجلة قديمة. صحّحها ليصحّ كل ما بعدها.', 'The recorded plan is probably out of date. Correct it so everything after it is right.'))}
    ${sec(L('ساعات المعالجين', 'Therapist hours'), free.length, `<div class="sv-free">${free.map((x) => `<div><div class="row"><b>${sdStaff(x.s.id)}</b><span class="spacer"></span><span class="muted">${x.n ? `${svHour(x.n)} ${L('متاحة', 'free')}` : L('مكتمل', 'full')}</span></div><div class="sd-meter"><div style="width:${Math.min(100, 100 * x.w / SV_WEEK)}%"></div></div>${x.n && x.k ? `<span class="muted">${L('الأنسب', 'Best for')}: <bdi>${sdKid(x.k.x.c.client_id, x.k.x.c.track)}</bdi>، ${sdSess(x.k.h.n)} ${L('إن أُضيف لفريقه', 'if added to the team')}</span>` : ''}</div>`).join('')}</div>`, L(`بعد الحلول الجاهزة، من ${SV_WEEK} ساعة في الأسبوع.`, `After the ready solutions, out of ${SV_WEEK} hours a week.`))}
    </div></div>`;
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
  const on = (q, f, ev = 'click') => el.querySelectorAll(q).forEach((x) => x.addEventListener(ev, (e) => f(x, e))); const R = svGet();
  on('[data-mv]', (x) => { SV.move = x.dataset.mv === '1'; sdPaint(); });
  on('[data-svs]', (x) => { SV.scope = x.dataset.svs; sdPaint(); });
  on('[data-skip]', (x) => { SV.skip.add(x.dataset.skip); sdPaint(); }, 'change');
  on('[data-back]', (x) => { SV.skip.delete(x.dataset.back); sdPaint(); });
  on('#svAll', () => sdApply(svOps(R.ops.slice(0, SV_MAX).map((o) => o.op))));
  const wireD = (box) => box.querySelectorAll('[data-dop]').forEach((b) => b.onclick = () => { const [id, i] = b.dataset.dop.split('#'); const p = R.dbl.real.find((z) => z.id === id); const o = svDoubleOpts(p)[+i];
    if (o.kind === 'both') return svRatioSave([p.c], sdSvcOf(p.a)[0], 2, 1, L('حُددت النسبة', 'Ratio set')); sdApply(svOps(o.ops)); });
  on('[data-alt]', (x) => { const b = x.querySelector('.sv-btns'); if (!x.open || b.innerHTML) return; const p = R.dbl.real.find((z) => z.id === x.dataset.alt); b.innerHTML = svDoubleOpts(p).map((o, i) => svOptBtn(p, o, i)).join(''); wireD(b); }, 'toggle');
  el.querySelectorAll('.sv-list').forEach(wireD);
  on('[data-grp]', (x) => { const g = R.dbl.groups.find((z) => z.id === x.dataset.grp); svRatioSave(g.kids.filter((c) => sdPlan(c)), g.svc, g.staff.length, g.size, L('حُددت النسبة', 'Ratio set')); });
  on('[data-help]', (x) => { const p = x.dataset.help.split('|'); const st = p.pop(); const c = SD.data.C[p.join('|')]; svTeamAdd(c, st); });
}
async function svTeamAdd(c, st) {
  const el = $('#sd'); el?.classList.add('wait');
  try { const p = await rpc('student_plan', { p_client: c.client_id, p_track: c.track }); await svPlanSave([[c, { team: [...new Set([...(p.req?.data?.team || p.now.team), st])] }]], L('أُضيف إلى الفريق، والحلول محدّثة', 'Added to the team; the solutions are updated')); }
  catch (e) { el?.classList.remove('wait'); sdSnack(plErr(e), null, true); }
}
