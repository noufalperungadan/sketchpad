/* Run: node tests/reflow.test.js. Reflowing a bound arrow again must not move it, and it must still follow its shapes. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const context = { document: { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 8 }) }) }) } };
vm.createContext(context);
for (const file of ['devices.js', 'shapes.js', 'bind.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8') + (file === 'bind.js' ? ';this.reflow = reflow;' : ''), context);
const box = (id, x, y) => ({ id, type: 'rounded', x, y, w: 160, h: 90, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 20 });
const curve = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [360 + t * 340, 272 + 270 * Math.sin(t * Math.PI / 2)]; });
let scene = [box('one1', 200, 200), box('two2', 700, 500),
  { id: 'arc1', type: 'arrow', points: curve, curve: true, bind: [{ id: 'one1', u: .5, v: .5 }, { id: 'two2', u: .5, v: .5 }], stroke: '#000000', sw: 2 }];
const first = context.reflow(scene), keep = JSON.stringify(first.find(e => e.id === 'arc1').points);
let again = first;
for (let i = 0; i < 6; i++) again = context.reflow(again);
assert.strictEqual(JSON.stringify(again.find(e => e.id === 'arc1').points), keep, 'a curved arrow stays put when reflowed again');
const moved = context.reflow(again.map(e => e.id === 'two2' ? { ...e, x: 900, y: 650 } : e));
const end = moved.find(e => e.id === 'arc1').points.at(-1);
assert(end[0] > 850 && end[1] > 650, 'the arrow end follows a shape that moves');
console.log('reflow tests passed');
