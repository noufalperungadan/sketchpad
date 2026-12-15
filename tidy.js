/* Tidy up: keeps the layout you drew, but lines things up. Shapes of about the same size become the
   same size, shapes that nearly line up in a row or a column line up exactly, uneven gaps in a row
   or column become even, and straight lines that are nearly level or upright become so. */
const Tidy = (() => {
  const ALIGN = 24;     // how close, in drawing units, counts as "meant to line up"
  const SIZE = .18;     // how close in size counts as "meant to be the same"
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

  /* Groups of item indexes whose key values lie within `tol` of the group's first. */
  function cluster(items, key, tol) {
    const order = items.map((_, i) => i).sort((a, b) => key(items[a]) - key(items[b])), groups = [];
    for (const i of order) {
      const g = groups[groups.length - 1];
      if (g && key(items[i]) - key(items[g[0]]) <= tol) g.push(i); else groups.push([i]);
    }
    return groups;
  }

  /* Same-type shapes of nearly the same size get the middle size, around the same centre. */
  function sizes(items) {
    for (const type of new Set(items.map(it => it.el.type))) {
      if (!BOXES.includes(type) || isDevice({ type })) continue;
      const same = items.filter(it => it.el.type === type);
      for (const byWidth of cluster(same, it => it.w, Math.max(8, SIZE * median(same.map(it => it.w)))))
        for (const group of cluster(byWidth.map(i => same[i]), it => it.h, Math.max(8, SIZE * median(byWidth.map(i => same[i].h))))) {
          const part = group.map(i => byWidth.map(j => same[j])[i]);
          if (part.length < 2) continue;
          const w = Math.round(median(part.map(it => it.w))), h = Math.round(median(part.map(it => it.h)));
          for (const it of part) { it.x += (it.w - w) / 2; it.y += (it.h - h) / 2; it.w = w; it.h = h; }
        }
    }
  }

  /* Lines items up along one axis, by their middles or by their start or end edges,
     whichever way brings the most of them into line. */
  function align(items, axis) {
    const [pos, size] = axis === 'x' ? ['x', 'w'] : ['y', 'h'];
    let best = null;
    for (const f of [.5, 0, 1]) {
      const key = it => it[pos] + f * it[size], groups = cluster(items, key, ALIGN).filter(g => g.length > 1);
      const count = groups.reduce((n, g) => n + g.length, 0);
      if (!best || count > best.count) best = { f, key, groups, count };
    }
    for (const g of best.groups) {
      const target = mean(g.map(i => best.key(items[i])));
      for (const i of g) items[i][pos] = target - best.f * items[i][size];
    }
    return best;
  }

  /* Makes the gaps along a row (or column) equal when they are nearly so, keeping its two ends. */
  function spread(items, group, pos, size, wanted) {
    if (group.length < 3) return;
    const sorted = group.map(i => items[i]).sort((a, b) => a[pos] - b[pos]);
    const gaps = sorted.slice(1).map((it, k) => it[pos] - (sorted[k][pos] + sorted[k][size]));
    const average = mean(gaps);
    if (gaps.some(g => g < 0) || Math.max(...gaps) - Math.min(...gaps) > .6 * average || Math.max(...gaps) - Math.min(...gaps) < .5) return;
    let at = sorted[0][pos] + sorted[0][size];
    for (let k = 1; k < sorted.length - 1; k++) { wanted.set(sorted[k], at + average); at += average + sorted[k][size]; }
  }

  function run(all, scope) {
    const inScope = el => !scope || scope.has(el.id);
    const items = all.filter(el => inScope(el) && !PATHS.includes(el.type) && !el.angle)
      .map(el => ({ el, ...localBounds(el) }));
    sizes(items);
    const cols = align(items, 'x'), rows = align(items, 'y');
    // Even out gaps; an item that sits in both a row and a column keeps its column or row in line.
    const wantX = new Map(), wantY = new Map();
    for (const g of rows.groups) spread(items, g, 'x', 'w', wantX);
    for (const g of cols.groups) spread(items, g, 'y', 'h', wantY);
    for (const [wanted, groups, pos, size, f] of [[wantX, cols.groups, 'x', 'w', cols.f], [wantY, rows.groups, 'y', 'h', rows.f]]) {
      const done = new Set();
      for (const g of groups) {
        const move = g.filter(i => wanted.has(items[i]));
        if (!move.length) continue;
        const target = mean(g.map(i => (wanted.get(items[i]) ?? items[i][pos]) + f * items[i][size]));
        for (const i of g) { items[i][pos] = target - f * items[i][size]; done.add(items[i]); }
      }
      for (const [it, value] of wanted) if (!done.has(it)) it[pos] = value;
    }
    const placed = new Map(items.map(it => [it.el.id, it]));
    const byId = new Map(all.map(el => [el.id, el]));
    return all.map(el => {
      const it = placed.get(el.id);
      if (it) return el.type === 'text' ? { ...el, x: it.x, y: it.y } : { ...el, x: it.x, y: it.y, w: it.w, h: it.h };
      if (!(el.type === 'line' || el.type === 'arrow') || !inScope(el) || el.points.length !== 2 || el.curve) return el;
      const [a, b] = el.points;
      if (el.bind?.[0] && el.bind?.[1] && byId.has(el.bind[0].id) && byId.has(el.bind[1].id)) // aim between the middles
        return { ...el, bind: el.bind.map(s => ({ ...s, u: .5, v: .5 })) };
      if (el.bind?.some(Boolean)) return el;
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      if (length < 20) return el;
      if (Math.abs(dy) < .07 * length) { const y = (a[1] + b[1]) / 2; return { ...el, points: [[a[0], y], [b[0], y]] }; }
      if (Math.abs(dx) < .07 * length) { const x = (a[0] + b[0]) / 2; return { ...el, points: [[x, a[1]], [x, b[1]]] }; }
      return el;
    });
  }
  return { run };
})();
