// Browser tests against the built file. Everything is driven by real key presses, taps and clicks.
// Usage: node test/e2e.cjs [name filter]
const { chromium } = require('playwright'), assert = require('node:assert/strict'), path = require('node:path');
// Served over HTTP: Chromium can drop localStorage of file:// pages in throwaway test profiles when the machine is busy.
let URL_; const html = require('node:fs').readFileSync(path.resolve(__dirname, '../elemental-chess.html'));
const server = require('node:http').createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); });
const PHONE = { viewport: { width: 390, height: 760 }, hasTouch: true, isMobile: true };
const tests = {}, T = (n, o, f) => (tests[n] = [o, f]);
const st = p => p.evaluate(() => ({ turn: EC.G.s.turn, n: EC.G.moves.length, end: EC.G.end, busy: EC.busy, moves: EC.G.moves.map(m => EC.E.name(m.from) + EC.E.name(m.to)) }));
const idle = (p, n) => p.waitForFunction(n => !EC.busy && EC.G.moves.length >= n, n, { timeout: 25000 });
const fast = p => p.evaluate(() => { EC.anim.speed = 6; });
const inSync = p => p.evaluate(() => { const s = EC.G.s, live = s.b.map((q, i) => q && [q, i]).filter(Boolean); if (live.length !== EC.actors.size) return 'count'; for (const [q, i] of live) { const a = EC.actors.get(q.id); if (!a || a.sq !== i || a.t !== q.t || a.evo !== q.evo || a.frozen !== s.frozen.includes(q.id) || Math.hypot(a.pos.x - ((i & 7) - 3.5) * 2, a.pos.z - (3.5 - (i >> 3)) * 2) > .01) return 'actor ' + EC.E.name(i); } return EC.fx.fireSq === (s.fire ? s.fire.sq : -1) || 'fire'; });
const MATE = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];

/** Which way to walk (camera-relative) to reach a square; zero vector on arrival. */
const heading = (p, sq) => p.evaluate(n => { const q = EC.E.sq(n), dx = ((q & 7) - 3.5) * 2 - EC.eye.x, dz = (3.5 - (q >> 3)) * 2 - EC.eye.z, L = Math.hypot(dx, dz), y = EC.eye.yaw; return L < .55 ? [0, 0] : [(dx * Math.cos(y) - dz * Math.sin(y)) / L, (-dx * Math.sin(y) - dz * Math.cos(y)) / L]; }, sq);
const isCap = (p, m) => p.evaluate(m => !!EC.G.s.b[EC.E.sq(m.slice(2, 4))], m);
const onPiece = (p, m) => p.evaluate(m => EC.G.s.b[EC.E.sq(m.slice(0, 2))].id === EC.G.sel, m);
const aimedAt = (p, m) => p.evaluate(m => EC.aimed?.sq === EC.E.sq(m.slice(2, 4)), m);

async function keyboardFP(p, m) {
  for (let i = 0; !(await onPiece(p, m)); i++) { assert.ok(i < 20, 'cannot select ' + m); await p.keyboard.press('KeyE'); }
  if (await isCap(p, m)) { for (let i = 0; !(await aimedAt(p, m)); i++) { assert.ok(i < 9); await p.keyboard.press('KeyR'); await p.waitForTimeout(250); } return p.keyboard.press('KeyF'); }
  const down = new Set(), want = async s => { for (const k of [...down]) if (!s.has(k)) { await p.keyboard.up(k); down.delete(k); } for (const k of s) if (!down.has(k)) { await p.keyboard.down(k); down.add(k); } };
  for (let i = 0; ; i++) { assert.ok(i < 400, 'cannot walk ' + m); const [x, y] = await heading(p, m.slice(2, 4)); if (!x && !y) break; await want(new Set([x > .35 && 'KeyD', x < -.35 && 'KeyA', y > .35 && 'KeyW', y < -.35 && 'ArrowDown'].filter(Boolean))); await p.waitForTimeout(25); }
  await want(new Set()); await p.keyboard.press('Space');
}
async function touchFP(p, m, cdp) {
  for (let i = 0; !(await onPiece(p, m)); i++) { assert.ok(i < 20); await p.tap(i % 2 ? '#tNext' : '#tNext'); }
  if (await isCap(p, m)) { for (let i = 0; !(await aimedAt(p, m)); i++) { assert.ok(i < 9); await p.tap('#tAim'); await p.waitForTimeout(250); } return p.tap('#tFire'); }
  const r = await p.locator('#dpad').boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2; let on = false;
  for (let i = 0; ; i++) { assert.ok(i < 400, 'cannot walk ' + m); const [x, y] = await heading(p, m.slice(2, 4)); if (!x && !y) break; await cdp.send('Input.dispatchTouchEvent', { type: on ? 'touchMove' : 'touchStart', touchPoints: [{ x: cx + x * 60, y: cy - y * 60 }] }); on = true; await p.waitForTimeout(25); }
  if (on) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.tap('#tMove');
}
async function game(p, mover, opt = {}) {
  for (let i = 0; i < MATE.length; i++) { await idle(p, i); await mover(p, MATE[i], opt); await p.waitForFunction(n => EC.G.moves.length > n, i, { timeout: 9000 }); }
  await p.waitForSelector('#over:not([hidden])', { timeout: 20000 }); const s = await st(p); assert.deepEqual(s.moves, MATE); assert.equal(s.end.why, 'Checkmate'); assert.equal(await inSync(p), true);
}

