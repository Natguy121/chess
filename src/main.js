import * as T from 'three';
import * as E from './engine.js';
import { createWorld, S, sx, sz, U, HI } from './world.js';
import { createFX, anim, ease } from './fx.js';
import { EYE, HEIGHT, TEAM } from './models.js';
import { pieceSVG, glyphSVG, ELEMENT, drawPiece } from './icons.js';
import { sfx, unlock, setMuted } from './audio.js';

const $ = id => document.getElementById(id), app = $('app'), stage = $('stage'), params = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const SIDE = { w: 'White', b: 'Black' };
const TC = { '3+2': [180, 2], '5+3': [300, 3], '10+5': [600, 5], none: null };
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

// ---------- saved data ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ec.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { v === null ? localStorage.removeItem('ec.' + k) : localStorage.setItem('ec.' + k, JSON.stringify(v)); } catch { /* storage blocked: play on */ } },
};
const cfg = { view: 'fp', mute: false, quality: 'auto', turn: true, tc: '5+3', quick: false, ...store.get('cfg', {}) };
const score = { w: 0, b: 0, ...store.get('score', {}) };
const saveCfg = () => store.set('cfg', cfg), saveScore = () => store.set('score', score);

// ---------- world ----------
const world = createWorld($('gl')), { camera } = world, fx = createFX(world), actors = new Map();
const touchy = matchMedia('(pointer:coarse)').matches; if (touchy) app.classList.add('touch');
const autoQ = touchy ? 'medium' : 'high';
world.setQuality(cfg.quality === 'auto' ? autoQ : cfg.quality);
const eye = { x: 0, y: 0, z: 0, yaw: 0, pitch: -.06, id: 0 }, orbit = { az: 0, el: .82, zoom: 1 }, held = new Set(), stick = { x: 0, y: 0 };
let shake = 0, viewGun = null, viewGunUp = 0, cine = false, cursor = E.sq('e2');

// ---------- game ----------
let G = null, busy = false, menuOpen = true, uiKey = '';
function setup(opt, fen) {
  const s = E.fromFEN(fen || E.START, { quick: opt.quick });
  G = { opt, fen, s0: s, s, moves: [], cap: { w: [], b: [] }, clock: TC[opt.tc] ? { w: TC[opt.tc][0], b: TC[opt.tc][0] } : null, end: null, last: null, legal: E.legal(s), sel: 0, lastBy: {} };
  cine = false; $('over').hidden = true; $('call').innerHTML = ''; rebuild();
}
const slim = ({ k, from, to, promo }) => (promo ? { k, from, to, promo } : { k, from, to });
function saveGame() { if (!G || G.test) return; store.set('game', G.end || !G.moves.length ? null : { opt: G.opt, fen: G.fen, moves: G.moves, clock: G.clock }); }
function loadGame() {
  const d = store.get('game', null); if (!d) return false;
  try { setup(d.opt, d.fen); replay(d.moves); if (G.clock && d.clock) G.clock = d.clock; if (G.s.result) return false; return true; } catch (e) { console.warn('Saved game could not be loaded', e); store.set('game', null); return false; }
}
function track(ev, prev) {
  for (const e of ev) if (e.e === 'shoot' && !e.bounce) { const v = prev.b[E.find(prev, e.victim)]; G.cap[E.other(v.c)].push(v.t); }
}
function replay(moves) {
  G.s = G.s0; G.moves = []; G.cap = { w: [], b: [] }; G.last = null; G.lastBy = {};
  for (const m of moves) { const r = E.play(G.s, m); track(r.ev, G.s); note(r.m, G.s); G.s = r.s; G.moves.push(slim(m)); }
  G.legal = E.legal(G.s); rebuild();
}
function note(m, s) { G.last = m; G.lastBy[s.turn] = s.b[m.from].id; }
function rebuild() {
  for (const a of actors.values()) a.remove(); actors.clear();
  G.s.b.forEach((p, q) => p && actors.set(p.id, new fx.Actor(p, q)));
  sync(); G.sel = 0; if (cfg.view === 'fp') enter(pickEye()); faceTurn(true); refresh();
}
/** Bring every actor in line with the rules state. The rules are always right. */
function sync() {
  const s = G.s, alive = new Set();
  s.b.forEach((p, q) => { if (!p) return; alive.add(p.id); const a = actors.get(p.id); if (a.t !== p.t) a.setType(p.t); a.place(q); a.setEvo(p.evo); a.setFrozen(s.frozen.includes(p.id)); a.refresh(); });
  for (const [id, a] of actors) if (!alive.has(id)) { a.remove(); actors.delete(id); }
  fx.setFire(s.fire ? s.fire.sq : -1); world.shadows();
}
const movable = () => [...new Set(G.legal.filter(m => m.k !== 'skip').map(m => m.from))].sort((a, b) => a - b);
const sqOf = id => E.find(G.s, id), pieceAt = q => (q >= 0 ? G.s.b[q] : null);
const over = () => !G || G.end;
const canAct = () => !busy && !menuOpen && !over() && $('promo').hidden && $('help').hidden;

async function commit(m) {
  if (!canAct()) return;
  const prev = G.s, side = prev.turn; let r;
  if (m.k === 'wind' && cfg.view === 'fp') enter(prev.b[m.from].id);
  try { r = E.play(prev, m); } catch { sfx.no(); return; }
  busy = true; G.s = r.s; G.moves.push(slim(m)); note(r.m, prev); G.sel = 0;
  if (G.clock && r.s.turn !== side && G.moves.length > 1) G.clock[side] += TC[G.opt.tc][1];
  G.legal = E.legal(G.s); saveGame(); refresh();
  const g = G; await play(r.ev, prev); if (G !== g) return;
  track(r.ev, prev); sync();
  if (G.s.result) { busy = false; return finish(G.s.result); }
  if (r.s.turn === side) { G.sel = r.s.jump; call('Jump again', 'Lightning', ELEMENT.n.color, true); if (cfg.view === 'fp') enter(r.s.jump, true); }
  else { await handOver(); if (G !== g) return; }
  busy = false; refresh();
}
async function handOver() {
  if (cfg.view === 'fp') { await anim.wait(.3); await fade(1, .16); enter(pickEye()); refresh(); await fade(0, .2); }
  else await faceTurn();
}
const fade = (v, sec) => { const el = $('fade'), a = +el.style.opacity || 0; return anim.tween(sec, k => { el.style.opacity = a + (v - a) * k; }); };
function finish(res) {
  if (G.end) return; G.end = res; busy = false;
  if (res.win) score[res.win]++; else { score.w += .5; score.b += .5; }
  if (!G.test) saveScore(); saveGame();
  const mate = res.why === 'Checkmate', col = res.win ? TEAM[res.win].css : '#c6d4f2', g = G;
  res.win ? sfx.win() : sfx.draw();
  call(mate ? 'Checkmate' : res.win ? SIDE[res.win] + ' wins' : 'Draw', mate ? SIDE[res.win] + ' wins' : res.why, col, false, 2.6);
  if (cfg.view !== '2d') { cine = true; app.classList.add('cine'); orbit.az = res.win === 'b' ? Math.PI : 0; }
  if (res.win) { const a = actors.get(G.s.b[E.kingSq(G.s, E.other(res.win))].id); anim.tween(1.1, k => { a.solid.rotation.z = -1.45 * k; a.solid.position.y = .25 * Math.sin(k * 1.6); world.shadows(); }, ease.in).then(() => { sfx.land(); shake = .25; }); }
  refresh();
  setTimeout(() => { if (G === g && G.end) showOver(); }, 2200 / anim.speed);
}

