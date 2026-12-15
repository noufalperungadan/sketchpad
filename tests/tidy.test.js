/* Run: node tests/tidy.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const context = { document: { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 8 }) }) }) } };
vm.createContext(context);
for (const file of ['devices.js', 'shapes.js', 'bind.js', 'tidy.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8') + (file === 'tidy.js' ? ';this.Tidy = Tidy;' : file === 'bind.js' ? ';this.reflow = reflow;' : ''), context);
const box = (id, x, y, w, h, type = 'rounded') => ({ id, type, x, y, w, h, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 20, text: '' });
const near = (a, b) => Math.abs(a - b) < .5;

// three boxes in a row: slightly different sizes, heights and gaps
const rowScene = [box('a', 100, 100, 100, 60), box('b', 262, 108, 94, 64), box('c', 440, 96, 104, 58)];
const out = context.Tidy.run(rowScene, null);
const [a, b, c] = out;
assert(a.w === b.w && b.w === c.w && a.h === b.h && b.h === c.h, 'same size');
assert(near(a.y + a.h / 2, b.y + b.h / 2) && near(b.y + b.h / 2, c.y + c.h / 2), 'same row');
const g1 = b.x - (a.x + a.w), g2 = c.x - (b.x + b.w);
assert(near(g1, g2), `even gaps (${g1}, ${g2})`);

// a loose, nearly level arrow becomes level; a deliberate diagonal stays
const lines = [{ id: 'l', type: 'arrow', points: [[0, 0], [200, 6]], stroke: '#000000', sw: 2 }, { id: 'd', type: 'line', points: [[0, 0], [200, 90]], stroke: '#000000', sw: 2 }];
const fixed = context.Tidy.run(lines, null);
assert(fixed[0].points[0][1] === fixed[0].points[1][1], 'level arrow');
assert(fixed[1].points[1][1] === 90, 'diagonal kept');

// rotated shapes, and shapes far apart, are left alone
const apart = [box('p', 0, 0, 100, 60), box('q', 600, 300, 100, 60)];
const same = context.Tidy.run(apart, null);
assert(same[1].x === 600 && same[1].y === 300 && same[0].x === 0, 'far shapes stay');
const idem = context.Tidy.run(out, null);
assert(JSON.stringify(idem) === JSON.stringify(out), 'tidying twice changes nothing');

// only the selection is tidied
const part = context.Tidy.run(rowScene, new Set(['a', 'b']));
assert(part[2].x === 440 && part[2].y === 96 && part[2].w === 104, 'unselected untouched');
console.log('tidy tests passed');
