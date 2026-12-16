/* Run: node tests/arrange.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const context = { document: { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 8 }) }) }) } };
vm.createContext(context);
for (const file of ['devices.js', 'shapes.js', 'bind.js', 'arrange.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8') + (file === 'arrange.js' ? ';this.Arrange = Arrange;' : file === 'bind.js' ? ';this.reflow = reflow;' : ''), context);
const box = (id, x, y, w = 120, h = 60) => ({ id, type: 'rounded', x, y, w, h, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 20, text: id });
const arrow = (id, a, b) => ({ id, type: 'arrow', points: [[0, 0], [10, 10]], bind: [{ id: a, u: .5, v: .5 }, { id: b, u: .5, v: .5 }], stroke: '#000000', sw: 2, curve: false });
const overlap = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
const nodesOf = list => list.filter(e => e.type === 'rounded');
function check(scene, direction) {
  const out = context.Arrange.run(scene, null, direction), nodes = nodesOf(out);
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) assert(!overlap(nodes[i], nodes[j]), `overlap ${nodes[i].id} ${nodes[j].id}`);
  return { out, by: Object.fromEntries(out.map(e => [e.id, e])) };
}
// a diamond-shaped flow with a long arrow and a loop back, scattered on purpose
const scene = [box('A', 400, 500), box('B', 80, 30), box('C', 700, 120), box('D', 300, 260), box('E', 620, 600),
  arrow('1', 'A', 'B'), arrow('2', 'A', 'C'), arrow('3', 'B', 'D'), arrow('4', 'C', 'D'), arrow('5', 'A', 'D'), arrow('6', 'D', 'E'), arrow('7', 'E', 'A')];
for (const dir of ['down', 'right']) {
  const { out, by } = check(scene, dir);
  const k = dir === 'down' ? 'y' : 'x';
  assert(by.B[k] === by.C[k], dir + ': B and C share a layer');
  assert(by.B[k] > by.A[k] && by.D[k] > by.B[k] && by.E[k] > by.D[k] || by.A[k] > by.E[k], dir + ': flow runs forward');
  const long = by['5'];
  assert(long.points.length > 2, dir + ': the long arrow bends around the middle layer');
  assert(out.filter(e => e.type === 'arrow').every(e => e.bind && e.bind.every(b => b.u === .5)), 'arrows stay attached');
}
// an unconnected group elsewhere is laid out beside, not on top
const two = check([...scene, box('P', 100, 900), box('Q', 100, 1100), arrow('8', 'P', 'Q')], 'down');
// a lone shape that would be covered moves out of the way; one far away stays
const lone = check([...scene, box('Z', 420, 300)], 'down');
assert(lone.by.Z, 'lone shape kept');
const far = check([...scene, box('Y', 3000, 3000)], 'down');
assert(far.by.Y.x === 3000 && far.by.Y.y === 3000, 'distant shape stays');
// selection only, and nothing to arrange
assert(context.Arrange.run([box('S', 0, 0), box('T', 0, 200)], null, 'down') === null, 'no arrows, nothing to do');
const sel = context.Arrange.run(scene, new Set(['A', 'B', 'C', 'D', 'E']), 'down');
assert(sel.length === scene.length, 'keeps every element');
console.log('arrange tests passed');