// ---------- animation of rule events ----------
const actor = id => actors.get(id);
async function play(ev, prev) {
  app.classList.add('busy');
  for (const e of ev) {
    const a = e.id && actor(e.id);
    if (e.e === 'shoot') await shoot(e);
    else if (e.e === 'move') await glide(a, e.to, e.jump || (a.t === 'n'), ev.find(x => x.e === 'castle'));
    else if (e.e === 'castle') sfx.land();
    else if (e.e === 'evolve') {
      const c = ELEMENT[e.t].color; a.setEvo(true); sfx.evolve(); fx.wave(a.pos, c, 5, .8); fx.burst(a.mid, 70, c, 4.5, .13, 1.1, 2); fx.lightUp(a.mid, c, 60, .9); fx.sprite(a.mid, c, 3.5, .6);
      call(E.EVO[e.t], 'Evolution', c); a.solid.scale.setScalar(1); tintFor(); await anim.tween(.55, k => a.solid.scale.setScalar(1 + .22 * Math.sin(k * Math.PI)));
    } else if (e.e === 'promote') { a.setType(e.t); sfx.evolve(); fx.wave(a.pos, TEAM[a.c].glow, 5, .7); fx.burst(a.mid, 60, TEAM[a.c].glow, 4, .12, 1, 2); fx.lightUp(a.mid, TEAM[a.c].glow, 50, .7); call(E.NAMES[e.t], 'Promotion', TEAM[a.c].css); eye.y = EYE[e.t]; await anim.wait(.5); }
    else if (e.e === 'freeze') { sfx.freeze(); fx.wave(V(sx(e.sq), 0, sz(e.sq)), '#8fe6ff', 6, .7); await anim.wait(.12); for (const id of e.ids) { actor(id).setFrozen(true); fx.burst(actor(id).mid, 22, 0xbfefff, 2.4, .09, .8); } await anim.wait(.3); }
    else if (e.e === 'burn') { sfx.burn(); fx.setFire(e.sq); fx.lightUp(V(sx(e.sq), 1, sz(e.sq)), 0xff7a1c, 40, .5); await anim.wait(.15); }
    else if (e.e === 'wind') await blow(a, e);
    else if (e.e === 'tele') await teleport(a, e.to);
    else if (e.e === 'check') { sfx.check(); if (!G.s.result) call('Check', SIDE[G.s.turn] + ' king', '#ff3d4a'); }
  }
  app.classList.remove('busy');
}
const V = fx.V, riding = a => cfg.view === 'fp' && a.id === eye.id;
const ride = a => { if (riding(a)) { eye.x = a.pos.x; eye.z = a.pos.z; } };
async function home(a) { // the camera returns to its own piece before that piece acts
  if (!riding(a)) return; const x0 = eye.x, z0 = eye.z, d = Math.hypot(a.pos.x - x0, a.pos.z - z0); eye.y = EYE[a.t];
  if (d > .05) await anim.tween(Math.min(.35, .1 + d * .04), k => { eye.x = x0 + (a.pos.x - x0) * k; eye.z = z0 + (a.pos.z - z0) * k; });
}
async function glide(a, to, hop, castle) {
  await home(a);
  const x0 = a.pos.x, z0 = a.pos.z, x1 = sx(to), z1 = sz(to), d = Math.hypot(x1 - x0, z1 - z0), h = hop ? 1.5 : .12; sfx.move(); if (a.evo && a.t === 'n') sfx.zap();
  const jobs = [anim.tween(clamp(.3 + d * .035, .38, .7), k => { a.pos.set(x0 + (x1 - x0) * k, h * Math.sin(Math.PI * k), z0 + (z1 - z0) * k); ride(a); eye.lift = riding(a) ? a.pos.y : 0; world.shadows(); })];
  if (castle) { const r = actor(castle.id), rx = r.pos.x, tx = sx(castle.to); jobs.push(anim.tween(.55, k => { r.pos.set(rx + (tx - rx) * k, .1 * Math.sin(Math.PI * k), z1); world.shadows(); })); }
  await Promise.all(jobs); eye.lift = 0; a.place(to); ride(a); sfx.land(); fx.burst(V(x1, .1, z1), 12, TEAM[a.c].glow, 1.8, .07, .5, 2);
}
async function teleport(a, to) {
  await home(a); sfx.tele(); const c = '#b46bff', mine = riding(a);
  const poof = () => { fx.burst(a.mid, 60, c, 3.2, .2, .9, -.6, .2); fx.wave(a.pos, c, 4, .6); fx.lightUp(a.mid, c, 40, .5); };
  poof(); if (mine) fade(1, .3); await anim.tween(.32, k => { a.solid.scale.set(1 - k, 1 + k * .6, 1 - k); a.icon.scale.setScalar(1.82 * (1 - k) + .01); world.shadows(); });
  a.place(to); ride(a); poof(); if (mine) fade(0, .3);
  await anim.tween(.38, k => { a.solid.scale.set(k, 1.6 - .6 * k, k); a.icon.scale.setScalar(1.82 * k + .01); world.shadows(); }, ease.out); a.solid.scale.setScalar(1); a.icon.scale.setScalar(1.82);
}
async function blow(a, e) {
  await home(a); sfx.wind(); const c = '#7dffc8'; call('Wind push', null, c, true); shake = .2; fx.lightUp(a.mid, c, 40, .7);
  for (let i = 0; i < 3; i++) anim.wait(i * .09).then(() => fx.wave(a.pos, c, 7, .6));
  for (let i = 0; i < 70; i++) { const t = Math.random() * 6.283, r = .5 + Math.random() * .5; fx.puff(a.pos.x + Math.cos(t) * r, Math.random() * 2, a.pos.z + Math.sin(t) * r, Math.cos(t) * 7, .5, Math.sin(t) * 7, c, .1, .7); }
  await anim.wait(.14);
  await anim.tween(.5, k => { for (const u of e.pushes) { const p = actor(u.id); p.pos.set(sx(u.from) + (sx(u.to) - sx(u.from)) * k, .25 * Math.sin(Math.PI * k), sz(u.from) + (sz(u.to) - sz(u.from)) * k); } world.shadows(); }, ease.out); sfx.land();
}

