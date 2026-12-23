// Original flat piece art, shared by the 2D view, the map, captured lists and dialogs. 100 x 100 box.
const BASE = 'M22 80h56a4 4 0 0 1 4 4v6a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3v-6a4 4 0 0 1 4-4z';
export const ICON = {
  p: 'M50 20a15 15 0 0 1 9 27h7v7h-8c1 9 6 16 13 23H29c7-7 12-14 13-23h-8v-7h7a15 15 0 0 1 9-27z' + BASE,
  r: 'M25 14h12v9h7v-9h12v9h7v-9h12v22l-9 8 3 33H31l3-33-9-8z' + BASE,
  n: 'M43 9l8 9c16 3 27 15 30 33l-1 8-8 4-9-8-12 2c-2 7 8 11 10 20H28c-3-14 4-22 6-31-3 1-7 4-10 2 1-17 5-30 17-37z' + BASE,
  b: 'M50 6a6 6 0 0 1 4 10c9 6 14 14 14 22 0 6-3 11-7 14h4v7h-7c1 8 5 13 10 18H32c5-5 9-10 10-18h-7v-7h4c-4-3-7-8-7-14 0-8 5-16 14-22a6 6 0 0 1 4-10z' + BASE,
  q: 'M50 6a6 6 0 0 1 4 10l7 19 13-14a5 5 0 1 1 6 3l-9 30H29l-9-30a5 5 0 1 1 6-3l13 14 7-19a6 6 0 0 1 4-10zM31 59h38l3 18H28z' + BASE,
  k: 'M46 4h8v7h8v8h-8v7c5 1 8 4 9 9 12-5 21 2 19 13-1 6-7 11-11 14v15H29V62c-4-3-10-8-11-14-2-11 7-18 19-13 1-5 4-8 9-9v-7h-8v-8h8z' + BASE,
};
// Slits and seams cut out of the silhouettes so shapes stay distinct when small.
export const CUT = {
  p: 'M41 33h18v4H41z', r: 'M38 48h4v18h-4zM48 48h4v18h-4zM58 48h4v18h-4z', n: 'M55 30a4 4 0 1 1 0 .1z',
  b: 'M53 25l5 3-9 15-5-3z', q: 'M34 65h32v4H34z', k: 'M34 66h32v4H34zM47 38h6v18h-6z',
};
export const ELEMENT = {
  p: { name: 'Stone', color: '#e0b071', glyph: 'M50 14l30 20-6 36-32 14-24-28 8-32zM50 14l-6 30 30 26M44 44L18 56' },
  n: { name: 'Lightning', color: '#ffe14d', glyph: 'M58 8L22 56h22l-8 36 42-52H54z' },
  b: { name: 'Shadow', color: '#b46bff', glyph: 'M62 10a42 42 0 1 0 26 58A36 36 0 0 1 62 10z' },
  r: { name: 'Ice', color: '#8fe6ff', glyph: 'M50 6v88M12 28l76 44M88 28L12 72M38 14l12 12 12-12M38 86l12-12 12 12' },
  q: { name: 'Fire', color: '#ff8126', glyph: 'M52 6c4 20 28 30 28 56a30 30 0 0 1-60 0c0-14 8-20 12-32 6 4 8 10 8 16 8-10 14-22 12-40z' },
  k: { name: 'Wind', color: '#7dffc8', glyph: 'M10 36h50a13 13 0 1 0-13-13M10 54h68a13 13 0 1 1-13 13M10 72h34a10 10 0 1 1-10 10' },
};
const STROKED = 'rkp';
export const glyphSVG = t => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${ELEMENT[t].glyph}" ${STROKED.includes(t) ? `fill="none" stroke="${ELEMENT[t].color}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"` : `fill="${ELEMENT[t].color}"`}/></svg>`;
export const pieceSVG = (t, c, cls = '') => `<svg class="pc ${c} ${cls}" viewBox="0 0 100 100" aria-hidden="true"><path class="s" d="${ICON[t]}"/><path class="u" d="${CUT[t]}"/></svg>`;

const INK = { w: { fill: '#eaf4fb', line: '#29d8ff', cut: '#0a6d8c' }, b: { fill: '#343947', line: '#ff3d4a', cut: '#ff5964' } };
/** Draw a piece on a 2D canvas in an s x s box at x,y. */
export function drawPiece(g, t, c, x, y, s, line = 5) {
  const k = INK[c];
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  const p = new Path2D(ICON[t]);
  g.lineJoin = 'round'; g.lineWidth = line * 2; g.strokeStyle = k.line; g.stroke(p);
  g.fillStyle = k.fill; g.fill(p); g.fillStyle = k.cut; g.fill(new Path2D(CUT[t]));
  g.restore();
}
export function drawGlyph(g, t, x, y, s) {
  const e = ELEMENT[t], p = new Path2D(e.glyph);
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.lineCap = g.lineJoin = 'round'; g.lineWidth = 10;
  g.strokeStyle = g.fillStyle = e.color; STROKED.includes(t) ? g.stroke(p) : g.fill(p);
  g.restore();
}
