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
// a Corp box with devices inside, a firewall on its edge, and shapes outside
const corp = { id: 'corp', type: 'rounded', x: 100, y: 100, w: 420, h: 360, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 20 };
const title = { id: 'title', type: 'text', x: 120, y: 110, text: 'Corp', size: 22, stroke: '#000000', angle: 0 };
const fw = box('fwall', 480, 380, 80, 70);
const cscene = [corp, title, box('pc', 300, 130), box('sw1', 140, 300), box('sw2', 260, 220), fw, box('inet', 700, 600), box('wlc', 780, 100),
  arrow('c1', 'pc', 'sw2'), arrow('c2', 'sw1', 'sw2'), arrow('c3', 'sw2', 'fwall'), arrow('c4', 'fwall', 'inet'), arrow('c5', 'inet', 'wlc')];
const inside = (b, c) => b.x >= c.x && b.y >= c.y && b.x + b.w <= c.x + c.w && b.y + b.h <= c.y + c.h;
for (const dir of ['down', 'right']) {
  const out = context.Arrange.run(cscene, null, dir), by = Object.fromEntries(out.map(e => [e.id, e]));
  const k = dir === 'down' ? 'y' : 'x', d = dir === 'down' ? 'h' : 'w';
  for (const id of ['pc', 'sw1', 'sw2']) assert(inside(by[id], by.corp), dir + ': ' + id + ' stays inside Corp');
  const edge = by.corp[k] + by.corp[d];
  assert(Math.abs(by.fwall[k] + by.fwall[d] / 2 - edge) < 1, dir + ': firewall centred on the outer edge');
  assert(by.inet[k] > edge && by.wlc[k] > edge, dir + ': outside shapes are past the box');
  assert(by.title.x - by.corp.x === 20 && by.title.y - by.corp.y === 10, dir + ': title keeps its place in the box');
  const all = out.filter(e => e.type === 'rounded' && e.id !== 'corp');
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert(!overlap(all[i], all[j]), dir + ' overlap ' + all[i].id + ' ' + all[j].id);
}
// a circle drawn inside a square travels with it, and both stay inside their box
const dmz = { id: 'dmzbox', type: 'rounded', x: 250, y: 450, w: 250, h: 140, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 20 };
const dscene = [{ ...corp, id: 'corpbox', x: 230, y: 60, w: 290, h: 220 }, box('tsc', 250, 110, 150, 75), box('cnet', 335, 210, 125, 50), dmz,
  box('inner', 305, 490, 165, 80), { id: 'script', type: 'ellipse', x: 325, y: 505, w: 115, h: 45, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 14, text: 'Script' },
  box('cloud', 890, 130, 170, 95), arrow('d1', 'cnet', 'inner'), arrow('d2', 'inner', 'tsc'), arrow('d3', 'inner', 'cloud')];
for (const dir of ['down', 'right']) {
  const out = context.Arrange.run(dscene, null, dir), by = Object.fromEntries(out.map(e => [e.id, e]));
  assert(inside(by.script, by.inner), dir + ': circle stays in its square');
  assert(inside(by.inner, by.dmzbox), dir + ': square stays in DMZ');
  assert(by.script.x - by.inner.x === 20 && by.script.y - by.inner.y === 15, dir + ': circle keeps its place');
}
// the first test diagram: a controller and PC stay near the flow, and no arrow runs through a foreign shape
const fb=(id,x,y,w,h,type='rounded')=>({id,type,x,y,w,h,angle:0,stroke:'#fff',fill:'none',sw:2,size:20,text:''});
const far2=(id,a,c,text)=>({id,type:'arrow',points:[[0,0],[10,10]],bind:[{id:a,u:.5,v:.5},{id:c,u:.5,v:.5}],stroke:'#fff',sw:2,curve:true,text});
const first=[fb('corp',66,146,670,410),{id:'corptxt',type:'text',x:80,y:160,text:'Corp',size:22,stroke:'#fff',angle:0},
 fb('a1',138,217,192,116),fb('b1',405,291,72,62),fb('t1',405,175,72,64),fb('c1',597,175,92,92,'ellipse'),fb('d1',421,434,72,64),fb('fwall',702,384,70,70,'firewall'),
 fb('big',927,344,306,170),fb('top',1064,147,90,108),fb('bot',1217,551,166,166),fb('wlc',1400,255,154,66,'controller'),fb('pc',1581,384,72,70,'computer'),
 far2('r1','a1','b1'),far2('r2','b1','t1','Yes'),far2('r3','b1','c1','Maybe'),far2('r4','b1','d1','No'),far2('r5','d1','fwall'),far2('r6','fwall','big'),
 far2('r7','big','top'),far2('r8','big','bot'),far2('r9','wlc','big'),far2('r10','wlc','pc')];

