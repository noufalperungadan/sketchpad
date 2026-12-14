/* Feeds wobbly synthetic strokes to the recognizer. Run: node tests/recognize.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const context = { document: { createElement: () => ({ getContext: () => ({}) }) } };
vm.createContext(context);
for (const file of ['shapes.js', 'recognize.js'])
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
const cases = {
  'square': ['rectangle', () => stroke(rect(160, 160))],
  'wide rectangle': ['rectangle', () => stroke(rect(260, 100))],
  'slightly tilted square': ['rectangle', () => stroke(rect(160, 160), 2, .07)],
  'circle': ['ellipse', () => stroke(oval(160, 160))],
  'oval': ['ellipse', () => stroke(oval(240, 120))],
  'diamond': ['diamond', () => stroke([[80, 0], [160, 70], [80, 140], [0, 70], [78, 2]])],
  'line': ['line', () => stroke([[0, 0], [220, 40]])],
  'arrow, one stroke': ['arrow', () => stroke([[0, 0], [200, 0], [165, -28], [200, 0], [165, 28]], 2)],
  'arrow, triangle head': ['arrow', () => stroke([[0, 200], [0, 0], [-22, 34], [22, 34], [0, 0]], 2)],
  'triangle (unsupported)': [null, () => stroke([[80, 0], [160, 140], [0, 140], [78, 3]])],
  'S curve': [null, () => stroke([[100, 0], [20, 20], [100, 90], [20, 160]])],
  'zigzag': [null, () => stroke([[0, 0], [40, 80], [80, 0], [120, 80], [160, 0]])],
  'right angle': [null, () => stroke([[0, 0], [0, 150], [150, 150]])],
  'small letter o': [null, () => stroke(oval(18, 20), 1)],
};

let failed = 0;
for (const [name, [expected, make]] of Object.entries(cases)) {
  let right = 0;
  for (let i = 0; i < 200; i++) if ((context.recognize(make())?.type ?? null) === expected) right++;
  console.log(`${String(right / 2).padStart(5)}%  ${name}`);
  if (right < 180) failed++;
}
const line = [[0, 0], [200, 0]];
const heads = {
  'head at the end': [true, [[170, -25], [200, 0], [170, 25]]],
  'head at the start': [true, [[30, -25], [0, 0], [30, 25]]],
  'cross stroke': [false, [[190, -30], [192, 0], [194, 30]]],
  'V in the middle': [false, [[80, -25], [100, 0], [80, 25]]],
};
for (const [name, [expected, corners]] of Object.entries(heads)) {
  let right = 0;
  for (let i = 0; i < 200; i++) if (!!context.arrowHead(line, stroke(corners, 1.5)) === expected) right++;
  console.log(`${String(right / 2).padStart(5)}%  two-stroke arrow: ${name}`);
  if (right < 180) failed++;
}
process.exit(failed ? 1 : 0);
