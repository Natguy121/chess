// Elemental Chess rules. Pure logic: no DOM, no Three.js, no clocks.
//
// Squares are 0..63 (a1 = 0, h8 = 63). A piece is
//   { id, t: 'p|n|b|r|q|k', c: 'w|b', caps, evo, used, spent, moved }
// evo: evolved.  used: once-per-game power gone.  spent: broken Stone Pawn, never evolves again.
//
// Fire and frost are set by one side and last exactly for the other side's next turn:
//   state.fire   = { sq, by } | null      state.frozen = [piece ids]
// Every completed turn replaces both, so nothing ever outlives its turn.

export const NAMES = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
export const EVO = { p: 'Stone Pawn', n: 'Lightning Knight', b: 'Shadow Bishop', r: 'Ice Rook', q: 'Fire Queen', k: 'Wind King' };
export const NEED = { p: 2, n: 2, b: 2, r: 2, q: 3, k: 1 };
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const file = s => s & 7;
export const rank = s => s >> 3;
export const at = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f);
export const name = s => 'abcdefgh'[file(s)] + (rank(s) + 1);
export const sq = n => at(n.charCodeAt(0) - 97, +n[1] - 1);
export const other = c => (c === 'w' ? 'b' : 'w');
export const isDark = s => (file(s) + rank(s)) % 2 === 0;
export const need = (s, t) => (s.quick ? 1 : NEED[t]);

const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const ALL = [...ORTH, ...DIAG];
const HOPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const SLIDE = { b: DIAG, r: ORTH, q: ALL };
const step = (s, [df, dr]) => at(file(s) + df, rank(s) + dr);

export function fromFEN(fen, opts = {}) {
  const [rows, turn = 'w', rights = '-', ep = '-'] = fen.split(' ');
  const s = {
    b: Array(64).fill(null), turn, ep: ep === '-' ? -1 : sq(ep), fire: null, frozen: [], jump: null,
    half: 0, ply: 0, quick: !!opts.quick, plain: !!opts.plain, seen: {}, result: null,
  };
  let id = 1;
  rows.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      const t = ch.toLowerCase(), c = ch === t ? 'b' : 'w', q = at(f++, 7 - i);
      const home = c === 'w' ? 0 : 7;
      let moved = false;
      if (t === 'p') moved = rank(q) !== (c === 'w' ? 1 : 6);
      if (t === 'k') moved = !(q === at(4, home) && /[kq]/i.test(rights));
      if (t === 'r') moved = !['k', 'q'].some(w => q === at(w === 'k' ? 7 : 0, home) && rights.includes(c === 'w' ? w.toUpperCase() : w));
      s.b[q] = { id: id++, t, c, caps: 0, evo: false, used: false, spent: false, moved };
    }
  });
  s.seen[key(s)] = 1;
  return s;
}
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
export const newGame = opts => fromFEN(START, opts);

export function kingSq(s, c) {
  for (let i = 0; i < 64; i++) { const p = s.b[i]; if (p && p.t === 'k' && p.c === c) return i; }
  return -1;
}
export const find = (s, id) => s.b.findIndex(p => p && p.id === id);

/** Could side `by` capture on `target` on its next turn? Its frozen pieces can't, and enemy fire blocks its sliders. */
export function attackers(s, target, by) {
  const out = [], ok = p => !s.frozen.includes(p.id);
  const wall = s.fire && s.fire.by !== by ? s.fire.sq : -1;
  const near = (list, t) => { for (const d of list) { const q = step(target, d), p = q >= 0 && s.b[q]; if (p && p.c === by && p.t === t && ok(p)) out.push(q); } };
  near(HOPS, 'n'); near(ALL, 'k');
  const dr = by === 'w' ? -1 : 1;
  near([[1, dr], [-1, dr]], 'p');
  for (const d of ALL) {
    const diag = d[0] && d[1];
    for (let q = step(target, d); q >= 0; q = step(q, d)) {
      if (q === wall) break;
      const p = s.b[q];
      if (!p) continue;
      if (p.c === by && (p.t === 'q' || p.t === (diag ? 'b' : 'r')) && ok(p)) out.push(q);
      break;
    }
  }
  return out;
}
export const attacked = (s, target, by) => attackers(s, target, by).length > 0;
export const inCheck = (s, c) => { const k = kingSq(s, c); return k >= 0 && attacked(s, k, other(c)); };

/** Where the Wind King's push would send each neighbour. */
export function windPushes(s, from) {
  const out = [];
  for (const d of ALL) {
    const q = step(from, d), p = q >= 0 && s.b[q];
    if (!p) continue;
    const to = step(q, d);
    if (to < 0 || s.b[to] || burning(s, to, s.b[from].c)) continue;
    if (p.t === 'p' && (rank(to) === 0 || rank(to) === 7)) continue;
    out.push({ id: p.id, from: q, to });
  }
  return out;
}
/** Is this square on fire for side c? */
export const burning = (s, q, c) => !!s.fire && s.fire.sq === q && s.fire.by !== c;

