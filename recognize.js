/* Turns a freehand stroke into a clean shape. Returns null when unsure.
   `zoom` converts world units to screen pixels, so size limits match what the user sees. */

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pathLength = p => p.reduce((sum, q, i) => i ? sum + distance(p[i - 1], q) : 0, 0);

/* Evenly spaced points, so that slow (dense) parts of a stroke do not count for more. */
function resample(points, count) {
  const step = pathLength(points) / (count - 1), out = [points[0]];
  let carried = 0;
  for (let i = 1, prev = points[0]; i < points.length; i++) {
    const next = points[i];
    let d = distance(prev, next);
    while (step && carried + d >= step && out.length < count) {
      const t = (step - carried) / d;
      prev = [prev[0] + (next[0] - prev[0]) * t, prev[1] + (next[1] - prev[1]) * t];
      out.push(prev);
      d = distance(prev, next); carried = 0;
    }
    carried += d; prev = next;
  }
  if (out.length < count) out.push(points[points.length - 1]);
  return out;
}

const toPath = (p, path) => Math.min(...path.slice(1).map((q, i) => segmentDistance(p[0], p[1], path[i], q)));
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;

const FAMILY = { rectangle: 'box', rounded: 'box', diamond: 'diamond', ellipse: 'ellipse' };

function recognizeClosed(pts, box, zoom) {
  const small = Math.min(box.w, box.h);
  if (small * zoom < 24) return null;
  const candidates = [{ type: 'rectangle' }, { type: 'rounded' }, { type: 'diamond' }, { type: 'ellipse' }];
  // A wobble pushes the stroke's extremes outwards, so also try slightly smaller boxes.
  const fits = candidates.flatMap(candidate => [0, .025, .05].map(inset => {
    const by = inset * small;
    const shape = { ...candidate, x: box.x + by, y: box.y + by, w: box.w - 2 * by, h: box.h - 2 * by };
    const edge = outline(shape);
    // Both directions: the stroke follows the outline, and covers all of it.
    const there = mean(pts.map(p => toPath(p, edge)));
    const back = mean(resample(edge, 64).map(p => toPath(p, pts)));
    return { shape, error: Math.max(there, back) / small };
  })).sort((a, b) => a.error - b.error);
  const best = fits[0], rival = fits.find(f => FAMILY[f.shape.type] !== FAMILY[best.shape.type]);
  if (best.error >= .075 || rival.error - best.error <= .008) return null;

  let { type, x, y, w, h } = best.shape;
  if (FAMILY[type] === 'box') {
    // Sharp or rounded: how close does the stroke come to the four corners?
    const gaps = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
      .map(c => Math.min(...pts.map(p => distance(p, c)))).sort((a, b) => a - b);
    type = (gaps[1] + gaps[2]) / 2 > Math.min(w, h, 180) * .065 ? 'rounded' : 'rectangle';
  }
  if (Math.abs(w - h) < Math.max(w, h) * .12) { // nearly equal sides: a square or circle
    const side = (w + h) / 2;
    x += (w - side) / 2; y += (h - side) / 2; w = h = side;
  }
  return { type, x, y, w, h };
}

const turn = (a, b, c) => {
  const angle = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
};

/* Corner points of a stroke (Ramer-Douglas-Peucker). */
function simplify(points, limit) {
  const a = points[0], b = points[points.length - 1];
  let far = 0, at = 0;
  points.forEach((p, i) => { const d = segmentDistance(p[0], p[1], a, b); if (d > far) { far = d; at = i; } });
  return far <= limit ? [a, b] : [...simplify(points.slice(0, at + 1), limit).slice(0, -1), ...simplify(points.slice(at), limit)];
}

/* A right-angled shaft: two or three legs, alternately across and down. */
function elbow(shaft, length) {
  const corners = simplify(shaft, length * .05);
  if (corners.length < 3 || corners.length > 4) return null;
  const legs = [];
  for (let i = 1; i < corners.length; i++) {
    const dx = Math.abs(corners[i][0] - corners[i - 1][0]), dy = Math.abs(corners[i][1] - corners[i - 1][1]);
    const axis = dy < dx * .3 ? 0 : dx < dy * .3 ? 1 : null;
    if (axis === null || axis === legs[i - 2] || Math.max(dx, dy) < length * .15) return null;
    legs.push(axis);
  }
  const out = corners.map(p => [...p]);
  legs.forEach((axis, i) => { // make each leg exactly level or upright
    const fixed = 1 - axis;
    const value = i === 0 ? out[0][fixed] : i === legs.length - 1 ? out[i + 1][fixed] : (out[i][fixed] + out[i + 1][fixed]) / 2;
    out[i][fixed] = out[i + 1][fixed] = value;
  });
  return out;
}

