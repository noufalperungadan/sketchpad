/* Geometry and drawing for every element type. No dependencies. */
const BOXES = ['rectangle', 'rounded', 'diamond', 'ellipse', ...Object.keys(DEVICES)];
const PATHS = ['line', 'arrow', 'pen'];
const LINKS = ['line', 'arrow']; // paths that can carry a label
const canLabel = el => BOXES.includes(el.type) || LINKS.includes(el.type);
const FONT = "'Kalam', 'Comic Sans MS', cursive";
const fontOf = (size, bold) => `${bold ? 700 : 300} ${size}px ${FONT}`;
const LINE_HEIGHT = 1.35;
/* Colours are stored as chosen; on a dark page the dark ink and the strong colours are drawn lighter. */
const Theme = {
  dark: false,
  paper: () => Theme.dark ? '#1b1d21' : '#fff',
  fill: c => Theme.dark ? ({ '#ffc9c9': '#7d3535', '#b2f2bb': '#2b6137', '#a5d8ff': '#1e537e', '#ffec99': '#7a6720' }[c] || c) : c,
  ink: c => Theme.dark ? ({ '#1f2328': '#e8eaed', '#e03131': '#ff6b6b', '#2f9e44': '#69db7c', '#1971c2': '#4dabf7', '#f08c00': '#ffa94d' }[c] || c) : c,
};
const measurer = document.createElement('canvas').getContext('2d');

function textSize(text, size, bold) {
  measurer.font = fontOf(size, bold);
  const lines = text.split('\n');
  return { w: Math.max(...lines.map(l => measurer.measureText(l).width)), h: lines.length * size * LINE_HEIGHT };
}

const cornerRadius = (w, h, ratio = .22) => Math.min(Math.abs(w), Math.abs(h), 180) * ratio;

/* Replaces each corner of a polyline with a small curve, so that nothing comes to a sharp point. */
function soften(points, radius, closed = false) {
  const list = closed ? points.slice(0, -1) : points, n = list.length, out = [];
  list.forEach((b, i) => {
    if (!closed && (i === 0 || i === n - 1)) return out.push(b);
    const [from, to] = [list[(i + n - 1) % n], list[(i + 1) % n]].map(q => {
      const length = Math.hypot(q[0] - b[0], q[1] - b[1]) || 1, t = Math.min(radius, length * .4) / length;
      return [b[0] + (q[0] - b[0]) * t, b[1] + (q[1] - b[1]) * t];
    });
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      out.push([0, 1].map(j => (1 - t) ** 2 * from[j] + 2 * (1 - t) * t * b[j] + t * t * to[j]));
    }
  });
  return closed ? [...out, out[0]] : out;
}

/* The points a line, arrow or pen stroke passes through. */
function trace(el) {
  const p = el.points;
  if (el.type !== 'pen' && !el.curve && p.length > 2) return soften(p, 18);
  if (!el.curve || p.length < 3) return p;
  const out = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
    for (let k = 1; k <= 16; k++) {
      const t = k / 16;
      out.push([0, 1].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
        (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
    }
  }
  return out;
}

/* Heads: a 'line' has none, an 'arrow' has one at its last point, and `both` adds one at its first. */
const hasHead = (el, end) => el.type === 'arrow' && (end === 1 || !!el.both);

function setHeads(el, start, end) {
  if (start && !end) return { ...el, type: 'arrow', both: false, points: [...el.points].reverse(), bind: el.bind && [el.bind[1], el.bind[0]] };
  return { ...el, type: end ? 'arrow' : 'line', both: start && end };
}

/* Where an end of a path is, and the direction pointing out of it. */
function tipOf(el, end) {
  const path = end ? trace(el) : [...trace(el)].reverse(), tip = path[path.length - 1];
  const from = path.findLast(p => Math.hypot(tip[0] - p[0], tip[1] - p[1]) > 1) || path[0];
  const length = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1;
  return { x: tip[0], y: tip[1], dx: (tip[0] - from[0]) / length, dy: (tip[1] - from[1]) / length };
}

function rotatePoint([x, y], [cx, cy], angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}
const centerOf = b => [b.x + b.w / 2, b.y + b.h / 2];
/* A point as seen by the shape before it was turned. */
const unrotate = (el, x, y) => el.angle ? rotatePoint([x, y], centerOf(localBounds(el)), -el.angle) : [x, y];
const cornersOf = el => {
  const b = localBounds(el), c = centerOf(b);
  return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(p => rotatePoint(p, c, el.angle || 0));
};

/* The upright box around a shape, after any rotation. */
function bounds(el) {
  if (!el.angle) return localBounds(el);
  return localBounds({ type: 'line', points: cornersOf(el) });
}

/* The shape's own box, ignoring rotation. */
function localBounds(el) {
  if (PATHS.includes(el.type)) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const [x, y] of trace(el)) {
      x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y);
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  if (el.type === 'text') return { x: el.x, y: el.y, ...textSize(el.text, el.size, el.bold) };
  return { x: el.x, y: el.y, w: el.w, h: el.h };
}