function pseudo(s, from) {
  const p = s.b[from], out = [];
  if (!p || p.c !== s.turn || s.result) return out;
  const c = p.c, foe = other(c);
  if (s.jump) {
    if (p.id !== s.jump) return out;
    for (const d of HOPS) { const to = step(from, d); if (to >= 0 && !s.b[to] && !burning(s, to, c)) out.push({ k: 'jump', from, to }); }
    out.push({ k: 'skip', from, to: from });
    return out;
  }
  if (s.frozen.includes(p.id)) return out;
  const add = (to, x) => {
    const v = s.b[to], m = { k: 'move', from, to, ...x };
    if (v) { m.cap = to; if (v.t === 'p' && v.evo) m.bounce = true; }
    out.push(m);
  };
  const free = to => to >= 0 && !burning(s, to, c) && !(s.b[to] && (s.b[to].c === c || s.b[to].t === 'k'));

  if (p.t === 'p') {
    const dr = c === 'w' ? 1 : -1, last = c === 'w' ? 7 : 0;
    const push = (to, x) => {
      const bounce = s.b[to] && s.b[to].t === 'p' && s.b[to].evo;
      if (rank(to) === last && !bounce) for (const promo of 'qrbn') add(to, { ...x, promo }); else add(to, x);
    };
    const one = step(from, [0, dr]);
    if (one >= 0 && !s.b[one] && !burning(s, one, c)) {
      push(one);
      const two = step(one, [0, dr]);
      if (!p.moved && two >= 0 && !s.b[two] && !burning(s, two, c)) add(two, { dbl: true });
    }
    for (const df of [-1, 1]) {
      const to = step(from, [df, dr]);
      if (!free(to)) continue;
      if (s.b[to]) push(to);
      else if (to === s.ep) {
        const cap = at(file(to), rank(from)), v = s.b[cap];
        if (v && v.t === 'p' && v.c === foe) { const m = { ep: true, cap }; if (v.evo) m.bounce = true; add(to, m); }
      }
    }
  } else if (p.t === 'n' || p.t === 'k') {
    for (const d of p.t === 'n' ? HOPS : ALL) { const to = step(from, d); if (free(to)) add(to); }
  } else {
    for (const d of SLIDE[p.t]) for (let to = step(from, d); free(to); to = step(to, d)) { add(to); if (s.b[to]) break; }
  }

  if (p.t === 'k' && !p.moved && !attacked(s, from, foe)) {
    for (const [rf, kf, nf] of [[7, 6, 5], [0, 2, 3]]) {
      const r = rank(from), rs = at(rf, r), rook = s.b[rs];
      if (!rook || rook.t !== 'r' || rook.c !== c || rook.moved || s.frozen.includes(rook.id)) continue;
      let ok = true;
      for (let f = Math.min(rf, 4) + 1; f < Math.max(rf, 4); f++) if (s.b[at(f, r)] || burning(s, at(f, r), c)) ok = false;
      if (ok && !attacked(s, at(nf, r), foe) && !attacked(s, at(kf, r), foe)) add(at(kf, r), { castle: { from: rs, to: at(nf, r) } });
    }
  }
  if (p.t === 'k' && p.evo && !p.used && windPushes(s, from).length) out.push({ k: 'wind', from, to: from });
  if (p.t === 'b' && p.evo && !p.used)
    for (let to = 0; to < 64; to++) if (!s.b[to] && isDark(to) !== isDark(from) && !burning(s, to, c)) out.push({ k: 'tele', from, to });
  return out;
}