for (const dir of ['down', 'right']) {
  const out = context.Arrange.run(first, null, dir), by = Object.fromEntries(out.map(e => [e.id, e]));
  const gap = Math.hypot(by.wlc.x - by.big.x, by.wlc.y - by.big.y), k = dir === 'down' ? 'y' : 'x';
  assert(gap < 450, dir + ': controller sits next to the box it feeds (' + Math.round(gap) + ')');
  for (const e of out.filter(e => e.type === 'arrow')) {
    const ends = e.bind.map(q => q.id);
    for (const n of out.filter(n => n.w && n.type !== 'text' && n.type !== 'arrow' && !ends.includes(n.id) && n.id !== 'corp'))
      for (let i = 0; i + 1 < e.points.length; i++) for (let t = 0; t <= 1; t += .02) {
        const x = e.points[i][0] + (e.points[i + 1][0] - e.points[i][0]) * t, y = e.points[i][1] + (e.points[i + 1][1] - e.points[i][1]) * t;
        assert(!(x > n.x + 4 && x < n.x + n.w - 4 && y > n.y + 4 && y < n.y + n.h - 4), dir + ': ' + e.id + ' runs through ' + n.id);
      }
  }
}
// nested boxes: the inner box keeps its shapes, and both boxes keep theirs
const nb = (id, x, y, w, h) => ({ id, type: 'rounded', x, y, w, h, angle: 0, stroke: '#000000', fill: 'none', sw: 2, size: 20 });
const nested = [nb('outerbox', 0, 0, 700, 500), nb('innerbox', 40, 60, 300, 300), box('in1', 70, 100), box('in2', 200, 250), box('x1', 450, 100), box('x2', 450, 300),
  arrow('n1', 'in1', 'in2'), arrow('n2', 'in2', 'x1'), arrow('n3', 'x1', 'x2')];
for (const dir of ['down', 'right']) {
  const by = Object.fromEntries(context.Arrange.run(nested, null, dir).map(e => [e.id, e]));
  assert(inside(by.in1, by.innerbox) && inside(by.in2, by.innerbox), dir + ': inner shapes stay in the inner box');
  assert(inside(by.innerbox, by.outerbox) && inside(by.x1, by.outerbox) && inside(by.x2, by.outerbox), dir + ': inner box and the rest stay in the outer box');
}
// a firewall with traffic both ways: the arrow that has to reach the far edge goes round the box, not through it
const both = [nb('lanbox', 50, 50, 500, 400), box('l1', 80, 100), box('l2', 300, 100), box('gw', 480, 250, 80, 70), box('w1', 800, 100), box('w2', 800, 400),
  arrow('g1', 'l1', 'l2'), arrow('g2', 'l2', 'gw'), arrow('g3', 'gw', 'w1'), arrow('g4', 'w2', 'gw')];
