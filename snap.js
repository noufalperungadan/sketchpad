/* Snap and alignment guides. While something is dragged, its edges and middle snap to those of the
   other shapes, and a thin line shows what it lined up with. Hold Alt to drag freely. */
const Snap = (() => {
  let on = true;
  try { on = localStorage.getItem('sketchpad:snap') !== 'off'; } catch {}
  const lines = b => ({ x: [b.x, b.x + b.w / 2, b.x + b.w], y: [b.y, b.y + b.h / 2, b.y + b.h] });

  /* What things can line up with: every shape that is not being dragged (lines follow their shapes, so they are left out). */
  function targets(elements, skip) {
    return elements.filter(el => !PATHS.includes(el.type) && !skip.has(el.id)).map(el => { const b = bounds(el); return { b, ...lines(b) }; });
  }
  /* The smallest nudge that brings one of `values` onto one of the targets' lines, within `tol`. */
  function nearest(values, targets, axis, tol) {
    let best = 0, gap = tol + 1e-6;
    for (const v of values) for (const t of targets) for (const c of t[axis])
      if (Math.abs(c - v) < gap) { gap = Math.abs(c - v); best = c - v; }
    return gap <= tol ? best : 0;
  }
  /* A line for every target that now shares a value with the dragged box. */
  function guidesFor(box, targets) {
    const out = [], mine = lines(box);
    for (const t of targets) {
      for (const v of mine.x) if (t.x.some(c => Math.abs(c - v) < .5))
        out.push({ x1: v, x2: v, y1: Math.min(box.y, t.b.y), y2: Math.max(box.y + box.h, t.b.y + t.b.h) });
      for (const v of mine.y) if (t.y.some(c => Math.abs(c - v) < .5))
        out.push({ y1: v, y2: v, x1: Math.min(box.x, t.b.x), x2: Math.max(box.x + box.w, t.b.x + t.b.w) });
    }
    return out;
  }
  return {
    get on() { return on; },
    set on(v) { on = v; try { localStorage.setItem('sketchpad:snap', v ? 'on' : 'off'); } catch {} },
    targets,
    /* A box being moved: returns the nudge to apply and the guides to show. */
    move(box, list, tol) {
      const dx = nearest(lines(box).x, list, 'x', tol), dy = nearest(lines(box).y, list, 'y', tol);
      const fit = { ...box, x: box.x + dx, y: box.y + dy };
      return { dx, dy, guides: guidesFor(fit, list) };
    },
    /* A single point being dragged, such as the corner of a shape being drawn or resized. */
    point(x, y, list, tol) {
      const dx = nearest([x], list, 'x', tol), dy = nearest([y], list, 'y', tol);
      const fit = { x: x + dx, y: y + dy, w: 0, h: 0 };
      return { x: fit.x, y: fit.y, guides: guidesFor(fit, list) };
    },
  };
})();
