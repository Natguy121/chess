// All geometry is generated here: pieces, guns, and pre-cut versions that can shatter.
// Every model faces -z (toward Black's side for White).
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HEIGHT = { p: 1.5, n: 2.05, b: 2.3, r: 1.8, q: 2.55, k: 2.85 };
export const EYE = { p: 1.24, n: 1.66, b: 1.82, r: 1.52, q: 2.02, k: 2.1 };
export const TEAM = {
  w: { body: 0xc9d6e2, metal: .78, rough: .3, glow: 0x25d5ff, css: '#25d5ff' },
  b: { body: 0x3a3f4b, metal: .85, rough: .36, glow: 0xff2a3a, css: '#ff3d4a' },
};
const PI = Math.PI;

class Kit {
  constructor(seg) { this.seg = seg; this.parts = { body: [], glow: [] }; }
  add(geo, shade = 1, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}, slot = 'body') {
    geo = geo.index ? geo.toNonIndexed() : geo;
    geo.deleteAttribute('uv');
    const m = new T.Matrix4().compose(new T.Vector3(...p), new T.Quaternion().setFromEuler(new T.Euler(r[0], r[1], r[2], 'YXZ')), Array.isArray(s) ? new T.Vector3(...s) : new T.Vector3(s, s, s));
    geo.applyMatrix4(m);
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3).fill(shade), 3));
    this.parts[slot].push(geo);
    return this;
  }
  glow(geo, o, shade = 1) { return this.add(geo, shade, o, 'glow'); }
  lathe(pts, shade = 1, o) { return this.add(new T.LatheGeometry(pts.map(q => new T.Vector2(q[0], q[1])), this.seg), shade, o); }
  ring(y, rad, w = .022, slot = 'glow', shade = 1) { return this.add(new T.TorusGeometry(rad, w, 6, this.seg), shade, { p: [0, y, 0], r: [PI / 2, 0, 0] }, slot); }
  box(w, h, d, shade, o, slot) { return this.add(new T.BoxGeometry(w, h, d), shade, o, slot); }
  cyl(a, b, h, shade, o, slot, n = 14) { return this.add(new T.CylinderGeometry(a, b, h, n), shade, o, slot); }
  /** Glowing visor band on the front of a head. */
  visor(y, rad, h, arc = 1.5) { return this.glow(new T.CylinderGeometry(rad, rad, h, 14, 1, true, PI - arc / 2, arc), { p: [0, y, 0] }); }
  around(n, fn, off = 0) { for (let i = 0; i < n; i++) { const a = off + i / n * PI * 2; fn(a, Math.sin(a), Math.cos(a)); } return this; }
  done() {
    const out = {};
    for (const k in this.parts) { const g = mergeGeometries(this.parts[k]); g.computeBoundingSphere(); out[k] = g; }
    return out;
  }
}

function base(k, r = .7) {
  k.lathe([[0, 0], [r, 0], [r + .03, .05], [r + .03, .13], [r - .03, .17], [r - .05, .17]], .28);
  k.lathe([[r - .05, .17], [r - .06, .2], [r - .05, .23], [r - .02, .25], [r - .04, .33], [r - .16, .4], [r - .2, .46]], 1);
  k.ring(.2, r - .035, .026);
  k.around(8, (a, x, z) => k.box(.1, .07, .05, .12, { p: [x * (r + .02), .09, z * (r + .02)], r: [0, a, 0] }));
}