/** Aim, muzzle flash, bolt, impact. About 1.5 s together with the move that follows. */
async function shoot(e) {
  const a = actor(e.id), v = actor(e.victim), fp = riding(a);
  await home(a); sfx.aim();
  const gun = fx.makeGun(a.t, a.c), { muzzle, color, size } = gun.userData, target = v.mid, from = a.mid, dir = target.clone().sub(from).setY(0).normalize();
  const side = V(-dir.z, 0, dir.x), st = { k: 0, kick: 0, spin: 1 };
  if (fp) { gun.children[0].castShadow = false; const y0 = eye.yaw, p0 = eye.pitch, dx = target.x - eye.x, dz = target.z - eye.z, y1 = y0 + wrap(Math.atan2(-dx, -dz) - y0), p1 = Math.atan2(target.y - eye.y, Math.hypot(dx, dz)); anim.tween(.3, k => { eye.yaw = y0 + (y1 - y0) * k; eye.pitch = p0 + (p1 - p0) * k; }); }
  const pose = () => {
    if (fp) {
      gun.scale.setScalar(.36 * size ** .4); gun.position.set(.2 + .05 * size, -.2 - .035 * size - (1 - st.k) * .5, -.5 + st.kick * .16).applyQuaternion(camera.quaternion).add(camera.position); gun.lookAt(gun.position.clone().multiplyScalar(2).sub(target)); gun.rotateX(st.kick * .22 - (1 - st.k) * .7);
    } else {
      const flat = world.flat; gun.scale.setScalar((flat ? 1.5 : 1.05) * Math.max(.01, st.k));
      gun.position.copy(from).addScaledVector(side, flat ? .1 : .85).addScaledVector(dir, (flat ? .55 : .2) - st.kick * .3); if (flat) gun.position.y = 3;
      gun.lookAt(gun.position.clone().multiplyScalar(2).sub(flat ? target.clone().setY(3) : target)); gun.rotateX(st.kick * .3 * (flat ? 0 : 1) + (1 - st.k) * 1.2 * (flat ? 0 : 1)); if (flat) gun.rotateZ(Math.PI / 2 * (dir.x * (world.flip ? -1 : 1) >= 0 ? 1 : -1) * 1);
    }
    if (st.k < 1 || st.kick) world.shadows();
  };
  hooks.add(pose);
  await anim.tween(.4, k => { st.k = k; }, fp ? ease.out : ease.back);
  const hit = e.bounce ? target.clone().addScaledVector(dir, -.35) : target;
  await Promise.all(muzzle.map(async (m, i) => {
    if (i) await anim.wait(.07); if (!i) sfx.shot(a.t); pose(); gun.updateMatrixWorld(); const p = gun.localToWorld(m.clone());
    fx.sprite(p, color, fp ? .36 : 1.7, .13, fx.starTex, 1.5, fp ? 1.1 : 2.2); fx.lightUp(p, color, 45, .12); fx.burst(p, 9, color, 2.5, fp ? .025 : .07, .3);
    shake = Math.max(shake, .07 * size); anim.tween(.05, k => { st.kick = k; }).then(() => anim.tween(.24, k => { st.kick = 1 - k; }));
    await fx.bolt(p, hit, color, clamp(.08 + p.distanceTo(hit) * .008, .1, .2), (fp ? .2 : .42) * size ** .5);
  }));
  // impact
  shake = Math.max(shake, .22 + .16 * size); fx.sprite(hit, color, 2.6, .28, fx.starTex, 1.5, 2); fx.sprite(hit, 0xffffff, 2, .2); fx.wave(v.pos, color, e.bounce ? 4 : 7, .55); fx.lightUp(hit, color, 90, .4);
  fx.burst(hit, 60, color, 6.5, .1, .8);
  if (e.bounce) { sfx.crack(); fx.shatter(v, [[fx.armourGeo(), fx.stoneMat]], dir); v.setEvo(false); fx.burst(hit, 40, 0xe0b071, 4, .14, .9); call('Armor broken', 'Shot blocked', ELEMENT.p.color, true); }
  else { sfx.shatter(); if (world.flat) { fx.burst(hit, 60, TEAM[v.c].glow, 5, .2, .8, 0); } const g = fx.geo(v.t); fx.shatter(v, [[g.body, fx.teamMat[v.c]], [g.glow, fx.glowMat[v.c]]], dir); v.remove(); actors.delete(v.id); }
  world.shadows(); await anim.wait(e.bounce ? .55 : .24);
  const off = anim.tween(.2, k => { st.k = 1 - k; }).then(() => { hooks.delete(pose); gun.dispose(); }); if (e.bounce) await off;
}
const hooks = new Set();

let callT = 0, callQ = [];
function call(text, small, color, sm = false, sec = 1.35) {
  const el = $('call'); callQ.push(() => { el.innerHTML = `<div class="${sm ? 'sm' : ''}" style="--e:${color};--d:${sec}s">${small ? `<small>${small}</small>` : ''}${text}</div>`; });
  if (!callT) { const next = () => { const f = callQ.shift(); if (!f) { callT = 0; el.innerHTML = ''; return; } f(); callT = setTimeout(next, sec * 1000 * (callQ.length ? .8 : 1)); }; next(); }
}

// ---------- first person ----------
function pickEye() {
  const s = G.s, mv = movable(), last = sqOf(G.lastBy[s.turn] ?? -1);
  if (s.jump) return s.jump;
  if (last >= 0 && mv.includes(last)) return s.b[last].id;
  const k = E.kingSq(s, s.turn); if (E.inCheck(s, s.turn) && mv.includes(k)) return s.b[k].id;
  const first = s.turn === 'w' ? E.sq('e2') : E.sq('e7'); if (mv.includes(first)) return s.b[first].id;
  const n = q => G.legal.filter(m => m.from === q && m.k !== 'tele').length;
  return s.b[mv.sort((a, b) => n(b) - n(a))[0] ?? k].id;
}
function enter(id, keepLook) {
  const q = sqOf(id), p = pieceAt(q); if (!p) return; const was = eye.id; eye.id = id; eye.x = sx(q); eye.z = sz(q); eye.y = EYE[p.t]; eye.lift = 0; G.sel = id;
  if (!keepLook || was !== id) {
    const fwd = p.c === 'w' ? 0 : Math.PI, deep = p.c === 'w' ? E.rank(q) : 7 - E.rank(q); eye.pitch = -.05;
    eye.yaw = deep > 4 ? Math.atan2(eye.x, eye.z) : fwd + clamp(eye.x * (p.c === 'w' ? 1 : -1) * .035, -.3, .3);
    if (deep > 4 && Math.hypot(eye.x, eye.z) < .5) eye.yaw = fwd;
  }
  tintFor(); refresh();
}
function tintFor() { const p = cfg.view === 'fp' && pieceAt(sqOf(eye.id)); $('tint').style.boxShadow = p && p.evo ? `inset 0 0 70px 6px ${ELEMENT[p.t].color}66` : ''; }
const standing = () => { const f = Math.floor(eye.x / S + 4), r = Math.floor(4 - eye.z / S); return E.at(f, r); };
const mine = () => (G ? G.legal.filter(m => m.from === sqOf(G.sel) && m.k !== 'skip' && m.k !== 'wind') : []);
const movesTo = q => mine().filter(m => m.to === q);
const ray = new T.Raycaster(), tmpV = new T.Vector3();
/** Ray against upright cylinders standing in for pieces. Returns hits sorted by distance. */
function pick(nx, ny, grow = 1) {
  ray.setFromCamera({ x: nx, y: ny }, camera); const o = ray.ray.origin, d = ray.ray.direction, out = [];
  for (const a of actors.values()) {
    if (cfg.view === 'fp' && a.id === eye.id && Math.hypot(eye.x - a.pos.x, eye.z - a.pos.z) < .9) continue;
    const dx = a.pos.x - o.x, dz = a.pos.z - o.z, L = d.x * d.x + d.z * d.z; let t = L > 1e-6 ? (dx * d.x + dz * d.z) / L : 0; if (t < 0) continue;
    let miss = Math.hypot(dx - d.x * t, dz - d.z * t), y = o.y + d.y * t; const H = HEIGHT[a.t], R = .62 * grow;
    if (y > H && d.y < 0) { const t2 = (H * .8 - o.y) / d.y; miss = Math.hypot(dx - d.x * t2, dz - d.z * t2); y = H * .8; t = t2; }
    if (y < 0 && d.y < 0) { const t2 = -o.y / d.y; miss = Math.hypot(dx - d.x * t2, dz - d.z * t2); y = 0; t = t2; }
    if (miss < R && y > -.1 && y < H + .15) out.push({ a, t });
  }
  return out.sort((p, q) => p.t - q.t);
}
const capOf = a => mine().find(m => m.cap !== undefined && m.cap === a.sq);
/** What the crosshair is on: a legal target if there is one along the line of sight, else the nearest piece. */
function aimed() { const h = pick(0, 0, 1.12); return (h.find(x => capOf(x.a)) || h[0])?.a || null; }
function turnTo(p, sec = .28) { const y0 = eye.yaw, p0 = eye.pitch, dx = p.x - eye.x, dz = p.z - eye.z, y1 = y0 + wrap(Math.atan2(-dx, -dz) - y0), p1 = Math.atan2(p.y - eye.y, Math.hypot(dx, dz)); return anim.tween(sec, k => { eye.yaw = y0 + (y1 - y0) * k; eye.pitch = p0 + (p1 - p0) * k; }); }
let aimI = 0;
function aimNext() {
  if (!canAct()) return; const L = [...new Set(mine().filter(m => m.cap !== undefined).map(m => m.cap))]; if (!L.length) { toast('No targets for this piece'); return sfx.no(); }
  sfx.ui(); const q = L[aimI++ % L.length]; turnTo(actor(G.s.b[q].id).mid);
}
function fire() {
  if (!canAct()) return; const a = aimed(); if (!a) return sfx.no(); const m = capOf(a);
  if (m) return choose(mine().filter(x => x.cap === a.sq));
  if (a.c === G.s.turn && !G.s.jump) { sfx.ui(); return enter(a.id); }
  toast(why(a)); sfx.no();
}
const label = a => `${SIDE[a.c]} ${a.evo ? E.EVO[a.t] : E.NAMES[a.t]}`;
const why = a => (G.s.jump ? 'Jump to an empty square, or skip' : G.s.frozen.includes(G.sel) ? 'This piece is frozen' : a.t === 'k' ? 'A king is never shot, only checkmated' : `${label(a)} is out of reach`);
function place() { if (!canAct()) return; const L = movesTo(standing()); if (!L.length) { sfx.no(); return; } choose(L); }
function cycle(d) {
  if (!canAct() || G.s.jump) return; const L = movable(); if (!L.length) return; sfx.ui();
  const cur = sqOf(G.sel); let i = L.indexOf(cur); if (i < 0) i = d > 0 ? L.findIndex(q => q > cur) - 1 : L.findIndex(q => q > cur); const q = L[(i + d + L.length * 2) % L.length], id = G.s.b[q].id; aimI = 0;
  if (cfg.view === 'fp') enter(id); else { G.sel = id; cursor = q; refresh(); }
}
let toastT = 0, toastMsg = ''; function toast(t) { toastMsg = t; clearTimeout(toastT); toastT = setTimeout(() => { toastMsg = ''; hud(true); }, 1500); hud(true); }

