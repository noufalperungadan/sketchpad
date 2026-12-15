/* Network shapes. Each is drawn in a unit square (0 to 1 across and down) and scaled to its box:
   `body` is the closed part that takes a fill, `lines` are the strokes on top, and `hull` is where
   clicks and arrows meet the shape when that is not the body. All are our own simple symbols. */
const DEVICES = (() => {
  const round = (x, y, w, h, r = .1) => {
    const corners = [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]];
    const points = corners.flatMap(([cx, cy, q]) => Array.from({ length: 7 }, (_, i) => {
      const a = (q + i / 6) * Math.PI / 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }));
    return [...points, points[0]];
  };
  const arc = (cx, cy, rx, ry, from, to, steps = 16) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + (to - from) * i / steps) * Math.PI / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
  const ring = (cx, cy, rx, ry = rx) => arc(cx, cy, rx, ry, 0, 360, 32);
  // A shaft and its head, pointing from a to b.
  const arrow = (a, b, size = .09) => {
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const barb = turn => [b[0] - size * Math.cos(angle + turn), b[1] - size * Math.sin(angle + turn)];
    return [[a, b], [barb(.6), b], [b, barb(-.6)]];
  };
  const waves = (cx, cy, radii, ratio) => [-90, 90].flatMap(side => radii.map(r =>
    arc(cx, cy, r, r * ratio, (side < 0 ? 180 : 0) - 40, (side < 0 ? 180 : 0) + 40, 8)));
  const full = round(0, 0, 1, 1);

  return {
    router: { name: 'Router', w: 90, h: 90, body: ring(.5, .5, .5),
      lines: [...arrow([.5, .42], [.5, .12]), ...arrow([.5, .58], [.5, .88]), ...arrow([.42, .5], [.12, .5]), ...arrow([.58, .5], [.88, .5])] },
    switch: { name: 'Switch', w: 120, h: 64, body: round(0, 0, 1, 1, .12),
      lines: [...arrow([.2, .32], [.8, .32], .11), ...arrow([.8, .68], [.2, .68], .11)] },
    l3switch: { name: 'Layer 3 switch', w: 130, h: 64, body: round(0, 0, 1, 1, .12),
      lines: [ring(.2, .5, .11, .25), ...arrow([.2, .4], [.2, .26], .05), ...arrow([.2, .6], [.2, .74], .05), ...arrow([.16, .5], [.1, .5], .05), ...arrow([.24, .5], [.3, .5], .05),
        ...arrow([.46, .32], [.9, .32], .1), ...arrow([.9, .68], [.46, .68], .1)] },
    firewall: { name: 'Firewall', w: 90, h: 84, body: round(0, 0, 1, 1, .08),
      lines: [[[0, .33], [1, .33]], [[0, .67], [1, .67]], [[.33, 0], [.33, .33]], [[.67, 0], [.67, .33]],
        [[.5, .33], [.5, .67]], [[.33, .67], [.33, 1]], [[.67, .67], [.67, 1]]] },
    ap: { name: 'Access point', w: 90, h: 80, body: round(.08, .66, .84, .34, .12), hull: full,
      lines: [[[.5, .66], [.5, .34]], ring(.5, .28, .05, .06), ...waves(.5, .28, [.2, .34], 1.1), ring(.25, .83, .035, .06), ring(.42, .83, .035, .06)] },
    controller: { name: 'Wireless controller', w: 120, h: 80, body: round(0, .36, 1, .64, .1), hull: full,
      lines: [[[.5, .36], [.5, .2]], ring(.5, .16, .03, .045), ...waves(.5, .16, [.12, .22], 1),
        [[.14, .56], [.86, .56]], [[.14, .8], [.86, .8]], [[.32, .49], [.32, .63]], [[.66, .73], [.66, .87]]] },
    server: { name: 'Server', w: 68, h: 100, body: round(0, 0, 1, 1, .1),
      lines: [[[0, .34], [1, .34]], [[0, .67], [1, .67]],
        ...[.17, .5, .83].flatMap(y => [[[.18, y], [.58, y]], ring(.8, y, .05, .035)])] },
    computer: { name: 'PC / laptop', w: 100, h: 80, body: round(.1, 0, .8, .7, .07), hull: full,
      lines: [[[.5, .7], [.5, .88]], round(.24, .88, .52, .12, .05)] },
    cloud: { name: 'Cloud / internet', w: 140, h: 90, lines: [],
      body: [...arc(.24, .66, .24, .3, 90, 250), ...arc(.36, .37, .22, .3, 175, 300), ...arc(.62, .34, .23, .34, 230, 350),
        ...arc(.77, .65, .23, .31, 280, 450), [.24, .96]] },
  };
})();
const isDevice = el => Object.hasOwn(DEVICES, el.type);
/* A unit-square path placed into an element's box. */
const fitTo = (el, path) => path.map(([x, y]) => [el.x + x * el.w, el.y + y * el.h]);