/* Labels of lines, arrows and network shapes sit outside the usual box. */
const outsideLabel = el => !!el.text && (LINKS.includes(el.type) || isDevice(el));

/* Where such a label sits: halfway along a line, or under a network shape. */
function labelBox(el) {
  if (isDevice(el)) {
    const { w, h } = textSize(el.text, el.size, el.bold), pad = 6;
    return { x: el.x + el.w / 2 - w / 2 - pad, y: el.y + el.h + 4, w: w + pad * 2, h };
  }
  const path = trace(el), lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
  let left = lengths.reduce((a, b) => a + b, 0) / 2, i = 0;
  while (i < lengths.length - 1 && left > lengths[i]) left -= lengths[i++];
  const a = path[i], b = path[i + 1] || a, t = lengths[i] ? left / lengths[i] : 0;
  const { w, h } = textSize(el.text, el.size, el.bold), pad = 6;
  return { x: a[0] + (b[0] - a[0]) * t - w / 2 - pad, y: a[1] + (b[1] - a[1]) * t - h / 2, w: w + pad * 2, h };
}

/* The box around everything that is visible, labels included. */
const drawnBounds = list => unionBounds(list.flatMap(el =>
  outsideLabel(el) ? [el, { type: 'line', points: labelCorners(el) }] : [el]));

/* The corners of an outside label, turned along with its shape. */
function labelCorners(el) {
  const b = labelBox(el), corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
  return el.angle ? corners.map(p => rotatePoint(p, centerOf(localBounds(el)), el.angle)) : corners;
}

function unionBounds(list) {
  return bounds({ type: 'line', points: list.flatMap(el => {
    const b = bounds(el);
    return [[b.x, b.y], [b.x + b.w, b.y + b.h]];
  }) });
}

/* Copy of el, mapped from box `from` into box `to` (used for move and resize). */
function mapElement(el, from, to) {
  const sx = from.w ? to.w / from.w : 1, sy = from.h ? to.h / from.h : 1;
  const fx = x => to.x + (x - from.x) * sx, fy = y => to.y + (y - from.y) * sy;
  const out = { ...el };
  if (PATHS.includes(el.type)) out.points = el.points.map(([x, y]) => [fx(x), fy(y)]);
  else if (el.angle) { // keep a turned shape's centre in place within the group
    const b = localBounds(el), [cx, cy] = centerOf(b);
    if (el.type === 'text') out.size = Math.max(8, el.size * sy);
    else { out.w = el.w * sx; out.h = el.h * sy; }
    const next = localBounds(out);
    out.x = fx(cx) - next.w / 2; out.y = fy(cy) - next.h / 2;
  } else {
    out.x = fx(el.x); out.y = fy(el.y);
    if (el.type === 'text') out.size = Math.max(8, el.size * sy);
    else { out.w = el.w * sx; out.h = el.h * sy; }
  }
  return out;
}