/** One destination may mean several moves (promotion). */
async function choose(L) {
  if (L.length === 1) return commit(L[0]);
  const box = $('promo'); held.clear(); box.innerHTML = `<h2>Promote to</h2><div class="row">${L.map((m, i) => `<button data-i="${i}">${pieceSVG(m.promo, G.s.turn)}${E.NAMES[m.promo]}<kbd>${i + 1}</kbd></button>`).join('')}</div>`; box.hidden = false; box.querySelector('button').focus();
  box.onclick = ev => { const b = ev.target.closest('button'); if (b) { box.hidden = true; commit(L[+b.dataset.i]); } };
}
const wind = () => { const m = G && G.legal.find(x => x.k === 'wind'); if (m) commit(m); }, skip = () => { const m = G && G.legal.find(x => x.k === 'skip'); if (m) commit(m); };

// ---------- board views ----------
function tapSquare(q) {
  if (!canAct() || q < 0) return; cursor = q;
  const L = movesTo(q); if (L.length) return choose(L);
  const p = pieceAt(q); if (p && p.c === G.s.turn && !G.s.jump) { G.sel = G.sel === p.id ? 0 : p.id; sfx.ui(); if (G.s.frozen.includes(p.id)) toast('This piece is frozen'); } else if (!G.s.jump) { if (G.sel) sfx.no(); G.sel = 0; }
  refresh();
}
function squareAt(nx, ny) {
  if (!world.flat) { const h = pick(nx, ny, .85); if (h.length) return h[0].a.sq; } else ray.setFromCamera({ x: nx, y: ny }, camera);
  const o = ray.ray.origin, d = ray.ray.direction, t = -o.y / d.y; if (t < 0) return -1; return E.at(Math.floor((o.x + d.x * t) / S + 4), Math.floor(4 - (o.z + d.z * t) / S));
}
function moveCursor(dx, dy) {
  let a = world.flat ? (world.flip ? 2 : 0) : Math.round(orbit.az / (Math.PI / 2)); a = ((a % 4) + 4) % 4;
  for (let i = 0; i < a; i++) [dx, dy] = [-dy, dx]; const q = E.at(clamp(E.file(cursor) + dx, 0, 7), clamp(E.rank(cursor) + dy, 0, 7)); showCursor = true; cursor = q; refresh();
}
let showCursor = false;
async function faceTurn(now) {
  const black = cfg.turn && G.s.turn === 'b';
  if (cfg.view === '2d' || now) { if (world.flip !== black) { if (!now) await fade(1, .14); world.flip = black; for (const a of actors.values()) a.refresh(); if (!now) await fade(0, .16); } }
  if (cfg.view !== '2d' || now) {
    if (!cfg.turn && !now) return; const to = black ? Math.PI : 0, z0 = orbit.az, z1 = z0 + wrap(to - z0);
    if (now) { orbit.az = to; return; } if (Math.abs(z1 - z0) > .05) await anim.tween(.7, k => { orbit.az = z0 + (z1 - z0) * k; });
  }
}
function setView(v) {
  cfg.view = v; saveCfg(); app.dataset.view = v; world.flat = v === '2d'; cine = !!(G?.end && v !== '2d'); app.classList.toggle('cine', cine); held.clear();
  world.scene.fog.density = world.flat ? 0 : .014; camera.near = v === 'fp' ? .03 : world.flat ? 40 : .5;
  if (G) { for (const a of actors.values()) a.refresh(); world.flip = cfg.turn && G.s.turn === 'b'; if (v === 'fp') enter(actors.has(G.sel) && pieceAt(sqOf(G.sel))?.c === G.s.turn ? G.sel : pickEye()); else { G.sel = G.s.jump || 0; orbit.zoom = 1; faceTurn(true); } for (const a of actors.values()) a.refresh(); }
   tintFor(); size(); refresh();
}

