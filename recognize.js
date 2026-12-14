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
  // Boxes always get rounded corners; corners cut very deeply mean a circle or oval.
  if (FAMILY[type] === 'box') type = cornerGap(chosen) > .14 ? 'ellipse' : 'rounded';
  if (Math.abs(w - h) < Math.max(w, h) * .12) { // nearly equal sides: a square or circle
    const side = (w + h) / 2;
    x += (w - side) / 2; y += (h - side) / 2; w = h = side;
  }
  return { type, x, y, w, h };
}


const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

/* Removes the tiny legs that a rounded or wobbly corner leaves behind. */
function mergeCorners(corners, shortest) {
  const out = corners.map(p => [...p]);
  for (let i = 1; i < out.length - 2; i++) {
    if (distance(out[i], out[i + 1]) >= shortest) continue;
    out.splice(i, 2, [(out[i][0] + out[i + 1][0]) / 2, (out[i][1] + out[i + 1][1]) / 2]);
    i--;
  }
  return out;
}

/* If every leg is nearly level or upright, make them exactly so. */
function squareUp(corners) {
  const axes = [];
  for (let i = 1; i < corners.length; i++) {
    const dx = Math.abs(corners[i][0] - corners[i - 1][0]), dy = Math.abs(corners[i][1] - corners[i - 1][1]);
    if (dy < dx * .3) axes.push(0); else if (dx < dy * .3) axes.push(1); else return corners;
  }
  const out = [corners[0]], kinds = [];
  axes.forEach((axis, i) => { // two legs in the same direction are one leg
    if (axis === kinds[kinds.length - 1]) out[out.length - 1] = corners[i + 1];
    else { out.push(corners[i + 1]); kinds.push(axis); }
  });
  const points = out.map(p => [...p]);
  kinds.forEach((axis, i) => {
    const fixed = 1 - axis;
    const value = i === 0 ? points[0][fixed] : i === kinds.length - 1 ? points[i + 1][fixed] : (points[i][fixed] + points[i + 1][fixed]) / 2;
    points[i][fixed] = points[i + 1][fixed] = value;
  });
  return points;
}

/* The body of a bent line or arrow, keeping every bend: straight legs with corners, or a smooth curve.
   `shaft` must be closely spaced points. */
function bentShaft(shaft, zoom) {
  const length = pathLength(shaft), px = 1 / zoom, step = length / (shaft.length - 1);
  // The sharpest turn over a short stretch tells a corner from a curve.
  const k = Math.max(2, Math.round(18 * px / step));
  let sharpest = 0;
  for (let i = k; i < shaft.length - k; i++) sharpest = Math.max(sharpest, turn(shaft[i - k], shaft[i], shaft[i + k]));
  if (sharpest > .8) {
    const corners = mergeCorners(simplify(shaft, clamp(length * .05, 6 * px, 16 * px)), 34 * px);
    // Corners only if the stroke really runs along the legs; otherwise it is partly curved.
    const off = Math.max(...shaft.map(p => toPath(p, corners)));
    if (off <= 22 * px && corners.length <= 24) return { points: squareUp(corners), curve: false };
  }
  // Enough control points to follow every bend.
  return { points: resample(shaft, Math.round(clamp(length / (40 * px), 7, 70))), curve: true };
}

const isStraight = (part, zoom = 1) => {
  const chord = distance(part[0], part[part.length - 1]);
  return straight(part, clamp(chord * .07, 6 / zoom, 18 / zoom)) && pathLength(part) < chord * 1.2;
};

/* Closely spaced points, so that small heads and every bend are visible. */
const dense = (points, zoom) => resample(points, Math.round(clamp(pathLength(points) * zoom / 3, 32, 1500)));

