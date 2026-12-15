/* Feeds wobbly synthetic strokes to the recognizer. Run: node tests/recognize.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const context = { document: { createElement: () => ({ getContext: () => ({}) }) } };
vm.createContext(context);
for (const file of ['devices.js', 'shapes.js', 'recognize.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);

let seed = 1;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
/* A stroke through the corners, with a slow wobble and a little jitter. */
function stroke(corners, wobble = 3, tilt = 0) {
  const out = [], phase = random() * 6, c = Math.cos(tilt), s = Math.sin(tilt);
  corners.slice(1).forEach((b, i) => {
    const a = corners[i], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
    for (let k = 0; k < n; k++) {
      const t = k / n, w = Math.sin(phase + out.length / 7) * wobble + (random() - .5) * wobble;
      const x = a[0] + (b[0] - a[0]) * t + w, y = a[1] + (b[1] - a[1]) * t + w * .7;
      out.push([x * c - y * s, x * s + y * c]);
    }
  });
  return out;
}
const oval = (w, h) => Array.from({ length: 41 }, (_, i) => {
  const a = i / 40 * Math.PI * 2 * 1.02;
  return [w / 2 + Math.cos(a) * w / 2, h / 2 + Math.sin(a) * h / 2];
});
const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h], [0, 4]];
/* Rounded rectangle, a bent path, and a head drawn on the end of a path. */
const rounded = (w, h, r) => {
  const corner = (cx, cy, from) => Array.from({ length: 7 }, (_, i) => {
    const a = (from + i / 6) * Math.PI / 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
  const p = [...corner(w - r, r, -1), ...corner(w - r, h - r, 0), ...corner(r, h - r, 1), ...corner(r, r, 2)];
  return [...p, p[0]];
};
const withHead = path => {
  const [bx, by] = path[path.length - 1], [ax, ay] = path[path.length - 2], a = Math.atan2(by - ay, bx - ax);
  const barb = d => [bx - 32 * Math.cos(a + d), by - 32 * Math.sin(a + d)];
  return [...path, barb(.6), [bx, by], barb(-.6)];
};
const arc = (r, from, to) => Array.from({ length: 25 }, (_, i) => {
  const a = from + (to - from) * i / 24;
  return [r * Math.cos(a), r * Math.sin(a)];
});
/* A head of any size, with one or two barbs, on the end of a path. */
const smallHead = (path, size, barbs = 2, spread = .6) => {
  const [bx, by] = path[path.length - 1], [ax, ay] = path[path.length - 2], a = Math.atan2(by - ay, bx - ax);
  const barb = d => [bx - size * Math.cos(a + d), by - size * Math.sin(a + d)];
  return barbs === 1 ? [...path, barb(spread)] : [...path, barb(spread), [bx, by], barb(-spread)];
};
const cases = {
  'long curve, small head': ['arrow', () => stroke(smallHead(arc(300, Math.PI, Math.PI * 1.6), 18), 1.5)],
  'long elbow, small head': ['arrow', () => stroke(smallHead([[0, 0], [0, 260], [330, 260]], 18), 1.5)],
  'long line, small head': ['arrow', () => stroke(smallHead([[0, 0], [420, 30]], 18), 1.5)],
  'curve, one barb': ['arrow', () => stroke(smallHead(arc(160, Math.PI, Math.PI * 1.7), 26, 1), 1.5)],
  'curve, wide head': ['arrow', () => stroke(smallHead(arc(160, Math.PI, Math.PI * 1.7), 28, 2, 1.1), 1.5)],
  'short curve': ['arrow', () => stroke(smallHead(arc(70, Math.PI, Math.PI * 1.7), 20), 1)],
  'angled bend arrow': ['arrow', () => stroke(smallHead([[0, 0], [140, 100], [300, 40]], 28), 1.5)],
  'curve without head': ['line', () => stroke(arc(180, Math.PI, Math.PI * 1.7), 2)],
  'rounded rectangle': ['rounded', () => stroke(rounded(240, 130, 32), 2)],
  'rounded square': ['rounded', () => stroke(rounded(160, 160, 36), 2)],
  'curved arrow': ['arrow', () => stroke(withHead(arc(150, Math.PI, Math.PI * 1.75)), 2)],
  'half-circle arrow': ['arrow', () => stroke(withHead(arc(100, Math.PI, Math.PI * 2)), 2)],
  'right-angle arrow': ['arrow', () => stroke(withHead([[0, 0], [0, 140], [180, 140]]), 2)],
  'two-turn arrow': ['arrow', () => stroke(withHead([[0, 0], [110, 0], [110, 130], [220, 130]]), 2)],
  'square': ['rounded', () => stroke(rect(160, 160))],
  'wide rectangle': ['rounded', () => stroke(rect(260, 100))],
  'slightly tilted square': ['rounded', () => stroke(rect(160, 160), 2, .07)],
  'circle': ['ellipse', () => stroke(oval(160, 160))],
  'oval': ['ellipse', () => stroke(oval(240, 120))],
  'diamond': ['diamond', () => stroke([[80, 0], [160, 70], [80, 140], [0, 70], [78, 2]])],
  'line': ['line', () => stroke([[0, 0], [220, 40]])],
  'arrow, one stroke': ['arrow', () => stroke([[0, 0], [200, 0], [165, -28], [200, 0], [165, 28]], 2)],
  'arrow, triangle head': ['arrow', () => stroke([[0, 200], [0, 0], [-22, 34], [22, 34], [0, 0]], 2)],
  'triangle (unsupported)': [null, () => stroke([[80, 0], [160, 140], [0, 140], [78, 3]])],
  'S curve (kept as a bent line)': ['line', () => stroke([[100, 0], [20, 20], [100, 90], [20, 160]])],
  'large zigzag (kept as a bent line)': ['line', () => stroke([[0, 0], [40, 80], [80, 0], [120, 80], [160, 0]])],
  'small scribble': [null, () => stroke([[0, 0], [20, 40], [40, 0], [60, 40], [80, 0], [100, 40], [120, 0]], 1)],
  'right angle': ['line', () => stroke([[0, 0], [0, 150], [150, 150]])],
  'small letter o': [null, () => stroke(oval(18, 20), 1)],
};

let failed = 0;
for (const [name, [expected, make]] of Object.entries(cases)) {
  let right = 0;
  for (let i = 0; i < 200; i++) if ((context.recognize(make())?.type ?? null) === expected) right++;
  console.log(`${String(right / 2).padStart(5)}%  ${name}`);
  if (right < 180) failed++;
}
const line = [[0, 0], [200, 0]], curve = arc(150, Math.PI, Math.PI * 1.7);
const [cx, cy] = curve[curve.length - 1];
const heads = {
  'V at the end': [line, 1, [[170, -25], [200, 0], [170, 25]]],
  'V at the start': [line, 0, [[30, -25], [0, 0], [30, 25]]],
  'small V': [line, 1, [[186, -12], [200, 0], [186, 12]]],
  'one barb': [line, 1, [[200, 0], [176, -20]]],
  'V on a curve': [curve, 1, smallHead(curve, 26).slice(-3).map((p, i) => i === 1 ? [cx, cy] : p)],
  'cross stroke': [line, null, [[190, -30], [192, 0], [194, 30]]],
  'V in the middle': [line, null, [[80, -25], [100, 0], [80, 25]]],
  'next line continuing on': [line, null, [[205, 0], [300, 60]]],
};
heads['V on a curve'][2] = (() => { const h = smallHead(curve, 26); return [h[h.length - 3], h[h.length - 2], h[h.length - 1]]; })();
for (const [name, [target, expected, corners]] of Object.entries(heads)) {
  let right = 0;
  for (let i = 0; i < 200; i++) if ((context.arrowHead(target, stroke(corners, 1))?.end ?? null) === expected) right++;
  console.log(`${String(right / 2).padStart(5)}%  two-stroke arrow: ${name}`);
  if (right < 180) failed++;
}
process.exit(failed ? 1 : 0);
