/* Auto-arrange: lays connected shapes out as a flow, top to bottom or left to right.
   Shapes go into layers (every arrow points forward), are ordered inside each layer to keep arrows
   from crossing, and are spaced evenly. Long arrows bend around the layers they pass. The order you
   drew things in is the starting point, so the result still looks like your diagram. */
const Arrange = (() => {
  const LAYER_GAP = 90, NODE_GAP = 50, DUMMY_GAP = 24, COMPONENT_GAP = 80;
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;

  /* Least-squares positions for an ordered row that must keep `sep` between neighbours. */
  function separate(items, desired, sep) {
    const offset = [0];
    for (let i = 1; i < items.length; i++) offset[i] = offset[i - 1] + sep(items[i - 1], items[i]);
    const blocks = [];
    desired.forEach((d, i) => {
      blocks.push({ sum: d - offset[i], n: 1, from: i });
      while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].n > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n) {
        const b = blocks.pop(), a = blocks[blocks.length - 1];
        a.sum += b.sum; a.n += b.n;
      }
    });
    const out = [];
    for (const b of blocks) for (let k = 0; k < b.n; k++) out[b.from + k] = b.sum / b.n + offset[b.from + k];
    return out;
  }

  function crossings(layers, ups) {
    let count = 0;
    for (let k = 1; k < layers.length; k++) {
      const index = new Map(layers[k - 1].map((it, i) => [it, i])), pairs = [];
      layers[k].forEach((it, j) => { for (const u of ups.get(it) || []) pairs.push([index.get(u), j]); });
      for (let a = 0; a < pairs.length; a++) for (let b = a + 1; b < pairs.length; b++)
        if ((pairs[a][0] - pairs[b][0]) * (pairs[a][1] - pairs[b][1]) < 0) count++;
    }
    return count;
  }

  /* Arranges one connected group. Returns the final centre of every shape and the waypoints of every arrow. */
  function layout(ids, nodes, links, horizontal, pins = new Map()) {
    const cross = el => horizontal ? el.h : el.w, along = el => horizontal ? el.w : el.h;
    const key = el => horizontal ? el.y + el.h / 2 : el.x + el.w / 2, order = el => horizontal ? el.x : el.y;
    // 1. Make the arrows form a graph without loops by turning around as few as possible (Eades, Lin and Smyth):
    //    sources go first, sinks last, otherwise the shape with the most arrows out versus in.
    const turned = new Set(), remaining = new Set(ids.filter(id => !pins.has(id)));
    const front = ids.filter(id => pins.get(id) === 'first'), back = ids.filter(id => pins.get(id) === 'last');
    const degree = id => links.filter(l => l.a === id && remaining.has(l.b) && l.b !== id).length - links.filter(l => l.b === id && remaining.has(l.a) && l.a !== id).length;
    const outs = id => links.filter(l => l.a === id && remaining.has(l.b)).length, ins = id => links.filter(l => l.b === id && remaining.has(l.a)).length;
    const byPlace = ids.filter(id => remaining.has(id)).sort((p, q) => order(nodes.get(p)) - order(nodes.get(q)));
    while (remaining.size) {
            const sink = byPlace.find(id => remaining.has(id) && !outs(id)), source = byPlace.find(id => remaining.has(id) && !ins(id));
      if (sink !== undefined) { back.unshift(sink); remaining.delete(sink); }
      else if (source !== undefined) { front.push(source); remaining.delete(source); }
      else {
        const top = byPlace.filter(id => remaining.has(id)).reduce((m, id) => degree(id) > degree(m) ? id : m);
        front.push(top); remaining.delete(top);
      }
    }
    const sequence = new Map([...front, ...back].map((id, i) => [id, i]));
    for (const l of links) if (sequence.get(l.a) > sequence.get(l.b)) turned.add(l);
    const dag = links.map(l => turned.has(l) ? { l, u: l.b, v: l.a } : { l, u: l.a, v: l.b });
    // 2. Layers: each shape sits one past its furthest predecessor; shapes with no predecessor move up to their nearest successor.
    const preds = new Map(ids.map(id => [id, []])), succs = new Map(ids.map(id => [id, []]));
    for (const e of dag) { preds.get(e.v).push(e.u); succs.get(e.u).push(e.v); }
    const layerOf = new Map(), place = id => {
      if (!layerOf.has(id)) layerOf.set(id, preds.get(id).length ? Math.max(...preds.get(id).map(place)) + 1 : 0);
      return layerOf.get(id);
    };
    ids.forEach(place);
    for (const id of ids) if (!preds.get(id).length && succs.get(id).length) layerOf.set(id, Math.min(...succs.get(id).map(s => layerOf.get(s))) - 1);
    for (const [id, side] of pins) { // a pinned shape goes before, or after, everything else
      const others = ids.filter(i => !pins.has(i));
      if (others.length) layerOf.set(id, side === 'last' ? Math.max(...others.map(o => layerOf.get(o))) + 1 : Math.min(...others.map(o => layerOf.get(o))) - 1);
    }
    const base = Math.min(...layerOf.values());
    for (const id of ids) layerOf.set(id, layerOf.get(id) - base);
    // 3. Items: the shapes, plus an invisible stop in every layer an arrow passes, so ordering can keep arrows apart.
    const count = Math.max(...layerOf.values()) + 1, layers = Array.from({ length: count }, () => []);
    const item = new Map(ids.map(id => [id, { id, dummy: false, c: cross(nodes.get(id)), a: along(nodes.get(id)), key: key(nodes.get(id)) }]));
    const ups = new Map(), downs = new Map(), chains = new Map();
    const link = (u, v) => { (ups.get(v) || ups.set(v, []).get(v)).push(u); (downs.get(u) || downs.set(u, []).get(u)).push(v); };
    for (const e of dag) {
      const u = item.get(e.u), v = item.get(e.v), span = layerOf.get(e.v) - layerOf.get(e.u), chain = [u];
      for (let s = 1; s < span; s++) chain.push({ dummy: true, c: 0, a: 0, key: u.key + (v.key - u.key) * s / span, layer: layerOf.get(e.u) + s });
      chain.push(v);
      for (let i = 1; i < chain.length; i++) link(chain[i - 1], chain[i]);
      chains.set(e.l, e.u === e.l.a ? chain : [...chain].reverse());
      for (const d of chain) if (d.dummy) layers[d.layer].push(d);
    }
    for (const id of ids) layers[layerOf.get(id)].push(item.get(id));
    for (const layer of layers) layer.sort((p, q) => p.key - q.key);
    // 4. Order each layer by the average place of its neighbours, keeping the order with the fewest crossings.
    let best = layers.map(l => [...l]), fewest = crossings(layers, ups);
    for (let pass = 0; pass < 8 && fewest > 0; pass++) {
      const down = pass % 2 === 0, from = down ? 1 : layers.length - 2, to = down ? layers.length : -1, step = down ? 1 : -1;
      for (let k = from; k !== to; k += step) {
        const near = new Map(layers[k + (down ? -1 : 1)].map((it, i) => [it, i])), mine = layers[k];
        const rank = new Map(mine.map((it, i) => {
          const n = (down ? ups : downs).get(it) || [];
          return [it, n.length ? mean(n.map(x => near.get(x))) : i];
        }));
        mine.sort((p, q) => rank.get(p) - rank.get(q) || mine.indexOf(p) - mine.indexOf(q));
      }
      const now = crossings(layers, ups);
      if (now < fewest) { fewest = now; best = layers.map(l => [...l]); }
    }
    best.forEach((l, k) => layers[k] = l);
    // 5. Positions: layers one after another, and across each layer pulled toward its neighbours but never closer than the gap.
    const gapOf = (p, q) => (p.c + q.c) / 2 + (p.dummy || q.dummy ? DUMMY_GAP : NODE_GAP);
    const pos = new Map(), size = layers.map(l => Math.max(0, ...l.map(it => it.a)));
    for (const l of layers) l.forEach((it, i) => pos.set(it, i ? pos.get(l[i - 1]) + gapOf(l[i - 1], it) : 0));
    for (let pass = 0; pass < 8; pass++) {
      const down = pass % 2 === 0, from = down ? 1 : layers.length - 2, to = down ? layers.length : -1, step = down ? 1 : -1;
      for (let k = from; k !== to; k += step) {
        const l = layers[k];
        const want = l.map(it => { const n = (down ? ups : downs).get(it) || []; return n.length ? mean(n.map(x => pos.get(x))) : pos.get(it); });
        separate(l, want, gapOf).forEach((p, i) => pos.set(l[i], p));
      }
    }
    const left = Math.min(...layers.flat().map(it => pos.get(it) - it.c / 2));
    const middle = [];
    let at = 0;
    layers.forEach((_, k) => { middle[k] = at + size[k] / 2; at += size[k] + LAYER_GAP; });
    const spot = it => ({ cross: pos.get(it) - left, along: middle[it.dummy ? it.layer : layerOf.get(it.id)] });
    return {
      width: Math.max(...layers.flat().map(it => pos.get(it) - left + it.c / 2)), length: at - LAYER_GAP,
      centres: new Map(ids.map(id => [id, spot(item.get(id))])),
      routes: new Map(links.map(l => [l, chains.get(l).map(spot)])),
    };
  }

  /* Lays out several connected groups of shapes one beside the other, as one block with its corner at (0, 0). */
  function block(ids, nodes, links, horizontal, pins, gap) {
    const parent = new Map(ids.map(id => [id, id]));
    const find = id => parent.get(id) === id ? id : (parent.set(id, find(parent.get(id))), parent.get(id));
    for (const l of links) parent.set(find(l.a), find(l.b));
    const parts = new Map();
    for (const id of ids) (parts.get(find(id)) || parts.set(find(id), []).get(find(id))).push(id);
    const at = id => horizontal ? nodes.get(id).y : nodes.get(id).x;
    const groups = [...parts.values()].sort((p, q) => Math.min(...p.map(at)) - Math.min(...q.map(at)));
    const centres = new Map(), routes = new Map();
    let next = 0, length = 0;
    for (const g of groups) {
      const r = layout(g, nodes, links.filter(l => find(l.a) === find(g[0])), horizontal, pins);
      for (const [id, c] of r.centres) centres.set(id, { cross: c.cross + next, along: c.along });
      for (const [l, route] of r.routes) routes.set(l, route.map(c => ({ cross: c.cross + next, along: c.along })));
      next += r.width + gap; length = Math.max(length, r.length);
    }
    return { centres, routes, width: Math.max(0, next - gap), length };
  }

  const PAD = 36, HEADER = 34; // room around the shapes in a group box, and for its title at the top
  const centreOf = b => [b.x + b.w / 2, b.y + b.h / 2];
  const within = (b, c, slack = 2) => b.x >= c.x - slack && b.y >= c.y - slack && b.x + b.w <= c.x + c.w + slack && b.y + b.h <= c.y + c.h + slack;
  const touches = (b, c) => b.x < c.x + c.w && c.x < b.x + b.w && b.y < c.y + c.h && c.y < b.y + b.h;

  function run(all, scope, direction) {
    const horizontal = direction === 'right', inScope = el => !scope || scope.has(el.id);
    const nodes = new Map(all.filter(el => BOXES.includes(el.type) && !el.angle && inScope(el)).map(el => [el.id, el]));
    const isLink = el => el.type === 'line' || el.type === 'arrow';
    const links = all.filter(el => isLink(el) && el.bind?.[0] && el.bind?.[1] && el.bind[0].id !== el.bind[1].id &&
      nodes.has(el.bind[0].id) && nodes.has(el.bind[1].id)).map(el => ({ el, a: el.bind[0].id, b: el.bind[1].id }));
    if (!links.length) return null;
    // A shape with no arrows that sits wholly inside a shape that has arrows (a circle drawn in a square) is its
    // child: it is taken out of the layout and carried along with that shape.
    const tied = new Set(links.flatMap(l => [l.a, l.b])), kids = [];
    for (const n of [...nodes.values()]) {
      if (tied.has(n.id) || all.some(el => isLink(el) && el.bind?.some(b => b && b.id === n.id))) continue;
      const parent = [...nodes.values()].filter(q => tied.has(q.id) && within(n, q) && q.w * q.h > n.w * n.h).sort((u, v) => u.w * u.h - v.w * v.h)[0];
      if (parent) { kids.push({ n, parent }); nodes.delete(n.id); }
    }
    const crossSize = el => horizontal ? el.h : el.w, alongSize = el => horizontal ? el.w : el.h;
    const point = (o, c) => horizontal ? [o.along + c.along, o.cross + c.cross] : [o.cross + c.cross, o.along + c.along];

    // Group boxes: a shape with other shapes wholly inside it and no arrows of its own. Shapes that only
    // partly overlap its edge, such as a firewall, are gateways and sit on that edge.
    const linked = new Set(all.filter(isLink).flatMap(el => (el.bind || []).filter(Boolean).map(b => b.id)));
    const list = [...nodes.values()], size = el => el.w * el.h;
    const boxes = list.filter(c => !linked.has(c.id) && list.some(n => n !== c && within(n, c) && size(n) < .8 * size(c)))
      .sort((p, q) => size(q) - size(p)).reduce((out, c) => out.some(o => within(c, o)) ? out : [...out, c], []);
    const boxIds = new Set(boxes.map(c => c.id)), owner = new Map(), groups = [];
    for (const c of boxes) {
      const members = list.filter(n => n !== c && !boxIds.has(n.id) && within(n, c) && !owner.has(n.id));
      if (!members.length) continue;
      const inside = new Set(members.map(n => n.id));
      const gateways = list.filter(n => n !== c && !boxIds.has(n.id) && !inside.has(n.id) && !owner.has(n.id) && touches(n, c) && linked.has(n.id));
      const ids = [...members, ...gateways].map(n => n.id);
      for (const id of ids) owner.set(id, c.id);
      groups.push({ c, members, gateways, ids });
    }
    // Arrange the inside of each box on its own, with gateways first or last in the flow.
    for (const g of groups) {
      const inner = new Set(g.ids), pins = new Map();
      for (const n of g.gateways) {
        const out = links.filter(l => (l.a === n.id && !inner.has(l.b)) || (l.b === n.id && !inner.has(l.a)));
        pins.set(n.id, out.length && out.every(l => l.b === n.id) ? 'first' : 'last');
      }
      g.pins = pins;
      g.links = links.filter(l => inner.has(l.a) && inner.has(l.b));
      g.result = block(g.ids, nodes, g.links, horizontal, pins, 40);
      const extent = (list, f) => list.map(n => { const c = g.result.centres.get(n.id); return f(c, n); });
      const mem = g.members, all2 = [...g.members, ...g.gateways];
      const cross0 = Math.min(...extent(all2, (c, n) => c.cross - crossSize(n) / 2)) - PAD - (horizontal ? HEADER : 0);
      const cross1 = Math.max(...extent(all2, (c, n) => c.cross + crossSize(n) / 2)) + PAD;
      let along0 = Math.min(...extent(mem, (c, n) => c.along - alongSize(n) / 2)) - PAD - (horizontal ? 0 : HEADER);
      let along1 = Math.max(...extent(mem, (c, n) => c.along + alongSize(n) / 2)) + PAD;
      for (const n of g.gateways) { // a gateway's middle is on the edge of the box
        const at = g.result.centres.get(n.id).along;
        if (pins.get(n.id) === 'first') along0 = Math.min(along0, at); else along1 = Math.max(along1, at);
      }
      g.frame = { cross0, along0, w: horizontal ? along1 - along0 : cross1 - cross0, h: horizontal ? cross1 - cross0 : along1 - along0 };
    }
    // The outer layout sees each box as one shape. Arrows into it are lifted to the box, then drawn to the real shape.
    const top = new Map([...nodes].filter(([id]) => !owner.has(id)));
    for (const g of groups) top.set(g.c.id, { ...g.c, w: g.frame.w, h: g.frame.h });
    const rep = id => owner.get(id) ?? id;
    const outer = links.filter(l => rep(l.a) !== rep(l.b)).map(l => ({ ...l, ra: rep(l.a), rb: rep(l.b) }))
      .map(l => ({ ...l, a: l.ra, b: l.rb, from: l.a, to: l.b }));
    const outerIds = [...new Set(outer.flatMap(l => [l.a, l.b]))];
    const spot = new Map(), outerRoute = new Map(); // final top-left of every top-level shape
    let origin = null, laid = null;
    if (outerIds.length) {
      const shapes = outerIds.map(id => top.get(id));
      origin = { cross: Math.min(...shapes.map(n => horizontal ? n.y : n.x)), along: Math.min(...shapes.map(n => horizontal ? n.x : n.y)) };
      laid = block(outerIds, top, outer, horizontal, new Map(), COMPONENT_GAP);
      for (const id of outerIds) {
        const n = top.get(id), [cx, cy] = point(origin, laid.centres.get(id));
        spot.set(id, { x: cx - n.w / 2, y: cy - n.h / 2 });
      }
    }
    // Shapes outside any arrow stay put, unless the new layout would cover them; then they line up beside it.
    const placed = [...spot].map(([id, p]) => ({ ...p, w: top.get(id).w, h: top.get(id).h }));
    const area = placed.length ? { x: Math.min(...placed.map(b => b.x)) - 20, y: Math.min(...placed.map(b => b.y)) - 20,
      w: 0, h: 0, x2: Math.max(...placed.map(b => b.x + b.w)) + 20, y2: Math.max(...placed.map(b => b.y + b.h)) + 20 } : null;
    let row = area ? (horizontal ? area.y + 20 : area.x + 20) : 0;
    for (const n of top.values()) {
      if (spot.has(n.id)) continue;
      const covered = area && n.x + n.w >= area.x && n.x <= area.x2 && n.y + n.h >= area.y && n.y <= area.y2;
      if (!covered) { spot.set(n.id, { x: n.x, y: n.y }); continue; }
      spot.set(n.id, horizontal ? { x: area.x2 + LAYER_GAP, y: row } : { x: row, y: area.y2 + LAYER_GAP });
      row += (horizontal ? n.h : n.w) + NODE_GAP;
    }
    // Final places of every shape, the boxes' contents included.
    const moved = new Map(), shift = new Map();
    for (const [id, p] of spot) {
      const g = groups.find(q => q.c.id === id), n = top.get(id);
      if (!g) { moved.set(id, { ...n, x: p.x, y: p.y }); continue; }
      moved.set(id, { ...g.c, x: p.x, y: p.y, w: n.w, h: n.h });
      shift.set(id, [p.x - g.c.x, p.y - g.c.y]);
      for (const m of [...g.members, ...g.gateways]) {
        const c = g.result.centres.get(m.id);
        const [cx, cy] = horizontal ? [p.x + c.along - g.frame.along0, p.y + c.cross - g.frame.cross0] : [p.x + c.cross - g.frame.cross0, p.y + c.along - g.frame.along0];
        moved.set(m.id, { ...m, x: cx - m.w / 2, y: cy - m.h / 2 });
      }
    }
    for (const { n, parent } of kids) {
      const now = moved.get(parent.id), from = nodes.get(parent.id);
      moved.set(n.id, { ...n, x: n.x + now.x - from.x, y: n.y + now.y - from.y });
    }
    // Routes of every arrow, as points on the page.
    const centre = id => centreOf(moved.get(id));
    const routes = new Map(), pairs = new Map();
    const toPage = (g, c) => { const p = spot.get(g.c.id); return horizontal ? [p.x + c.along - g.frame.along0, p.y + c.cross - g.frame.cross0] : [p.x + c.cross - g.frame.cross0, p.y + c.along - g.frame.along0]; };
    for (const g of groups) for (const l of g.links) routes.set(l.el.id, g.result.routes.get(l).map(c => toPage(g, c)));
    for (const l of outer) {
      const mid = laid.routes.get(l).slice(1, -1).map(c => point(origin, c));
      routes.set(l.el.id, [centre(l.from), ...mid, centre(l.to)]);
    }
    for (const l of links) { const k = [l.a, l.b].sort().join('|'); (pairs.get(k) || pairs.set(k, []).get(k)).push(l); }
    const updated = new Map();
    for (const l of links) {
      const route = routes.get(l.el.id), same = pairs.get([l.a, l.b].sort().join('|'));
      let curve = false;
      if (same.length > 1 && route.length === 2) { // arrows between the same two shapes fan out
        const [p, q] = route, length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, side = (same.indexOf(l) - (same.length - 1) / 2) * 44;
        route.splice(1, 0, [(p[0] + q[0]) / 2 - (q[1] - p[1]) / length * side, (p[1] + q[1]) / 2 + (q[0] - p[0]) / length * side]);
        curve = true;
      }
      updated.set(l.el.id, { ...l.el, points: route, curve, bind: [{ id: l.a, u: .5, v: .5 }, { id: l.b, u: .5, v: .5 }] });
    }
    // Loose text and drawings inside a box travel with it, so a title stays at the box's corner.
    const carried = el => {
      if (moved.has(el.id) || updated.has(el.id) || (isLink(el) && el.bind?.some(Boolean))) return el;
      const b = bounds(el), [cx, cy] = centreOf(b);
      const g = groups.find(q => cx > q.c.x && cx < q.c.x + q.c.w && cy > q.c.y && cy < q.c.y + q.c.h);
      if (!g || !shift.has(g.c.id)) return el;
      const [dx, dy] = shift.get(g.c.id);
      return PATHS.includes(el.type) ? { ...el, points: el.points.map(([x, y]) => [x + dx, y + dy]) } : { ...el, x: el.x + dx, y: el.y + dy };
    };
    return all.map(el => moved.get(el.id) || updated.get(el.id) || carried(el));
  }
  return { run };
})();