// ---------- camera ----------
const walk = dt => {
  let x = (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0) + stick.x, y = (held.has('w') ? 1 : 0) - (held.has('s') ? 1 : 0) + stick.y; const L = Math.hypot(x, y);
  if (held.has('z')) eye.yaw += dt * 1.9; if (held.has('c')) eye.yaw -= dt * 1.9;
  if (L < .08 || !canAct()) return; const k = 5.2 * dt * Math.min(1, L) / L; x *= k; y *= k;
  const s = Math.sin(eye.yaw), c = Math.cos(eye.yaw); eye.x += x * c - y * s; eye.z += -x * s - y * c;
  for (let i = 0; i < 2; i++) for (const a of actors.values()) if (a.id !== eye.id) { const dx = eye.x - a.pos.x, dz = eye.z - a.pos.z, d = Math.hypot(dx, dz); if (d < .84 && d > 1e-4) { eye.x += dx / d * (.84 - d); eye.z += dz / d * (.84 - d); } }
  eye.x = clamp(eye.x, -7.95, 7.95); eye.z = clamp(eye.z, -7.95, 7.95); bob += dt * 9;
};
let bob = 0, attract = 0;
function placeCamera(dt) {
  const asp = camera.aspect; let sh = calm ? 0 : shake; shake *= Math.exp(-7 * dt);
  const j = () => (Math.random() - .5) * sh;
  if (menuOpen || cine) {
    attract += dt * .12; const a = cine && !menuOpen ? orbit.az + Math.sin(attract * 2) * .5 : attract; const d = Math.max(cine ? 19 : 17, 12 / asp + 8);
    camera.fov = 40; camera.position.set(Math.sin(a) * d * .88 + j(), d * (cine ? .5 : .34) + j(), Math.cos(a) * d * .88); const off = menuOpen && asp > 1.1 ? -4.5 : 0; camera.lookAt(Math.cos(a) * off, menuOpen && asp <= 1.1 ? -3 : .6, -Math.sin(a) * off);
  } else if (cfg.view === 'fp') {
    walk(dt); camera.fov = asp < 1 ? clamp(40 / asp ** .6, 40, 56) : 40; eye.pitch = clamp(eye.pitch, -1.1, .9);
    camera.position.set(eye.x + j() * .3, eye.y + (eye.lift || 0) + Math.sin(bob) * .018 + j() * .3, eye.z + j() * .3); camera.rotation.set(eye.pitch + j() * .05, eye.yaw + j() * .05, 0, 'YXZ');
  } else if (world.flat) {
    camera.fov = 10; const h = 9.35 / Math.min(1, asp) / Math.tan(5 * Math.PI / 180); camera.position.set(j(), h, j()); camera.rotation.set(-Math.PI / 2, 0, world.flip ? Math.PI : 0, 'XYZ');
  } else {
    camera.fov = 40; const t = Math.tan(20 * Math.PI / 180), d = Math.max(24.5, 9.6 / (t * asp) + 3) * orbit.zoom; orbit.el = clamp(orbit.el, .12, 1.5);
    camera.position.set(Math.sin(orbit.az) * Math.cos(orbit.el) * d + j(), Math.sin(orbit.el) * d + j(), Math.cos(orbit.az) * Math.cos(orbit.el) * d); camera.lookAt(0, .2, 0);
  }
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const a = actors.get(eye.id), inside = cfg.view === 'fp' && !menuOpen && !cine && a && Math.hypot(eye.x - a.pos.x, eye.z - a.pos.z) < .95;
  for (const x of actors.values()) { const h = inside && x === a; if (x.hidden !== h) { x.hidden = h; x.refresh(); world.shadows(); } }
}

// ---------- tiles, map, panels ----------
function refresh() {
  if (!G) return; const s = G.s, t = Array(64).fill(null), set = (q, ty, c) => { if (q >= 0) t[q] = [ty, c]; };
  if (G.last) { set(G.last.from, HI.fill, 0x5c6cff); set(G.last.to, HI.fill, 0x7f8cff); }
  for (const id of s.frozen) set(sqOf(id), HI.frost, 0x8fe6ff); if (s.fire) set(s.fire.sq, HI.fire, 0xff6a1c);
  if (!busy && !G.end && !menuOpen) {
    if (E.inCheck(s, s.turn)) set(E.kingSq(s, s.turn), HI.corners, 0xff2030);
    const q = sqOf(G.sel); if (q >= 0) { set(q, HI.frame, TEAM[s.turn].glow); for (const m of mine()) set(m.to, m.cap !== undefined ? HI.corners : HI.dot, m.cap !== undefined ? (m.bounce ? 0xffa53d : 0xff4040) : m.k === 'tele' ? 0xb46bff : m.k === 'jump' ? 0xffe14d : 0x3dff8a); }
    if (cfg.view === 'fp') { const w = standing(), L = movesTo(w); if (w !== q) set(w, HI.frame, L.length ? (L[0].k === 'tele' ? 0xb46bff : 0x3dff8a) : 0x8a93ab); } else if (showCursor) set(cursor, HI.cursor, movesTo(cursor).length ? 0x3dff8a : 0xffffff);
  } else if (E.inCheck(s, s.turn)) set(E.kingSq(s, s.turn), HI.corners, 0xff2030);
  for (let i = 0; i < 64; i++) t[i] ? world.setTile(i, ...t[i]) : world.setTile(i, 0, 0);
  G.tiles = t; hud(true); panels(); drawMap();
}
const mapIcons = {}, mapIcon = (t, c, s) => mapIcons[t + c + s] || (mapIcons[t + c + s] = (() => { const k = document.createElement('canvas'); k.width = k.height = s; drawPiece(k.getContext('2d'), t, c, s * .08, s * .07, s * .84, 7); return k; })());
function drawMap() {
  if (!G || cfg.view !== 'fp') return; const cv = $('map'), dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * dpr); if (!W) return; if (cv.width !== W) cv.width = cv.height = W;
  const g = cv.getContext('2d'), k = W / 8.5, o = k / 4, fl = pieceAt(sqOf(eye.id))?.c === 'b', X = q => o + (fl ? 7 - E.file(q) : E.file(q)) * k, Y = q => o + (fl ? E.rank(q) : 7 - E.rank(q)) * k; g.clearRect(0, 0, W, W);
  for (let q = 0; q < 64; q++) { g.fillStyle = E.isDark(q) ? '#121a30' : '#33456f'; g.fillRect(X(q), Y(q), k + .5, k + .5); const t = G.tiles?.[q]; if (t) { const c = '#' + t[1].toString(16).padStart(6, '0'); if (t[0] === HI.dot) { g.fillStyle = c; g.beginPath(); g.arc(X(q) + k / 2, Y(q) + k / 2, k * .2, 0, 7); g.fill(); } else { g.globalAlpha = t[0] === HI.fill ? .3 : .55; g.fillStyle = c; g.fillRect(X(q), Y(q), k, k); g.globalAlpha = 1; } } }
  G.s.b.forEach((p, q) => { if (!p) return; g.drawImage(mapIcon(p.t, p.c, Math.round(k)), X(q), Y(q)); if (p.evo) { g.fillStyle = ELEMENT[p.t].color; g.beginPath(); g.arc(X(q) + k * .84, Y(q) + k * .16, k * .17, 0, 7); g.fill(); } });
  let mx = o + (eye.x / S + 4) * k, my = o + (eye.z / S + 4) * k, a = -eye.yaw; if (fl) { mx = W - mx; my = W - my; a += Math.PI; }
  g.save(); g.translate(mx, my); g.rotate(a); const r = g.createLinearGradient(0, 0, 0, -k * 2.6); r.addColorStop(0, '#ffffffaa'); r.addColorStop(1, '#ffffff00'); g.fillStyle = r; g.beginPath(); g.moveTo(0, 0); g.lineTo(-k * 1.3, -k * 2.6); g.lineTo(k * 1.3, -k * 2.6); g.fill(); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = dpr; g.beginPath(); g.moveTo(0, -k * .42); g.lineTo(k * .28, k * .3); g.lineTo(0, k * .14); g.lineTo(-k * .28, k * .3); g.closePath(); g.fill(); g.stroke(); g.restore();
}
function hud(force) {
  if (!G) return; const s = G.s, isT = app.classList.contains('touch'), q = sqOf(G.sel), p = pieceAt(q), fp = cfg.view === 'fp';
  const st = fp ? standing() : -1, a = fp && canAct() ? aimed() : null, key = [G.sel, st, a?.id, busy, s.ply, toastMsg, isT, cfg.view].join(); if (!force && key === uiKey) return; const moved = st !== +uiKey.split(',')[1]; uiKey = key;
  const n = p && E.need(s, p.t);
  $('info').hidden = !p; if (p) $('info').innerHTML = `${p.evo ? E.EVO[p.t] : E.NAMES[p.t]} ${E.name(q)}<small style="--e:${ELEMENT[p.t].color}">${s.frozen.includes(p.id) ? 'Frozen this turn' : p.evo ? ('bk'.includes(p.t) ? (p.used ? 'Power used' : 'Power ready') : p.t === 'p' ? 'Armor up' : 'Power active') : p.spent ? 'Armor broken' : `${ELEMENT[p.t].name}<span class="pips">${Array.from({ length: n }, (_, i) => `<i class="${i < p.caps ? 'f' : ''}"></i>`).join('')}</span>`}</small>`;
  $('bWind').hidden = !G.legal.some(m => m.k === 'wind') || G.end; $('bSkip').hidden = !G.legal.some(m => m.k === 'skip') || G.end;
  const pr = $('prompt'), L = fp ? movesTo(st) : []; let txt = toastMsg, cls = '';
  if (!txt && fp && !G.end) { if (L.length) { const m = L[0], w = { tele: 'Teleport to', jump: 'Jump to' }[m.k] || (m.castle ? 'Castle to' : 'Move to'); txt = `${isT ? '' : '<kbd>Space</kbd> '}${w} ${E.name(st)}`; cls = m.k === 'tele' ? 'tele' : 'ok'; } else if (st !== q) txt = `${E.name(st)}: not a legal move`; else txt = s.jump ? 'Walk to a yellow square to jump' : 'Walk to a green square'; }
  pr.innerHTML = txt; pr.className = cls; if (toastMsg && !fp) pr.style.display = 'block'; else pr.style.display = '';
  const hot = a && capOf(a); $('xhair').className = hot ? 'hot' : ''; $('aim').className = hot ? 'hot' : ''; $('aim').innerHTML = a ? (hot ? `${isT ? '' : '<kbd>F</kbd> '}${label(a)}${hot.bounce ? ' (armored)' : ''}` : label(a)) : ''; $('tFire').classList.toggle('hot', !!hot); $('tMove').classList.toggle('hot', !!L.length);
  if (fp && moved && !force) refresh();
}
const fmt = t => (t >= 20 ? `${Math.floor(Math.ceil(t) / 60)}:${String(Math.ceil(t) % 60).padStart(2, '0')}` : `0:${t.toFixed(1).padStart(4, '0')}`);
const pts = v => (v % 1 ? (v > 1 ? Math.floor(v) : '') + '½' : v);
function panels() {
  const lead = E.material(G.s);
  for (const c of 'wb') {
    const el = $('p' + c), on = G.s.turn === c && !G.end; el.classList.toggle('on', on);
    const caps = G.cap[c].slice().sort((x, y) => E.VALUE[y] - E.VALUE[x] || (x < y ? -1 : 1));
    el.innerHTML = `<div class="who">${pieceSVG('k', c)}${SIDE[c]}<em>${G.end ? '' : on ? (E.inCheck(G.s, c) ? 'In check' : 'To move') : ''}</em></div><div class="clock ${G.clock ? '' : 'off'}">${G.clock ? fmt(G.clock[c]) : 'No clock'}</div><div class="caps" aria-label="Captured">${caps.map(t => pieceSVG(t, E.other(c))).join('') || '<small>No captures</small>'}${lead[c] > 0 ? `<b>+${lead[c]}</b>` : ''}</div>`;
  }
  $('score').innerHTML = `<i></i>${pts(score.w)}<span>–</span>${pts(score.b)}<i class="b"></i>`;
  $('bUndo').hidden = !!G.clock; $('bUndo').disabled = busy || !G.moves.length || !!G.end; $('bResign').disabled = !!G.end;
  const kb = cfg.view === 'fp' ? [['W A S D', 'walk'], ['Space', 'move here'], ['F', 'fire'], ['R', 'aim at next target'], ['Q E', 'change piece'], ['Z C', 'turn, or drag'], ['L', 'full screen']] : [['W A S D', 'move cursor'], ['Space', 'select or move'], ['Q E', 'change piece'], ...(cfg.view === '3d' ? [['Drag', 'orbit'], ['Wheel', 'zoom']] : []), ['1 2 3', 'views'], ['L', 'full screen']];
  $('keys').innerHTML = kb.map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('');
}

