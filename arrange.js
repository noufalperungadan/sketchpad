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
    const seqOf = list => new Map(list.map((id, i) => [id, i])), turns = q => links.filter(l => q.get(l.a) > q.get(l.b)).length;
    const centre = id => order(nodes.get(id)) + along(nodes.get(id)) / 2;
    const drawn = seqOf([...front.filter(id => pins.has(id)), ...ids.filter(id => !pins.has(id)).sort((p, q) => centre(p) - centre(q) || key(nodes.get(p)) - key(nodes.get(q))), ...back.filter(id => pins.has(id))]);
    const method = seqOf([...front, ...back]), sequence = turns(drawn) <= turns(method) + (turns(method) ? 1 : 0) ? drawn : method;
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
    // A shape that only starts arrows moves up next to the shapes it feeds, ignoring dead ends such as a PC,
    // which then follow it. That keeps a controller and its devices beside the rest of the flow.
    const dead = id => !succs.get(id).length;
    for (const id of ids) if (!preds.get(id).length && succs.get(id).length) {
      const feeds = succs.get(id).filter(s => !dead(s));
      layerOf.set(id, Math.min(...(feeds.length ? feeds : succs.get(id)).map(s => layerOf.get(s))) - 1);
    }
    for (const id of ids) if (dead(id) && preds.get(id).length) layerOf.set(id, Math.max(...preds.get(id).map(q => layerOf.get(q))) + 1);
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
      // An arrow that passes a layer goes in at one side of it and out at the other, so it runs beside whatever is tall in that layer.
      routes: new Map(links.map(l => {
        const chain = chains.get(l), spots = chain.map(spot), way = [];
        chain.forEach((it, i) => {
          if (!it.dummy) return way.push(spots[i]);
          const sign = spots[i].along >= spots[i - 1].along ? 1 : -1, half = size[it.layer] / 2;
          way.push({ cross: spots[i].cross, along: spots[i].along - sign * half }, { cross: spots[i].cross, along: spots[i].along + sign * half });
        });
        return [l, way];
      })),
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
    const centres = new Map(), routes = new Map(), part = new Map();
    let next = 0, length = 0;
    for (const g of groups) {
      const r = layout(g, nodes, links.filter(l => find(l.a) === find(g[0])), horizontal, pins);
      for (const [id, c] of r.centres) { centres.set(id, { cross: c.cross + next, along: c.along }); part.set(id, g[0]); }
      for (const [l, route] of r.routes) routes.set(l, route.map(c => ({ cross: c.cross + next, along: c.along })));
      next += r.width + gap; length = Math.max(length, r.length);
    }
    return { centres, routes, part, width: Math.max(0, next - gap), length };
  }

  /* How much of segment p-q lies along segment r-s (both straight, within a few pixels of each other)? */
  function along(p, q, r, s) {
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    if (L < 30) return 0;
    const u = [dx / L, dy / L], dist = c => Math.abs((c[0] - p[0]) * -u[1] + (c[1] - p[1]) * u[0]), t = c => (c[0] - p[0]) * u[0] + (c[1] - p[1]) * u[1];
    if (dist(r) > 5 || dist(s) > 5) return 0;
    return Math.max(0, Math.min(L, Math.max(t(r), t(s))) - Math.max(0, Math.min(t(r), t(s))));
  }
  const shared = (A, B) => { let n = 0; for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j + 1 < B.length; j++) n += along(A[i], A[i + 1], B[j], B[j + 1]); return n; };
  /* Where along p-q (0 to 1) does the segment first enter the inside of rectangle r? -1 if it does not. */
  function crosses(p, q, r) {
    let t0 = 0, t1 = 1;
    for (const [from, to, lo, hi] of [[p[0], q[0], r.x, r.x + r.w], [p[1], q[1], r.y, r.y + r.h]]) {
      const d = to - from;
      if (Math.abs(d) < 1e-9) { if (from <= lo || from >= hi) return -1; continue; }
      let a = (lo - from) / d, b = (hi - from) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 >= t1 - 1e-9) return -1;
    }
    return t0;
  }
  /* Bends a route around the given rectangles: the shortest way past them by their corners, with a little room. */
  function detour(route, walls, room = 28, depth = 0) {
    const free = (p, q, ws) => !ws.some(r => crosses(p, q, r) >= 0);
    // a bend that landed inside a shape is only a hint: drop it and find the way round
    route = route.filter((c, k) => k === 0 || k === route.length - 1 || !walls.some(r => c[0] > r.x && c[0] < r.x + r.w && c[1] > r.y && c[1] < r.y + r.h));
    const out = [route[0]];
    for (let s = 1; s < route.length; s++) {
      const p = out[out.length - 1], q = route[s];
      const first = walls.filter(r => crosses(p, q, r) >= 0);
      if (first.length) {
        // the group of walls in the way, plus any that touch them, since the way round one may run into the next
        const cluster = new Set(first), pad = room * 2;
        for (let grew = true; grew;) {
          grew = false;
          for (const r of walls) if (!cluster.has(r) && [...cluster].some(c => r.x < c.x + c.w + pad && c.x < r.x + r.w + pad && r.y < c.y + c.h + pad && c.y < r.y + r.h + pad)) { cluster.add(r); grew = true; }
        }
        const ws = [...cluster], pts = [p, q];
        for (const r of ws) pts.push([r.x - room, r.y - room], [r.x + r.w + room, r.y - room], [r.x + r.w + room, r.y + r.h + room], [r.x - room, r.y + r.h + room]);
        const dist = pts.map(() => Infinity), from = pts.map(() => -1), done = pts.map(() => false);
        dist[0] = 0;
        for (;;) {
          let a = -1;
          for (let k = 0; k < pts.length; k++) if (!done[k] && dist[k] < Infinity && (a < 0 || dist[k] < dist[a])) a = k;
          if (a < 0 || a === 1) break;
          done[a] = true;
          for (let b = 0; b < pts.length; b++) {
            if (done[b]) continue;
            const d = dist[a] + Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
            if (d < dist[b] && free(pts[a], pts[b], ws)) { dist[b] = d; from[b] = a; }
          }
        }
        if (dist[1] < Infinity) {
          const way = []; for (let k = from[1]; k > 0; k = from[k]) way.unshift(pts[k]);
          out.push(...(depth < 2 && way.length ? detour([p, ...way, q], walls, room, depth + 1).slice(1, -1) : way));
        }
      }
      out.push(q);
    }
    return out;
  }

  const PAD = 36, HEADER = 34; // room around the shapes in a group box, and for its title at the top
  const centreOf = b => [b.x + b.w / 2, b.y + b.h / 2];
  const within = (b, c, slack = 2) => b.x >= c.x - slack && b.y >= c.y - slack && b.x + b.w <= c.x + c.w + slack && b.y + b.h <= c.y + c.h + slack;
  const touches = (b, c) => b.x < c.x + c.w && c.x < b.x + b.w && b.y < c.y + c.h && c.y < b.y + b.h;

  function run(all, scope, direction) {
    const horizontal = direction === 'right';
    // Selected shapes that sit inside a box that is not selected stay where they are: the box is not being arranged.
    const solids = all.filter(el => BOXES.includes(el.type) && !el.angle);
    if (scope) { // selecting a box takes what is inside it along
      scope = new Set(scope);
      for (let grew = true; grew;) {
        grew = false;
        for (const c of solids) if (scope.has(c.id)) for (const n of solids) if (n !== c && !scope.has(n.id) && within(n, c) && c.w * c.h > n.w * n.h) { scope.add(n.id); grew = true; }
      }
    }
    const trapped = new Set();
    for (let grew = !!scope; grew;) { // boxes that are trapped hold their shapes in place too
      grew = false;
      for (const n of solids) if (scope.has(n.id) && !trapped.has(n.id) && solids.some(c => c !== n && (!scope.has(c.id) || trapped.has(c.id)) && within(n, c) && c.w * c.h > n.w * n.h)) { trapped.add(n.id); grew = true; }
    }
    const inScope = el => (!scope || scope.has(el.id)) && !trapped.has(el.id);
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
      const parent = [...nodes.values()].filter(q => tied.has(q.id) && within(n, q) && q.w * q.h > n.w * n.h && ![...nodes.values()].some(m => m !== q && m !== n && tied.has(m.id) && within(m, q))).sort((u, v) => u.w * u.h - v.w * v.h)[0];
      if (parent) { kids.push({ n, parent }); nodes.delete(n.id); }
    }
    const crossSize = el => horizontal ? el.h : el.w, alongSize = el => horizontal ? el.w : el.h;
    const point = (o, c) => horizontal ? [o.along + c.along, o.cross + c.cross] : [o.cross + c.cross, o.along + c.along];

    // Group boxes: a shape with other shapes wholly inside it (it may have arrows of its own). Boxes may nest. Shapes that
    // only partly overlap a box edge, such as a firewall, are gateways and sit on that edge.
    const linked = new Set(all.filter(isLink).flatMap(el => (el.bind || []).filter(Boolean).map(b => b.id)));
    const list = [...nodes.values()], size = el => el.w * el.h;
    const boxes = list.filter(c => list.some(n => n !== c && within(n, c) && size(n) < .8 * size(c)));
    const boxIds = new Set(boxes.map(c => c.id)), owner = new Map(), groups = new Map();
    for (const c of boxes) groups.set(c.id, { c, members: [], gateways: [], children: [] });
    const holder = n => boxes.filter(c => c !== n && within(n, c) && size(c) > size(n)).sort((u, v) => size(u) - size(v))[0];
    for (const n of list) { const h = holder(n); if (h) { owner.set(n.id, h.id); boxIds.has(n.id) ? groups.get(h.id).children.push(n.id) : groups.get(h.id).members.push(n); } }
    for (const c of [...boxes].sort((u, v) => size(u) - size(v)))
      for (const n of list) if (!boxIds.has(n.id) && !owner.has(n.id) && touches(n, c) && linked.has(n.id)) { owner.set(n.id, c.id); groups.get(c.id).gateways.push(n); }
    for (const c of [...boxes].sort((u, v) => size(u) - size(v))) { // a box with nothing in it is just a shape
      const g = groups.get(c.id);
      if (g.members.length || g.gateways.length || g.children.length) continue;
      groups.delete(c.id); boxIds.delete(c.id);
      const up = owner.get(c.id);
      if (up) { const h = groups.get(up); h.children = h.children.filter(k => k !== c.id); h.members.push(c); }
    }
    const ordered = [...groups.values()].sort((u, v) => size(u.c) - size(v.c)); // inner boxes first
    const topOf = id => { while (owner.has(id)) id = owner.get(id); return id; };
    // Loose text and drawings inside a box keep their place relative to its corner, so the box has to be big enough for them.
    const looseIn = new Map();
    for (const el of all) {
      if (BOXES.includes(el.type) || (isLink(el) && el.bind?.some(Boolean))) continue;
      const b = bounds(el), [cx, cy] = centreOf(b);
      const h = [...groups.values()].filter(q => cx > q.c.x && cx < q.c.x + q.c.w && cy > q.c.y && cy < q.c.y + q.c.h).sort((u, v) => size(u.c) - size(v.c))[0];
      if (h) (looseIn.get(h.c.id) || looseIn.set(h.c.id, []).get(h.c.id)).push(b);
    }
    // Arrange the inside of each box on its own, with gateways first or last in the flow.
    for (const g of ordered) {
      g.direct = new Set([...g.members, ...g.gateways].map(n => n.id));
      g.deep = new Set([...g.direct, ...g.children]);
      for (const k of g.children) for (const id of groups.get(k).deep) g.deep.add(id);
      const lift = id => g.direct.has(id) ? id : g.children.find(k => groups.get(k).deep.has(id));
      const local = new Map([...g.members, ...g.gateways].map(n => [n.id, n]));
      for (const k of g.children) { const h = groups.get(k); local.set(k, { ...h.c, w: h.frame.w, h: h.frame.h }); }
      const pins = new Map();
      for (const n of g.gateways) {
        const out = links.filter(l => (l.a === n.id && !g.deep.has(l.b)) || (l.b === n.id && !g.deep.has(l.a)));
        pins.set(n.id, out.length && out.every(l => l.b === n.id) ? 'first' : 'last');
      }
      g.pins = pins;
      g.lk = links.filter(l => g.deep.has(l.a) && g.deep.has(l.b) && lift(l.a) !== lift(l.b)).map(l => ({ ...l, from: l.a, to: l.b, a: lift(l.a), b: lift(l.b) }));
      g.result = block([...local.keys()], local, g.lk, horizontal, pins, 40);
      const spans = (ids, f) => ids.map(id => f(g.result.centres.get(id), local.get(id)));
      const inner = [...g.members.map(n => n.id), ...g.children], every = [...inner, ...g.gateways.map(n => n.id)];
      const cross0 = Math.min(...spans(every, (c, n) => c.cross - crossSize(n) / 2)) - PAD - (horizontal ? HEADER : 0);
      let cross1 = Math.max(...spans(every, (c, n) => c.cross + crossSize(n) / 2)) + PAD;
      let along0 = inner.length ? Math.min(...spans(inner, (c, n) => c.along - alongSize(n) / 2)) - PAD - (horizontal ? 0 : HEADER) : Infinity;
      let along1 = inner.length ? Math.max(...spans(inner, (c, n) => c.along + alongSize(n) / 2)) + PAD : -Infinity;
      for (const b of looseIn.get(g.c.id) || []) {
        const w = b.x + b.w - g.c.x + PAD / 2, h = b.y + b.h - g.c.y + PAD / 2;
        if (horizontal) { along1 = Math.max(along1, along0 + w); cross1 = Math.max(cross1, cross0 + h); }
        else { cross1 = Math.max(cross1, cross0 + w); along1 = Math.max(along1, along0 + h); }
      }
      for (const n of g.gateways) { // a gateway's middle is on the edge of the box
        const at = g.result.centres.get(n.id).along;
        if (pins.get(n.id) === 'first') along0 = Math.min(along0, at); else along1 = Math.max(along1, at);
      }
      for (const n of g.gateways) g.result.centres.get(n.id).along = pins.get(n.id) === 'first' ? along0 : along1;
      g.frame = { cross0, along0, w: horizontal ? along1 - along0 : cross1 - cross0, h: horizontal ? cross1 - cross0 : along1 - along0 };
    }
    // The outer layout sees each top box as one shape. Arrows into it are lifted to the box, then drawn to the real shape.
    const top = new Map([...nodes].filter(([id]) => !owner.has(id)));
    for (const g of ordered) if (!owner.has(g.c.id)) top.set(g.c.id, { ...g.c, w: g.frame.w, h: g.frame.h });
    // A gateway sits on one edge of its box. An arrow that has to reach it from the other side is laid out the other way
    // round (its shape goes after the box instead of before), so it does not have to cross the box. It is still drawn the right way.
    const pinOf = id => { const g = groups.get(owner.get(id)); return g && g.pins.get(id); };
    const outer = links.filter(l => topOf(l.a) !== topOf(l.b)).map(l => {
      const flip = (pinOf(l.b) === 'last' && !groups.get(owner.get(l.b)).deep.has(l.a)) || (pinOf(l.a) === 'first' && !groups.get(owner.get(l.a)).deep.has(l.b));
      return { ...l, from: l.a, to: l.b, flip, a: topOf(flip ? l.b : l.a), b: topOf(flip ? l.a : l.b) };
    });
    const outerIds = [...new Set(outer.flatMap(l => [l.a, l.b]))];
    const spot = new Map(); // final top-left of every top-level shape
    let origin = null, laid = null, bump = [0, 0];
    if (outerIds.length) {
      const shapes = outerIds.map(id => top.get(id));
      origin = { cross: Math.min(...shapes.map(n => horizontal ? n.y : n.x)), along: Math.min(...shapes.map(n => horizontal ? n.x : n.y)) };
      laid = block(outerIds, top, outer, horizontal, new Map(), COMPONENT_GAP);
      // Shapes that only start arrows sit at the end of their layer nearest what they feed, and shapes that only
      // receive arrows at the start nearest what feeds them, so a wide neighbour does not leave them stranded.
      const span = id => alongSize(top.get(id)) / 2, here = id => laid.centres.get(id).along;
      const far = new Map(), near = new Map();
      for (const id of outerIds) {
        const mates = outerIds.filter(m => laid.part.get(m) === laid.part.get(id) && Math.abs(here(m) - here(id)) < 1);
        far.set(id, Math.max(...mates.map(m => here(m) + span(m)))); near.set(id, Math.min(...mates.map(m => here(m) - span(m))));
      }
      for (const id of outerIds) {
        if (groups.has(id)) continue;
        const mine = outer.filter(l => l.a === id || l.b === id);
        if (mine.every(l => l.a === id)) laid.centres.get(id).along = far.get(id) - span(id);
        else if (mine.every(l => l.b === id)) laid.centres.get(id).along = near.get(id) + span(id);
      }
      for (const id of outerIds) {
        const n = top.get(id), [cx, cy] = point(origin, laid.centres.get(id));
        spot.set(id, { x: cx - n.w / 2, y: cy - n.h / 2 });
      }
      // Arranging a selection: if the result would land on shapes that are not selected, slide it to the nearest free place.
      const fixed = scope ? all.filter(el => BOXES.includes(el.type) && !inScope(el)) : [];
      if (fixed.length) {
        const rects = outerIds.map(id => ({ ...spot.get(id), w: top.get(id).w, h: top.get(id).h })), M = 16, STEP = 40;
        const clear = (dx, dy) => rects.every(r => fixed.every(b => !(r.x + dx < b.x + b.w + M && b.x < r.x + dx + r.w + M && r.y + dy < b.y + b.h + M && b.y < r.y + dy + r.h + M)));
        for (let ring = 0; ring <= 80 && !clear(...bump); ring++) {
          let best = null;
          for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
            if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
            const d = Math.hypot(i, j);
            if ((!best || d < best.d) && clear(i * STEP, j * STEP)) best = { d, at: [i * STEP, j * STEP] };
          }
          if (best) bump = best.at;
        }
        for (const p of spot.values()) { p.x += bump[0]; p.y += bump[1]; }
      }
    }
    // Everything else (shapes and boxes with no arrows between them and the rest) stays put, unless it would now touch
    // something; then it lines up beside the arranged part.
    const gapOf = 12, rectOf = (n, p) => { // a box counts with its gateways, which stick out of its edge
      const g = groups.get(n.id), out = g ? Math.max(0, ...g.gateways.map(q => Math.max(q.w, q.h) / 2)) : 0;
      return { x: p.x - out, y: p.y - out, w: n.w + 2 * out, h: n.h + 2 * out };
    };
    const taken = [...spot].map(([id, p]) => rectOf(top.get(id), p));
    const hits = r => taken.some(q => r.x < q.x + q.w + gapOf && q.x < r.x + r.w + gapOf && r.y < q.y + q.h + gapOf && q.y < r.y + r.h + gapOf);
    const rest = [...top.values()].filter(n => !spot.has(n.id)).sort((u, v) => v.w * v.h - u.w * u.h);
    const edges = () => ({ x1: Math.max(...taken.map(q => q.x + q.w)), y1: Math.max(...taken.map(q => q.y + q.h)), x0: Math.min(...taken.map(q => q.x)), y0: Math.min(...taken.map(q => q.y)) });
    let row = null;
    for (const n of rest) {
      const own = { x: n.x, y: n.y };
      if (!taken.length || !hits(rectOf(n, own))) { spot.set(n.id, own); taken.push(rectOf(n, own)); continue; }
      const b = edges();
      if (row === null) row = horizontal ? b.y0 : b.x0;
      const at = horizontal ? { x: b.x1 + LAYER_GAP, y: row } : { x: row, y: b.y1 + LAYER_GAP };
      spot.set(n.id, at); taken.push(rectOf(n, at));
      row += (horizontal ? n.h : n.w) + NODE_GAP;
      // later ones in the row must line up beside this one, so keep the layer position fixed
      if (horizontal) taken.push({ x: at.x, y: b.y0, w: 0, h: 0 });
    }
    // Final places of every shape, the boxes' contents included, down through nested boxes.
    const moved = new Map(), shift = new Map();
    const pageOf = (g, x, y, c) => horizontal ? [x + c.along - g.frame.along0, y + c.cross - g.frame.cross0] : [x + c.cross - g.frame.cross0, y + c.along - g.frame.along0];
    const put = (g, x, y) => {
      moved.set(g.c.id, { ...g.c, x, y, w: g.frame.w, h: g.frame.h }); shift.set(g.c.id, [x - g.c.x, y - g.c.y]);
      for (const m of [...g.members, ...g.gateways]) {
        const [cx, cy] = pageOf(g, x, y, g.result.centres.get(m.id));
        moved.set(m.id, { ...m, x: cx - m.w / 2, y: cy - m.h / 2 });
      }
      for (const k of g.children) {
        const h = groups.get(k), [cx, cy] = pageOf(g, x, y, g.result.centres.get(k));
        put(h, cx - h.frame.w / 2, cy - h.frame.h / 2);
      }
    };
    for (const [id, p] of spot) groups.has(id) ? put(groups.get(id), p.x, p.y) : moved.set(id, { ...top.get(id), x: p.x, y: p.y });
    for (const { n, parent } of kids) {
      const now = moved.get(parent.id), from = nodes.get(parent.id);
      moved.set(n.id, { ...n, x: n.x + now.x - from.x, y: n.y + now.y - from.y });
    }
    // Routes of every arrow, as points on the page: the real centres at the ends, the layout's bends between.
    const centre = id => centreOf(moved.get(id));
    const routes = new Map(), pairs = new Map(), lane = new Map(); // lane: arrows that run between the same two (lifted) shapes
    const bends = (l, laidOut, toPage) => { const mid = laidOut.routes.get(l).slice(1, -1).map(toPage); return l.flip ? mid.reverse() : mid; };
    for (const g of ordered) for (const l of g.lk) {
      const at = moved.get(g.c.id);
      lane.set(l.el.id, g.c.id + ':' + [l.a, l.b].sort().join('|'));
      routes.set(l.el.id, [centre(l.from), ...bends(l, g.result, c => pageOf(g, at.x, at.y, c)), centre(l.to)]);
    }
    for (const l of outer) lane.set(l.el.id, 'top:' + [l.a, l.b].sort().join('|'));
    for (const l of outer) routes.set(l.el.id, [centre(l.from), ...bends(l, laid, c => { const q = point(origin, c); return [q[0] + bump[0], q[1] + bump[1]]; }), centre(l.to)]);
    for (const l of links) if (!routes.has(l.el.id)) routes.set(l.el.id, [centre(l.a), centre(l.b)]); // a box to a shape inside it
    for (const l of links) { const k = [l.a, l.b].sort().join('|'); (pairs.get(k) || pairs.set(k, []).get(k)).push(l); }
    const curvy = new Set();
    const fan = (l, route) => { // arrows between the same two shapes fan out, to the same sides whichever way they point
      const same = pairs.get([l.a, l.b].sort().join('|'));
      if (same.length < 2) return route;
      const first = [l.a, l.b].sort()[0], other = first === l.a ? l.b : l.a;
      const [x0, y0] = centre(first), [x1, y1] = centre(other), length = Math.hypot(x1 - x0, y1 - y0) || 1;
      const side = (same.indexOf(l) - (same.length - 1) / 2) * 44, dx = -(y1 - y0) / length * side, dy = (x1 - x0) / length * side;
      if (route.length === 2) { curvy.add(l.el.id); return [route[0], [(route[0][0] + route[1][0]) / 2 + dx, (route[0][1] + route[1][1]) / 2 + dy], route[1]]; }
      return route; // longer routes already have a lane of their own in every layer they pass
    };
    // No arrow may run through a shape it does not belong to: bend it around instead.
    const wallsOf = new Map(), seen = new Map(), rank = l => { const k = lane.get(l.el.id); if (!k) return 0; const n = seen.get(k) || 0; seen.set(k, n + 1); return n; };
    const solid = [...moved.values(), ...all.filter(el => BOXES.includes(el.type) && !moved.has(el.id) && !kids.some(k => k.n.id === el.id))].filter(n => n.w && n.h && n.type !== 'text');
    for (const l of links) {
      const mine = new Set([l.a, l.b]);
      for (const k of kids) if (mine.has(k.parent.id)) mine.add(k.n.id);
      const ends = [moved.get(l.a), moved.get(l.b)];
      const walls = solid.filter(o => !mine.has(o.id) && !(boxIds.has(o.id) && ends.some(e => within(e, o))) && !ends.some(e => within(o, e))); // shapes inside an end shape are not in the way
      wallsOf.set(l.el.id, walls);
      routes.set(l.el.id, detour(fan(l, routes.get(l.el.id)), walls, 28 + 26 * rank(l)));
    }
    // Two arrows must not lie along each other: bump one of them sideways over the stretch they share.
    const ids = links.map(l => l.el.id);
    const bump1 = (mine, other) => {
      const A = routes.get(other), B = routes.get(mine);
      let seg = 0, most = -1;
      for (let k = 0; k + 1 < B.length; k++) { const n = shared([B[k], B[k + 1]], A); if (n > most) { most = n; seg = k; } }
      const [p, q] = [B[seg], B[seg + 1]], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / L, ny = (q[0] - p[0]) / L;
      const ws = wallsOf.get(mine) || [], lie = r => ids.reduce((n, id) => n + (id === mine ? 0 : shared(r, routes.get(id))), 0), now = lie(B);
      for (const off of [24, -24, 48, -48, 72, -72, 110, -110]) for (const [f0, f1] of [[.3, .7], [.15, .85]]) {
        const m1 = [p[0] + (q[0] - p[0]) * f0 + nx * off, p[1] + (q[1] - p[1]) * f0 + ny * off], m2 = [p[0] + (q[0] - p[0]) * f1 + nx * off, p[1] + (q[1] - p[1]) * f1 + ny * off];
        const trial = [...B.slice(0, seg + 1), m1, m2, ...B.slice(seg + 1)];
        if (trial.slice(1).every((c, k) => !ws.some(r => crosses(trial[k], c, r) >= 0)) && lie(trial) < now - 20) { routes.set(mine, trial); curvy.delete(mine); return true; }
      }
      return false;
    };
    for (let pass = 0; pass < 3; pass++) for (let j = 1; j < ids.length; j++) for (let i = 0; i < j; i++)
      for (let tries = 0; tries < 4 && shared(routes.get(ids[i]), routes.get(ids[j])) > 30; tries++) if (!bump1(ids[j], ids[i]) && !bump1(ids[i], ids[j])) break;
    const updated = new Map();
    for (const l of links) {
      const route = routes.get(l.el.id), same = pairs.get([l.a, l.b].sort().join('|'));
      const curve = curvy.has(l.el.id);
      updated.set(l.el.id, { ...l.el, points: route, curve, bind: [{ id: l.a, u: .5, v: .5 }, { id: l.b, u: .5, v: .5 }] });
    }
    // Loose text and drawings inside a box travel with it, so a title stays at the box's corner.
    const carried = el => {
      if (moved.has(el.id) || updated.has(el.id) || (isLink(el) && el.bind?.some(Boolean))) return el;
      const b = bounds(el), [cx, cy] = centreOf(b);
      const holder = [...nodes.values()].filter(q => moved.has(q.id) && q.w * q.h > 4000 && cx > q.x && cx < q.x + q.w && cy > q.y && cy < q.y + q.h).sort((u, v) => size(u) - size(v))[0];
      if (!holder) return el;
      const now = moved.get(holder.id), dx = now.x - holder.x, dy = now.y - holder.y;
      if (!dx && !dy) return el;
      return PATHS.includes(el.type) ? { ...el, points: el.points.map(([x, y]) => [x + dx, y + dy]) } : { ...el, x: el.x + dx, y: el.y + dy };
    };
    return all.map(el => moved.get(el.id) || updated.get(el.id) || carried(el));
  }
  return { run };
})();
