// Animated things: piece actors with their evolved effects, particles, bolts, shards, shockwaves, guns.
import * as T from 'three';
import { S, sx, sz, U, NOISE, OUT } from './world.js';
import { pieceGeo, shardGeo, armourGeo, gunGeo, GUN_LOOK, TEAM, HEIGHT } from './models.js';
import { drawPiece, drawGlyph, ELEMENT } from './icons.js';

const col = (c, k = 1) => new T.Color(c).multiplyScalar(k);
const rnd = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
export const ease = { io: t => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), out: t => 1 - (1 - t) ** 3, in: t => t * t, back: t => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2, lin: t => t };

// ---------- timeline: promises driven by the frame loop, so everything pauses and speeds up together ----------
export const anim = {
  list: [], speed: 1,
  get busy() { return this.list.length > 0; },
  tween(sec, fn, e = ease.io) { return new Promise(res => this.list.push({ t: 0, sec: Math.max(sec, 1e-4), fn, e, res })); },
  wait(sec) { return this.tween(sec, () => {}); },
  step(dt) {
    dt *= this.speed;
    for (const a of this.list.slice()) { a.t += dt; const k = Math.min(1, a.t / a.sec); a.fn(a.e(k), k); if (k >= 1) { this.list.splice(this.list.indexOf(a), 1); a.res(); } }
  },
};

// ---------- materials ----------
const rimmed = (m, rim, power = 2.6) => {
  m.onBeforeCompile = sh => {
    sh.uniforms.rimC = { value: rim }; sh.uniforms.rimP = { value: power };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimC;uniform float rimP;')
      .replace('#include <opaque_fragment>', 'outgoingLight+=rimC*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),rimP);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'rim';
  return m;
};
const teamMat = {}, glowMat = {};
for (const c of 'wb') {
  const t = TEAM[c];
  teamMat[c] = rimmed(new T.MeshStandardMaterial({ color: t.body, metalness: t.metal, roughness: t.rough, vertexColors: true }), col(t.glow, c === 'w' ? .3 : .95));
  glowMat[c] = new T.MeshBasicMaterial({ color: col(t.glow, 1.9) });
}
const stoneMat = rimmed(new T.MeshStandardMaterial({ color: 0x9a7b55, metalness: .05, roughness: .92, vertexColors: true, flatShading: true }), col(0xffa84d, .25));
const iceMat = rimmed(new T.MeshStandardMaterial({ color: 0xbfefff, metalness: .1, roughness: .12, transparent: true, opacity: .72, emissive: 0x2a86b8, emissiveIntensity: .55, flatShading: true }), col(0xaef0ff, 1));
const frostMat = rimmed(new T.MeshStandardMaterial({ color: 0xaee8ff, metalness: .1, roughness: .15, transparent: true, opacity: .42, emissive: 0x3fa9dd, emissiveIntensity: .4, depthWrite: false }), col(0xc8f6ff, 1.5), 1.7);

function shardMat(src, T_, dir) {
  const m = src.clone(); m.side = T.DoubleSide;
  const prev = src.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev && prev.call(src, sh, r); sh.uniforms.uT = T_; sh.uniforms.uD = { value: dir };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aC;attribute vec4 aR;uniform float uT;uniform vec3 uD;
      vec3 spin(vec3 v){vec3 k=normalize(aR.xyz-.5+.001);float a=uT*(3.+aR.w*13.);return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a));}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal=spin(objectNormal);')
      .replace('#include <begin_vertex>', `float e=(1.-exp(-2.4*uT))/2.4;vec3 out3=normalize(vec3(aC.x,.15,aC.z)+(aR.xyz-.5)*.9);
      vec3 q=aC+(out3*(1.6+3.4*aR.w)+uD*(1.5+3.5*aR.x)+vec3(0.,1.6+2.6*aR.y,0.))*e*1.5;q.y-=7.5*uT*uT;q.y=max(q.y,.05);
      vec3 transformed=q+spin(position-aC)*(1.-smoothstep(.75,1.25,uT));`);
  };
  m.customProgramCacheKey = () => 'shard' + (prev ? src.customProgramCacheKey() : '');
  return m;
}