/* An arrow drawn in one stroke: the shaft, then a head of one or two barbs. */
function headedArrow(points, zoom) {
  const pts = dense(points, zoom);
  const step = pathLength(pts) / (pts.length - 1);
  for (let i = Math.max(8, Math.floor(pts.length * .3)); i < pts.length - 3; i++) {
    const tip = pts[i];
    if (turn(pts[i - 3], tip, pts[i + 3]) < 1.7) continue; // the head starts where the stroke doubles back
    const length = step * i, size = distance(pts[i - 8], tip) || 1;
    const dx = (tip[0] - pts[i - 8][0]) / size, dy = (tip[1] - pts[i - 8][1]) / size;
    const head = pts.slice(i), reach = Math.min(length * .5, clamp(length * .25, 60 / zoom, 100 / zoom));
    const along = head.map(p => (p[0] - tip[0]) * dx + (p[1] - tip[1]) * dy);
    const spread = Math.max(...head.map(p => Math.abs((p[1] - tip[1]) * dx - (p[0] - tip[0]) * dy)));
    if (length * zoom < 40 || pathLength(head) * zoom < 12 || spread * zoom < 5 || Math.min(...along) * zoom > -6 ||
        Math.max(...along) > Math.max(10 / zoom, length * .04) || !head.every(p => distance(p, tip) <= reach)) continue;
    const shaft = pts.slice(0, i + 1);
    const body = isStraight(shaft, zoom) ? { points: [shaft[0], tip], curve: false } : bentShaft(shaft, zoom);
    // Very short legs mean a scribble, whose last zig only looks like a head.
    if (body && (body.curve || length * zoom / (body.points.length - 1) >= 55)) return { type: 'arrow', ...body };
  }
  return null;
}

/* A line without a head, straight or bent. A head can be added with the next stroke. */
function openLine(points, zoom) {
  const pts = dense(points, zoom), a = pts[0], b = pts[pts.length - 1];
  const length = pathLength(pts);
  if (isStraight(pts, zoom)) return distance(a, b) * zoom >= 40 ? { type: 'line', points: [a, b], curve: false } : null;
  const diagonal = Math.hypot(...[0, 1].map(j => Math.max(...pts.map(p => p[j])) - Math.min(...pts.map(p => p[j]))));
  if (distance(a, b) < diagonal * .15 || length * zoom < 80) return null;
  const body = bentShaft(pts, zoom);
  // Many short legs are a scribble or handwriting, not a line.
  const legs = body.curve ? 1 : body.points.length - 1;
  return length * zoom / legs >= 70 ? { type: 'line', ...body } : null;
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
  return closed || headedArrow(points, zoom) || openLine(points, zoom);
}

/* A head drawn onto a line, as a "V" or one barb at a time.
   Returns { end, score } for the end of `path` it fits best (0 or 1, lower score is better), or null. */
function arrowHead(path, stroke, zoom = 1) {
  if (stroke.length < 2 || !pathLength(stroke)) return null;
  const pts = resample(stroke, 48), size = pathLength(path), px = 1 / zoom;
  let found = null;
  for (const end of [1, 0]) {
    const line = end ? path : [...path].reverse(), tip = line[line.length - 1];
    const tail = line.findLast(p => distance(p, tip) >= Math.min(40 * px, size * .3)) || line[0];
    const back = distance(tail, tip) || 1;
    const u = [(tail[0] - tip[0]) / back, (tail[1] - tip[1]) / back]; // from the tip back along the line
    const near = Math.max(45 * px, Math.min(size * .4, 100 * px));
    if (!pts.every(p => distance(p, tip) <= near)) continue;
    const first = pts[0], last = pts[pts.length - 1];
    // The corner of a V is the point furthest from the chord joining its two ends.
    const bend = p => segmentDistance(p[0], p[1], first, last);
    const at = pts.indexOf(pts.reduce((m, p) => bend(p) > bend(m) ? p : m));
    const corner = pts[at];
    const behind = (p, from) => (p[0] - from[0]) * u[0] + (p[1] - from[1]) * u[1];
    const tidyArm = arm => straight(arm, Math.max(5 * px, pathLength(arm) * .18));
    // How far the head's apex is from the tip, plus how much it points the wrong way.
    const fit = (apex, toward) => distance(apex, tip) * zoom +
      30 * (1 - behind(toward, apex) / (distance(toward, apex) || 1));
    let score = null;
    if (distance(corner, tip) <= Math.max(20 * px, size * .12) && bend(corner) >= 6 * px &&
        behind(first, corner) > 4 * px && behind(last, corner) > 4 * px &&
        tidyArm(pts.slice(0, at + 1)) && tidyArm(pts.slice(at)))
      score = fit(corner, [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2]);
    else { // one barb: a short straight stroke leaving the tip at an angle
      const [start, far] = distance(first, tip) < distance(last, tip) ? [first, last] : [last, first];
      const length = distance(far, start), slant = behind(far, start) / (length || 1);
      if (distance(start, tip) <= 18 * px && length >= 10 * px && length <= 60 * px && isStraight(pts, zoom) &&
          slant > .25 && slant < .97) score = fit(start, far);
    }
    if (score !== null && (!found || score < found.score)) found = { end, score };
  }
  return found;
}
