// Every sound is synthesised, so the game ships no audio files.
let ac, out, verb, noise, muted = false;
export const setMuted = m => { muted = m; if (out) out.gain.setTargetAtTime(m ? 0 : .75, ac.currentTime, .01); };
export function unlock() {
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ac = new A(); const comp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = muted ? 0 : .75; out.connect(comp); comp.connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ac.createBuffer(2, ac.sampleRate * 1.6, ac.sampleRate); for (let c = 0; c < 2; c++) { const b = ir.getChannelData(c); for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * (1 - i / b.length) ** 3.2; }
    verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .22; verb.connect(vg); vg.connect(out);
  }
  if (ac.state === 'suspended') ac.resume();
}
const ok = () => ac && !muted && ac.state === 'running';
function env(g, t, a, v, d) { g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); }
function tone({ f, to, type = 'sine', v = .3, a = .004, d = .2, at = 0, wet = true }) {
  if (!ok()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + a + d);
  env(g, t, a, v, d); o.connect(g); g.connect(out); if (wet) g.connect(verb); o.start(t); o.stop(t + a + d + .05);
}
function hiss({ f = 1200, to, q = 1, type = 'bandpass', v = .3, a = .003, d = .2, at = 0 }) {
  if (!ok()) return; const t = ac.currentTime + at, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + a + d);
  env(g, t, a, v, d); s.connect(b); b.connect(g); g.connect(out); g.connect(verb); s.start(t, Math.random()); s.stop(t + a + d + .05);
}
const chord = (fs, o = {}) => fs.forEach((f, i) => tone({ f, type: 'triangle', v: .16, d: .7, at: i * (o.gap ?? .07), ...o }));
const SHOT = {
  p: () => { tone({ f: 1500, to: 180, type: 'square', v: .2, d: .14 }); hiss({ f: 3000, to: 500, v: .3, d: .1 }); },
  n: () => [0, .06].forEach(at => { tone({ f: 900, to: 90, type: 'sawtooth', v: .26, d: .2, at }); hiss({ f: 1800, to: 200, v: .45, d: .18, at }); }),
  b: () => { tone({ f: 3200, to: 120, type: 'sawtooth', v: .22, d: .34 }); hiss({ f: 6000, to: 700, v: .5, d: .12 }); tone({ f: 90, to: 40, v: .5, d: .3 }); },
  r: () => { tone({ f: 170, to: 45, type: 'triangle', v: .6, d: .45 }); hiss({ f: 5000, to: 1800, q: 4, v: .3, d: .5 }); tone({ f: 2400, to: 1400, v: .1, d: .5 }); },
  q: () => [0, .07].forEach(at => { hiss({ f: 700, to: 160, q: .6, v: .6, d: .35, at }); tone({ f: 480, to: 60, type: 'sawtooth', v: .28, d: .26, at }); }),
  k: () => { tone({ f: 260, to: 32, type: 'sawtooth', v: .5, d: .5 }); tone({ f: 1040, to: 130, type: 'square', v: .14, d: .3 }); hiss({ f: 1100, to: 90, q: .5, v: .7, d: .42 }); },
};
export const sfx = {
  shot: t => SHOT[t](),
  aim: () => { tone({ f: 300, to: 900, v: .08, a: .1, d: .16 }); hiss({ f: 2600, q: 6, v: .1, d: .05, at: .06 }); },
  shatter: () => { hiss({ f: 900, to: 120, q: .5, v: .8, d: .38 }); tone({ f: 120, to: 36, v: .6, d: .32 }); for (let i = 0; i < 11; i++) tone({ f: 1500 + Math.random() * 4200, v: .055, d: .1 + Math.random() * .25, at: .03 + Math.random() * .34 }); },
  crack: () => { for (let i = 0; i < 6; i++) hiss({ f: 500 + Math.random() * 900, to: 160, q: 2, v: .5, d: .08, at: i * .035 }); tone({ f: 95, to: 50, v: .5, d: .3 }); },
  move: () => { hiss({ f: 380, to: 900, q: 2, v: .12, a: .08, d: .28 }); tone({ f: 140, to: 210, v: .1, a: .05, d: .25 }); },
  land: () => { tone({ f: 190, to: 70, v: .35, d: .12 }); hiss({ f: 1400, q: 1, v: .12, d: .04 }); },
  check: () => [0, .16].forEach(at => { tone({ f: 740, type: 'square', v: .12, d: .11, at }); tone({ f: 370, type: 'sawtooth', v: .1, d: .11, at }); }),
  evolve: () => { tone({ f: 160, to: 1280, type: 'sawtooth', v: .1, a: .3, d: .35 }); chord([392, 523, 659, 784, 1047], { gap: .08 }); },
  freeze: () => { for (let i = 0; i < 9; i++) tone({ f: 2200 + i * 260, v: .05, d: .2, at: i * .025 }); hiss({ f: 6500, q: 3, v: .15, d: .5 }); },
  burn: () => hiss({ f: 500, to: 1300, q: .7, v: .4, a: .06, d: .6 }),
  tele: () => { tone({ f: 900, to: 60, v: .3, d: .35 }); tone({ f: 60, to: 700, type: 'triangle', v: .25, d: .4, at: .3 }); },
  wind: () => { hiss({ f: 260, to: 1700, q: 1.6, v: .6, a: .2, d: .6 }); },
  zap: () => { for (let i = 0; i < 5; i++) hiss({ f: 3500, q: 5, v: .3, d: .03, at: i * .03 }); tone({ f: 1800, to: 300, type: 'sawtooth', v: .1, d: .15 }); },
  win: () => { chord([392, 494, 587, 784], { gap: .13, d: .6 }); [523, 659, 784, 1047].forEach(f => tone({ f, type: 'triangle', v: .14, d: 1.8, at: .56 })); tone({ f: 65, v: .4, d: 1.4, at: .56 }); },
  draw: () => chord([440, 392, 330], { gap: .18, d: .6 }),
  tick: () => tone({ f: 1100, v: .1, d: .03, wet: false }),
  ui: () => tone({ f: 660, to: 880, v: .07, d: .05, wet: false }),
  no: () => tone({ f: 170, to: 120, type: 'square', v: .08, d: .1, wet: false }),
};
