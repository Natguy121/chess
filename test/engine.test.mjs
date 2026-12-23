import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/engine.js';
const { sq, name } = E;

// "e4" helper: board from FEN plus overrides { e4: {evo:true} }
const pos = (fen, over = {}, x = {}) => {
  const s = E.fromFEN(fen, x);
  for (const [k, v] of Object.entries(over)) Object.assign(s.b[sq(k)], v);
  return s;
};
const mv = (s, txt, k = 'move') => {
  const m = { k, from: sq(txt.slice(0, 2)), to: sq(txt.slice(2, 4)) };
  if (txt[4]) m.promo = txt[4];
  return E.play(s, m);
};
const go = (s, ...list) => { for (const t of list) s = (Array.isArray(t) ? mv(s, ...t) : mv(s, t)).s; return s; };
const dests = (s, from, k = 'move') => E.legalFrom(s, sq(from)).filter(m => m.k === k).map(m => name(m.to)).sort();
const P = (s, q) => s.b[sq(q)];

const perft = (s, d) => { if (!d) return 1; let n = 0; for (const m of E.legal(s)) n += d === 1 ? 1 : perft(E.apply(s, m).s, d - 1); return n; };
const o = { plain: true };
test('perft: standard rules match published node counts', () => {
  assert.equal(perft(E.newGame(o), 4), 197281);
  assert.equal(perft(E.fromFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -', o), 3), 97862);
  assert.equal(perft(E.fromFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -', o), 5), 674624);
  assert.equal(perft(E.fromFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -', o), 4), 422333);
  assert.equal(perft(E.fromFEN('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -', o), 3), 62379);
});

test('checkmate, stalemate, draws', () => {
  const s = go(E.newGame(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
  assert.deepEqual(s.result, { win: 'b', why: 'Checkmate' });
  assert.throws(() => mv(s, 'e2e4'));
  assert.equal(go(pos('7k/8/5K2/6Q1/8/8/8/8 w - -'), 'g5g6').result.why, 'Stalemate');
  const d = go(pos('8/8/8/3k4/4P3/8/8/K7 b - -'), 'd5e4');
  assert.equal(d.result.win, null); assert.match(d.result.why, /kings/);
  assert.equal(go(pos('8/8/8/3k4/4P3/8/8/KN6 b - -'), 'd5e4').result, null, 'only two bare kings is a draw');
  const r = go(E.newGame(), 'g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8');
  assert.match(r.result.why, /three/);
});

test('castling, en passant and promotion through play()', () => {
  const s = go(pos('r3k2r/8/8/8/8/8/8/R3K2R w KQkq -'), 'e1g1', 'e8c8');
  assert.equal(P(s, 'f1').t, 'r'); assert.equal(P(s, 'd8').t, 'r');
  assert.ok(!dests(pos('4k3/8/8/8/5r2/8/8/4K2R w K -'), 'e1').includes('g1'), 'not through check');
  const e = go(E.newGame(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6');
  assert.equal(P(e, 'd5'), null); assert.equal(P(e, 'd6').caps, 1, 'en passant counts as a capture');
  assert.ok(!dests(go(E.newGame(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'a2a3', 'a6a5'), 'e5').includes('d6'), 'en passant expires');
  const m = E.legalFrom(pos('1n2k3/P7/8/8/8/8/8/4K3 w - -'), sq('a7'));
  assert.equal(m.length, 8);
  for (const t of 'qrbn') {
    const q = P(go(pos('1n2k3/P7/8/8/8/8/8/4K3 w - -', { a7: { caps: 1 } }), 'a7b8' + t), 'b8');
    assert.deepEqual([q.t, q.caps, q.evo], [t, 0, false], 'promoted piece starts fresh');
  }
  assert.equal(P(go(pos('1n2k3/P7/8/8/8/8/8/4K3 w - -', { a7: { evo: true, caps: 2 } }), 'a7a8q'), 'a8').evo, false);
});

test('evolution thresholds', () => {
  for (const [t, n] of Object.entries({ P: 2, N: 2, B: 2, R: 2, Q: 3, K: 1 })) {
    for (const quick of [false, true]) {
      const need = quick ? 1 : n;
      for (const caps of [0, need - 1]) {
        const from = t === 'N' ? 'c3' : 'c4';
        const f = { P: '7k/8/8/3n4/2P5/8/8/', N: '7k/8/8/3n4/8/2N5/8/', B: '7k/8/8/3n4/2B5/8/8/', R: '7k/8/8/8/2Rn4/8/8/', Q: '7k/8/8/3n4/2Q5/8/8/', K: '7k/8/8/3n4/2K5/8/8/8 w - -' }[t];
        const s = pos(t === 'K' ? f : f + '7K w - -', { [from]: { caps } }, { quick });
        const to = t === 'R' ? 'd4' : 'd5';
        const q = P(go(s, from + to), to);
        assert.equal(q.evo, caps + 1 >= need, `${t} quick=${quick} caps=${caps}`);
      }
    }
  }
});

test('Stone Pawn survives one attack, attacker stays and loses the turn', () => {
  const s = pos('4k3/8/8/3p4/8/4N3/8/4K3 w - -', { d5: { evo: true, caps: 2 } });
  const a = mv(s, 'e3d5');
  assert.equal(a.s.turn, 'b'); assert.equal(P(a.s, 'e3').t, 'n'); assert.equal(P(a.s, 'e3').caps, 0);
  assert.deepEqual([P(a.s, 'd5').evo, P(a.s, 'd5').spent], [false, true]);
  assert.ok(a.ev.some(e => e.e === 'shoot' && e.bounce));
  const b = go(a.s, 'e8e7', 'e3d5'); assert.equal(P(b, 'd5').t, 'n', 'second attack takes it');
  const c = go(pos('4k3/8/8/3p4/2N5/8/8/4K3 b - -', { d5: { spent: true, caps: 2 } }), 'd5c4');
  assert.equal(P(c, 'c4').evo, false, 'never evolves again');
  // armour is up on the very next enemy turn
  const d = go(pos('4k3/8/8/2p5/3N4/4N3/8/4K3 b - -', { c5: { caps: 1 } }), 'c5d4'); assert.ok(P(d, 'd4').evo);
  // attacking a checking Stone Pawn does not get the king out of check
  const e = pos('4k3/8/8/8/8/8/3p4/4K3 w - -', { d2: { evo: true } });
  assert.ok(!dests(e, 'e1').includes('d2')); assert.ok(E.inCheck(e, 'w'));
  // a king may hit a guarded stone pawn: it does not move
  assert.ok(dests(pos('4k3/8/8/6b1/8/8/3p4/3K4 w - -', { d2: { evo: true } }), 'd1').includes('d2'));
  // evolved attackers get no power from a bounce
  const q = mv(pos('4k3/8/8/3p4/8/3Q4/8/4K3 w - -', { d5: { evo: true }, d3: { evo: true } }), 'd3d5').s; assert.equal(q.fire, null);
  const n = mv(pos('4k3/8/8/3p4/8/4N3/8/4K3 w - -', { d5: { evo: true }, e3: { evo: true } }), 'e3d5').s; assert.equal(n.jump, null);
  const r = mv(pos('4k3/8/8/8/3p4/n2R4/8/4K3 w - -', { d4: { evo: true }, d3: { evo: true } }), 'd3d4').s; assert.deepEqual(r.frozen, []);
});

test('Lightning Knight jumps again after a capture', () => {
  const f = '4k3/8/8/3p4/8/4N3/8/4K3 w - -';
  const fresh = mv(pos(f, { e3: { caps: 1 } }), 'e3d5'); assert.equal(fresh.s.turn, 'b', 'power waits for the next move'); assert.ok(P(fresh.s, 'd5').evo);
  const s = mv(pos(f, { e3: { evo: true } }), 'e3d5').s;
  assert.equal(s.turn, 'w'); assert.deepEqual(dests(s, 'e1'), [], 'only the knight may act');
  assert.deepEqual(dests(s, 'd5', 'jump'), ['b4', 'b6', 'c3', 'c7', 'e3', 'e7', 'f4', 'f6']);
  const j = mv(s, 'd5f6', 'jump').s; assert.equal(j.turn, 'b'); assert.ok(E.inCheck(j, 'b')); assert.equal(j.jump, null);
  assert.equal(mv(s, 'd5d5', 'skip').s.turn, 'b');
  assert.equal(mv(pos('4k3/8/8/8/8/4N3/8/4K3 w - -', { e3: { evo: true } }), 'e3d5').s.turn, 'b', 'no capture, no jump');
  // occupied squares and pins
  const p = mv(pos('4k3/8/8/3p4/1p6/4N3/8/4K3 w - -', { e3: { evo: true } }), 'e3d5').s; assert.ok(!dests(p, 'd5', 'jump').includes('b4'));
  const pin = mv(pos('4r2k/8/8/8/4p3/2N5/8/4K3 w - -', { c3: { evo: true } }), 'c3e4').s;
  assert.equal(pin.turn, 'b', 'jump would expose the king, so the turn ends');
});

test('Shadow Bishop teleports once to the other colour', () => {
  const s = pos('4k3/8/8/8/8/8/8/2B1K3 w - -', { c1: { evo: true } });
  const t = dests(s, 'c1', 'tele');
  assert.ok(t.length === 31 && t.every(q => !E.isDark(sq(q))));      // 32 light squares minus e8
  const a = mv(s, 'c1d5', 'tele').s; assert.equal(a.turn, 'b'); assert.ok(P(a, 'd5').used);
  assert.deepEqual(dests(go(a, 'e8e7'), 'd5', 'tele'), []);
  assert.deepEqual(dests(pos('4k3/8/8/8/8/8/8/2B1K3 w - -'), 'c1', 'tele'), []);
  // teleport can be the only answer to a check, so it is not mate; and a pinned bishop cannot leave
  const m = pos('3k4/8/8/8/8/8/PPP5/1KB4r w - -', { c1: { evo: true } }); assert.deepEqual(dests(m, 'c1', 'tele'), ['d1', 'f1'], 'pinned: may only land on the pin line');
  const b = pos('r6k/8/8/8/8/8/1P3n2/KB6 w - -', { b1: { evo: true } });
  assert.ok(E.inCheck(b, 'w')); assert.ok(dests(b, 'b1', 'tele').includes('a3') || dests(b, 'b1', 'tele').includes('a5'));
});

test('Ice Rook freezes orthogonal enemies for one turn', () => {
  const s = pos('4k3/8/3p4/2n1p3/2b5/8/8/3RK3 w - -', { d1: { evo: true } });
  const a = mv(s, 'd1d5').s;
  assert.deepEqual(a.frozen.map(i => name(E.find(a, i))).sort(), ['c5', 'd6', 'e5']);
  assert.deepEqual(dests(a, 'c5'), []); assert.ok(dests(a, 'c4').includes('d5'), 'diagonal piece is free');
  const b = go(a, 'e8f8'); assert.deepEqual(b.frozen, []); assert.ok(dests(go(b, 'e1f2'), 'c5').length, 'thaws after one turn');
  // king not frozen
  assert.deepEqual(mv(pos('8/8/8/3k4/8/8/8/2R1K3 w - -', { c1: { evo: true } }), 'c1c5').s.frozen, []);
  // a frozen checker gives no check now, but does once thawed
  const c = pos('7k/8/8/8/4r3/8/8/R3K3 w - -', { a1: { evo: true } }); assert.ok(E.inCheck(c, 'w'));
  const e = pos('7k/8/8/8/3Rr3/8/8/4K3 w - -', { d4: { evo: true } });
  assert.ok(dests(e, 'd4').includes('d3') === false);
  const g = pos('7k/8/8/3R4/8/8/4r3/K3K3 w - -'.replace('K3K3', '4K3'), { d5: { evo: true } });
  assert.ok(dests(g, 'd5').includes('d2'), 'freezing the checker answers the check');
  const h = go(g, 'd5d2', 'h8g8'); assert.ok(E.inCheck(h, 'w'), 'thawed rook checks again');

  // evolving capture does not freeze; frozen rook cannot castle
  assert.deepEqual(mv(pos('4k3/8/8/2np4/8/8/8/3RK3 w - -', { d1: { caps: 1 } }), 'd1d5').s.frozen, []);
  const z = mv(pos('r3k3/7p/8/8/8/8/8/1R2K3 w q -', { b1: { evo: true } }), 'b1b8').s; assert.ok(!dests(z, 'e8').includes('c8'));
});

test('Ice Rook freezes after castling', () => {
  const s = pos('4k3/8/8/8/8/8/5n2/4K2R w K -', { h1: { evo: true } });
  const r = mv(s, 'e1g1'); assert.deepEqual(r.s.frozen, [P(r.s, 'f2').id]);
});

test('Fire Queen leaves a burning square for the opponent turn only', () => {
  const s = pos('r3k3/8/8/n7/Q7/2n5/8/4K3 w - -', { a4: { evo: true } });
  const a = mv(s, 'a4h4').s;
  assert.deepEqual(a.fire, { sq: sq('a4'), by: 'w' });
  assert.ok(!dests(a, 'c3').includes('a4'), 'cannot stop there');
  assert.equal(go(a, 'e8f8').fire, null);
  const b = mv(pos('r3k3/8/8/8/Q7/8/8/4K3 w - -', { a4: { evo: true } }), 'a4h4').s;
  assert.deepEqual(dests(b, 'a8').filter(x => x[0] === 'a'), ['a5', 'a6', 'a7'], 'cannot slide through');
  const kn = mv(pos('4k3/8/8/n7/Q7/8/8/4K3 w - -', { a4: { evo: true } }), 'a4h4').s; assert.ok(dests(kn, 'a5').includes('b3'), 'knights jump over');
  const pw = mv(pos('4k3/3p4/3Q4/8/8/8/8/4K3 w - -', { d6: { evo: true } }), 'd6h6').s; assert.deepEqual(dests(pw, 'd7'), [], 'pawn blocked for one and two steps');
  const pw2 = mv(pos('4k3/3p4/8/3Q4/8/8/8/4K3 w - -', { d5: { evo: true } }), 'd5h5').s; assert.ok(!dests(pw2, 'd7').includes('d5'));
  const cs = mv(pos('r3k3/8/8/8/8/8/8/1Q2K3 w q -', {}), 'b1b8').s; assert.equal(cs.fire, null, 'normal queen leaves no fire');
  const ca = mv(pos('rQ2k3/8/8/8/8/8/8/4K3 w q -', { b8: { evo: true } }), 'b8b1').s; assert.ok(!dests(ca, 'e8').includes('c8'), 'castling rook cannot slide through fire');
  assert.equal(mv(pos('4k3/8/8/n7/Q7/8/8/4K3 w - -', { a4: { caps: 2 } }), 'a4a5').s.fire, null);
  // discovered check through the vacated square is real: the fire is gone when White moves again
  const dc = mv(pos('4k3/8/8/8/4Q3/8/8/K3R3 w - -', { e4: { evo: true } }), 'e4a4').s; assert.ok(E.inCheck(dc, 'b'));
  // the pinned queen may leave: fire shields her king for that turn, then the line is open
  const pinq = pos('4r2k/8/8/8/4Q3/8/8/4K3 w - -', { e4: { evo: true } });
  assert.ok(dests(pinq, 'e4').includes('a4')); const pq = go(pinq, 'e4a4', 'h8g8'); assert.ok(E.inCheck(pq, 'w'));
  // power moves respect fire too
  const tb = mv(pos('4k1b1/8/8/8/Q7/8/8/4K3 w - -', { a4: { evo: true }, g8: { evo: true } }), 'a4a1').s;
  assert.ok(!dests(tb, 'g8', 'tele').includes('a4') );
  const tb2 = mv(pos('4kb2/8/8/8/Q7/8/8/4K3 w - -', { a4: { evo: true }, f8: { evo: true } }), 'a4a2').s;
  assert.ok(!dests(tb2, 'f8', 'tele').includes('a4') && dests(tb2, 'f8', 'tele').includes('b3'));
});

test('Wind King pushes neighbours once', () => {
  const s = pos('7k/8/8/2npN3/2RK4/8/2p1P3/8 w - -', { d4: { evo: true } });
  assert.ok(E.inCheck(pos('7k/8/8/8/8/8/8/K7 w - -'), 'w') === false);
  const r = mv(s, 'd4d4', 'wind');
  assert.equal(r.s.turn, 'b'); assert.ok(P(r.s, 'd4').used);
  assert.equal(P(r.s, 'b6').t, 'n'); assert.equal(P(r.s, 'd6').t, 'p'); assert.equal(P(r.s, 'f6').t, 'n'); assert.equal(P(r.s, 'b4').t, 'r');
  assert.equal(P(r.s, 'c2').t, 'p', 'not a neighbour');
  assert.deepEqual(dests(go(r.s, 'h8g7'), 'd4', 'wind'), []);
  // pawns never reach first or last rank; blocked squares hold; edge holds
  const e = pos('7k/8/8/8/8/2K5/1p1n4/4b3 w - -', { c3: { evo: true } });
  assert.deepEqual(E.windPushes(e, sq('c3')), []);
  assert.deepEqual(dests(e, 'c3', 'wind'), [], 'cannot be used as a free pass');
  // may answer a check, may not expose the king
  const k = pos('7k/8/8/8/8/8/8/K2N3r w - -', { a1: { evo: true } }); assert.deepEqual(dests(k, 'a1', 'wind'), []);
  const x = pos('7k/8/8/8/8/3n4/4N3/4K2r w - -', { e1: { evo: true } }); assert.deepEqual(dests(x, 'e1', 'wind'), [], 'still in check afterwards');
  const y = pos('4r2k/8/8/8/8/3K4/4N3/8 w - -', { d3: { evo: true } }); assert.equal(dests(y, 'd3', 'wind').length, 1);
  const z = pos('4r2k/8/8/8/8/4N3/4K3/8 w - -', { e2: { evo: true } }); assert.equal(dests(z, 'e2', 'wind').length, 1);
  const w = pos('7k/8/8/7b/8/5N2/4K3/8 w - -', { e2: { evo: true } }); assert.deepEqual(dests(w, 'e2', 'wind'), ['e2'], 'g4 still blocks');
  const v = pos('4r2k/8/8/8/8/8/3KP3/8 w - -', { d2: { evo: true } }); assert.equal(E.windPushes(v, sq('d2')).length, 1);
  // burning target square
  const b = pos('7k/8/8/8/8/2K5/3p4/8 w - -', { c3: { evo: true } }); const b2 = pos('7k/8/2n5/8/2K5/8/8/8 w - -', { c4: { evo: true } });
  b2.b[sq('c5')] = { ...b2.b[sq('c6')], id: 99 }; b2.b[sq('c6')] = null; b2.fire = { sq: sq('c6'), by: 'b' };
  assert.deepEqual(E.windPushes(b2, sq('c4')), []); assert.deepEqual(E.windPushes(b, sq('c3')), []);
  // pushed pawn back on its first rank does not regain the double step; pushed rook cannot castle
  const pp = pos('7k/8/8/8/3K4/4P3/8/8 w - -', { d4: { evo: true } });
  const q = go(pp, ['d4d4', 'wind'], 'h8g7'); assert.equal(P(q, 'f2').t, 'p'); assert.deepEqual(dests(q, 'f2'), ['f3']);
});

test('random games with powers keep every invariant', () => {
  let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  const seen = {}, ends = {};
  for (let g = 0; g < 250; g++) {
    let s = E.newGame({ quick: g % 2 === 0 });
    for (let i = 0; i < 300 && !s.result; i++) {
      const L = E.legal(s), caps = L.filter(m => m.cap !== undefined || (m.k !== 'move' && m.k !== 'tele'));
      const m = caps.length && rnd(3) ? caps[rnd(caps.length)] : L[rnd(L.length)];
      const t = s.turn, r = E.play(s, m); seen[m.k + (m.bounce ? '-bounce' : '')] = 1; r.ev.forEach(e => (seen[e.e] = 1));
      const n = r.s;
      assert.ok(E.kingSq(n, 'w') >= 0 && E.kingSq(n, 'b') >= 0);
      if (n.turn !== t) assert.ok(!E.inCheck(n, t), 'mover left in check');
      assert.ok(n.b.every((p, q) => !p || p.t !== 'p' || (q > 7 && q < 56)));
      assert.equal(new Set(n.b.filter(Boolean).map(p => p.id)).size, n.b.filter(Boolean).length);
      if (n.fire) assert.equal(n.b[n.fire.sq], null);
      assert.ok(n.frozen.every(id => n.b[E.find(n, id)].c === n.turn));
      assert.deepEqual(E.play(s, JSON.parse(JSON.stringify(m))).s, n, 'replay is deterministic');
      s = n;
    }
    ends[s.result?.why] = (ends[s.result?.why] || 0) + 1;
  }
  for (const k of ['jump', 'skip', 'tele', 'wind', 'move-bounce', 'freeze', 'burn', 'castle', 'promote', 'evolve']) assert.ok(seen[k], k + ' never happened');
  assert.ok(ends.Checkmate);
});