for (const dir of ['down', 'right']) {
  const out = context.Arrange.run(both, null, dir), by = Object.fromEntries(out.map(e => [e.id, e]));
  for (const id of ['l1', 'l2']) for (let i = 0; i + 1 < by.g4.points.length; i++) for (let t = 0; t <= 1; t += .02) {
    const x = by.g4.points[i][0] + (by.g4.points[i + 1][0] - by.g4.points[i][0]) * t, y = by.g4.points[i][1] + (by.g4.points[i + 1][1] - by.g4.points[i][1]) * t, n = by[id];
    assert(!(x > n.x + 4 && x < n.x + n.w - 4 && y > n.y + 4 && y < n.y + n.h - 4), dir + ': g4 runs through ' + id);
  }
}
// arranging a selection never lands on a shape that is not selected
const part = [box('s1', 0, 0), box('s2', 0, 300), box('s3', 0, 600), box('keep', 200, 200), arrow('p1', 's1', 's2'), arrow('p2', 's2', 's3')];
for (const dir of ['down', 'right']) {
  const by = Object.fromEntries(context.Arrange.run(part, new Set(['s1', 's2', 's3']), dir).map(e => [e.id, e]));
  for (const id of ['s1', 's2', 's3']) assert(!overlap(by[id], by.keep), dir + ': ' + id + ' stays off the unselected shape');
  assert(by.keep.x === 200 && by.keep.y === 200, dir + ': unselected shape not moved');
}
// a shape with its own arrows that holds another shape: the inner one stays inside after arranging
const held = [box('ell', 90, 140, 260, 140), nb('outr', 508, 186, 290, 188), nb('innr', 552, 218, 214, 135), box('lowa', 420, 462, 208, 144), box('lowb', 676, 462, 208, 144), box('rout', 1078, 220, 130, 65),
  arrow('h1', 'outr', 'ell'), arrow('h2', 'innr', 'ell'), arrow('h3', 'outr', 'lowa'), arrow('h4', 'outr', 'lowb'), arrow('h5', 'outr', 'rout'), arrow('h6', 'lowb', 'rout'), arrow('h7', 'lowa', 'rout')];
for (const dir of ['down', 'right']) {
  const by = Object.fromEntries(context.Arrange.run(held, null, dir).map(e => [e.id, e]));
  assert(inside(by.innr, by.outr), dir + ': inner shape stays inside the shape that holds it');
  for (const id of ['ell', 'lowa', 'lowb', 'rout']) assert(!overlap(by[id], by.outr), dir + ': ' + id + ' clear of the holder');
}
// arrows leaving a shape that holds another shape still go round the shapes in their way
for (const dir of ['down', 'right']) {
  const out = context.Arrange.run(held, null, dir), by = Object.fromEntries(out.map(e => [e.id, e]));
  for (const id of ['lowa', 'lowb', 'ell']) for (const arrowId of ['h5']) for (let i = 0; i + 1 < by[arrowId].points.length; i++) for (let k = 0; k <= 1; k += .02) {
    const q = by[arrowId].points, x = q[i][0] + (q[i + 1][0] - q[i][0]) * k, y = q[i][1] + (q[i + 1][1] - q[i][1]) * k, n = by[id];
    assert(!(x > n.x + 4 && x < n.x + n.w - 4 && y > n.y + 4 && y < n.y + n.h - 4), dir + ': ' + arrowId + ' runs through ' + id);
  }
}
// two arrows between the same pair of boxes (one from a shape inside) must not lie on top of each other
const twin = [nb('tbox', 300, 40, 290, 240), box('tin', 340, 80, 210, 130), box('tmid', 200, 380, 200, 140), box('tmid2', 460, 380, 200, 140), box('trt', 230, 640, 130, 65),
  arrow('w1', 'tbox', 'tmid'), arrow('w2', 'tbox', 'tmid2'), arrow('w3', 'tbox', 'trt'), arrow('w4', 'tin', 'trt'), arrow('w5', 'tmid', 'trt'), arrow('w6', 'tmid2', 'trt')];
for (const dir of ['down', 'right']) {
  const by = Object.fromEntries(context.Arrange.run(twin, null, dir).map(e => [e.id, e]));
  const a = by.w3.points, b = by.w4.points;
  for (let i = 1; i < Math.min(a.length, b.length) - 1; i++) assert(Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]) > 12, dir + ': the two arrows to the same box run apart');
}
console.log('arrange tests passed');