const PIECES = {
  p(k) {
    base(k, .62);
    k.lathe([[.42, .44], [.34, .52], [.25, .68], [.2, .84], [.2, .9]], 1);
    k.lathe([[.2, .9], [.34, .93], [.36, .97], [.34, 1.01], [.16, 1.03]], .4);
    k.ring(.9, .23, .016);
    k.add(new T.SphereGeometry(.27, k.seg, 20), 1, { p: [0, 1.22, 0] });
    k.lathe([[.275, 1.1], [.29, 1.12], [.29, 1.15], [.275, 1.17]], .3);
    k.visor(1.27, .272, .075, 1.7);
    k.add(new T.SphereGeometry(.27, k.seg, 6, 0, PI * 2, 0, .55), .3, { p: [0, 1.235, 0] });
    k.around(6, (a, x, z) => k.box(.05, .3, .04, .3, { p: [x * .29, .62, z * .29], r: [-.42, a, 0] }));
  },
  r(k) {
    base(k, .7);
    k.lathe([[.5, .44], [.45, .52], [.41, .7], [.4, 1.15], [.43, 1.24]], 1);
    k.lathe([[.43, 1.24], [.54, 1.3], [.57, 1.34], [.57, 1.52], [.42, 1.52], [.42, 1.42], [0, 1.42]], .85);
    k.ring(1.25, .47, .02);
    k.around(8, (a, x, z) => k.box(.2, .24, .14, 1, { p: [x * .5, 1.62, z * .5], r: [0, a, 0] }), PI / 8);
    k.around(8, (a, x, z) => k.box(.12, .03, .15, .3, { p: [x * .5, 1.75, z * .5], r: [0, a, 0] }), PI / 8);
    k.around(6, (a, x, z) => {
      k.box(.14, .56, .05, .25, { p: [x * .41, .87, z * .41], r: [0, a, 0] });
      k.glow(new T.BoxGeometry(.045, .44, .02), { p: [x * .44, .87, z * .44], r: [0, a, 0] });
    }, PI / 6);
    k.visor(1.43, .582, .07, 1.3);
    k.cyl(.16, .2, .12, .3, { p: [0, 1.48, 0] }); k.glow(new T.SphereGeometry(.11, 12, 8), { p: [0, 1.55, 0] });
  },
  n(k) {
    base(k, .7);
    k.lathe([[.5, .44], [.46, .5], [.44, .56], [.3, .62], [0, .62]], .4);
    const s = new T.Shape();
    s.moveTo(-.36, .5); s.bezierCurveTo(-.62, .9, -.5, 1.5, -.14, 1.84); s.lineTo(-.1, 2.06); s.lineTo(.06, 1.84);
    s.bezierCurveTo(.24, 1.76, .36, 1.62, .44, 1.5); s.lineTo(.68, 1.24); s.quadraticCurveTo(.74, 1.12, .64, 1.06); s.lineTo(.5, 1.02);
    s.quadraticCurveTo(.36, 1.12, .2, 1.13); s.quadraticCurveTo(.08, 1.08, .1, .96); s.bezierCurveTo(.16, .8, .36, .74, .38, .5);
    s.closePath();
    const ex = (sh, d, b, c = 8) => { const g = new T.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: b, bevelSize: b * .7, bevelSegments: 3, curveSegments: c }); g.translate(0, 0, -d / 2); return g; };
    k.add(ex(s, .3, .15, 12), 1, { r: [0, PI / 2, 0] });
    // cheek and neck armour
    const ck = new T.Shape(); ck.moveTo(-.12, 1.2); ck.lineTo(.0, 1.66); ck.lineTo(.26, 1.56); ck.lineTo(.36, 1.3); ck.lineTo(.14, 1.18); ck.closePath();
    k.add(ex(ck, .6, .03, 2), .32, { r: [0, PI / 2, 0] });
    const nk = new T.Shape(); nk.moveTo(-.34, .66); nk.lineTo(-.42, 1.06); nk.lineTo(-.26, 1.36); nk.lineTo(-.16, 1.1); nk.lineTo(.02, .66); nk.closePath();
    k.add(ex(nk, .6, .03, 2), .55, { r: [0, PI / 2, 0] });
    for (const x of [-1, 1]) {
      k.glow(new T.BoxGeometry(.03, .06, .17), { p: [x * .345, 1.5, -.13], r: [.35 , 0, 0] });
      k.glow(new T.BoxGeometry(.02, .34, .025), { p: [x * .345, .98, .2], r: [-.28, 0, 0] });
      k.add(new T.ConeGeometry(.065, .28, 6), .4, { p: [x * .19, 1.96, .06], r: [.15, 0, -x * .15] });
    }
    // mane: glowing blades down the back of the neck
    const mane = [[.18, 1.86, .5], [.35, 1.68, .82], [.45, 1.46, 1.12], [.5, 1.22, 1.4], [.49, .98, 1.62], [.44, .76, 1.85]];
    mane.forEach(([z, y, a], i) => { k.box(.13, .23, .15, .3, { p: [0, y, z], r: [a - 1.5, 0, 0] }); k.glow(new T.BoxGeometry(.035, .19, .09), { p: [0, y + .02, z + .06], r: [a - 1.5, 0, 0] }); });
    k.box(.42, .05, .12, .3, { p: [0, 1.2, -.62], r: [.8, 0, 0] });
  },
  b(k) {
    base(k, .66);
    k.lathe([[.46, .44], [.36, .54], [.24, .8], [.18, 1.15], [.18, 1.28]], 1);
    k.lathe([[.18, 1.28], [.36, 1.32], [.38, 1.36], [.36, 1.4], [.2, 1.43]], .35);
    k.lathe([[.18, 1.47], [.26, 1.49], [.27, 1.52], [.24, 1.55]], .8);
    k.ring(1.45, .22, .02);
    k.lathe([[.2, 1.53], [.29, 1.64], [.32, 1.78], [.29, 1.93], [.2, 2.07], [.09, 2.17], [.05, 2.19]], 1);
    k.add(new T.SphereGeometry(.075, 14, 10), .35, { p: [0, 2.22, 0] });
    k.visor(1.77, .322, .06, 1.5);
    k.add(new T.TorusGeometry(.305, .03, 6, 24, 2.3), .25, { p: [0, 1.82, 0], r: [0, 0, .1], s: [1, 1.2, 1] });
    k.glow(new T.BoxGeometry(.035, .3, .03), { p: [.1, 2.0, -.215], r: [.55, 0, -.55] });
    k.around(4, (a, x, z) => { k.box(.09, .72, .07, .3, { p: [x * .29, .82, z * .29], r: [-.2, a, 0] }); k.glow(new T.BoxGeometry(.025, .5, .02), { p: [x * .33, .84, z * .33], r: [-.2, a, 0] }); }, PI / 4);
  },
  q(k) {
    base(k, .74);
    k.lathe([[.54, .44], [.42, .56], [.28, .88], [.2, 1.25], [.19, 1.45], [.22, 1.52]], 1);
    k.lathe([[.22, 1.52], [.42, 1.56], [.44, 1.6], [.41, 1.65], [.24, 1.67]], .35);
    k.ring(1.7, .27, .022);
    k.lathe([[.24, 1.72], [.26, 1.85], [.33, 2.04], [.42, 2.18], [.36, 2.19], [.28, 2.12], [0, 2.12]], 1);
    k.visor(1.97, .325, .08, 1.7);
    k.around(8, (a, x, z) => {
      k.add(new T.ConeGeometry(.065, .3, 5), 1, { p: [x * .43, 2.29, z * .43], r: [0, a, 0] });
      k.glow(new T.SphereGeometry(.036, 8, 6), { p: [x * .43, 2.46, z * .43] });
    });
    k.add(new T.SphereGeometry(.17, 20, 14), .5, { p: [0, 2.26, 0] }); k.glow(new T.OctahedronGeometry(.1), { p: [0, 2.5, 0], s: [1, 1.4, 1] });
    k.around(8, (a, x, z) => k.box(.07, .74, .05, .3, { p: [x * .33, .92, z * .33], r: [-.24, a, 0] }), PI / 8);
    k.around(4, (a, x, z) => k.glow(new T.BoxGeometry(.03, .66, .02), { p: [x * .335, .92, z * .335], r: [-.27, a, 0] }));
    k.ring(1.2, .225, .016);
  },
  k(k) {
    base(k, .76);
    k.lathe([[.56, .44], [.46, .56], [.35, .85], [.29, 1.25], [.28, 1.5], [.32, 1.56]], 1);
    k.lathe([[.32, 1.56], [.5, 1.6], [.53, 1.65], [.5, 1.71], [.3, 1.74]], .35);
    k.ring(1.77, .32, .024);
    k.lathe([[.28, 1.78], [.3, 1.9], [.34, 2.1], [.4, 2.24], [.41, 2.3], [.33, 2.31], [.24, 2.4], [.1, 2.46], [0, 2.47]], 1);
    k.visor(2.05, .345, .09, 1.6);
    k.around(6, (a, x, z) => k.box(.13, .16, .07, .9, { p: [x * .385, 2.36, z * .385], r: [.12, a, 0] }), PI / 6);
    k.around(6, (a, x, z) => k.box(.1, .82, .07, .28, { p: [x * .4, .98, z * .4], r: [-.15, a, 0] }), PI / 6);
    k.around(6, (a, x, z) => k.glow(new T.BoxGeometry(.03, .7, .02), { p: [x * .375, .98, z * .375], r: [-.17, a, 0] }));
    // shoulder plates and glowing cross
    for (const x of [-1, 1]) k.add(new T.SphereGeometry(.2, 14, 8, 0, PI * 2, 0, PI / 2), .8, { p: [x * .47, 1.6, 0], r: [0, 0, -x * .5], s: [1, .8, 1.3] });
    k.box(.12, .4, .09, .5, { p: [0, 2.64, 0] }); k.box(.32, .12, .09, .5, { p: [0, 2.68, 0] });
    k.glow(new T.BoxGeometry(.055, .36, .11), { p: [0, 2.65, 0] }); k.glow(new T.BoxGeometry(.27, .05, .11), { p: [0, 2.68, 0] });
  },
};

