/* Large arrows with many bends must keep every bend. Run: node tests/bends.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const context = { document: { createElement: () => ({ getContext: () => ({}) }) } };
vm.createContext(context);
for (const file of ['devices.js', 'shapes.js', 'recognize.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);

let seed = 7;
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
function stroke(corners, wobble) {
  const out = [], phase = random() * 6;
  corners.slice(1).forEach((b, i) => {
    const a = corners[i], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
    for (let k = 0; k < n; k++) {
      const t = k / n, w = Math.sin(phase + out.length / 9) * wobble + (random() - .5) * wobble;
      out.push([a[0] + (b[0] - a[0]) * t + w, a[1] + (b[1] - a[1]) * t + w * .7]);
    }
  });
  out.push(corners[corners.length - 1]);
  return out;
}
const head = (p, size = 28) => {
  const [bx, by] = p[p.length - 1], [ax, ay] = p[p.length - 2], a = Math.atan2(by - ay, bx - ax);
  const barb = d => [bx - size * Math.cos(a + d), by - size * Math.sin(a + d)];
  return [...p, barb(.6), [bx, by], barb(-.6)];
};
const shapes = {
  '3 legs, large': [[0, 0], [0, 400], [500, 400], [500, 100]],
  'staircase, 5 legs': [[0, 0], [250, 0], [250, 180], [520, 180], [520, 360], [800, 360]],
  'snake, 7 legs': [[0, 0], [600, 0], [600, 120], [50, 120], [50, 240], [600, 240], [600, 360], [100, 360]],
  'short last leg': [[0, 0], [700, 0], [700, 300], [760, 300]],
  'slight bend, very long': [[0, 0], [500, 45], [1000, 0]],
  'angled, 4 legs': [[0, 0], [200, 180], [420, 20], [650, 200], [880, 60]],
};
const wave = Array.from({ length: 161 }, (_, i) => [i * 7, Math.sin(i / 160 * Math.PI * 4) * 130]);
const spiralish = Array.from({ length: 121 }, (_, i) => { const t = i / 120; return [t * 1000, Math.sin(t * Math.PI * 6) * 90]; });
const curves = { 'wave, 4 bends': wave, 'wave, 6 bends': spiralish };

let failed = 0;
function check(name, make, path) {
  let right = 0; const seen = {};
  for (let i = 0; i < 40; i++) {
    const r = context.recognize(make());
    // Every bend is kept if the drawn path stays close to the result, and the other way round.
    let worst = 99999;
    if (r?.points) {
      const result = context.trace(r);
      const gap = (from, to) => Math.max(...from.map(p => Math.min(...to.slice(1).map((q, k) => context.segmentDistance(p[0], p[1], to[k], q)))));
      const truth = context.resample(path, 200);
      worst = Math.max(gap(truth, result), gap(context.resample(result, 200), path));
    }
    if (r && worst < 30) right++;
    else seen[r ? `${r.type} ${r.points?.length} pts, off by ${Math.round(worst / 10) * 10}` : 'removed'] = 1;
  }
  console.log(`${String(right * 2.5).padStart(5)}%  ${name}`, Object.keys(seen).slice(0, 2).join('; '));
  if (right < 36) failed++;
}
for (const [group, headed] of [['arrow', true], ['line', false]]) {
  for (const [name, p] of Object.entries(shapes)) check(`${group}: ${name}`, () => stroke(headed ? head(p) : p, 3), p);
  for (const [name, p] of Object.entries(curves)) check(`${group}: ${name}`, () => {
    const s = stroke(p, 2); return headed ? [...s, ...stroke(head(p).slice(-4), 1)] : s;
  }, p);
}
process.exit(failed ? 1 : 0);