// ---------- menus ----------
const IC = { on: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5"/></svg>', full: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>', small: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>', menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>' };
$('bMenu').innerHTML = IC.menu; $('bFull').innerHTML = IC.full;
function mute(m) { cfg.mute = m; saveCfg(); setMuted(m); $('bMute').innerHTML = m ? IC.off : IC.on; $('bMute').setAttribute('aria-label', m ? 'Unmute' : 'Mute'); $('bMute').setAttribute('aria-pressed', m); }
const armed = new Map();
/** Destructive buttons need a second tap within three seconds. */
function twice(b, need, fn, text = 'Tap again to confirm') {
  if (!need || armed.has(b)) { disarm(b); return fn(); }
  const html = b.innerHTML; b.textContent = text; b.classList.add('arm'); armed.set(b, { html, t: setTimeout(() => disarm(b), 3000) });
}
function disarm(b) { const a = armed.get(b); if (!a) return; clearTimeout(a.t); b.innerHTML = a.html; b.classList.remove('arm'); armed.delete(b); }
const live = () => G && G.moves.length > 0 && !G.end;
function radios(name, opts, val, legend) { return `<fieldset><legend>${legend}</legend><div class="seg">${opts.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${v === val ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`; }
function showMenu() {
  menuOpen = true; app.classList.add('menu'); held.clear(); $('over').hidden = true; const m = $('menu'), go = live();
  m.innerHTML = `<div><h2><span>Elemental</span> <span>Chess</span></h2><p>Two players, one device. Pieces that capture evolve. Every capture is a shot.</p>
    ${go ? '<div class="row" style="margin:0 0 20px"><button class="pri" id="mGo">Continue game</button></div>' : ''}
    ${radios('tc', [['3+2', '3+2'], ['5+3', '5+3'], ['10+5', '10+5'], ['none', 'No clock']], cfg.tc, 'Clock for the next game')}
    <label class="chk"><input type="checkbox" id="mQuick" ${cfg.quick ? 'checked' : ''}><span>Quick powers<small>Every piece evolves after 1 capture</small></span><i></i></label>
    <div class="row"><button class="${go ? '' : 'pri'}" id="mNew">New game</button><button id="mHelp">How to play</button></div>
    <details><summary>Settings</summary>${radios('ql', [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']], cfg.quality, 'Graphics')}
    <label class="chk"><input type="checkbox" id="mTurn" ${cfg.turn ? 'checked' : ''}><span>Turn the board each move<small>3D board and 2D face the player to move</small></span><i></i></label>
    <div class="row" style="margin:6px 0 12px"><button id="mScore">Reset match score</button></div></details></div>`;
  m.hidden = false; refresh(); m.querySelector('.pri').focus();
}
function closeMenu() { menuOpen = false; app.classList.remove('menu'); $('menu').hidden = true; $('help').hidden = true; if (G.end && cfg.view !== '2d') cine = true; refresh(); document.activeElement?.blur(); }
$('menu').addEventListener('change', e => { const t = e.target; if (t.name === 'tc') cfg.tc = t.value; if (t.name === 'ql') { cfg.quality = t.value; world.setScale(1); world.setQuality(t.value === 'auto' ? autoQ : t.value); rebuild(); } if (t.id === 'mQuick') cfg.quick = t.checked; if (t.id === 'mTurn') cfg.turn = t.checked; saveCfg(); });
$('menu').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; unlock(); if (b.id === 'mGo') closeMenu(); if (b.id === 'mNew') twice(b, live(), start, 'Tap again to start over'); if (b.id === 'mHelp') showHelp(); if (b.id === 'mScore') twice(b, true, () => { score.w = score.b = 0; saveScore(); panels(); b.textContent = 'Score reset'; }); });
function start() { stopAll(); setup({ tc: cfg.tc, quick: cfg.quick }); store.set('game', null); closeMenu(); setView(cfg.view); }
function rematch() { stopAll(); const o = G.opt; setup({ ...o }); store.set('game', null); setView(cfg.view); call('White to move', G.opt.quick ? 'Quick powers' : 'New game', TEAM.w.css, true); }
function stopAll() { anim.list.length = 0; hooks.clear(); busy = false; app.classList.remove('busy', 'cine'); $('fade').style.opacity = 0; $('promo').hidden = true; callQ = []; for (const c of fx.root.children.slice()) if (c.userData.muzzle || c.type === 'Sprite') fx.root.remove(c); for (const a of armed.keys()) disarm(a); }
function showOver() {
  if (menuOpen) return; const r = G.end, el = $('over');
  el.innerHTML = `<h2 style="color:${r.win ? TEAM[r.win].css : '#fff'}">${r.win ? SIDE[r.win] + ' wins' : 'Draw'}</h2><p>${r.why}. Match score: White ${pts(score.w)}, Black ${pts(score.b)}</p><div class="row"><button class="pri" id="oRe">Rematch</button><button id="oMenu">Menu</button></div>`; el.hidden = false; $('oRe').focus(); $('oRe').onclick = rematch; $('oMenu').onclick = showMenu;
}
const POW = { p: ['2 captures', 'Survives one attack. The attacker stays put and loses the turn. The pawn is then normal for good.'], n: ['2 captures', 'After a capture it may jump again to an empty square, or skip.'], b: ['2 captures', 'Once per game it teleports to any empty square of the other color. This is its move.'], r: ['2 captures', 'After moving, it freezes enemies directly beside it for their next turn. Frozen pieces cannot move or give check. Kings are immune.'], q: ['3 captures', 'The square she leaves burns for the opponent’s turn. Nothing can stop on it or slide through. Knights jump over.'], k: ['1 capture', 'Once per game, instead of moving, it pushes every neighbor one square away if that square is free. Pawns are never pushed onto an end rank.'] };
function showHelp() {
  held.clear(); const h = $('help'), keys = [['W A S D', 'or arrows: walk, or move the cursor'], ['Space', 'move to the square you stand on'], ['F', 'or click: shoot the target in the crosshair'], ['R', 'aim at the next legal target'], ['Q E', 'switch piece'], ['Z C', 'turn left and right, or drag to look'], ['G', 'Wind King push'], ['X', 'skip the second knight jump'], ['1 2 3', '1st person, 3D board, 2D'], ['U', 'undo, in games with no clock'], ['M', 'mute'], ['L', 'full screen; Esc leaves it']];
  h.innerHTML = `<div><button class="close" id="hClose">Close</button><h2>How to play</h2><p>Standard chess, plus powers. A piece evolves after enough captures, and its power starts on its next move. A promoted pawn starts fresh. No power may leave your own king in check.</p><div class="pw">${'pnbrqk'.split('').map(t => `<div>${glyphSVG(t)}<b style="color:${ELEMENT[t].color}">${E.EVO[t]}</b><p>${POW[t][0]}. ${POW[t][1]}</p></div>`).join('')}</div>
    <h3>Colors on the board</h3><p>Green: legal move. Red: legal target. Orange: a Stone Pawn that will block the shot. Violet: teleport. Yellow: second knight jump.</p><h3>Keyboard</h3><div class="kt">${keys.map(([k, v]) => `<span><kbd style="display:inline-block">${k}</kbd>${v}</span>`).join('')}</div>
    <h3>Touch</h3><p>In first person, slide the round pad to walk, drag the picture to look, and use Aim, Fire and Move. In the other views, tap a piece and then a square. Pinch to zoom the 3D board.</p></div>`; h.hidden = false; $('hClose').onclick = () => { h.hidden = true; if (menuOpen) $('mHelp')?.focus(); else document.activeElement?.blur(); }; $('hClose').focus(); h.scrollTop = 0;
}
$('bHelp').onclick = showHelp; $('bMenu').onclick = () => { if (!busy) showMenu(); }; $('bMute').onclick = () => mute(!cfg.mute);
$('bResign').onclick = () => twice($('bResign'), true, () => { if (!canAct()) return; finish({ win: E.other(G.s.turn), why: SIDE[G.s.turn] + ' resigned' }); }, 'Tap again to resign');
$('bRematch').onclick = () => twice($('bRematch'), live(), rematch, 'Tap again to restart');
function undo() { if (!canAct() || G.clock || !G.moves.length) return; sfx.ui(); replay(G.moves.slice(0, -1)); saveGame(); tintFor(); }
$('bUndo').onclick = undo; $('bWind').onclick = wind; $('bSkip').onclick = skip;
$('views').onclick = e => { const v = e.target.dataset.v; if (v && !busy) setView(v); };