const cache = {};
export function pieceGeo(t, seg = 36) {
  const key = t + seg;
  return cache[key] || (cache[key] = (() => { const k = new Kit(seg); PIECES[t](k); return k.done(); })());
}

/** Cut a geometry into chunks: each triangle gets the centre and random spin of its nearest seed. */
export function shardGeo(geo, n = 42) {
  if (geo.userData.shards) return geo.userData.shards;
  const g = geo.clone(), p = g.attributes.position, tri = p.count / 3, C = new Float32Array(p.count * 3), R = new Float32Array(p.count * 4), seeds = [];
  for (let i = 0; i < n; i++) { const v = Math.floor(Math.random() * p.count); seeds.push([p.getX(v), p.getY(v), p.getZ(v), Math.random(), Math.random(), Math.random(), Math.random()]); }
  for (let i = 0; i < tri; i++) {
    let x = 0, y = 0, z = 0, best = 1e9, s = seeds[0];
    for (let j = 0; j < 3; j++) { x += p.getX(i * 3 + j) / 3; y += p.getY(i * 3 + j) / 3; z += p.getZ(i * 3 + j) / 3; }
    for (const q of seeds) { const d = (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2; if (d < best) { best = d; s = q; } }
    for (let j = 0; j < 3; j++) { C.set(s.slice(0, 3), (i * 3 + j) * 3); R.set(s.slice(3), (i * 3 + j) * 4); }
  }
  g.setAttribute('aC', new T.BufferAttribute(C, 3)); g.setAttribute('aR', new T.BufferAttribute(R, 4));
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 12);
  return (geo.userData.shards = g);
}