function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function outline(el) {
  const { x, y, w, h } = el;
  if (isDevice(el)) return fitTo(el, DEVICES[el.type].hull || DEVICES[el.type].body);
  if (el.type === 'rounded') {
    const r = cornerRadius(w, h, el.ratio);
    const corners = [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]];
    const points = corners.flatMap(([cx, cy, quarter]) => Array.from({ length: 9 }, (_, i) => {
      const a = (quarter + i / 8) * Math.PI / 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }));
    return [...points, points[0]];
  }
  if (el.type === 'rectangle') return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  if (el.type === 'diamond') return soften([[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2], [x + w / 2, y]],
    cornerRadius(w, h, .18), true);
  return Array.from({ length: 49 }, (_, i) => {
    const a = i / 48 * Math.PI * 2;
    return [x + w / 2 + Math.cos(a) * w / 2, y + h / 2 + Math.sin(a) * h / 2];
  });
}

function inside(px, py, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function hits(el, x, y, tolerance) {
  const [px, py] = unrotate(el, x, y);
  if (el.type === 'text') {
    const b = bounds(el);
    return px >= b.x - tolerance && px <= b.x + b.w + tolerance && py >= b.y - tolerance && py <= b.y + b.h + tolerance;
  }
  if (outsideLabel(el)) {
    const b = labelBox(el);
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return true;
  }
  const points = PATHS.includes(el.type) ? trace(el) : outline(el);
  if (BOXES.includes(el.type) && (el.fill !== 'none' || el.text || isDevice(el)) && inside(px, py, points)) return true;
  return points.some((p, i) => segmentDistance(px, py, p, points[i + 1] || p) <= tolerance + el.sw / 2);
}

/* Draws a path as a hand would: two passes that wander slightly. The wander depends only on
   the element's seed, so a shape looks the same every time it is drawn. */
function sketch(ctx, path, el) {
  const lengths = path.map((p, i) => i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0);
  const total = lengths.reduce((a, b) => a + b, 0);
  if (!total) return;
  const count = Math.max(2, Math.ceil(total / 7)), points = [];
  for (let k = 0, i = 1, before = 0; k <= count; k++) {
    const s = total * k / count;
    while (i < path.length - 1 && before + lengths[i] < s) before += lengths[i++];
    const a = path[i - 1], b = path[i], t = lengths[i] ? Math.min(1, (s - before) / lengths[i]) : 0;
    const dx = (b[0] - a[0]) / (lengths[i] || 1), dy = (b[1] - a[1]) / (lengths[i] || 1);
    points.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, nx: -dy, ny: dx, s });
  }
  for (const pass of [0, 1]) {
    const phase = (el.seed || 1) % 997 + pass * 2.4;
    const moved = points.map(p => {
      const ends = Math.min(1, p.s / 24, (total - p.s) / 24); // ends stay where they were put
      const off = (Math.sin(p.s / 31 + phase) * .9 + Math.sin(p.s / 13 + phase * 3) * .4) * Math.max(0, ends) * (pass ? 1.2 : 1);
      return [p.x + p.nx * off, p.y + p.ny * off];
    });
    ctx.lineWidth = el.sw * (pass ? .5 : .85);
    ctx.beginPath();
    ctx.moveTo(...moved[0]);
    for (let i = 1; i < moved.length - 1; i++)
      ctx.quadraticCurveTo(...moved[i], (moved[i][0] + moved[i + 1][0]) / 2, (moved[i][1] + moved[i + 1][1]) / 2);
    ctx.lineTo(...moved[moved.length - 1]);
    ctx.stroke();
  }
  ctx.lineWidth = el.sw;
}