// ---------- full screen (falls back to filling the window where the browser refuses) ----------
let full = false;
function setFull(on) {
  full = on; $('bFull').innerHTML = on ? IC.small : IC.full; $('bFull').setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
  try { if (on) (app.requestFullscreen || app.webkitRequestFullscreen)?.call(app)?.catch?.(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); } catch { /* window-filling mode still works */ }
  size();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && full) setFull(false); size(); });
$('bFull').onclick = () => setFull(!full);
function size() {
  const home = cfg.view === 'fp' && !app.classList.contains('touch') ? $('bottom') : $('acts'); if ($('ctx').parentNode !== home) home.prepend($('ctx'));
  app.classList.toggle('over', full || (innerHeight < 500 && innerWidth > innerHeight)); for (const b of $('views').children) { b.classList.toggle('on', b.dataset.v === cfg.view); b.setAttribute('aria-pressed', b.dataset.v === cfg.view); }
  if (menuOpen) app.classList.add('menu'); world.resize(stage.clientWidth, stage.clientHeight); drawMap();
}
new ResizeObserver(size).observe(stage); addEventListener('resize', size);

// ---------- keyboard ----------
const DIR = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowLeft: 'a', ArrowDown: 's', ArrowRight: 'd', KeyZ: 'z', KeyC: 'c' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return; unlock(); const c = e.code;
  if (!$('help').hidden) { if (c === 'Escape') $('hClose').click(); return; }
  if (!$('promo').hidden) { if (c === 'Escape') $('promo').hidden = true; const b = [...$('promo').querySelectorAll('button')], i = b.indexOf(document.activeElement); if (/^(Digit|Numpad)[1-4]$/.test(c)) b[+c.slice(-1) - 1]?.click(); if (c === 'ArrowRight' || c === 'ArrowLeft') b[(i + (c === 'ArrowRight' ? 1 : -1) + b.length) % b.length].focus(); e.preventDefault(); if (c === 'Enter' || c === 'Space') b[Math.max(i, 0)].click(); if (c === 'Tab') b[(i + 1) % b.length].focus(); return; }
  if (menuOpen) { if (c === 'Escape' && live()) closeMenu(); return; }
  if (document.activeElement?.closest?.('.card,.sheet')?.hidden) document.activeElement.blur(); // a closed dialog must not keep the focus
  const f = document.activeElement, onBtn = f && f.tagName === 'BUTTON' && f.matches(':focus-visible');
  if (onBtn && (c === 'Enter' || c === 'Space')) return;
  if (c === 'Escape') { if (full) return setFull(false); if (G.sel && cfg.view !== 'fp' && !G.s.jump) { G.sel = 0; refresh(); } return; }
  if (c === 'KeyM') return mute(!cfg.mute); if (c === 'KeyL') return setFull(!full);
  if (/^Digit[123]$/.test(c)) { if (!busy) setView(['fp', '3d', '2d'][+c[5] - 1]); return; }
  if (over()) return;
  if (DIR[c]) { e.preventDefault(); if (f && f !== document.body) f.blur(); const d = DIR[c]; if (cfg.view === 'fp') held.add(d); else if (canAct() && 'wasd'.includes(d)) moveCursor(d === 'd' ? 1 : d === 'a' ? -1 : 0, d === 'w' ? 1 : d === 's' ? -1 : 0); return; }
  if (e.repeat) return;
  if (c === 'KeyQ') cycle(-1); if (c === 'KeyE') cycle(1); if (c === 'KeyG') wind(); if (c === 'KeyX') skip(); if (c === 'KeyU') undo();
  if (cfg.view === 'fp') { if (c === 'Space') { e.preventDefault(); place(); } if (c === 'KeyF') fire(); if (c === 'KeyR') aimNext(); }
  else if (c === 'Space' || c === 'Enter' || c === 'KeyF') { e.preventDefault(); showCursor = true; tapSquare(cursor); }
});
addEventListener('keyup', e => { if (DIR[e.code]) held.delete(DIR[e.code]); }); addEventListener('blur', () => held.clear());
// a mouse click should not leave focus behind, or Space would press the button again
addEventListener('click', e => { if (e.detail && e.target.closest?.('#top,#foot,#stage')) document.activeElement?.blur(); });