T('keyboard only: full first-person game, then rematch', {}, async p => {
  await p.keyboard.press('Enter'); await fast(p); await game(p, keyboardFP); assert.equal(JSON.parse(await p.evaluate(() => localStorage['ec.score'])).w, 1);
  await p.keyboard.press('Enter'); await p.waitForFunction(() => !EC.G.end && !EC.G.moves.length); assert.equal(await p.locator('#over').isVisible(), false);
});
T('touch only: full first-person game, then rematch', PHONE, async (p, c) => {
  await p.tap('#mNew'); await fast(p); await game(p, touchFP, await c.newCDPSession(p)); await p.tap('#oRe'); await p.waitForFunction(() => !EC.G.end && !EC.G.moves.length);
});
for (const v of ['3d', '2d']) {
  T(`keyboard only: full game in ${v}`, {}, async p => {
    await p.keyboard.press('Enter'); await fast(p); await p.keyboard.press(v === '3d' ? '2' : '3');
    const goTo = async sq => { for (let i = 0; i < 20; i++) { const [dx, dy, fl] = await p.evaluate(n => { const q = EC.E.sq(n), c = EC.cur; return [(q & 7) - (c & 7), (q >> 3) - (c >> 3), EC.G.s.turn === 'b' ? -1 : 1]; }, sq); if (!dx && !dy) return; await p.keyboard.press(dx ? (dx * fl > 0 ? 'ArrowRight' : 'KeyA') : dy * fl > 0 ? 'KeyW' : 'ArrowDown'); } throw Error('cursor ' + sq); };
    await game(p, async (p, m) => { await goTo(m.slice(0, 2)); await p.keyboard.press('Space'); await goTo(m.slice(2, 4)); await p.keyboard.press('Enter'); });
  });
  T(`touch only: full game in ${v}`, PHONE, async p => {
    await p.tap('#mNew'); await fast(p); await p.tap(`#views [data-v="${v}"]`);
    const at = async sq => { const r = await p.locator('#gl').boundingBox(), [x, y] = await p.evaluate(n => { const q = EC.E.sq(n), a = [...EC.actors.values()].find(a => a.sq === q), k = EC.actors.values().next().value.pos.clone().set(((q & 7) - 3.5) * 2, a && !EC.world.flat ? .6 : 0, (3.5 - (q >> 3)) * 2).project(EC.world.camera); return [k.x, k.y]; }, sq); await p.touchscreen.tap(r.x + (x + 1) / 2 * r.width, r.y + (1 - y) / 2 * r.height); };
    await game(p, async (p, m) => { await at(m.slice(0, 2)); await at(m.slice(2, 4)); });
  });
}