const shader = (o, fragment, extra = {}) => new T.ShaderMaterial({
  transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: U.t, ...o },
  vertexShader: 'varying vec2 u;varying vec3 n,e;void main(){u=uv;vec4 v=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);e=normalize(-v.xyz);gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float t;varying vec2 u;varying vec3 n,e;${NOISE}${fragment}`, ...extra });

const flameMat = shader({}, `void main(){float y=u.y;float x=u.x*7.;float n1=fbm(vec2(x,y*2.2-t*1.9)),n2=fbm(vec2(x*1.9+9.,y*3.4-t*2.8));
  float a=smoothstep(y*.95+.02,y*.95+.42,n1*.75+n2*.45)*smoothstep(0.,.08,y);float f=abs(dot(n,e));a*=smoothstep(.05,.5,f);
  vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.72,.2),smoothstep(.45,.95,n1+n2*.5-y*.45));gl_FragColor=vec4(c*1.5,a*.85);${OUT}}`);
const smokeMat = shader({}, `void main(){float n1=fbm(vec2(u.x*6.+t*.25,u.y*2.4-t*.55));float a=smoothstep(.38,.72,n1)*(1.-u.y)*smoothstep(0.,.12,u.y);float f=abs(dot(n,e));
  gl_FragColor=vec4(mix(vec3(.05,.0,.12),vec3(.42,.12,.85),smoothstep(.55,.85,n1)),a*f*.8);${OUT}}`, { blending: T.NormalBlending });
const orbMat = shader({}, `void main(){float f=1.-abs(dot(n,e));vec3 c=mix(vec3(.012,.0,.03),vec3(.75,.3,1.)*1.6,pow(f,1.8));gl_FragColor=vec4(c,.95);${OUT}}`, { blending: T.NormalBlending, depthWrite: true, side: T.FrontSide });
const windMat = shader({}, `void main(){float a=smoothstep(0.,.75,u.x)*smoothstep(1.,.93,u.x);gl_FragColor=vec4(vec3(.42,1.,.78)*1.25,a*.85);${OUT}}`);
const arcMat = new T.MeshBasicMaterial({ color: col(0xffe45c, 2.1), side: T.DoubleSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false });

const canvasTex = (n, fn) => { const c = document.createElement('canvas'); c.width = c.height = n; fn(c.getContext('2d'), n); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
const glowTex = canvasTex(128, (g, n) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.18, 'rgba(255,255,255,.75)'); r.addColorStop(.45, 'rgba(255,255,255,.18)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, n, n); });
const starTex = canvasTex(256, (g) => {
  g.translate(128, 128); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) { g.save(); g.rotate(i / 9 * 6.283 + (i % 2) * .2); const L = i % 3 ? 78 : 124, r = g.createLinearGradient(0, 0, L, 0); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(0, -13); g.lineTo(L, 0); g.lineTo(0, 13); g.fill(); g.restore(); }
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 60); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-128, -128, 256, 256);
});
const ringTex = canvasTex(256, g => { const r = g.createRadialGradient(128, 128, 60, 128, 128, 126); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(.7, 'rgba(255,255,255,.35)'); r.addColorStop(.88, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });

// ---------- flat icons for the 2D view ----------
const flatGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), flat = {};
const flatMat = (k, fn) => flat[k] || (flat[k] = new T.MeshBasicMaterial({ map: canvasTex(256, fn), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
const iconMat = (t, c) => flatMat(t + c, g => { g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 14; g.shadowOffsetY = 6; drawPiece(g, t, c, 26, 24, 204, 4); });
const badgeMat = t => flatMat('evo' + t, g => {
  const e = ELEMENT[t]; g.strokeStyle = e.color; g.shadowColor = e.color; g.shadowBlur = 16; g.lineWidth = 7; g.setLineDash([46, 14]);
  g.beginPath(); g.roundRect(14, 14, 228, 228, 40); g.stroke(); g.stroke(); g.setLineDash([]); g.shadowBlur = 0;
  g.fillStyle = '#080c18'; g.beginPath(); g.arc(207, 50, 40, 0, 7); g.fill(); g.lineWidth = 5; g.stroke(); drawGlyph(g, t, 182, 25, 50);
});

export function createFX(world) {
  const { scene, camera, flash } = world, root = new T.Group(); scene.add(root);
  const seg = () => (world.quality === 'low' ? 22 : 36);
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);

  // ---------- particles ----------
  const N = 1100, P = { pos: new Float32Array(N * 3), vel: new Float32Array(N * 3), col: new Float32Array(N * 4), size: new Float32Array(N), life: new Float32Array(N), max: new Float32Array(N), grav: new Float32Array(N), s0: new Float32Array(N), a0: new Float32Array(N) };
  const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(P.pos, 3)); pg.setAttribute('c', new T.BufferAttribute(P.col, 4)); pg.setAttribute('s', new T.BufferAttribute(P.size, 1));
  const ptMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { h: { value: 500 } },
    vertexShader: 'attribute vec4 c;attribute float s;uniform float h;varying vec4 k;void main(){k=c;vec4 v=modelViewMatrix*vec4(position,1.);gl_PointSize=min(s*h*projectionMatrix[1][1]/max(-v.z,.2),h*.35);gl_Position=projectionMatrix*v;if(s<=0.)gl_Position=vec4(2.,2.,2.,1.);}',
    fragmentShader: `varying vec4 k;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.0,d);gl_FragColor=vec4(k.rgb*(1.+a*a),k.a*a*a);${OUT}}` });
  const points = new T.Points(pg, ptMat); points.frustumCulled = false; root.add(points);
  let head = 0, live = 0;
  const cc = new T.Color();
  function puff(x, y, z, vx, vy, vz, color, size, life, grav = 0, alpha = 1) {
    const i = head; head = (head + 1) % N; cc.set(color);
    P.pos.set([x, y, z], i * 3); P.vel.set([vx, vy, vz], i * 3); P.col.set([cc.r * 1.6, cc.g * 1.6, cc.b * 1.6, alpha], i * 4); P.s0[i] = size; P.life[i] = P.max[i] = life; P.grav[i] = grav; P.a0[i] = alpha;
  }
  const burst = (p, n, color, speed, size, life, grav = 5, up = .5) => { n = world.quality === 'low' ? n >> 1 : n; for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), y = rnd(-1, 1), r = Math.sqrt(1 - y * y), s = speed * rnd(.25, 1); puff(p.x, p.y, p.z, Math.cos(a) * r * s, (y + up) * s, Math.sin(a) * r * s, i % 4 ? color : 0xffffff, size * rnd(.5, 1.3), life * rnd(.5, 1), grav); } };

  // ---------- one-shot sprites and rings ----------
  function sprite(p, color, size, sec, tex = glowTex, grow = 1.6, k = 1.5) {
    const m = new T.SpriteMaterial({ map: tex, color: col(color, k), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false, rotation: rnd(0, 6) }), s = new T.Sprite(m);
    s.position.copy(p); root.add(s);
    return anim.tween(sec, (_, t) => { s.scale.setScalar(size * lerp(1, grow, ease.out(t))); m.opacity = (1 - t) ** 1.5; }).then(() => { root.remove(s); m.dispose(); });
  }
  function wave(p, color, size, sec) {
    const m = new T.MeshBasicMaterial({ map: ringTex, color: col(color, 1.6), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), r = new T.Mesh(flatGeo, m);
    r.position.set(p.x, .07, p.z); root.add(r);
    return anim.tween(sec, (_, t) => { r.scale.setScalar(.3 + size * ease.out(t)); m.opacity = (1 - t) ** 1.3; }).then(() => { root.remove(r); m.dispose(); });
  }
  const near = p => Math.min(1, (p.distanceTo(camera.position) / 4) ** 2 + .015); // a flash at arm's length must not white out the view
  function lightUp(p, color, power, sec) { flash.position.copy(p); flash.color.set(color); return anim.tween(sec, (_, t) => { flash.intensity = power * near(p) * (1 - t) ** 2; }); }

  let shardsAlive = 0;
  function shatter(actor, geos, dir) {
    const T_ = { value: 0 }, g = new T.Group(); g.position.copy(actor.group.position); g.rotation.copy(actor.group.rotation);
    const d = dir.clone().applyQuaternion(g.quaternion.clone().invert()), mats = [];
    for (const [geo, mat] of geos) { const m = shardMat(mat, T_, d), me = new T.Mesh(shardGeo(geo), m); me.castShadow = false; mats.push(m); g.add(me); }
    root.add(g); shardsAlive++;
    return anim.tween(1.25, (_, t) => { T_.value = .05 + t * 1.2; }).then(() => { root.remove(g); mats.forEach(m => m.dispose()); shardsAlive--; });
  }

  const boltMat = c => new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { c: { value: col(c, 1.8) } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 c;varying vec2 u;void main(){float y=abs(u.y-.5)*2.;float h=u.x*u.x;float core=smoothstep(.32*u.x+.02,0.,y);float a=exp(-y*y*5.)*(1.-y)*h;gl_FragColor=vec4(mix(c,vec3(3.),core*.8*u.x),a+core*h*.9);${OUT}}` });
  const boltGeo = new T.PlaneGeometry(1, 1).translate(-.5, 0, 0);
  /** Glowing bolt with a trail from a to b. */
  function bolt(a, b, color, sec, width = .42) {
    const m = boltMat(color), q = new T.Mesh(boltGeo, m), d = b.clone().sub(a), L = d.length(); d.normalize(); q.frustumCulled = false;
    const head = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: col(color, 2), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); head.scale.setScalar(width * 2.1);
    root.add(q, head); const tint = m.uniforms.c.value.clone(), p = V(), side = V(), up = V(), to = V(), M = new T.Matrix4(); let last = 0;
    return anim.tween(sec, (_, t) => {
      p.copy(a).addScaledVector(d, L * t); head.position.copy(p); q.position.copy(p);
      to.copy(camera.position).sub(p).normalize(); up.crossVectors(to, d).normalize(); side.crossVectors(d, up);
      q.quaternion.setFromRotationMatrix(M.makeBasis(d, up, side)); q.scale.set(Math.min(L * t + .01, 2.6), width, 1);
      flash.position.copy(p); flash.color.set(color); flash.intensity = 26 * near(p); m.uniforms.c.value.copy(tint).multiplyScalar(.35 + .65 * near(p)); head.scale.setScalar(width * 2.1 * (.3 + .7 * near(p)));
      for (; last < t * L; last += .22) puff(a.x + d.x * last, a.y + d.y * last, a.z + d.z * last, rnd(-.3, .3), rnd(-.2, .4), rnd(-.3, .3), color, .11, .4);
    }, ease.lin).then(() => { root.remove(q, head); m.dispose(); head.material.dispose(); });
  }

  // ---------- guns ----------
  function makeGun(t, c) {
    const G = gunGeo(t), L = GUN_LOOK[t], g = new T.Group(), body = new T.Color(L.body || TEAM[c].body);
    const m = rimmed(new T.MeshStandardMaterial({ color: body, metalness: .9, roughness: .27, vertexColors: true }), col(L.bolt || TEAM[c].glow, .45));
    const color = L.bolt || TEAM[c].glow;
    g.add(new T.Mesh(G.body, m), new T.Mesh(G.glow, new T.MeshBasicMaterial({ color: col(color, 2) })));
    g.children[0].castShadow = true; g.userData = { muzzle: G.muzzle, color, size: L.size };
    g.dispose = () => { root.remove(g); g.children.forEach(x => x.material.dispose()); };
    root.add(g); return g;
  }

  // ---------- actors ----------
  const up = new T.Vector3(0, 1, 0), all = new Set();
  class Actor {
    constructor(p, sq) {
      this.id = p.id; this.c = p.c; this.group = new T.Group(); this.group.rotation.y = p.c === 'w' ? 0 : Math.PI;
      this.solid = new T.Group(); this.group.add(this.solid); this.phase = Math.random() * 9;
      this.body = new T.Mesh(undefined, teamMat[p.c]); this.glow = new T.Mesh(undefined, glowMat[p.c]); this.body.castShadow = true; this.body.receiveShadow = true;
      this.solid.add(this.body, this.glow);
      this.icon = new T.Mesh(flatGeo, null); this.badge = new T.Mesh(flatGeo, null); this.icon.scale.setScalar(1.82); this.badge.scale.setScalar(1.92);
      this.icon.position.y = .1; this.badge.position.y = .14; this.icon.renderOrder = 3; this.badge.renderOrder = 4; this.group.add(this.icon, this.badge);
      this.evo = false; this.frozen = false; this.hidden = false; this.setType(p.t); this.place(sq); if (p.evo) this.setEvo(true); this.refresh(); root.add(this.group); all.add(this);
    }
    setType(t) {
      if (this.evo) this.setEvo(false);
      this.t = t; const g = pieceGeo(t, seg()); this.body.geometry = g.body; this.glow.geometry = g.glow; this.icon.material = iconMat(t, this.c); if (this.ice) this.ice.geometry = g.body;
    }
    place(sq) { this.sq = sq; this.group.position.set(sx(sq), 0, sz(sq)); }
    get pos() { return this.group.position; }
    get mid() { return V(this.pos.x, this.pos.y + HEIGHT[this.t] * .62, this.pos.z); }
    refresh() {
      const f = world.flat; this.solid.visible = !f && !this.hidden; if (this.fx) this.fx.visible = !f && !this.hidden;
      this.icon.visible = f; this.badge.visible = f && this.evo; this.icon.rotation.y = this.badge.rotation.y = (world.flip ? Math.PI : 0) - this.group.rotation.y;
      if (this.ice) this.ice.visible = !f && !this.hidden;
    }
    setFrozen(on) {
      if (on === this.frozen) return; this.frozen = on;
      if (on) { this.ice = new T.Mesh(this.body.geometry, frostMat); this.ice.scale.set(1.09, 1.03, 1.09); this.group.add(this.ice); }
      else { this.group.remove(this.ice); this.ice = null; if (!world.flat) burst(this.mid, 26, 0xbfefff, 2, .09, .7); }
      this.refresh();
    }
    setEvo(on) {
      if (on === this.evo) return; this.evo = on;
      if (!on) { this.group.remove(this.fx); this.fx.userData.free?.(); this.fx = null; this.refresh(); return; }
      this.fx = EVO_FX[this.t](this); this.group.add(this.fx); this.badge.material = badgeMat(this.t); this.refresh();
    }
    remove() { root.remove(this.group); all.delete(this); this.fx?.userData.free?.(); }
  }

  // Each builder returns a group with userData.tick(t, dt).
  const mesh = (g, m, shadow) => { const x = new T.Mesh(g, m); x.castShadow = !!shadow; return x; };
  const G = {
    flame: new T.CylinderGeometry(.3, .72, 2.3, 28, 1, true).translate(0, 1.35, 0), flame2: new T.CylinderGeometry(.12, .4, 1.0, 20, 1, true).translate(0, 2.75, 0),
    orb: new T.SphereGeometry(.13, 18, 12), smoke: new T.CylinderGeometry(.6, .82, 1.7, 24, 1, true).translate(0, .85, 0), shard: new T.ConeGeometry(.1, .62, 5).translate(0, .28, 0), rock: new T.DodecahedronGeometry(.13, 0),
  };
  { const n = G.rock.attributes.position.count; G.rock.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); }
  const EVO_FX = {
    p() { // stone: plated armour and floating rocks
      const g = new T.Group(), spin = new T.Group(); g.add(mesh(armourGeo(), stoneMat, true), spin);
      for (let i = 0; i < 6; i++) { const m = mesh(G.rock, stoneMat, true); m.scale.setScalar(.7 + (i % 3) * .3); m.userData.a = i / 6 * 6.283; spin.add(m); }
      g.userData.tick = t => spin.children.forEach((m, i) => { const a = m.userData.a + t * .55; m.position.set(Math.cos(a) * .78, .75 + (i % 2) * .5 + Math.sin(t * 1.3 + i) * .1, Math.sin(a) * .78); m.rotation.set(t * .6 + i, t * .4, i); });
      return g;
    },
    n(actor) { // lightning: arcs re-drawn several times a second
      const g = new T.Group(), A = 6, K = 7, geo = new T.BufferGeometry(), pos = new Float32Array(A * K * 2 * 18); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.boundingSphere = new T.Sphere(V(0, 1.2, 0), 2);
      const m = mesh(geo, arcMat); g.add(m); let next = 0;
      const draw = () => {
        let o = 0;
        for (let a = 0; a < A; a++) {
          const th = rnd(0, 6.283), r1 = rnd(.5, .8), y0 = rnd(.1, .8), y1 = rnd(1.4, 2.4), w = a < 2 ? .03 : .017; let p = null;
          for (let k = 0; k <= K; k++) {
            const f = k / K, an = th + f * rnd(.6, 1.4), r = lerp(r1, .3, f) + rnd(-.1, .12), q = [Math.cos(an) * r, lerp(y0, y1, f) + rnd(-.08, .08), Math.sin(an) * r];
            if (p) for (const [dx, dz] of [[w, 0], [0, w]]) { pos.set([p[0] - dx, p[1], p[2] - dz, p[0] + dx, p[1], p[2] + dz, q[0] + dx, q[1], q[2] + dz, p[0] - dx, p[1], p[2] - dz, q[0] + dx, q[1], q[2] + dz, q[0] - dx, q[1], q[2] - dz], o); o += 18; }
            p = q;
          }
        }
        geo.attributes.position.needsUpdate = true;
      }; draw();
      g.userData.tick = t => { if (t > next || t < next - 1) { next = t + rnd(.05, .13); draw(); m.visible = Math.random() > .12; if (Math.random() < .4) { const p = actor.pos; puff(p.x + rnd(-.5, .5), rnd(.4, 2), p.z + rnd(-.5, .5), rnd(-1, 1), rnd(0, 2), rnd(-1, 1), 0xffe45c, .07, .35, 4); } } };
      g.userData.free = () => geo.dispose(); return g;
    },
    b() { // shadow: orbiting dark orbs over violet smoke
      const g = new T.Group(), o = new T.Group(); g.add(mesh(G.smoke, smokeMat), o); for (let i = 0; i < 5; i++) { const m = mesh(G.orb, orbMat); m.scale.setScalar(i % 2 ? .75 : 1.15); o.add(m); }
      g.userData.tick = t => o.children.forEach((m, i) => { const a = t * (i % 2 ? 1.1 : -.8) + i * 1.257, r = .62 + .1 * Math.sin(t + i); m.position.set(Math.cos(a) * r, .75 + i * .3 + Math.sin(t * 1.6 + i * 2) * .13, Math.sin(a) * r); });
      return g;
    },
    r() { // ice: crystals growing from base and shoulders
      const g = new T.Group(); let i = 0;
      for (const [n, r, y, s, tilt] of [[9, .6, .12, 1, .55], [7, .5, 1.18, .72, .8], [4, .5, 1.7, .62, .3]]) for (let k = 0; k < n; k++) { const a = k / n * 6.283 + y, m = mesh(G.shard, iceMat); m.position.set(Math.sin(a) * r, y, Math.cos(a) * r); m.rotation.set(tilt, a, 0, 'YXZ'); m.scale.setScalar(s * (.75 + (i++ * 37 % 10) / 18)); g.add(m); }
      const merged = mergeGroup(g, iceMat); merged.userData.tick = () => {}; return merged;
    },
    q() { const g = new T.Group(); g.add(mesh(G.flame, flameMat), mesh(G.flame2, flameMat)); g.children.forEach(m => (m.renderOrder = 2)); g.userData.tick = t => { g.rotation.y = t * .3; }; return g; },
    k() { // wind: tilted rings racing round the king
      const g = new T.Group(); [[.86, .5, .10, 2.6], [.74, 1.05, -.16, -3.3], [.68, 1.6, .2, 2.9], [.62, 2.2, -.12, -2.4]].forEach(([r, y, tilt, v]) => { const o = new T.Group(), m = mesh(windGeo(r), windMat); if (v < 0) m.scale.z = -1; o.add(m); o.position.y = y; o.rotation.x = tilt; o.rotation.z = tilt * .7; o.userData.v = -v; g.add(o); });
      g.userData.tick = t => g.children.forEach((o, i) => { o.children[0].rotation.y = t * o.userData.v + i * 2; }); return g;
    },
  };
  const wg = {}; const windGeo = r => wg[r] || (wg[r] = (() => { const q = new T.TorusGeometry(r, .034, 6, 44, 4.6); q.rotateX(Math.PI / 2); return q; })());
  let iceGeo; function mergeGroup(g, mat) {
    if (!iceGeo) { const parts = g.children.map(m => { m.updateMatrix(); const q = m.geometry.toNonIndexed(); q.applyMatrix4(m.matrix); return q; }); const n = parts.reduce((s, q) => s + q.attributes.position.count, 0), p = new Float32Array(n * 3), no = new Float32Array(n * 3); let o = 0; for (const q of parts) { p.set(q.attributes.position.array, o); no.set(q.attributes.normal.array, o); o += q.attributes.position.array.length; } iceGeo = new T.BufferGeometry(); iceGeo.setAttribute('position', new T.BufferAttribute(p, 3)); iceGeo.setAttribute('normal', new T.BufferAttribute(no, 3)); }
    const r = new T.Group(); r.add(mesh(iceGeo, mat, true)); return r;
  }

  // ---------- burning square ----------
  const fire = new T.Group(); fire.add(mesh(new T.CylinderGeometry(.55, .95, 1.5, 28, 1, true).translate(0, .75, 0), flameMat), mesh(new T.CylinderGeometry(.2, .6, 1.0, 20, 1, true).translate(0, .5, 0), flameMat)); fire.visible = false; fire.children.forEach(m => (m.renderOrder = 2)); root.add(fire);
  let fireSq = -1;
  const setFire = q => { fireSq = q; fire.visible = q >= 0 && !world.flat; if (q >= 0) fire.position.set(sx(q), 0, sz(q)); };

  let ambient = 0;
  function update(dt, t) {
    ptMat.uniforms.h.value = world.renderer.domElement.height / 2; fire.visible = fireSq >= 0 && !world.flat;
    for (const a of all) if (a.fx && a.fx.visible) a.fx.userData.tick(t + a.phase, dt);
    ambient += dt * (world.quality === 'low' ? .4 : 1);
    if (ambient > .05) {
      ambient = 0;
      if (fire.visible) puff(fire.position.x + rnd(-.7, .7), rnd(0, .6), fire.position.z + rnd(-.7, .7), 0, rnd(1, 2.4), 0, 0xff8a2a, .09, .9);
      for (const a of all) if (a.fx && a.fx.visible && Math.random() < .5) {
        const p = a.pos, x = p.x + rnd(-.6, .6), z = p.z + rnd(-.6, .6);
        if (a.t === 'q') puff(x, rnd(.3, 2.4), z, 0, rnd(.8, 1.9), 0, 0xff7a1c, .07, .9); else if (a.t === 'r') puff(x, rnd(.6, 2.1), z, 0, rnd(-.5, -.1), 0, 0xd4f5ff, .05, 1.1); else if (a.t === 'b') puff(x, rnd(.1, 1.6), z, 0, rnd(.3, .8), 0, 0x9a4dff, .1, 1); else if (a.t === 'k') puff(x, rnd(.2, 2.4), z, (p.z - z) * 3, .5, (x - p.x) * 3, 0x7dffc8, .05, .6);
      }
    }
    live = 0;
    for (let i = 0; i < N; i++) {
      if (P.life[i] <= 0) { P.size[i] = 0; continue; }
      live++; P.life[i] -= dt; const k = Math.max(0, P.life[i] / P.max[i]), j = i * 3, dr = Math.exp(-1.4 * dt);
      P.vel[j] *= dr; P.vel[j + 1] = P.vel[j + 1] * dr - P.grav[i] * dt; P.vel[j + 2] *= dr;
      P.pos[j] += P.vel[j] * dt; P.pos[j + 1] += P.vel[j + 1] * dt; P.pos[j + 2] += P.vel[j + 2] * dt;
      if (P.pos[j + 1] < .04 && P.grav[i]) { P.pos[j + 1] = .04; P.vel[j + 1] *= -.4; }
      P.size[i] = P.s0[i] * (.35 + .65 * k); P.col[i * 4 + 3] = P.a0[i] * Math.min(1, k * 2);
    }
    points.visible = live > 0;
    if (live) for (const k of ['position', 'c', 's']) pg.attributes[k].needsUpdate = true;
    if (!anim.busy) flash.intensity = 0;
  }

  /** Build every shader and shard mesh up front so the first shot does not stutter. */
  function warm() {
    const tmp = []; const keep = Object.keys(HEIGHT).map((t, i) => new Actor({ id: -1 - i, t, c: 'w', evo: true }, 0));
    for (const t in HEIGHT) { const g = pieceGeo(t, seg()); shardGeo(g.body); shardGeo(g.glow, 16); tmp.push(makeGun(t, 'w')); }
    keep[0].setFrozen(true);
    const T_ = { value: 0 }, d = V(0, 0, 1), ms = [new T.Mesh(shardGeo(pieceGeo('p', seg()).body), shardMat(teamMat.w, T_, d)), new T.Mesh(shardGeo(pieceGeo('p', seg()).glow), shardMat(glowMat.w, T_, d)), new T.Mesh(shardGeo(armourGeo()), shardMat(stoneMat, T_, d)), new T.Mesh(boltGeo, boltMat(0xffffff))];
    const sp = new T.Sprite(new T.SpriteMaterial({ map: starTex })); ms.push(sp); ms.forEach(m => root.add(m)); fire.visible = true;
    world.renderer.compile(scene, camera);
    keep.forEach(k => k.remove()); tmp.forEach(g => g.dispose()); ms.forEach(m => root.remove(m)); fire.visible = false;
  }

  return { Actor, all, root, puff, burst, sprite, wave, lightUp, shatter, bolt, makeGun, setFire, update, warm, starTex, glowTex, V, up, teamMat, glowMat, stoneMat, armourGeo, geo: t => pieceGeo(t, seg()), get shardsAlive() { return shardsAlive; }, get fireSq() { return fireSq; } };
}