/* Fills a shape with back-and-forth pen strokes, kept inside its outline. */
function scribble(ctx, edge, el) {
  const b = localBounds({ type: 'line', points: edge });
  const [cx, cy] = [b.x + b.w / 2, b.y + b.h / 2], reach = Math.hypot(b.w, b.h) / 2 + 8;
  const seed = (el.seed || 1) % 997, gap = 7;
  ctx.save();
  ctx.beginPath();
  edge.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-.7);
  ctx.strokeStyle = Theme.fill(el.fill); ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-reach, -reach);
  for (let i = 0, y = -reach; y <= reach; i++, y += gap) {
    const wander = Math.sin(seed + i * 2.3) * 3, end = i % 2 ? -reach : reach;
    ctx.quadraticCurveTo(wander * 4, y - gap / 2 + wander, end, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawElement(ctx, el) {
  if (!el.angle) return paint(ctx, el);
  const [cx, cy] = centerOf(localBounds(el));
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(el.angle); ctx.translate(-cx, -cy);
  paint(ctx, el);
  ctx.restore();
}

function paint(ctx, el) {
  ctx.strokeStyle = Theme.ink(el.stroke); ctx.lineWidth = el.sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (el.type === 'text') return drawText(ctx, el, el.x, el.y, 'left');
  if (el.type === 'pen') { // already hand drawn
    const p = el.points;
    ctx.beginPath();
    ctx.moveTo(...p[0]);
    if (p.length === 1) ctx.lineTo(...p[0]);
    else {
      for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      ctx.lineTo(...p[p.length - 1]);
    }
    ctx.stroke();
  } else if (PATHS.includes(el.type)) {
    const gap = LINKS.includes(el.type) && el.text && labelBox(el);
    ctx.save();
    if (gap) { // leave the line out behind its label
      ctx.beginPath();
      ctx.rect(-1e6, -1e6, 2e6, 2e6); ctx.rect(gap.x, gap.y, gap.w, gap.h);
      ctx.clip('evenodd');
    }
    sketch(ctx, trace(el), el);
    ctx.restore();
  }
  else {
    const edge = isDevice(el) ? fitTo(el, DEVICES[el.type].body) : outline(el);
    if (el.fill !== 'none' && !el.solid) scribble(ctx, edge, el);
    else if (el.fill !== 'none') {
      ctx.beginPath();
      edge.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.fillStyle = Theme.fill(el.fill); ctx.fill();
    }
    sketch(ctx, edge, el);
    if (isDevice(el)) for (const line of DEVICES[el.type].lines)
      sketch(ctx, fitTo(el, line), { ...el, sw: Math.max(1.5, el.sw * .8) });
  }
  for (const end of [0, 1]) {
    if (!hasHead(el, end)) continue;
    const { x, y, dx, dy } = tipOf(el, end);
    const angle = Math.atan2(dy, dx), head = 10 + el.sw * 2;
    ctx.beginPath();
    ctx.moveTo(x - head * Math.cos(angle - .45), y - head * Math.sin(angle - .45));
    ctx.lineTo(x, y);
    ctx.lineTo(x - head * Math.cos(angle + .45), y - head * Math.sin(angle + .45));
    ctx.stroke();
  }
  if (outsideLabel(el) && !el.hideText) paintLabel(ctx, el);
  if (BOXES.includes(el.type) && !isDevice(el) && el.text && !el.hideText) {
    const t = textSize(el.text, el.size, el.bold);
    drawText(ctx, el, el.x + el.w / 2, el.y + (el.h - t.h) / 2, 'center');
  }
}

function paintLabel(ctx, el) {
  const b = labelBox(el);
  if (isDevice(el)) { // a white edge keeps the name readable where a line runs under it
    ctx.save();
    ctx.font = fontOf(el.size, el.bold); ctx.strokeStyle = Theme.paper(); ctx.lineWidth = 5; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    el.text.split('\n').forEach((line, i) => ctx.strokeText(line, b.x + b.w / 2, b.y + (i + .5) * el.size * LINE_HEIGHT));
    ctx.restore();
  }
  drawText(ctx, el, b.x + b.w / 2, b.y, 'center');
}

/* Draws the names of network shapes again, above the lines drawn after them. */
function drawNames(ctx, list) {
  for (const el of list) {
    if (!isDevice(el) || !el.text) continue;
    const [cx, cy] = centerOf(localBounds(el));
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(el.angle || 0); ctx.translate(-cx, -cy);
    paintLabel(ctx, el);
    ctx.restore();
  }
}

function drawText(ctx, { text, size, bold, stroke }, x, y, align) {
  ctx.font = fontOf(size, bold); ctx.fillStyle = Theme.ink(stroke); ctx.textAlign = align; ctx.textBaseline = 'middle';
  text.split('\n').forEach((line, i) => ctx.fillText(line, x, y + (i + .5) * size * LINE_HEIGHT));
}