// ---------- pointer: look, orbit, zoom, tap ----------
const ptr = new Map(), gl = $('gl'); let pinch = 0, dragged = 0;
gl.addEventListener('pointerdown', e => { unlock(); try { gl.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptr.size === 1) dragged = 0; pinch = 0; showCursor = false; });
gl.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; dragged += Math.abs(dx) + Math.abs(dy); if (dragged < 7) return;
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch && cfg.view === '3d') orbit.zoom = clamp(orbit.zoom * pinch / d, .4, 1.5); pinch = d; return; }
  const k = 1 / Math.max(300, stage.clientHeight);
  if (cfg.view === 'fp') { if (!busy) { eye.yaw -= dx * k * 1.9; eye.pitch -= dy * k * 1.5; } } else if (cfg.view === '3d') { orbit.az -= dx * k * 3; orbit.el += dy * k * 2.2; }
});
const lift = e => {
  if (!ptr.delete(e.pointerId) || e.type !== 'pointerup' || dragged >= 7 || ptr.size) return;
  const r = gl.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width * 2 - 1, ny = 1 - (e.clientY - r.top) / r.height * 2;
  if (cfg.view !== 'fp') return tapSquare(squareAt(nx, ny));
  if (!canAct()) return; const here = aimed(); if (here && capOf(here)) return fire();
  const h = pick(nx, ny, 1.1), t = h.find(x => capOf(x.a)) || h[0]; if (!t) return;       // tapped away from the crosshair: aim there first
  if (capOf(t.a)) { sfx.ui(); turnTo(t.a.mid); } else if (t.a.c === G.s.turn && !G.s.jump) { sfx.ui(); enter(t.a.id); } else { toast(why(t.a)); sfx.no(); }
};
gl.addEventListener('pointerup', lift); gl.addEventListener('pointercancel', lift);
gl.addEventListener('wheel', e => { e.preventDefault(); if (cfg.view === '3d') orbit.zoom = clamp(orbit.zoom * Math.exp(e.deltaY * .001), .4, 1.5); }, { passive: false });
gl.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('touchstart', () => { if (!app.classList.contains('touch')) { app.classList.add('touch'); size(); hud(true); } }, { passive: true });
$('map').addEventListener('click', e => { if (!canAct() || G.s.jump) return; const r = $('map').getBoundingClientRect(), k = r.width / 8.5, x = Math.floor((e.clientX - r.left) / k - .25), y = Math.floor((e.clientY - r.top) / k - .25), fl = pieceAt(sqOf(eye.id))?.c === 'b', q = fl ? E.at(7 - x, y) : E.at(x, 7 - y), p = pieceAt(q); if (p && p.c === G.s.turn) { sfx.ui(); enter(p.id); } });
{
  const d = $('dpad'), nub = d.querySelector('em'); let id = null;
  const mv = e => { const r = d.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left) / R - 1, y = 1 - (e.clientY - r.top) / R; const L = Math.hypot(x, y); if (L > 1) { x /= L; y /= L; } stick.x = Math.abs(x) < .16 ? 0 : x; stick.y = Math.abs(y) < .16 ? 0 : y; nub.style.transform = `translate(${x * R * .55}px,${-y * R * .55}px)`; };
  d.addEventListener('pointerdown', e => { e.preventDefault(); unlock(); id = e.pointerId; try { d.setPointerCapture(id); } catch { /* synthetic pointer */ } mv(e); }); d.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) d.addEventListener(t, () => { id = null; stick.x = stick.y = 0; nub.style.transform = ''; });
}
$('tFire').onclick = fire; $('tMove').onclick = place; $('tAim').onclick = aimNext; $('tPrev').onclick = () => cycle(-1); $('tNext').onclick = () => cycle(1);
addEventListener('pointerdown', unlock, true);

// ---------- frame loop ----------
let last = 0, slow = 0, frames = 0, tickS = 0, saveT = 0, mapT = 0;
function clocks(dt) {
  if (!G.clock || G.end || busy || menuOpen || !G.moves.length || !$('help').hidden) return; const c = G.s.turn, before = G.clock[c]; G.clock[c] = Math.max(0, before - dt);
  const now = fmt(G.clock[c]), el = $('p' + c).querySelector('.clock'); if (el.textContent !== now) el.textContent = now; el.classList.toggle('low', G.clock[c] < 20);
  if (G.clock[c] < 10 && Math.ceil(before) !== Math.ceil(G.clock[c])) sfx.tick(); if ((saveT += dt) > 1) { saveT = 0; saveGame(); }
  if (!G.clock[c]) { $('promo').hidden = true; finish({ win: E.other(c), why: SIDE[c] + ' ran out of time' }); }
}
function frame(now) {
  requestAnimationFrame(frame); const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, .05); U.t.value = (U.t.value + dt) % 3600; // long gaps are pauses
  anim.step(Math.min(raw, .1)); if (G) { clocks(clamp(raw, 0, 1)); placeCamera(dt); for (const h of hooks) h(); fx.update(dt, U.t.value); world.halo.rotation.y += dt * .05; if (!menuOpen && !busy) hud(); if ((mapT += dt) > .06 && cfg.view === 'fp' && !menuOpen) { mapT = 0; drawMap(); } }
  world.render(); frames++;
  // keep it smooth: drop resolution first, then effects
  if (cfg.quality === 'auto' && frames > 40 && raw < .5 && !params.has('fixed')) { slow = slow * .97 + raw * .03; if (slow > .0225) { slow = .012; frames = 0; if (world.scale > .72) world.setScale(world.scale - .14); else if (world.quality !== 'low') { world.setScale(1); world.setQuality(world.quality === 'high' ? 'medium' : 'low'); } } } else if (frames <= 40) slow = .012;
}
addEventListener('pagehide', saveGame); document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

mute(cfg.mute); app.dataset.view = cfg.view; fx.warm();
if (!loadGame()) setup({ tc: cfg.tc, quick: cfg.quick }); setView(cfg.view); showMenu(); world.shadows(); requestAnimationFrame(t => { last = t; frame(t); });

// Test and debugging handle.
window.EC = { E, cfg, world, anim, fx, eye, orbit, actors, get G() { return G; }, get busy() { return busy; }, get cur() { return cursor; }, get aimed() { return aimed(); }, load(fen, over = {}, opt = {}) { stopAll(); setup({ tc: 'none', quick: false, ...opt }, fen); G.test = !opt.keep; for (const [k, v] of Object.entries(over)) Object.assign(G.s.b[E.sq(k)], v); G.legal = E.legal(G.s); rebuild(); if (menuOpen) closeMenu(); setView(cfg.view); }, move: (t, k = 'move', promo) => commit({ k, from: E.sq(t.slice(0, 2)), to: E.sq(t.slice(2, 4)), promo }), setView, enter: q => enter(G.s.b[E.sq(q)].id), closeMenu, refresh };
