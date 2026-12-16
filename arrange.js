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
  function layout(ids, nodes, links, horizontal) {
    const cross = el => horizontal ? el.h : el.w, along = el => horizontal ? el.w : el.h;
    const key = el => horizontal ? el.y + el.h / 2 : el.x + el.w / 2, order = el => horizontal ? el.x : el.y;
    // 1. Make the arrows form a graph without loops by turning around as few as possible (Eades, Lin and Smyth):
    //    sources go first, sinks last, otherwise the shape with the most arrows out versus in.
    const turned = new Set(), remaining = new Set(ids), front = [], back = [];
    const degree = id => links.filter(l => l.a === id && remaining.has(l.b) && l.b !== id).length - links.filter(l => l.b === id && remaining.has(l.a) && l.a !== id).length;
    const outs = id => links.filter(l => l.a === id && remaining.has(l.b)).length, ins = id => links.filter(l => l.b === id && remaining.has(l.a)).length;
    const byPlace = [...ids].sort((p, q) => order(nodes.get(p)) - order(nodes.get(q)));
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
      width: Math.max(...layers.flat().map(it => pos.get(it) - left + it.c / 2)),
      centres: new Map(ids.map(id => [id, spot(item.get(id))])),
      routes: new Map(links.map(l => [l, chains.get(l).map(spot)])),
    };
  }

  function run(all, scope, direction) {
    const horizontal = direction === 'right', inScope = el => !scope || scope.has(el.id);
    const nodes = new Map(all.filter(el => BOXES.includes(el.type) && !el.angle && inScope(el)).map(el => [el.id, el]));
    const links = all.filter(el => (el.type === 'line' || el.type === 'arrow') && el.bind?.[0] && el.bind?.[1] &&
      el.bind[0].id !== el.bind[1].id && nodes.has(el.bind[0].id) && nodes.has(el.bind[1].id)).map(el => ({ el, a: el.bind[0].id, b: el.bind[1].id }));
    if (!links.length) return null;
    // Connected groups of shapes.
    const group = new Map();
    const find = id => group.get(id) === id ? id : (group.set(id, find(group.get(id))), group.get(id));
    for (const l of links) { for (const id of [l.a, l.b]) if (!group.has(id)) group.set(id, id); group.set(find(l.a), find(l.b)); }
    const parts = new Map();
    for (const id of group.keys()) (parts.get(find(id)) || parts.set(find(id), []).get(find(id))).push(id);
    const crossOf = ids => Math.min(...ids.map(id => horizontal ? nodes.get(id).y : nodes.get(id).x));
    const groups = [...parts.values()].sort((p, q) => crossOf(p) - crossOf(q));
    const arranged = groups.flat().map(id => nodes.get(id));
    const originAlong = Math.min(...arranged.map(el => horizontal ? el.x : el.y));
    let nextCross = crossOf(groups[0]);
    const moved = new Map(), routes = new Map();
    for (const ids of groups) {
      const mine = links.filter(l => ids.includes(l.a)), result = layout(ids, nodes, mine, horizontal);
      const start = nextCross;
      const point = s => horizontal ? [originAlong + s.along, start + s.cross] : [start + s.cross, originAlong + s.along];
      for (const id of ids) {
        const el = nodes.get(id), [cx, cy] = point(result.centres.get(id));
        moved.set(id, { ...el, x: cx - el.w / 2, y: cy - el.h / 2 });
      }
      // Arrows between the same two shapes fan out so that they do not lie on top of each other.
      const pairs = new Map();
      for (const l of mine) { const k = [l.a, l.b].sort().join('|'); (pairs.get(k) || pairs.set(k, []).get(k)).push(l); }
      for (const l of mine) {
        const route = result.routes.get(l).map(point), same = pairs.get([l.a, l.b].sort().join('|'));
        let curve = false;
        if (same.length > 1 && route.length === 2) {
          const [p, q] = route, length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, shift = (same.indexOf(l) - (same.length - 1) / 2) * 44;
          route.splice(1, 0, [(p[0] + q[0]) / 2 - (q[1] - p[1]) / length * shift, (p[1] + q[1]) / 2 + (q[0] - p[0]) / length * shift]);
          curve = true;
        }
        routes.set(l.el.id, { ...l.el, points: route, curve, bind: [{ id: l.a, u: .5, v: .5 }, { id: l.b, u: .5, v: .5 }] });
      }
      nextCross = start + result.width + COMPONENT_GAP;
    }
    // Shapes with no arrows stay put, unless the new layout would cover them; then they line up beside it.
    const box = [...moved.values()];
    const area = { x1: Math.min(...box.map(b => b.x)) - 20, y1: Math.min(...box.map(b => b.y)) - 20, x2: Math.max(...box.map(b => b.x + b.w)) + 20, y2: Math.max(...box.map(b => b.y + b.h)) + 20 };
    let row = horizontal ? area.y1 + 20 : area.x1 + 20;
    for (const el of nodes.values()) {
      if (moved.has(el.id) || el.x + el.w < area.x1 || el.x > area.x2 || el.y + el.h < area.y1 || el.y > area.y2) continue;
      moved.set(el.id, horizontal ? { ...el, x: area.x2 + LAYER_GAP, y: row } : { ...el, x: row, y: area.y2 + LAYER_GAP });
      row += (horizontal ? el.h : el.w) + NODE_GAP;
    }
    return all.map(el => moved.get(el.id) || routes.get(el.id) || el);
  }
  return { run };
})();
