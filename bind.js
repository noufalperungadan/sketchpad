/* Arrows that stick to shapes. A line may carry `bind: [start, end]`, each null or { id, u, v }:
   the shape it holds on to, and the spot inside that shape (as fractions of its box) it aims at. */
const GAP = 4, SNAP = 16;
const isLink = el => el.type === 'line' || el.type === 'arrow';
const isTarget = el => BOXES.includes(el.type) || el.type === 'text';

/* A shape's outline on the canvas, turned if the shape is. */
function rim(el) {
  const b = localBounds(el);
  const points = el.type === 'text' ? outline({ ...b, type: 'rectangle' }) : outline(el);
  return el.angle ? points.map(p => rotatePoint(p, centerOf(b), el.angle)) : points;
}
const rimDistance = (p, edge) => Math.min(...edge.slice(1).map((q, i) => segmentDistance(p[0], p[1], edge[i], q)));

function anchorOf(target, { u, v }) {
  const b = localBounds(target);
  return rotatePoint([b.x + u * b.w, b.y + v * b.h], centerOf(b), target.angle || 0);
}

/* Where the way from `from` to `to` first meets the outline, stopping just short. */
function clipToRim(from, to, edge) {
  if (inside(from[0], from[1], edge)) return null;
  const dx = to[0] - from[0], dy = to[1] - from[1];
  let first = Infinity;
  for (let i = 1; i < edge.length; i++) {
    const [ax, ay] = edge[i - 1], ex = edge[i][0] - ax, ey = edge[i][1] - ay, cross = dx * ey - dy * ex;
    if (!cross) continue;
    const t = ((ax - from[0]) * ey - (ay - from[1]) * ex) / cross, s = ((ax - from[0]) * dy - (ay - from[1]) * dx) / cross;
    if (t >= 0 && t <= 1 && s >= 0 && s <= 1) first = Math.min(first, t);
  }
  if (first === Infinity) return null;
  const t = Math.max(0, first - GAP / (Math.hypot(dx, dy) || 1));
  return [from[0] + dx * t, from[1] + dy * t];
}

/* The shape an end of a line should hold, if any: one whose outline is close, else the smallest around it. */
function targetAt(p, other, elements, zoom) {
  const found = elements.filter(isTarget).map(el => ({ el, edge: rim(el) }));
  const near = found.map(f => ({ ...f, d: rimDistance(p, f.edge) })).filter(f => f.d <= SNAP / zoom).sort((a, b) => a.d - b.d)[0];
  if (near) return near.el;
  const area = f => { const b = localBounds(f.el); return b.w * b.h; };
  return found.filter(f => inside(p[0], p[1], f.edge) && !inside(other[0], other[1], f.edge)).sort((a, b) => area(a) - area(b))[0]?.el;
}

/* Binds the given ends of a line to whatever they touch. */
function attach(line, elements, zoom = 1, ends = [0, 1]) {
  const bind = [...(line.bind || [null, null])], points = line.points, n = points.length;
  for (const end of ends) {
    const p = points[end ? n - 1 : 0], other = points[end ? 0 : n - 1];
    const target = targetAt(p, other, elements, zoom);
    bind[end] = null;
    if (!target) continue;
    // Aim at the point nearest the shape's middle on the line as drawn, so its direction is kept.
    const { x, y, dx, dy } = tipOf(line, end), b = localBounds(target), [cx, cy] = centerOf(b);
    const along = (cx - x) * dx + (cy - y) * dy;
    let spot = rotatePoint([x + dx * along, y + dy * along], [cx, cy], -(target.angle || 0));
    let u = (spot[0] - b.x) / (b.w || 1), v = (spot[1] - b.y) / (b.h || 1);
    if (u < .1 || u > .9 || v < .1 || v > .9) {
      if (n > 2 && !line.curve) { u = Math.max(.15, Math.min(.85, u)); v = Math.max(.15, Math.min(.85, v)); }
      else u = v = .5;
    }
    bind[end] = { id: target.id, u, v };
  }
  if (bind[0] && bind[1] && bind[0].id === bind[1].id) return { ...line, bind: null };
  return { ...line, bind: bind[0] || bind[1] ? bind : null };
}

/* Moves bound ends to follow their shapes. Lines that need no change are returned untouched. */
function reflow(elements) {
  const byId = new Map(elements.map(el => [el.id, el]));
  return elements.map(line => {
    if (!isLink(line) || !line.bind) return line;
    const bind = line.bind.map(b => b && byId.has(b.id) ? b : null);
    if (!bind[0] && !bind[1]) return { ...line, bind: null };
    const points = line.points.map(p => [...p]), n = points.length;
    for (const end of [0, 1]) {
      if (!bind[end]) continue;
      const target = byId.get(bind[end].id), aim = anchorOf(target, bind[end]), edge = rim(target);
      const at = end ? n - 1 : 0, step = end ? -1 : 1;
      // an end that already sits just off the outline stays put, so reflowing again never moves it
      if (!inside(points[at][0], points[at][1], edge) && Math.abs(rimDistance(points[at], edge) - GAP) < 1.2) continue;
      let from;
      if (n === 2) from = bind[1 - end] ? anchorOf(byId.get(bind[1 - end].id), bind[1 - end]) : points[1 - at];
      else if (!line.curve) { // keep a level leg level and an upright one upright
        from = points[at + step];
        if (Math.abs(from[1] - points[at][1]) < .5) from[1] = aim[1];
        else if (Math.abs(from[0] - points[at][0]) < .5) from[0] = aim[0];
      } else {
        from = points[at + step];
        for (let i = at + step; i >= 0 && i < n; i += step)
          if (!inside(points[i][0], points[i][1], edge)) { from = points[i]; break; }
      }
      const hit = clipToRim(from, aim, edge);
      if (hit) points[at] = hit;
    }
    if (line.curve && n > 2) { // carry the middle of a curve along with its ends
      const shift = [0, n - 1].map(i => [points[i][0] - line.points[i][0], points[i][1] - line.points[i][1]]);
      for (let i = 1; i < n - 1; i++) {
        const t = i / (n - 1);
        points[i] = [0, 1].map(j => line.points[i][j] + shift[0][j] * (1 - t) + shift[1][j] * t);
      }
    }
    const same = points.every((p, i) => Math.hypot(p[0] - line.points[i][0], p[1] - line.points[i][1]) < .01);
    return same && bind.every((b, i) => b === line.bind[i]) ? line : { ...line, points, bind };
  });
}