// ---- Guns. Barrel along -z, grip near the origin. `muzzle` lists barrel tips. ----
const GUNS = {
  p(k) { // compact pistol
    k.box(.13, .17, .62, 1, { p: [0, .06, -.2] }); k.box(.09, .1, .5, .35, { p: [0, -.05, -.18] });
    k.box(.1, .3, .15, .4, { p: [0, -.2, .05], r: [.25, 0, 0] }); k.cyl(.045, .045, .2, .25, { p: [0, .07, -.58], r: [PI / 2, 0, 0] });
    k.box(.05, .05, .12, .3, { p: [0, .17, -.02] });
    for (const x of [-1, 1]) k.glow(new T.BoxGeometry(.012, .035, .36), { p: [x * .068, .07, -.2] });
    k.glow(new T.TorusGeometry(.05, .012, 6, 14), { p: [0, .07, -.68] });
    return [[0, .07, -.7]];
  },
  n(k) { // double-barrel
    for (const x of [-1, 1]) {
      k.cyl(.075, .085, 1.0, 1, { p: [x * .1, .08, -.42], r: [PI / 2, 0, 0] }); k.cyl(.1, .1, .1, .3, { p: [x * .1, .08, -.9], r: [PI / 2, 0, 0] });
      k.glow(new T.TorusGeometry(.065, .014, 6, 16), { p: [x * .1, .08, -.955] }); k.glow(new T.BoxGeometry(.02, .02, .55), { p: [x * .1, .165, -.45] });
    }
    k.box(.36, .24, .36, .45, { p: [0, .03, .08] }); k.box(.26, .1, .4, .3, { p: [0, -.06, -.4] });
    k.box(.12, .3, .16, .3, { p: [0, -.2, .16], r: [.35, 0, 0] }); k.box(.14, .18, .36, .6, { p: [0, -.03, .4], r: [-.2, 0, 0] });
    return [[-.1, .08, -.98], [.1, .08, -.98]];
  },
  b(k) { // sniper with scope
    k.box(.13, .19, .7, 1, { p: [0, .02, 0] }); k.cyl(.038, .045, 1.25, .5, { p: [0, .06, -.92], r: [PI / 2, 0, 0] });
    k.cyl(.075, .075, .2, .25, { p: [0, .06, -1.52], r: [PI / 2, 0, 0] }); k.box(.1, .3, .12, .3, { p: [0, -.2, .12], r: [.3, 0, 0] });
    k.box(.09, .2, .42, .7, { p: [0, -.04, .5] }); k.box(.07, .07, .3, .3, { p: [0, .1, .46] });
    k.cyl(.065, .065, .42, .28, { p: [0, .24, -.05], r: [PI / 2, 0, 0] }); k.cyl(.095, .07, .13, .35, { p: [0, .24, -.3], r: [-PI / 2, 0, 0] });
    k.box(.04, .1, .06, .3, { p: [0, .15, .08] }); k.box(.04, .1, .06, .3, { p: [0, .15, -.16] });
    k.glow(new T.CircleGeometry(.08, 20), { p: [0, .24, -.37], r: [0, PI, 0] }); k.glow(new T.CircleGeometry(.05, 16), { p: [0, .24, .165] });
    for (const x of [-1, 1]) { k.glow(new T.BoxGeometry(.012, .03, .5), { p: [x * .068, .05, -.05] }); k.box(.03, .34, .03, .3, { p: [x * .1, -.1, -.72], r: [.1, 0, x * .45] }); }
    for (let i = 0; i < 4; i++) k.glow(new T.TorusGeometry(.055, .01, 5, 14), { p: [0, .06, -.65 - i * .2] });
    return [[0, .06, -1.64]];
  },
  r(k) { // ice cannon
    k.cyl(.2, .24, .7, .6, { p: [0, .05, -.15], r: [PI / 2, 0, 0] }, 'body', 8); k.cyl(.27, .2, .26, 1, { p: [0, .05, -.6], r: [-PI / 2, 0, 0] }, 'body', 8);
    k.cyl(.15, .15, .05, .1, { p: [0, .05, -.74], r: [PI / 2, 0, 0] }); k.cyl(.18, .24, .3, .35, { p: [0, .05, .32], r: [-PI / 2, 0, 0] }, 'body', 8);
    k.glow(new T.TorusGeometry(.19, .026, 6, 24), { p: [0, .05, -.745] }); k.glow(new T.SphereGeometry(.09, 12, 8), { p: [0, .05, -.72] });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.glow(new T.ConeGeometry(.045, .3, 5), { p: [Math.sin(a) * .28, .05 + Math.cos(a) * .28, -.52], r: [-PI / 2, 0, 0] }); k.box(.05, .05, .42, .3, { p: [Math.sin(a) * .23, .05 + Math.cos(a) * .23, -.1], r: [0, 0, -a] }); }
    k.box(.12, .3, .16, .3, { p: [0, -.3, .16], r: [.25, 0, 0] });
    return [[0, .05, -.78]];
  },
  q(k) { // twin fire rifles
    for (const x of [-1, 1]) {
      const o = x * .24;
      k.box(.13, .2, .72, 1, { p: [o, .03, -.02] }); k.cyl(.04, .05, .7, .35, { p: [o, .07, -.68], r: [PI / 2, 0, 0] }); k.cyl(.08, .05, .14, .3, { p: [o, .07, -1.04], r: [-PI / 2, 0, 0] });
      k.box(.09, .28, .12, .3, { p: [o, -.18, .14], r: [.3, 0, 0] }); k.box(.08, .24, .13, .5, { p: [o, -.16, -.16], r: [-.2, 0, 0] });
      k.glow(new T.TorusGeometry(.06, .016, 6, 16), { p: [o, .07, -1.12] });
      for (let i = 0; i < 4; i++) k.glow(new T.BoxGeometry(.14, .03, .045), { p: [o, .1, -.3 + i * .11] });
      k.add(new T.ConeGeometry(.04, .3, 5), .5, { p: [o + x * .09, .12, .2], r: [1.9, 0, 0] });
    }
    k.box(.36, .07, .16, .3, { p: [0, .02, .1] });
    return [[-.24, .07, -1.13], [.24, .07, -1.13]];
  },
  k(k) { // heavy gold blaster
    k.box(.3, .32, .74, 1, { p: [0, .04, .02] }); k.box(.34, .1, .5, .55, { p: [0, .2, .02] }); k.cyl(.14, .17, .6, .8, { p: [0, .05, -.58], r: [PI / 2, 0, 0] }, 'body', 10);
    k.cyl(.2, .2, .13, .35, { p: [0, .05, -.86], r: [PI / 2, 0, 0] }, 'body', 10); k.cyl(.1, .1, .03, .1, { p: [0, .05, -.93], r: [PI / 2, 0, 0] });
    k.box(.13, .34, .18, .3, { p: [0, -.26, .16], r: [.25, 0, 0] }); k.box(.12, .2, .14, .3, { p: [0, -.18, -.34] }); k.box(.2, .26, .2, .5, { p: [0, .02, .46] });
    k.glow(new T.TorusGeometry(.13, .025, 6, 22), { p: [0, .05, -.935] });
    for (let i = 0; i < 3; i++) k.glow(new T.TorusGeometry(.165, .016, 6, 20), { p: [0, .05, -.44 - i * .13] });
    for (const x of [-1, 1]) k.glow(new T.BoxGeometry(.012, .07, .5), { p: [x * .156, .05, .02] });
    k.box(.05, .1, .05, .5, { p: [0, .3, -.18] });
    return [[0, .05, -.96]];
  },
};
export const GUN_LOOK = {
  p: { name: 'Pistol', body: null, bolt: null, size: .75 }, n: { name: 'Double-barrel', body: null, bolt: 0xffe14d, size: .95 },
  b: { name: 'Sniper rifle', body: null, bolt: 0xc07bff, size: .7 }, r: { name: 'Ice cannon', body: 0x9fd4ea, bolt: 0x9fecff, size: 1.35 },
  q: { name: 'Twin fire rifle', body: null, bolt: 0xff7a1c, size: 1.05 }, k: { name: 'Gold blaster', body: 0xf0b43a, bolt: 0xffc53d, size: 1.45 },
};
const guns = {};
export function gunGeo(t) {
  if (!guns[t]) { const k = new Kit(16), m = GUNS[t](k); guns[t] = { ...k.done(), muzzle: m.map(v => new T.Vector3(...v)) }; }
  return guns[t];
}

/** Rock plates that cling to a Stone Pawn. */
let armour;
export function armourGeo() {
  if (armour) return armour;
  const k = new Kit(12), rock = (r, x, y, z, s, sh) => k.add(new T.DodecahedronGeometry(r, 0), sh, { p: [x, y, z], r: [x * 9, y * 7, z * 11], s });
  k.around(7, (a, x, z) => rock(.21, x * .47, .4, z * .47, [1, .9, .7], .8 + (a % .3)));
  k.around(6, (a, x, z) => rock(.18, x * .32, .7, z * .32, [1, 1.2, .8], .7 + (a % .3)), .4);
  k.around(5, (a, x, z) => rock(.17, x * .33, 1.0, z * .33, [1.2, .8, 1], .85 + (a % .2)), .2);
  k.around(4, (a, x, z) => z > -.5 && rock(.15, x * .24, 1.38, z * .24, 1, .9), PI / 4);
  rock(.15, 0, 1.5, .04, [1.3, .7, 1.2], 1);
  k.glow(new T.BoxGeometry(.01, .01, .01), {});
  return (armour = k.done().body);
}
