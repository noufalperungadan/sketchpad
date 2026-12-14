/* Geometry and drawing for every element type. No dependencies. */
const BOXES = ['rectangle', 'rounded', 'diamond', 'ellipse'];
const PATHS = ['line', 'arrow', 'pen'];
const FONT = 'system-ui, sans-serif';
const LINE_HEIGHT = 1.25;
const measurer = document.createElement('canvas').getContext('2d');

function textSize(text, size) {
  measurer.font = `${size}px ${FONT}`;
  const lines = text.split('\n');
  return { w: Math.max(...lines.map(l => measurer.measureText(l).width)), h: lines.length * size * LINE_HEIGHT };
}

const cornerRadius = (w, h, ratio = .22) => Math.min(Math.abs(w), Math.abs(h), 180) * ratio;

/* The points a line, arrow or pen stroke passes through. Curved ones are a smooth spline. */
function trace(el) {
  const p = el.points;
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

function bounds(el) {
  if (PATHS.includes(el.type)) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const [x, y] of trace(el)) {
      x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y);
    }
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  if (el.type === 'text') return { x: el.x, y: el.y, ...textSize(el.text, el.size) };
  return { x: el.x, y: el.y, w: el.w, h: el.h };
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
  else {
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
  if (el.type === 'diamond') return [[x + w / 2, y], [x + w, y + h / 2], [x + w / 2, y + h], [x, y + h / 2], [x + w / 2, y]];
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

function hits(el, px, py, tolerance) {
  if (el.type === 'text') {
    const b = bounds(el);
    return px >= b.x - tolerance && px <= b.x + b.w + tolerance && py >= b.y - tolerance && py <= b.y + b.h + tolerance;
  }
  const points = PATHS.includes(el.type) ? trace(el) : outline(el);
  if (BOXES.includes(el.type) && (el.fill !== 'none' || el.text) && inside(px, py, points)) return true;
  return points.some((p, i) => segmentDistance(px, py, p, points[i + 1] || p) <= tolerance + el.sw / 2);
}

function drawElement(ctx, el) {
  ctx.strokeStyle = el.stroke; ctx.lineWidth = el.sw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (el.type === 'text') return drawText(ctx, el.text, el.x, el.y, el.size, el.stroke, 'left');
  ctx.beginPath();
  if (el.type === 'rectangle') ctx.rect(el.x, el.y, el.w, el.h);
  else if (el.type === 'ellipse') ctx.ellipse(el.x + el.w / 2, el.y + el.h / 2, Math.abs(el.w / 2), Math.abs(el.h / 2), 0, 0, Math.PI * 2);
  else if (el.type === 'rounded') ctx.roundRect(el.x, el.y, el.w, el.h, cornerRadius(el.w, el.h));
  else if (el.type === 'diamond') { outline(el).forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); }
  else {
    const p = el.points;
    ctx.moveTo(...p[0]);
    if (p.length === 1) ctx.lineTo(...p[0]);
    else if (el.type === 'pen') {
      for (let i = 1; i < p.length - 1; i++) ctx.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      ctx.lineTo(...p[p.length - 1]);
    } else for (const q of trace(el).slice(1)) ctx.lineTo(...q);
  }
  if (BOXES.includes(el.type) && el.fill !== 'none') { ctx.fillStyle = el.fill; ctx.fill(); }
  ctx.stroke();
  if (el.type === 'arrow') {
    const path = trace(el), [bx, by] = path[path.length - 1];
    const [ax, ay] = path.findLast(([x, y]) => Math.hypot(bx - x, by - y) > 1) || path[0];
    const angle = Math.atan2(by - ay, bx - ax), head = 10 + el.sw * 2;
    ctx.beginPath();
    ctx.moveTo(bx - head * Math.cos(angle - .45), by - head * Math.sin(angle - .45));
    ctx.lineTo(bx, by);
    ctx.lineTo(bx - head * Math.cos(angle + .45), by - head * Math.sin(angle + .45));
    ctx.stroke();
  }
  if (BOXES.includes(el.type) && el.text) {
    const t = textSize(el.text, el.size);
    drawText(ctx, el.text, el.x + el.w / 2, el.y + (el.h - t.h) / 2, el.size, el.stroke, 'center');
  }
}

function drawText(ctx, text, x, y, size, color, align) {
  ctx.font = `${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  text.split('\n').forEach((line, i) => ctx.fillText(line, x, y + (i + .5) * size * LINE_HEIGHT));
}
