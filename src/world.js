// Renderer, arena, board, lights, quality levels.
import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const S = 2;                                         // one square, in world units
export const sx = q => ((q & 7) - 3.5) * S, sz = q => (3.5 - (q >> 3)) * S;
export const U = { t: { value: 0 } };                       // shared clock for every shader
export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.15;}`;
export const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const HI = { none: 0, dot: 1, frame: 2, corners: 3, fill: 4, frost: 5, fire: 6, cursor: 7 };

const FOG = 0x070b1a;

export function createWorld(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  const scene = new T.Scene(); scene.background = new T.Color(FOG); scene.fog = new T.FogExp2(FOG, .014);
  const camera = new T.PerspectiveCamera(40, 1.6, .03, 400);

  // --- reflections: a small studio of neon panels baked into an environment map
  const studio = new T.Scene(), panel = (c, i, w, h, x, y, z) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); studio.add(m); };
  studio.background = new T.Color(0x0a1022);
  panel(0xdfeaff, 5, 9, 4, 0, 12, 2); panel(0x9fb8e8, 2.2, 3, 10, -11, 4, 6); panel(0x9fb8e8, 2.2, 3, 10, 11, 4, -6);
  panel(0x25d5ff, 3, 14, 1, 0, 2, 12); panel(0xff3050, 3, 14, 1, 0, 2, -12); panel(0x7a5cff, 2, 1, 12, -12, 4, -7); panel(0x7a5cff, 2, 1, 12, 12, 4, 7);
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(studio, .03).texture; scene.environmentIntensity = .85; pm.dispose();

  // --- lights
  scene.add(new T.HemisphereLight(0x8fa8ff, 0x141024, .55));
  const sun = new T.DirectionalLight(0xeaf1ff, 2.1); sun.position.set(-7, 17, 5); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -11.5, right: 11.5, top: 11.5, bottom: -11.5, near: 4, far: 34 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03; sun.shadow.radius = 4;
  scene.add(sun);
  const flash = new T.PointLight(0xffffff, 0, 14, 1.6); scene.add(flash);

  // --- sky dome and stars
  const sky = new T.Mesh(new T.SphereGeometry(180, 32, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;${NOISE}void main(){vec3 n=normalize(d);float y=n.y;vec2 q=n.xz/(abs(y)+.45);
      vec3 c=mix(vec3(.022,.03,.085),vec3(.004,.006,.02),smoothstep(0.,.6,y));
      float neb=pow(fbm(q*1.7+3.),2.2);c+=neb*vec3(.10,.035,.2)*smoothstep(-.02,.35,y);c+=pow(fbm(q*2.3+20.),3.)*vec3(.0,.13,.2)*smoothstep(0.,.4,y);
      c+=vec3(.05,.10,.24)*exp(-abs(y)*9.);gl_FragColor=vec4(c,1.);${OUT}}` }));
  sky.renderOrder = -2; scene.add(sky);
  {
    const n = 900, p = new Float32Array(n * 3), s = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, y = Math.random() ** .8 * .96 + .03, r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r * 170, y * 170, Math.sin(a) * r * 170], i * 3); s[i] = Math.random(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('s', new T.BufferAttribute(s, 1));
    const m = new T.Points(g, new T.ShaderMaterial({ uniforms: { t: U.t, px: { value: 1 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: 'attribute float s;uniform float t,px;varying float a;void main(){a=(.35+.65*s*s)*(.75+.25*sin(t*(1.+s*2.)+s*60.));gl_PointSize=(1.2+2.6*s*s*s)*px;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.8,.9,1.)*1.3,a*smoothstep(.5,.1,d));${OUT}}` }));
    scene.add(m); sky.userData.px = m.material.uniforms.px;
  }

  // --- arena floor, pylons, ring wall
  const arena = new T.Group(); scene.add(arena);
  const ground = new T.Mesh(new T.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms: { t: U.t }, vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `uniform float t;varying vec3 w;float ln(float v,float k){float f=fwidth(v)+1e-4;float d=abs(fract(v-.5)-.5);return (1.-smoothstep(0.,f*1.4+k,d))*min(1.,.35/f);}
      void main(){float r=length(w.xz);vec3 c=vec3(.006,.009,.024);float g=max(ln(w.x/4.,.008),ln(w.z/4.,.008));
      float f=exp(-r*.028);c+=g*f*vec3(.05,.22,.5);float p=exp(-pow((r-mod(t*7.,90.))*.35,2.));c+=(g*.8+.02)*p*f*vec3(.1,.7,1.);
      c+=exp(-pow((r-21.)*2.5,2.))*vec3(.35,.12,.9)*.8;c+=vec3(.03,.06,.16)*exp(-pow((r-13.)*.16,2.));
      float fg=1.-exp(-r*r*.0002);c=mix(c,vec3(.012,.022,.065),fg);gl_FragColor=vec4(c,1.);${OUT}}` }));
  ground.position.y = -1.3; arena.add(ground);
  const dark = new T.MeshStandardMaterial({ color: 0x1b2233, metalness: .85, roughness: .4 });
  const neon = c => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.7) });
  const inst = (geo, mat, list) => { const m = new T.InstancedMesh(geo, mat, list.length), o = new T.Object3D(); list.forEach((l, i) => { o.position.set(l[0], l[1], l[2]); o.rotation.set(0, l[3] || 0, 0); o.scale.set(l[4] || 1, l[5] || 1, l[6] || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.computeBoundingSphere(); arena.add(m); return m; };
  const ringAt = (n, r, fn, off = 0) => Array.from({ length: n }, (_, i) => { const a = off + i / n * Math.PI * 2; return fn(Math.sin(a) * r, Math.cos(a) * r, a, i); });
  const py = ringAt(12, 21, (x, z, a) => [x, 0, z, a], Math.PI / 12);
  inst(new T.CylinderGeometry(.55, .95, 9, 6), dark, py.map(q => [q[0], 3.2, q[2], q[3]]));
  inst(new T.CylinderGeometry(.75, .55, .5, 6), dark, py.map(q => [q[0], 7.9, q[2], q[3]]));
  // team colours on each side of the arena; violet between
  const side = z => (z > 7 ? 0x25d5ff : z < -7 ? 0xff2f45 : 0x8a5cff);
  for (const c of [0x25d5ff, 0xff2f45, 0x8a5cff]) {
    const L = py.filter(q => side(q[2]) === c), inward = (q, d, y, ...s) => { const k = 1 - d / 21; return [q[0] * k, y, q[2] * k, q[3], ...s]; };
    inst(new T.BoxGeometry(.16, 7.4, .1), neon(c), L.map(q => inward(q, .82, 3.3)));
    inst(new T.CylinderGeometry(.78, .78, .1, 6), neon(c), L.map(q => [q[0], 7.7, q[2], q[3]]));
    const beam = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { c: { value: new T.Color(c) }, t: U.t },
      vertexShader: 'varying vec2 u;varying float k;void main(){u=uv;vec4 p=instanceMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*mat3(instanceMatrix)*normal);vec4 v=modelViewMatrix*p;k=abs(dot(n,normalize(-v.xyz)));gl_Position=projectionMatrix*v;}',
      fragmentShader: `uniform vec3 c;uniform float t;varying vec2 u;varying float k;void main(){float a=pow(1.-u.y,1.6)*.3*k*k*(.9+.1*sin(t*1.3+u.x*6.));gl_FragColor=vec4(c,a);${OUT}}` });
    inst(new T.CylinderGeometry(1.5, .5, 26, 20, 1, true), beam, L.map(q => [q[0], 21, q[2]]));
  }
  // stands: stepped blocks with lit edges, and a skyline behind them
  const seats = []; for (const [r, y, h] of [[29, -.3, 2], [32.5, .6, 3.8], [36, 1.6, 5.8]]) seats.push(...ringAt(36, r, (x, z, a) => [x, y, z, a, r * .165, h, 2.6]));
  inst(new T.BoxGeometry(1, 1, 1), dark, seats);
  inst(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ color: new T.Color(0x2c57c8).multiplyScalar(.9) }), seats.map(q => { const r = Math.hypot(q[0], q[2]), k = (r - 1.32) / r; return [q[0] * k, q[1] + q[5] / 2 - .1, q[2] * k, q[3], q[4] * .82, .07, .05]; }));
  const city = ringAt(54, 1, (x, z, a, i) => { const r = 55 + (i * 37 % 23), h = 7 + (i * 53 % 17) * (i % 3 ? .7 : 1.4); return [x * r, h / 2 - 2, z * r, a, 3 + i * 7 % 4, h, 4]; });
  const cityMat = new T.ShaderMaterial({ vertexShader: 'varying vec3 p;varying vec3 n;void main(){p=(instanceMatrix*vec4(position,1.)).xyz;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader: `varying vec3 p;varying vec3 n;${NOISE}void main(){float a=atan(p.x,p.z)*70.;vec2 g=vec2(a,p.y*1.6);float w=step(.72,h21(floor(g)))*step(.25,fract(g.x))*step(.35,fract(g.y));vec3 c=vec3(.012,.018,.05);c+=w*(1.-abs(n.y))*mix(vec3(.06,.2,.42),vec3(.32,.08,.3),step(.6,h21(floor(g/5.))));gl_FragColor=vec4(c,1.);${OUT}}` });
  inst(new T.BoxGeometry(1, 1, 1), cityMat, city);
  const halo = new T.Group(); halo.position.y = 15; arena.add(halo);
  [[15, .09, 0x25d5ff, 4.6, 0], [17, .06, 0x8a5cff, 5.4, 2], [13.4, .06, 0xff2f45, 3.4, 4]].forEach(([r, w, c, arc, o]) => { const m = new T.Mesh(new T.TorusGeometry(r, w, 6, 90, arc).rotateX(Math.PI / 2), neon(c)); m.rotation.y = o; halo.add(m); });

  // --- platform and board
  const plat = new T.Mesh(new T.CylinderGeometry(13.6, 14.6, .9, 8).rotateY(Math.PI / 8), dark); plat.position.y = -.86; arena.add(plat);
  const lip = new T.Mesh(new T.TorusGeometry(13.62, .06, 4, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8 + Math.PI / 8 * 0), neon(0x25a8ff)); lip.rotation.y = 0; lip.position.y = -.4; arena.add(lip);

  const hi = new T.DataTexture(new Uint8Array(256), 8, 8); hi.magFilter = hi.minFilter = T.NearestFilter; hi.needsUpdate = true;
  const mirrorRT = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 0 });
  const bu = { hi: { value: hi }, t: U.t, mir: { value: mirrorRT.texture }, mm: { value: new T.Matrix4() }, mk: { value: 0 }, flat2: { value: 0 } };
  const boardMat = new T.MeshStandardMaterial({ color: 0xffffff, metalness: .82, roughness: .3, envMapIntensity: .55 });
  boardMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, bu);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform mat4 mm;varying vec4 vM;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vM=mm*vec4(vW,1.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW;varying vec4 vM;uniform sampler2D hi,mir;uniform float t,mk,flat2;vec3 glowC=vec3(0.);${NOISE}`)
      .replace('#include <map_fragment>', `
      vec2 cell=vW.xz/2.+4.;vec2 id=floor(cell),uvc=fract(cell)-.5;float top=step(-.01,vW.y);
      float lightSq=mod(id.x+id.y,2.);vec2 au=abs(uvc);float ed=max(au.x,au.y),fw=fwidth(cell.x)+fwidth(cell.y)+1e-4;
      float brush=vn(vec2(cell.x*3.,cell.y*150.)+id*17.)*.6+vn(cell*22.)*.4;brush=mix(brush,.5,clamp(fw*6.,0.,1.));
      vec3 tile=mix(vec3(.022,.03,.058),vec3(.15,.2,.29)*mix(1.,.6,flat2),1.-lightSq);
      // recessed inner plate, bolts at the corners
      float seam=smoothstep(fw,0.,abs(ed-.4)-.004)*(1.-clamp(fw*8.,0.,1.));float bolt=1.-smoothstep(.013,.013+fw,length(au-.435));
      tile*=.86+.28*brush;tile*=1.-.5*seam;tile=mix(tile,vec3(.3,.36,.45),bolt*.7*(1.-clamp(fw*10.,0.,1.)));
      diffuseColor.rgb=mix(vec3(.03,.04,.07),tile,top);
      float line=1.-smoothstep(.012,.012+fw*1.2,.5-ed);float halo=exp(-(.5-ed)*17.);
      float pulse=.8+.2*sin(t*1.1-length(vW.xz)*.5);
      glowC+=top*pulse*(line*vec3(.05,.42,.8)*.85+halo*vec3(.015,.10,.22)*.55);
      vec4 H=texture2D(hi,(id+.5)/8.);float ty=floor(H.a*255./16.+.5);vec3 hc=H.rgb*H.rgb;float a=0.;float b=.72+.28*sin(t*4.);
      if(top>.5&&ty>.5){
        float fr=(1.-smoothstep(.035,.035+fw,.47-ed))*step(ed,.485);
        if(ty<1.5)a=(1.-smoothstep(.1,.1+fw*1.5,length(uvc)))*.75+(1.-smoothstep(.0,.03+fw,abs(length(uvc)-.17)))*.5;
        else if(ty<2.5)a=fr*1.5+.14+.12*exp(-(.5-ed)*8.);
        else if(ty<3.5)a=(fr*step(.24,min(au.x,au.y))*2.2+.16+.3*exp(-(.5-ed)*8.))*b;
        else if(ty<4.5)a=.13+.35*exp(-(.5-ed)*9.);
        else if(ty<5.5){float c1=abs(fbm(uvc*7.+id*3.)-.5);a=.3+.9*smoothstep(.05,.0,c1)+.5*exp(-(.5-ed)*9.);}
        else if(ty<6.5){float n=fbm(uvc*5.+vec2(0.,t*.9)+id);a=.25+1.7*smoothstep(.42,.75,n)+.6*exp(-(.5-ed)*8.);hc=mix(hc,vec3(1.,.75,.2),smoothstep(.55,.8,n));}
        else a=(fr*2.4*step(.16,min(au.x,au.y))+.1);
        glowC+=hc*a;
      }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.36,.2,lightSq)+brush*.12+seam*.2;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=glowC;')
      .replace('#include <opaque_fragment>', `
        if(mk>0.&&top>.5){vec2 m=vM.xy/vM.w;float rf=.0018+brush*.0014;vec3 r=texture2D(mir,m).rgb*.4+(texture2D(mir,m+vec2(rf,rf*2.)).rgb+texture2D(mir,m+vec2(-rf,rf)).rgb+texture2D(mir,m+vec2(rf,-rf)).rgb+texture2D(mir,m-vec2(rf,rf*2.)).rgb)*.15;
          float fres=.12+.5*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),2.5);outgoingLight=mix(outgoingLight,outgoingLight*.55+min(r,vec3(4.)),fres*mk);}
        outgoingLight*=mix(1.,.8,flat2);
        #include <opaque_fragment>`);
  };
  const board = new T.Mesh(new T.BoxGeometry(16, .5, 16), boardMat); board.position.y = -.25; board.receiveShadow = true; scene.add(board);

  // rim with coordinates, readable from both sides
  const rc = document.createElement('canvas'); rc.width = rc.height = 1440; const g = rc.getContext('2d'), k = 1440 / 18;
  g.fillStyle = '#0a0f1d'; g.fillRect(0, 0, 1440, 1440); g.strokeStyle = '#1b78b8'; g.lineWidth = 5; g.strokeRect(9, 9, 1422, 1422);
  g.font = '700 46px "Trebuchet MS",system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const lab = (s, x, z, rot, c) => { g.save(); g.translate(x * k, z * k); g.rotate(rot); g.fillStyle = c; g.fillText(s, 0, 3); g.restore(); };
  for (let i = 0; i < 8; i++) { const c = 2 + i * 2; lab('ABCDEFGH'[i], c, 17.5, 0, '#8fe4ff'); lab('ABCDEFGH'[i], c, .5, Math.PI, '#ff98a2'); lab(8 - i, .5, c, 0, '#8fe4ff'); lab(8 - i, 17.5, c, Math.PI, '#ff98a2'); }
  const rt = new T.CanvasTexture(rc); rt.colorSpace = T.SRGBColorSpace; rt.anisotropy = 8;
  const rim = new T.Mesh(new T.PlaneGeometry(18, 18).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: rt, emissiveMap: rt, emissive: 0xffffff, emissiveIntensity: .75, metalness: .6, roughness: .45 })); rim.position.y = -.1; rim.receiveShadow = true; scene.add(rim);
  const rimSide = new T.Mesh(new T.BoxGeometry(18, .34, 18), dark); rimSide.position.y = -.275; scene.add(rimSide);

  // --- drawing
  let composer = null, bloom = null, q = 'high', scale = 1, W = 2, H = 2;
  const vcam = new T.PerspectiveCamera(), bias = new T.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), v1 = new T.Vector3(), v2 = new T.Vector3();
  const world = {
    renderer, scene, camera, flash, board, U, halo, arena, sky, noReflect: [board, rim, rimSide, plat, lip, ground],
    get quality() { return q; }, get scale() { return scale; },
    flat: false,
    setTile(i, type, color) { const d = hi.image.data, o = ((7 - (i >> 3)) * 8 + (i & 7)) * 4; d[o] = color >> 16 & 255; d[o + 1] = color >> 8 & 255; d[o + 2] = color & 255; d[o + 3] = type * 16; hi.needsUpdate = true; },
    shadows() { renderer.shadowMap.needsUpdate = true; },
    setQuality(level) {
      q = level; const size = { high: 2048, medium: 1024, low: 512 }[q];
      if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
      if (q === 'high' && !composer) {
        composer = new EffectComposer(renderer, new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }));
        composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new T.Vector2(4, 4), .28, .5, .95); composer.addPass(bloom); composer.addPass(new OutputPass());
      }
      world.resize(W, H); world.shadows();
    },
    setScale(v) { scale = v; world.resize(W, H); },
    resize(w, h) {
      W = Math.max(2, w); H = Math.max(2, h);
      const cap = { high: 2, medium: 1.6, low: 1.1 }[q], pr = Math.min(devicePixelRatio || 1, cap) * scale;
      renderer.setPixelRatio(pr); renderer.setSize(W, H, false); sky.userData.px.value = pr;
      if (composer) { composer.setPixelRatio(pr); composer.setSize(W, H); bloom.resolution.set(W / 2, H / 2); }
      mirrorRT.setSize(Math.max(4, W * pr / 2 | 0), Math.max(4, H * pr / 2 | 0));
      camera.aspect = W / H; camera.updateProjectionMatrix();
    },
    render() {
      renderer.info.reset();
      bu.flat2.value = world.flat ? 1 : 0; arena.visible = true; halo.visible = !world.flat && camera.position.y < 11;
      const mirror = q === 'high' && !world.flat; bu.mk.value = mirror ? 1 : 0;
      if (mirror) {
        camera.updateMatrixWorld(); v1.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(v2);
        vcam.position.set(v1.x, -v1.y, v1.z); vcam.up.set(0, 1, 0).applyQuaternion(camera.quaternion); vcam.up.y *= -1;
        vcam.lookAt(v1.x + v2.x, -(v1.y + v2.y), v1.z + v2.z); vcam.updateMatrixWorld(); vcam.projectionMatrix.copy(camera.projectionMatrix);
        bu.mm.value.multiplyMatrices(bias, vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
        const vis = world.noReflect.map(o => o.visible); world.noReflect.forEach(o => (o.visible = false));
        const su = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(mirrorRT); renderer.clear(); renderer.render(scene, vcam); renderer.setRenderTarget(null);
        renderer.shadowMap.needsUpdate = su; world.noReflect.forEach((o, i) => (o.visible = vis[i]));
      }
      q === 'high' ? composer.render() : renderer.render(scene, camera);
    },
  };
  return world;
}