/* An arrow drawn in one stroke along a bend: the shaft, then the head. */
function bentArrow(pts, zoom) {
  const step = pathLength(pts) / (pts.length - 1);
  // The head starts where the stroke first doubles back on itself.
  for (let i = Math.floor(pts.length * .35); i < pts.length - 3; i++) {
    if (turn(pts[i - 3], pts[i], pts[i + 3]) < 1.9) continue;
    let at = i;
    for (let j = i + 1; j <= i + 3 && j < pts.length - 3; j++)
      if (turn(pts[j - 3], pts[j], pts[j + 3]) > turn(pts[at - 3], pts[at], pts[at + 3])) at = j;
    const tip = pts[at], shaft = pts.slice(0, at + 1), head = pts.slice(at);
    const length = step * at, extra = pathLength(head);
    const before = pts[Math.max(0, at - 6)], size = distance(before, tip) || 1;
    const spread = Math.max(...head.map(p =>
      Math.abs((tip[0] - before[0]) * (p[1] - before[1]) - (tip[1] - before[1]) * (p[0] - before[0])) / size));
    if (length * zoom < 60 || extra < length * .08 || extra > length * 1.3 || spread * zoom < 6 ||
        !head.every(p => distance(p, tip) <= length * .35)) continue;

    const corners = elbow(shaft, length);
    if (corners) return { type: 'arrow', points: corners, curve: false };
    // Otherwise it must be a smooth curve: no sharp corners and no loops.
    const smooth = resample(shaft, 24);
    let total = 0;
    for (let k = 1; k < smooth.length - 1; k++) total += turn(smooth[k - 1], smooth[k], smooth[k + 1]);
    const sharp = smooth.some((p, k) => k >= 3 && k < smooth.length - 3 && turn(smooth[k - 3], p, smooth[k + 3]) > 1.25);
    if (!sharp && total < 6) return { type: 'arrow', points: resample(shaft, 5), curve: true };
  }
  return null;
}

const straight = (part, limit) => {
  const a = part[0], b = part[part.length - 1];
  return part.every(p => segmentDistance(p[0], p[1], a, b) <= limit);
};

function recognizeOpen(pts, zoom) {
  const start = pts[0];
  const tip = pts.reduce((far, p) => distance(start, p) > distance(start, far) ? p : far);
  const reach = distance(start, tip);
  if (reach * zoom < 40) return null;
  const arrival = pts.findIndex(p => distance(p, tip) <= reach * .07);
  const shaft = pts.slice(0, arrival + 1), head = pts.slice(arrival);
  if (!straight(shaft, reach * .07) || pathLength(shaft) > reach * 1.12) return null;

  // Whatever follows the tip is either nothing much (a line) or an arrow head.
  const side = p => Math.abs((tip[0] - start[0]) * (p[1] - start[1]) - (tip[1] - start[1]) * (p[0] - start[0])) / reach;
  const spread = Math.max(...head.map(side));
  const extra = pathLength(head);
  if (extra <= reach * .12 && spread <= reach * .07) return { type: 'line', points: [start, pts[pts.length - 1]] };
  const compact = head.every(p => distance(p, tip) <= reach * .45);
  if (compact && spread >= reach * .06 && spread * zoom >= 6 && extra <= reach * 1.8) return { type: 'arrow', points: [start, tip] };
  return null;
}

function recognize(points, zoom = 1) {
  const length = pathLength(points);
  if (points.length < 3 || !length) return null;
  const pts = resample(points, 96);
  const box = bounds({ type: 'pen', points: pts });
  const diagonal = Math.hypot(box.w, box.h);
  if (diagonal * zoom < 40) return null; // handwriting and dots
  const gap = distance(pts[0], pts[pts.length - 1]);
  const closed = gap < diagonal * .25 && length > diagonal * 2 && recognizeClosed(pts, box, zoom);
  return closed || recognizeOpen(pts, zoom) || bentArrow(pts, zoom);
}

/* The second stroke of a two-stroke arrow: a small "V" at either end of a line.
   Returns the arrow's points (head last), or null. */
function arrowHead(line, stroke, zoom = 1) {
  if (stroke.length < 3 || !pathLength(stroke)) return null;
  const pts = resample(stroke, 48), [a, b] = line;
  const size = distance(a, b);
  for (const [tail, tip] of [[a, b], [b, a]]) {
    if (!pts.every(p => distance(p, tip) <= size * .4)) continue;
    const first = pts[0], last = pts[pts.length - 1];
    // The corner of the V is the point furthest from the chord joining its two ends.
    const bend = p => segmentDistance(p[0], p[1], first, last);
    const at = pts.indexOf(pts.reduce((m, p) => bend(p) > bend(m) ? p : m));
    const corner = pts[at];
    const along = p => ((p[0] - corner[0]) * (tail[0] - tip[0]) + (p[1] - corner[1]) * (tail[1] - tip[1])) / size;
    if (distance(corner, tip) <= size * .18 && bend(corner) * zoom >= 6 &&
        along(first) * zoom > 4 && along(last) * zoom > 4 &&
        straight(pts.slice(0, at + 1), size * .06) && straight(pts.slice(at), size * .06))
      return [tail, tip];
  }
  return null;
}
