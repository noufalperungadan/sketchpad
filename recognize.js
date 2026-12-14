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
  if (best.error >= .075) return null;
  // How far the stroke stays from the corners of its box: none if sharp, a little if rounded, most if oval.
  const cornerGap = ({ x, y, w, h }) => {
    const gaps = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
      .map(c => Math.min(...pts.map(p => distance(p, c)))).sort((a, b) => a - b);
    return (gaps[1] + gaps[2]) / 2 / Math.min(w, h, 180);
  };
  let chosen = best.shape;
  if (rival.error - best.error <= .008) { // too close to call by outline alone
    const pair = [best.shape, rival.shape];
    const oval = pair.find(f => f.type === 'ellipse'), other = pair.find(f => FAMILY[f.type] === 'box');
    if (!oval || !other) return null;
    chosen = cornerGap(other) > .14 ? oval : other;
  }

  let { type, x, y, w, h } = chosen;
  // Sharp or rounded corners?
  if (FAMILY[type] === 'box') {
    const gap = cornerGap(chosen); // corners cut this deeply mean a circle or oval
    type = gap > .14 ? 'ellipse' : gap > .07 ? 'rounded' : 'rectangle';
  }
  if (Math.abs(w - h) < Math.max(w, h) * .12) { // nearly equal sides: a square or circle
    const side = (w + h) / 2;
    x += (w - side) / 2; y += (h - side) / 2; w = h = side;
  }
  return { type, x, y, w, h };
}


/* The body of a bent line or arrow: right-angled, angled or smoothly curved. */
function bentShaft(shaft) {
  const length = pathLength(shaft);
  const right = elbow(shaft, length);
  if (right) return { points: right, curve: false };
  const smooth = resample(shaft, 24);
  let total = 0;
  for (let k = 1; k < smooth.length - 1; k++) total += turn(smooth[k - 1], smooth[k], smooth[k + 1]);
  if (total > 6) return null; // loops and scribbles
  // The sharpest turn over a short stretch tells a corner from a curve.
  const sharpest = Math.max(...smooth.slice(3, -3).map((p, k) => turn(smooth[k], p, smooth[k + 6])));
  if (sharpest > .8) {
    const corners = simplify(shaft, length * .06);
    const legs = corners.slice(1).map((c, i) => distance(corners[i], c));
    if (corners.length <= 4 && legs.every(l => l >= length * .15)) return { points: corners, curve: false };
    if (sharpest > 1.25) return null;
  }
  return { points: resample(shaft, 7), curve: true };
}

const isStraight = part => {
  const chord = distance(part[0], part[part.length - 1]);
  return straight(part, chord * .07) && pathLength(part) < chord * 1.2;
};

/* An arrow drawn in one stroke: the shaft, then a head of one or two barbs. */
function headedArrow(points, zoom) {
  // Closely spaced points, so that even a small head is visible.
  const pts = resample(points, Math.max(32, Math.min(500, Math.round(pathLength(points) * zoom / 3))));
  const step = pathLength(pts) / (pts.length - 1);
  for (let i = Math.max(8, Math.floor(pts.length * .3)); i < pts.length - 3; i++) {
    const tip = pts[i];
    if (turn(pts[i - 3], tip, pts[i + 3]) < 1.7) continue; // the head starts where the stroke doubles back
    const length = step * i, size = distance(pts[i - 8], tip) || 1;
    const dx = (tip[0] - pts[i - 8][0]) / size, dy = (tip[1] - pts[i - 8][1]) / size;
    const head = pts.slice(i), reach = Math.min(length * .5, Math.max(60 / zoom, length * .3));
    const along = head.map(p => (p[0] - tip[0]) * dx + (p[1] - tip[1]) * dy);
    const spread = Math.max(...head.map(p => Math.abs((p[1] - tip[1]) * dx - (p[0] - tip[0]) * dy)));
    if (length * zoom < 40 || pathLength(head) * zoom < 12 || spread * zoom < 5 || Math.min(...along) * zoom > -6 ||
        Math.max(...along) > Math.max(10 / zoom, length * .04) || !head.every(p => distance(p, tip) <= reach)) continue;
    const shaft = pts.slice(0, i + 1);
    const body = isStraight(shaft) ? { points: [shaft[0], tip], curve: false } : bentShaft(shaft);
    if (body) return { type: 'arrow', ...body };
  }
  return null;
}

