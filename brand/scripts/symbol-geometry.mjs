// Prints the construction numbers of the IRL Around symbol and the ring path used in src/symbol.svg.
// The ring is a closed outline (no mask, no stroke) so the symbol survives every renderer, Android vector conversion and the monochrome layer.
// Run: node scripts/symbol-geometry.mjs   (edit the P object, paste the printed path into src/symbol.svg)
export const P = {
  size: 120,
  cx: 60,
  cy: 60,
  ringRadius: 43,   // centre line of the ring
  ringWidth: 13,
  dotRadius: 11,    // "you"
  sparkRadius: 16,  // "the plan, where people meet"
  sparkAngle: -40,  // degrees, measured from +x, y grows downwards, so -40 is upper right
  gap: 7,           // clear space between the spark and the ring it bites into
};

/** Optical cut for 16 to 48 px (favicons, notification icon): heavier ring, bigger point and spark, wider gap. Same construction. */
export const SMALL = { ...P, ringRadius: 42, ringWidth: 16, dotRadius: 12, sparkRadius: 18, gap: 8 };

const f = (v) => (Math.round(v * 100) / 100).toString();

function circleIntersections(c0, r0, c1, r1) {
  const dx = c1.x - c0.x, dy = c1.y - c0.y;
  const d = Math.hypot(dx, dy);
  const a = (r0 * r0 - r1 * r1 + d * d) / (2 * d);
  const h = Math.sqrt(r0 * r0 - a * a);
  const mx = c0.x + (a * dx) / d, my = c0.y + (a * dy) / d;
  return [
    { x: mx + (h * dy) / d, y: my - (h * dx) / d },
    { x: mx - (h * dy) / d, y: my + (h * dx) / d },
  ];
}

export function geometry(p = P) {
  const C = { x: p.cx, y: p.cy };
  const rad = (p.sparkAngle * Math.PI) / 180;
  const S = { x: p.cx + p.ringRadius * Math.cos(rad), y: p.cy + p.ringRadius * Math.sin(rad) };
  const Ro = p.ringRadius + p.ringWidth / 2;
  const Ri = p.ringRadius - p.ringWidth / 2;
  const Rk = p.sparkRadius + p.gap;
  const [o1, o2] = circleIntersections(C, Ro, S, Rk);
  const [i1, i2] = circleIntersections(C, Ri, S, Rk);
  // pair the points by angle around the ring so the notch edges line up radially
  const ang = (q) => Math.atan2(q.y - p.cy, q.x - p.cx);
  const [oa, ob] = ang(o1) < ang(o2) ? [o1, o2] : [o2, o1]; // oa: clockwise-before (smaller angle)
  const [ia, ib] = ang(i1) < ang(i2) ? [i1, i2] : [i2, i1];
  // Outline: outer arc from ob round the long way to oa (clockwise on screen = increasing angle), notch arc to ia, inner arc back to ib, notch arc to ob.
  const d =
    `M${f(ob.x)} ${f(ob.y)}` +
    `A${f(Ro)} ${f(Ro)} 0 1 1 ${f(oa.x)} ${f(oa.y)}` +
    `A${f(Rk)} ${f(Rk)} 0 0 0 ${f(ia.x)} ${f(ia.y)}` +
    `A${f(Ri)} ${f(Ri)} 0 1 0 ${f(ib.x)} ${f(ib.y)}` +
    `A${f(Rk)} ${f(Rk)} 0 0 0 ${f(ob.x)} ${f(ob.y)}Z`;
  return { S, Ro, Ri, Rk, d, spark: { cx: f(S.x), cy: f(S.y), r: p.sparkRadius }, dot: { cx: p.cx, cy: p.cy, r: p.dotRadius } };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  for (const [name, p] of [['symbol (src/symbol.svg)', P], ['small optical cut (src/symbol-small.svg)', SMALL]]) {
    const g = geometry(p);
    console.log(`== ${name}`);
    console.log(JSON.stringify({ params: p, outerRadius: g.Ro, innerRadius: g.Ri, notchRadius: g.Rk, spark: g.spark, dot: g.dot }));
    console.log(g.d);
  }
}