const POWERS = [ // fen, evolved pieces, [move, kind]..., check on the final state
  ['stone', '4k3/8/8/3p4/8/4N3/8/4K3 w - -', { d5: { evo: true } }, [['e3d5']], 's.turn==="b"&&at("e3").t==="n"&&at("d5").spent&&!at("d5").evo'],
  ['lightning', '4k3/8/8/3p4/8/4N3/8/4K3 w - -', { e3: { evo: true } }, [['e3d5'], ['d5f4', 'jump']], 's.turn==="b"&&at("f4").t==="n"'],
  ['skip', '4k3/8/8/3p4/8/4N3/8/4K3 w - -', { e3: { evo: true } }, [['e3d5'], ['d5d5', 'skip']], 's.turn==="b"&&at("d5").t==="n"'],
  ['shadow', '4k3/8/8/8/8/8/8/2B1K3 w - -', { c1: { evo: true } }, [['c1g4', 'tele']], 'at("g4").used'],
  ['ice', '4k3/8/8/n7/8/8/8/3RK3 w - -', { d1: { evo: true } }, [['d1d5'], ['e8e7'], ['d5b5']], 's.frozen.length===1'],
  ['fire', '4k3/8/8/8/3Q4/8/8/4K3 w - -', { d4: { evo: true } }, [['d4h4']], 's.fire.sq===E.sq("d4")'],
  ['wind', '4k3/8/8/2n5/3K4/3P4/8/8 w - -', { d4: { evo: true } }, [['d4d4', 'wind']], 'at("b6").t==="n"&&at("d2").t==="p"&&at("d4").used'],
  ['evolve', '4k3/8/8/3p4/4P3/8/8/4K3 w - -', { e4: { caps: 1 } }, [['e4d5']], 'at("d5").evo'],
  ['promote', '1n2k3/P7/8/8/8/8/8/4K3 w - -', {}, [['a7b8', 'move', 'n']], 'at("b8").t==="n"'],
  ['castle', '4k3/8/8/8/8/8/8/4K2R w K -', {}, [['e1g1']], 'at("f1").t==="r"&&at("g1").t==="k"'],
  ['passant', '4k3/3p4/8/4P3/8/8/8/4K3 b - -', {}, [['d7d5'], ['e5d6']], '!at("d5")&&at("d6").c==="w"'],
];
for (const v of ['fp', '3d', '2d']) T(`every power animates and settles in ${v}`, {}, async p => {
  await p.evaluate(v => { EC.cfg.view = v; EC.anim.speed = 8; EC.setView(v); }, v);
  for (const [name, fen, over, moves, ok] of POWERS) {
    await p.evaluate(([f, o]) => EC.load(f, o), [fen, over]); let i = 0;
    for (const [m, k, promo] of moves) { await p.evaluate(([m, k, x]) => { EC.move(m, k || 'move', x); }, [m, k, promo]); await idle(p, ++i); }
    assert.equal(await p.evaluate(ok => new Function('E', 's', 'at', 'return ' + ok)(EC.E, EC.G.s, q => EC.G.s.b[EC.E.sq(q)]), ok), true, name); assert.equal(await inSync(p), true, name);
  }
});
T('power buttons and keys: wind push, jump skip, teleport by Space, promotion menu', {}, async p => {
  await p.evaluate(() => { EC.anim.speed = 6; EC.load('4k3/8/8/2n5/3K4/3P4/8/8 w - -', { d4: { evo: true } }); }); await p.keyboard.press('KeyG'); await idle(p, 1); assert.equal((await st(p)).turn, 'b');
  await p.evaluate(() => EC.load('4k3/8/8/3p4/8/4N3/8/4K3 w - -', { e3: { evo: true } })); await keyboardFP(p, 'e3d5'); await idle(p, 1); assert.ok(await p.locator('#bSkip').isVisible()); await p.keyboard.press('KeyX'); await idle(p, 2); assert.equal((await st(p)).turn, 'b');
  await p.evaluate(() => EC.load('4k3/8/8/8/8/8/8/2B1K3 w - -', { c1: { evo: true } })); await keyboardFP(p, 'c1c2'); await idle(p, 1); assert.ok(await p.evaluate(() => EC.G.s.b[EC.E.sq('c2')].used));
  await p.evaluate(() => EC.load('4k3/P7/8/8/8/8/8/4K3 w - -')); await keyboardFP(p, 'a7a8'); await p.waitForSelector('#promo:not([hidden])'); await p.keyboard.press('Escape'); assert.equal((await st(p)).n, 0);
  await p.keyboard.press('Space'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await idle(p, 1); assert.equal(await p.evaluate(() => EC.G.s.b[56].t), 'r');
});
T('clock, increment, time out, resign and rematch need two taps, no undo with a clock', {}, async p => {
  await p.click('#mNew'); await fast(p); await p.waitForTimeout(500); assert.deepEqual(await p.evaluate(() => EC.G.clock), { w: 300, b: 300 }, 'clock waits for the first move');
  await p.evaluate(() => EC.move('e2e4')); await idle(p, 1); await p.waitForTimeout(700); let c = await p.evaluate(() => EC.G.clock); assert.equal(c.w, 300); assert.ok(c.b < 299.8);
  await p.evaluate(() => EC.move('e7e5')); await idle(p, 2); c = await p.evaluate(() => EC.G.clock); assert.ok(c.b > 300 && c.b < 303);
  assert.equal(await p.locator('#bUndo').isVisible(), false);
  await p.click('#bResign'); assert.equal((await st(p)).end, null); assert.match(await p.textContent('#bResign'), /again/); await p.waitForTimeout(3300); assert.equal(await p.textContent('#bResign'), 'Resign');
  await p.click('#bRematch'); assert.equal((await st(p)).n, 2); await p.click('#bRematch'); assert.equal((await st(p)).n, 0);
  await p.click('#bResign'); await p.click('#bResign'); assert.deepEqual((await st(p)).end, { win: 'b', why: 'White resigned' }); await p.click('#oRe');
  await p.evaluate(() => EC.move('e2e4')); await idle(p, 1); await p.evaluate(() => { EC.G.clock.b = .3; }); await p.waitForFunction(() => EC.G.end); assert.equal((await st(p)).end.win, 'w'); assert.match(await p.textContent('#score'), /1.*1/);
});
T('saves game, score and settings; undo without a clock', {}, async p => {
  await p.locator('input[value=none]').check({ force: true }); await p.locator('#mQuick').check({ force: true }); await p.click('#mNew'); await fast(p); await p.keyboard.press('2'); await p.keyboard.press('KeyM');
  for (const [i, m] of ['e2e4', 'd7d5', 'e4d5'].entries()) { await p.evaluate(m => EC.move(m), m); await idle(p, i + 1); }
  assert.ok(await p.evaluate(() => EC.G.s.b[EC.E.sq('d5')].evo), 'quick powers'); await p.evaluate(() => { localStorage['ec.score'] = '{"w":2,"b":0.5}'; });
  await p.reload(); await p.waitForFunction(() => window.EC); assert.ok(await p.locator('#mGo').isVisible()); await p.click('#mGo');
  assert.equal((await st(p)).n, 3); assert.equal(await inSync(p), true); assert.match(await p.textContent('#score'), /2.*½/); assert.equal(await p.getAttribute('#bMute', 'aria-pressed'), 'false'); assert.equal(await p.getAttribute('#app', 'data-view'), '3d');
  assert.equal(await p.locator('#pw .caps svg').count(), 1); assert.match(await p.textContent('#pw .caps'), /\+1/);
  await p.click('#bUndo'); assert.equal((await st(p)).n, 2); assert.equal(await p.locator('#pw .caps svg').count(), 0); assert.equal(await inSync(p), true);
});
T('full screen, look, orbit, zoom, click to shoot, no body in view', {}, async p => {
  await p.evaluate(() => EC.load('4k3/8/8/3p4/4P3/8/8/4K3 w - -')); await fast(p); await p.evaluate(() => EC.enter('e4')); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => [...EC.actors.values()].filter(a => a.hidden).length), 1); const e = await p.evaluate(() => [EC.world.camera.position.x, EC.world.camera.position.z, EC.world.camera.fov]); assert.ok(Math.abs(e[0] - 1) < .03 && Math.abs(e[1] - 1) < .03, 'camera is at the center of the piece'); assert.ok(e[2] <= 45);
  const r = await p.locator('#gl').boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2; assert.ok(r.width < 900); const y0 = await p.evaluate(() => EC.eye.yaw);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 120, cy, { steps: 6 }); await p.mouse.up(); assert.ok(await p.evaluate(y => EC.eye.yaw < y - .2, y0)); assert.equal((await st(p)).n, 0, 'dragging never shoots');
  await p.click('#bFull'); await p.waitForTimeout(500); assert.equal((await p.locator('#gl').boundingBox()).width, 1280); await p.keyboard.press('Escape'); await p.waitForTimeout(600); assert.ok((await p.locator('#gl').boundingBox()).width < 900, 'Esc leaves full screen');
  await p.keyboard.press('KeyR'); await p.waitForTimeout(500); await p.mouse.click(cx, cy); await idle(p, 1); assert.equal((await st(p)).n, 1, 'click shoots');
  await p.keyboard.press('2'); const o0 = await p.evaluate(() => ({ ...EC.orbit })); await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 90, cy + 30, { steps: 5 }); await p.mouse.up(); await p.mouse.wheel(0, 300); await p.waitForTimeout(200); const o1 = await p.evaluate(() => ({ ...EC.orbit })); assert.ok(o1.az !== o0.az && o1.zoom > o0.zoom);
});
T('random games in the UI stay in step with the rules', {}, async p => {
  await p.evaluate(() => { EC.anim.speed = 60; EC.load(undefined, {}, { quick: true }); });
  for (let i = 0; i < 70; i++) {
    if (await p.evaluate(() => !!EC.G.end)) break; if (i % 12 === 11) await p.keyboard.press(String(i / 12 % 3 + 1 | 0));
    await p.evaluate(() => { const L = EC.G.legal, c = L.filter(m => m.cap !== undefined || (m.k !== 'move' && m.k !== 'tele')), m = c.length && Math.random() < .75 ? c[Math.random() * c.length | 0] : L[Math.random() * L.length | 0]; EC.move(EC.E.name(m.from) + EC.E.name(m.to), m.k, m.promo); }); await idle(p, i + 1); assert.equal(await inSync(p), true, 'ply ' + i);
  }
});
const SIZES = [[1366, 768], [1024, 700], [768, 1024], [390, 760], [360, 600], [320, 568], [800, 360], [667, 375]];
for (const [w, h] of SIZES) T(`layout ${w}x${h}: nothing overlaps or leaves the screen`, { viewport: { width: w, height: h }, ...(w < 1000 ? { hasTouch: true, isMobile: true } : {}) }, async p => {
  await p.evaluate(() => { EC.load('r3k2r/pp3ppp/2nqb3/3pN3/3Pp1b1/2N1P3/PP1Q1PPP/R3KB1R w KQkq -', { e1: { evo: true }, e5: { evo: true } }, { tc: '5+3' }); EC.G.cap.w = [...'qrrbbnnppppppp']; EC.G.cap.b = [...'qrrbbnnppppppp']; app.requestFullscreen = null; });
  for (const full of [0, 1]) for (const v of ['fp', '3d', '2d']) {
    if (full && v === 'fp') await p.evaluate(() => document.getElementById('bFull').click()); await p.evaluate(v => EC.setView(v), v); await p.waitForTimeout(150);
    const bad = await p.evaluate(() => {
      const L = ['#views', '#tools', '#score', '#pw', '#pb', '#info', '#map', '#aim', '#ctx button', '#prompt', '#bUndo', '#bResign', '#bRematch', '#bHelp', '#dpad', '#btns', '#keys'].flatMap(s => [...document.querySelectorAll(s)].map(e => [s, e, e.getBoundingClientRect()])).filter(([, e, r]) => r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && e.textContent + e.tagName !== 'DIV'), out = [];
      L.forEach(([a, , r], i) => { if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(a + ' off screen'); L.slice(i + 1).forEach(([b, , q]) => { const x = Math.min(r.right, q.right) - Math.max(r.left, q.left), y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (x > 1.5 && y > 1.5) out.push(a + ' x ' + b); }); });
      const s = document.getElementById('stage').getBoundingClientRect(); if (s.width < 200 || s.height < 150) out.push('stage tiny ' + s.width + 'x' + s.height); if (EC.cfg.view === '2d') for (const c of ['#views', '#tools', '#pw', '#pb', '#bResign', '#bRematch']) { const q = document.querySelector(c).getBoundingClientRect(), k = Math.min(s.width, s.height) / 2 * .85, cx = s.left + s.width / 2, cy = s.top + s.height / 2; if (Math.min(q.right, cx + k) - Math.max(q.left, cx - k) > 2 && Math.min(q.bottom, cy + k) - Math.max(q.top, cy - k) > 2) out.push(c + ' covers the 2D board'); }
      return out;
    }); assert.deepEqual(bad, [], `${v} full=${full}`);
  }
});

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); URL_ = `http://127.0.0.1:${server.address().port}/?fixed`;
  const jobs = Object.entries(tests).filter(([n]) => !process.argv[2] || n.includes(process.argv[2])); let i = 0, failed = 0; const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < jobs.length) {
      const [n, [o, f]] = jobs[i++], c = await b.newContext({ viewport: { width: 1280, height: 720 }, ...o }), p = await c.newPage(), errs = [], t = Date.now(); p.setDefaultTimeout(15000);
      p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => (m.type() === 'error' || /Saved game/.test(m.text())) && errs.push(m.text().slice(0, 300)));
      await c.addInitScript(() => { try { if (!localStorage['ec.cfg']) localStorage['ec.cfg'] = '{"quality":"low","mute":true}'; } catch {} });
      try { await p.goto(URL_); await p.waitForFunction(() => window.EC); await p.evaluate(() => { const r = EC.world.render; let n = 0; EC.world.render = () => { EC.world.camera.updateMatrixWorld(); if (n++ % 8 === 0) r(); }; }); await f(p, c); assert.deepEqual(errs, []); console.log('ok   ', n, `${((Date.now() - t) / 1000).toFixed(0)}s`); } catch (e) { failed++; console.log('FAIL ', n, '\n     ', String(e.message).split('\n').slice(0, 14).join('\n      '), errs.join('\n')); }
      await c.close();
    }
  }));
  await b.close(); console.log(failed ? `${failed} failed` : `all ${jobs.length} passed`); process.exit(failed ? 1 : 0);
})();