/* A line without a head, straight or bent. A head can be added with the next stroke. */
function openLine(pts, zoom) {
  const a = pts[0], b = pts[pts.length - 1];
  const length = pathLength(pts);
  if (isStraight(pts)) return distance(a, b) * zoom >= 40 ? { type: 'line', points: [a, b], curve: false } : null;
  const diagonal = Math.hypot(...[0, 1].map(j => Math.max(...pts.map(p => p[j])) - Math.min(...pts.map(p => p[j]))));
  if (distance(a, b) < diagonal * .25 || length * zoom < 80) return null;
  const body = bentShaft(pts);
  return body ? { type: 'line', ...body } : null;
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

const straight = (part, limit) => {
  const a = part[0], b = part[part.length - 1];
  return part.every(p => segmentDistance(p[0], p[1], a, b) <= limit);
};

function recognize(points, zoom = 1) {
  const length = pathLength(points);
  if (points.length < 3 || !length) return null;
  const pts = resample(points, 96);
  const box = bounds({ type: 'pen', points: pts });
  const diagonal = Math.hypot(box.w, box.h);
  if (diagonal * zoom < 40) return null; // handwriting and dots
  const gap = distance(pts[0], pts[pts.length - 1]);
  const closed = gap < diagonal * .25 && length > diagonal * 2 && recognizeClosed(pts, box, zoom);
  return closed || headedArrow(points, zoom) || openLine(pts, zoom);
}

/* A head drawn after its line, as a "V" or one barb at a time.
   Returns which end of `path` it belongs to (0 or 1), or null. */
function arrowHead(path, stroke, zoom = 1) {
  if (stroke.length < 2 || !pathLength(stroke)) return null;
  const pts = resample(stroke, 48), size = pathLength(path), px = 1 / zoom;
  for (const end of [1, 0]) {
    const line = end ? path : [...path].reverse(), tip = line[line.length - 1];
    const tail = line.findLast(p => distance(p, tip) >= Math.min(40 * px, size * .3)) || line[0];
    const back = distance(tail, tip) || 1;
    const u = [(tail[0] - tip[0]) / back, (tail[1] - tip[1]) / back];
    const near = Math.max(45 * px, Math.min(size * .4, 100 * px));
    if (!pts.every(p => distance(p, tip) <= near)) continue;
    const first = pts[0], last = pts[pts.length - 1];
    // The corner of a V is the point furthest from the chord joining its two ends.
    const bend = p => segmentDistance(p[0], p[1], first, last);
    const at = pts.indexOf(pts.reduce((m, p) => bend(p) > bend(m) ? p : m));
    const corner = pts[at];
    const behind = (p, from) => (p[0] - from[0]) * u[0] + (p[1] - from[1]) * u[1];
    const tidyArm = arm => straight(arm, Math.max(5 * px, pathLength(arm) * .18));
    if (distance(corner, tip) <= Math.max(20 * px, size * .12) && bend(corner) >= 6 * px &&
        behind(first, corner) > 4 * px && behind(last, corner) > 4 * px &&
        tidyArm(pts.slice(0, at + 1)) && tidyArm(pts.slice(at))) return end;
    // One barb: a short straight stroke leaving the tip at an angle.
    const [start, far] = distance(first, tip) < distance(last, tip) ? [first, last] : [last, first];
    const slant = behind(far, start) / (distance(far, start) || 1);
    if (distance(start, tip) <= 18 * px && distance(far, start) >= 10 * px && isStraight(pts) &&
        slant > .25 && slant < .97) return end;
  }
  return null;
}