/** Perform a move without checking it. Returns { s, ev }: the new state and what happened, for animation. */
export function apply(s0, m) {
  const s = { ...s0, b: s0.b.slice(), ep: -1, half: s0.half + 1, ply: s0.ply + 1, jump: null }, ev = [];
  const set = (q, p, x) => (s.b[q] = { ...p, ...x });
  const p = s.b[m.from], c = p.c;
  let fire = null, frozen = [];
  const finish = () => { s.fire = fire; s.frozen = frozen; s.turn = other(c); return { s, ev }; };

  if (m.k === 'skip') { s.half = s0.half; return finish(); }
  if (m.k === 'jump') {
    s.b[m.from] = null; set(m.to, p); s.half = s0.half;
    ev.push({ e: 'move', id: p.id, from: m.from, to: m.to, jump: true });
    return finish();
  }
  if (m.k === 'wind') {
    const pushes = windPushes(s0, m.from);
    for (const u of pushes) s.b[u.from] = null;
    for (const u of pushes) set(u.to, s0.b[u.from], { moved: true });
    set(m.from, p, { used: true });
    ev.push({ e: 'wind', id: p.id, sq: m.from, pushes });
    s.half = 0;
    return finish();
  }
  if (m.k === 'tele') {
    s.b[m.from] = null; set(m.to, p, { used: true }); s.half = 0;
    ev.push({ e: 'tele', id: p.id, from: m.from, to: m.to });
    return finish();
  }

  const victim = m.cap !== undefined ? s.b[m.cap] : null;
  if (victim) {
    s.half = 0;
    ev.push({ e: 'shoot', id: p.id, from: m.from, at: m.cap, victim: victim.id, bounce: !!m.bounce });
    if (m.bounce) { set(m.cap, victim, { evo: false, spent: true }); return finish(); }
    s.b[m.cap] = null;
  }
  if (p.t === 'p') s.half = 0;
  if (m.dbl) s.ep = (m.from + m.to) / 2;
  s.b[m.from] = null;
  let q = { ...p, moved: true };
  ev.push({ e: 'move', id: p.id, from: m.from, to: m.to });
  if (m.castle) {
    const rook = s.b[m.castle.from];
    s.b[m.castle.from] = null; set(m.castle.to, rook, { moved: true });
    ev.push({ e: 'castle', id: rook.id, from: m.castle.from, to: m.castle.to });
  }
  if (m.promo) {
    q = { ...q, t: m.promo, caps: 0, evo: false, used: false, spent: false };
    ev.push({ e: 'promote', id: p.id, sq: m.to, t: m.promo });
  } else if (victim) {
    q.caps++;
    if (!s.plain && !q.evo && !q.spent && q.caps >= need(s, q.t)) { q.evo = true; ev.push({ e: 'evolve', id: p.id, sq: m.to, t: q.t }); }
  }
  s.b[m.to] = q;

  // Powers use p, the piece as it was before this move: evolving now means the power waits for the next move.
  if (p.evo && p.t === 'q') { fire = { sq: m.from, by: c }; ev.push({ e: 'burn', sq: m.from }); }
  const ice = p.evo && p.t === 'r' ? m.to : m.castle && s.b[m.castle.to].evo ? m.castle.to : -1;
  if (ice >= 0) {
    for (const d of ORTH) { const n = step(ice, d), v = n >= 0 && s.b[n]; if (v && v.c !== c && v.t !== 'k') frozen.push(v.id); }
    if (frozen.length) ev.push({ e: 'freeze', sq: ice, ids: frozen });
  }
  if (p.evo && p.t === 'n' && victim) { s.jump = p.id; return { s, ev }; }
  return finish();
}

export function legalFrom(s, from) {
  const p = s.b[from];
  return pseudo(s, from).filter(m => { const n = apply(s, m).s; return !attacked(n, kingSq(n, p.c), other(p.c)); });
}
export function legal(s) {
  const out = [];
  for (let i = 0; i < 64; i++) if (s.b[i] && s.b[i].c === s.turn) out.push(...legalFrom(s, i));
  return out;
}

export function key(s) {
  let k = s.turn;
  for (let i = 0; i < 64; i++) {
    const p = s.b[i];
    k += p ? (p.c === 'w' ? p.t.toUpperCase() : p.t) + (p.evo ? '*' : '') + (p.used ? '!' : '') + (p.spent ? '~' : '') + (p.caps || '') + ('pkr'.includes(p.t) && !p.moved ? '^' : '') : '.';
  }
  let ep = '';
  if (s.ep >= 0 && s.b.some((p, i) => p && p.t === 'p' && pseudo(s, i).some(m => m.ep))) ep = name(s.ep);
  return k + '|' + ep + '|' + (s.fire ? s.fire.sq + s.fire.by : '') + '|' + s.frozen.map(id => find(s, id)).sort().join();
}

const same = (a, b) => a.k === b.k && a.from === b.from && a.to === b.to && (a.promo || '') === (b.promo || '');

/** Play a legal move and settle the result. Throws on an illegal move. */
export function play(s0, m) {
  const real = s0.result ? null : legalFrom(s0, m.from).find(x => same(x, m));
  if (!real) throw new Error('Illegal move ' + JSON.stringify(m));
  let { s, ev } = apply(s0, real);
  if (s.jump) {
    if (legalFrom(s, m.to).some(x => x.k === 'jump')) return { s, ev, m: real };
    s = apply(s, { k: 'skip', from: m.to, to: m.to }).s;      // nowhere to jump: the turn just ends
  }
  const k = key(s);
  s.seen = { ...(s.half ? s0.seen : {}), [k]: ((s.half && s0.seen[k]) || 0) + 1 };
  const check = inCheck(s, s.turn);
  if (check) ev.push({ e: 'check', sq: kingSq(s, s.turn) });
  if (s.b.filter(Boolean).length === 2) s.result = { win: null, why: 'Only the kings are left' };
  else if (!legal(s).length) s.result = check ? { win: s0.turn, why: 'Checkmate' } : { win: null, why: 'Stalemate' };
  else if (s.seen[k] >= 3) s.result = { win: null, why: 'Same position three times' };
  else if (s.half >= 100) s.result = { win: null, why: 'Fifty moves without progress' };
  return { s, ev, m: real };
}

/** Captured pieces (by the side that took them) and material lead, from the pieces missing or promoted. */
export function material(s) {
  const pts = { w: 0, b: 0 };
  for (const p of s.b) if (p) pts[p.c] += VALUE[p.t];
  return { w: pts.w - pts.b, b: pts.b - pts.w };
}
