const $ = id => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');

const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const TOOLS = [
  ['select', 'V', 'M5 3l14 8-6 1.5L10 19z'],
  ['hand', 'H', 'M8 12V5.5a1.5 1.5 0 013 0V11V4.5a1.5 1.5 0 013 0V11V6a1.5 1.5 0 013 0v8c0 4-2.5 7-6 7-3 0-4-1.5-7-7-1-2 1-3 2.5-1L8 15z'],
  ['rounded', 'R', 'M8 6h9a4 4 0 014 4v4a4 4 0 01-4 4H7a4 4 0 01-4-4v-4a4 4 0 014-4z'],
  ['diamond', 'D', 'M12 3l9 9-9 9-9-9z'],
  ['ellipse', 'O', 'M3 12a9 7 0 1018 0a9 7 0 10-18 0'],
  ['arrow', 'A', 'M5 19L19 5M9 5h10v10'],
  ['line', 'L', 'M5 19L19 5'],
  ['pen', 'P', 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3'],
  ['text', 'T', 'M5 6V4h14v2M12 4v16M9 20h6'],
  ['laser', 'K', 'M4 20l8-8M15 9m-2 0a2 2 0 104 0a2 2 0 10-4 0M15 3v2M21 9h-2M19.5 4.500l-1.500 1.500M10.500 4.500L12 6M19.500 13.500L18 12'],
  ['eraser', 'E', 'M4 16l9-10 7 6-7 8H8zM9 11l7 6M13 20h7'],
];
const ICONS = {
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', compress: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  present: 'M3 4h18v12H3zM12 16v4M8 20h8M9 8.500l5 2.500-5 2.500z',
  snap: 'M8 3v18M16 3v18M3 8h18M3 16h18',
  tidy: 'M4 6h16M7 12h10M10 18h4',
  arrange: 'M5 4h5v4H5zM14 16h5v4h-5zM10 6h4a3 3 0 013 3v7', down: 'M12 4v14M7 13l5 5 5-5', right: 'M4 12h14M13 7l5 5-5 5',
  menu: 'M4 7h16M4 12h16M4 17h16', undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  copy: 'M9 9h10v11H9zM5 15V5a1 1 0 011-1h10', trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', download: 'M12 4v11M7 10l5 5 5-5M5 20h14', upload: 'M12 20V9M7 14l5-5 5 5M5 4h14',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 8.500a1 1 0 100 .01', file: 'M7 3h7l4 4v14H7zM14 3v4h4',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5',
  moon: 'M20 14.500A8 8 0 019.500 4 8 8 0 1020 14.500z', auto: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18',
  sparkle: 'M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z', bold: 'M7 5h6a3.500 3.500 0 010 7H7zM7 12h7a3.500 3.500 0 010 7H7z',
};
const LABELS = { select: 'Select', hand: 'Pan', rounded: 'Rounded rectangle', diamond: 'Diamond', ellipse: 'Ellipse', arrow: 'Arrow', line: 'Line',
  pen: 'Freehand pen', text: 'Text', laser: 'Laser pointer', eraser: 'Eraser' };
const STROKES = ['#1f2328', '#e03131', '#2f9e44', '#1971c2', '#f08c00'];
const FILLS = ['none', '#ffc9c9', '#b2f2bb', '#a5d8ff', '#ffec99'];
const WIDTHS = [2, 4, 7];

let doc, elements = [], selected = new Set(), tool = 'pen';
let style = { stroke: STROKES[0], fill: 'none', sw: WIDTHS[0], solid: false, bold: false };
let view = { x: 0, y: 0, z: 1 };            // screen = world * z + offset
let past = [], future = [];
let guides = []; // alignment lines shown while dragging
let action = null, editor = null, saveTimer = 0, dirty = false, penSeen = false, spaceHeld = false;
const pointers = new Map();
let editing = false, lastTap = null; // editing: a selection made to change one thing, then back to the pen
let smart = true;
try { smart = localStorage.getItem('sketchpad:smart') !== 'off'; } catch {}

/* ---------- theme: follow the device, or force light or dark ---------- */
const THEMES = ['auto', 'light', 'dark'], THEME_ICONS = { auto: 'Auto', light: 'Light', dark: 'Dark' };
let themeSetting = 'auto';
try { themeSetting = THEMES.includes(localStorage.getItem('sketchpad:theme')) ? localStorage.getItem('sketchpad:theme') : 'auto'; } catch {}
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  Theme.dark = themeSetting === 'dark' || (themeSetting === 'auto' && darkQuery.matches);
  document.documentElement.dataset.theme = Theme.dark ? 'dark' : 'light';
  const b = $('theme');
  b.innerHTML = icon(ICONS[themeSetting === 'auto' ? 'auto' : themeSetting === 'light' ? 'sun' : 'moon']);
  b.dataset.tip = `Theme: ${themeSetting}`; b.setAttribute('aria-label', `Theme: ${themeSetting}`);
  if (typeof render === 'function' && doc) render();
}
darkQuery.addEventListener?.('change', applyTheme);

/* ---------- documents ---------- */
function openDoc(next) {
  finishText();
  doc = next;
  elements = cleanElements(doc.elements);
  selected.clear(); past = []; future = []; action = null; dirty = false;
  view = { x: 0, y: 0, z: 1 };
  if (elements.length) {
    const b = drawnBounds(elements);
    view.z = Math.max(.1, Math.min(1, (innerWidth - 80) / (b.w || 1), (innerHeight - 260) / (b.h || 1)));
    view.x = innerWidth / 2 - (b.x + b.w / 2) * view.z;
    view.y = innerHeight / 2 - (b.y + b.h / 2) * view.z;
  }
  $('name').value = doc.name;
  Store.current = doc.id;
  render(); refresh();
}
function blankDoc(name) { return { id: newId(), name, elements: [] }; }

function persist() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  dirty = false;
  doc.elements = elements;
  const kept = Store.save(doc);
  Cloud.push(doc);
  if (!kept && !Cloud.active) toast('This browser is not saving. Export a file to keep your work.');
}
function changed() { dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(persist, 400); }
setInterval(() => { if (dirty) persist(); }, 4000); // a backstop, in case a change was never flagged

/* ---------- history ---------- */
const snapshot = () => JSON.stringify(elements);
function commit(before) {
  elements = reflow(elements);
  if (before === snapshot()) return;
  past.push(before);
  if (past.length > 100) past.shift();
  future = [];
  changed(); refresh();
}
function travel(from, to) {
  finishText();
  if (action || !from.length) return;
  to.push(snapshot());
  elements = JSON.parse(from.pop());
  selected.clear(); changed(); render(); refresh();
}
function removeSelected() {
  if (!selected.size) return;
  const before = snapshot();
  elements = elements.filter(e => !selected.has(e.id));
  selected.clear(); commit(before); render(); refresh();
}
/* Copies of `list`, shifted. Bindings follow the copies; those to shapes left behind are dropped. */
function copyOf(list, dx, dy) {
  const ids = new Map(list.map(e => [e.id, newId()]));
  return list.map(e => {
    const b = bounds(e), moved = mapElement(e, b, { ...b, x: b.x + dx, y: b.y + dy });
    const bind = e.bind?.map(end => end && ids.has(end.id) ? { ...end, id: ids.get(end.id) } : null);
    return { ...moved, id: ids.get(e.id), ...(e.bind && { bind }) };
  });
}
function add(copies) {
  const before = snapshot();
  elements.push(...copies);
  edit(new Set(copies.map(e => e.id)));
  commit(before); render(); refresh();
}
function duplicate() {
  if (selected.size) add(copyOf(picked(), 20, 20));
}

const CLIP = 'sketchpad:clipboard';
let clip = null, pointer = null; // pointer: where the mouse last was, so that paste lands there
function clipboard() {
  try { return cleanElements(JSON.parse(localStorage.getItem(CLIP) ?? clip)); } catch { return cleanElements(JSON.parse(clip || '[]')); }
}
function copySelected() {
  if (!selected.size) return;
  clip = JSON.stringify(picked());
  try { localStorage.setItem(CLIP, clip); } catch {}
  toast('Copied');
}
function cutSelected() { copySelected(); removeSelected(); }
function paste(at = pointer) {
  const list = clipboard();
  if (!list.length) return toast('Nothing to paste yet.');
  const b = unionBounds(list);
  const [x, y] = at ? [(at.x - view.x) / view.z, (at.y - view.y) / view.z]
    : [(innerWidth / 2 - view.x) / view.z, (innerHeight / 2 - view.y) / view.z];
  add(copyOf(list, x - b.x - b.w / 2, y - b.y - b.h / 2));
}
function reorder(toFront) {
  if (!selected.size) return;
  const before = snapshot(), chosen = picked(), rest = elements.filter(e => !selected.has(e.id));
  elements = toFront ? [...rest, ...chosen] : [...chosen, ...rest];
  commit(before); render(); refresh();
}
const picked = () => elements.filter(e => selected.has(e.id));

/* ---------- text size ---------- */
const hasText = el => el.type === 'text' || (canLabel(el) && !!el.text);
let sizing = null, scrolled = 0;

function resizeText(steps) {
  const list = picked().filter(hasText);
  if (!list.length || action || editor) return;
  const before = snapshot();
  replace(list.map(el => {
    const size = Math.max(10, Math.min(120, el.size + steps * 2)), next = { ...el, size };
    if (el.type !== 'text') return next;
    const a = localBounds(el), b = localBounds(next); // grow around the middle, not the corner
    return { ...next, x: el.x + (a.w - b.w) / 2, y: el.y + (a.h - b.h) / 2 };
  }));
  if (before === snapshot()) return;
  // A run of small steps, such as one swipe, is a single undo.
  const same = sizing && performance.now() - sizing.time < 600 && past[past.length - 1] === sizing.before &&
    sizing.ids === [...selected].join();
  if (same) { future = []; changed(); } else commit(before);
  sizing = { time: performance.now(), before: past[past.length - 1], ids: [...selected].join() };
  render(); refresh();
}

/* Bold applies to the text being typed, else to what is selected, and to text made afterwards. */
function toggleBold() {
  if (editor) {
    const { el, fit, id } = editor;
    style.bold = el.bold = !el.bold; // `el` is the element being typed into
    elements = elements.map(e => e.id === id ? el : e);
    fit(); render(); refresh();
  } else {
    const written = picked().filter(hasText);
    applyStyle({ bold: !(written[0] || style).bold });
  }
}

/* ---------- rendering ---------- */
function resize() {
  const r = devicePixelRatio || 1;
  canvas.width = innerWidth * r; canvas.height = innerHeight * r;
  Laser.resize();
  render();
}
const isPath = el => PATHS.includes(el.type);
const turnable = list => list.length === 1 && !isPath(list[0]); // one box or text: handles turn with it

function handles() {
  const list = picked();
  if (!list.length || tool !== 'select') return [];
  const rotator = () => {
    const only = list[0];
    if (turnable(list)) {
      const b = localBounds(only), c = centerOf(b);
      const [x, y] = rotatePoint([c[0], b.y - 32 / view.z], c, only.angle || 0);
      return { x, y, rotate: true };
    }
    if (list.length === 1 && only.type !== 'pen') { // beside the middle of a line, clear of its ends
      const a = only.points[0], z = only.points[only.points.length - 1];
      const length = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
      let nx = -(z[1] - a[1]) / length, ny = (z[0] - a[0]) / length;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const path = trace(only), mid = resample(path, 3)[1];
      return { x: mid[0] + nx * 40 / view.z, y: mid[1] + ny * 40 / view.z, rotate: true };
    }
    const b = unionBounds(list);
    return { x: b.x + b.w / 2, y: b.y - 32 / view.z, rotate: true };
  };
  if (list.length === 1 && (list[0].type === 'line' || list[0].type === 'arrow')) {
    const points = list[0].points, out = points.map(([x, y], i) => ({ x, y, end: i }));
    if (points.length === 2) { // drag the middle to bend a straight one
      const [a, b] = points;
      out.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, bend: true });
    }
    const label = list[0].text && labelBox(list[0]);
    if (label) for (const h of out) { // a middle handle moves below the label instead of covering it
      if (h.end === 0 || h.end === points.length - 1 || h.x < label.x || h.x > label.x + label.w ||
          h.y < label.y || h.y > label.y + label.h) continue;
      h.lift = label.y + label.h + 8 / view.z - h.y;
      h.y += h.lift;
    }
    for (const end of [0, 1]) { // a button just past each end adds or removes its head
      const t = tipOf(list[0], end);
      out.push({ x: t.x + t.dx * 34 / view.z, y: t.y + t.dy * 34 / view.z, toggle: end, dx: t.dx, dy: t.dy, on: hasHead(list[0], end) });
    }
    return [...out, rotator()];
  }
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  if (turnable(list)) return [...cornersOf(list[0]).map(([x, y], i) => ({ x, y, cx: corners[i][0], cy: corners[i][1] })), rotator()];
  const b = unionBounds(list);
  return [...corners.map(([cx, cy]) => ({ x: b.x + cx * b.w, y: b.y + cy * b.h, cx, cy })), rotator()];
}
function render() {
  const r = devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = Theme.paper(); ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (view.z >= .3) { // a faint dot grid that moves and scales with the drawing
    let step = 24 * view.z;
    while (step < 14) step *= 2;
    ctx.fillStyle = Theme.dark ? '#2b2f37' : '#d5d9e0';
    const dot = Math.max(1, Math.round(1.4 * r)), s = step * r, ox = ((view.x * r) % s + s) % s, oy = ((view.y * r) % s + s) % s;
    for (let x = ox; x < canvas.width; x += s) for (let y = oy; y < canvas.height; y += s) ctx.fillRect(Math.round(x - dot / 2), Math.round(y - dot / 2), dot, dot);
  }
  ctx.setTransform(r * view.z, 0, 0, r * view.z, r * view.x, r * view.y);
  for (const el of elements) {
    if (editor?.id !== el.id) drawElement(ctx, el);
    // While typing, the text box stands in for the label; a line keeps its gap the size of what is typed.
    else if (el.type !== 'text') drawElement(ctx, { ...el, text: editor.area.value, size: editor.el.size, bold: editor.el.bold, hideText: true });
  }
  drawNames(ctx, elements.filter(el => el.id !== editor?.id));
  if (guides.length) { // alignment lines
    ctx.save();
    ctx.strokeStyle = '#e64980'; ctx.lineWidth = 1 / view.z; ctx.setLineDash([5 / view.z, 3 / view.z]);
    ctx.beginPath();
    for (const g of guides) { ctx.moveTo(g.x1, g.y1); ctx.lineTo(g.x2, g.y2); }
    ctx.stroke();
    ctx.restore();
  }
  const z = view.z;
  ctx.strokeStyle = '#3b5bdb'; ctx.lineWidth = 1 / z;
  if (selected.size) {
    const list = picked(), b = unionBounds(list);
    ctx.setLineDash([5 / z, 4 / z]);
    if (turnable(list)) {
      ctx.beginPath(); cornersOf(list[0]).forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.stroke();
    } else ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.setLineDash([]);
    for (const h of handles()) {
      ctx.fillStyle = h.on ? '#3b5bdb' : Theme.paper();
      ctx.beginPath(); ctx.arc(h.x, h.y, (h.toggle === undefined ? 6 : 11) / z, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (h.rotate) { // a small curved arrow marks the rotate handle
        ctx.beginPath(); ctx.arc(h.x, h.y, 3.5 / z, -.3, Math.PI * 1.5); ctx.stroke();
      }
      if (h.toggle === undefined) continue;
      const a = Math.atan2(h.dy, h.dx), r = 6 / z;
      ctx.beginPath();
      [2.3, 0, -2.3].forEach((d, i) => ctx[i ? 'lineTo' : 'moveTo'](h.x + r * Math.cos(a + d), h.y + r * Math.sin(a + d)));
      ctx.strokeStyle = h.on ? '#fff' : '#3b5bdb'; ctx.lineWidth = 2 / z; ctx.stroke();
      ctx.strokeStyle = '#3b5bdb'; ctx.lineWidth = 1 / z;
    }
  }
  if (action?.kind === 'marquee') {
    const m = action.box;
    ctx.fillStyle = '#3b5bdb18'; ctx.fillRect(m.x, m.y, m.w, m.h); ctx.strokeRect(m.x, m.y, m.w, m.h);
  }
}

/* ---------- pointer input ---------- */
const world = e => [(e.clientX - view.x) / view.z, (e.clientY - view.y) / view.z];
const itemAt = (x, y) => topHit(x, y) || textTarget(x, y);
const boxBetween = (ax, ay, bx, by) => ({ x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });
const topHit = (x, y) => elements.findLast(el => hits(el, x, y, 8 / view.z));
// For typing, anywhere inside a shape counts, even when it has no fill.
const textTarget = (x, y) => elements.findLast(el => el.type === 'text' ? hits(el, x, y, 8 / view.z)
  : LINKS.includes(el.type) ? hits(el, x, y, 10 / view.z)
  : BOXES.includes(el.type) && inside(...unrotate(el, x, y), outline(el)));

function zoomAt(cx, cy, z) {
  z = Math.max(.1, Math.min(8, z));
  view.x = cx - (cx - view.x) * z / view.z;
  view.y = cy - (cy - view.y) * z / view.z;
  view.z = z;
  render(); refresh();
}
/* Tidy up: line up and even out what is selected, or everything. One undo step. */
function tidyUp() {
  finishText();
  const before = snapshot();
  elements = reflow(Tidy.run(elements, selected.size ? new Set(selected) : null));
  if (snapshot() === before) return toast('Already tidy.');
  commit(before); render(); refresh();
  toast('Tidied up.', 'Undo', () => travel(past, future));
}

/* Arrange as a flow: connected shapes go into layers, top to bottom or left to right. One undo step. */
function arrangeFlow(direction) {
  finishText();
  const before = snapshot(), result = Arrange.run(elements, selected.size ? new Set(selected) : null, direction);
  if (!result) return toast('Connect some shapes with arrows first. An arrow must start and end on a shape.');
  elements = reflow(result);
  if (snapshot() === before) return toast('Already arranged.');
  commit(before);
  const b = drawnBounds(elements), z = view.z;
  const out = b.x * z + view.x < 20 || b.y * z + view.y < 70 || (b.x + b.w) * z + view.x > innerWidth - 20 || (b.y + b.h) * z + view.y > innerHeight - 80;
  if (out) { // bring the whole result into view
    view.z = Math.max(.1, Math.min(1, (innerWidth - 80) / (b.w || 1), (innerHeight - 260) / (b.h || 1)));
    view.x = innerWidth / 2 - (b.x + b.w / 2) * view.z; view.y = innerHeight / 2 - (b.y + b.h / 2) * view.z;
  }
  render(); refresh();
  toast('Arranged.', 'Undo', () => travel(past, future));
}
const arrangeMenu = $('arrangeMenu');
function toggleArrange() {
  if (!arrangeMenu.hidden) { arrangeMenu.hidden = true; return; }
  finishText(); closeMenu(); $('network').hidden = true; closeExport();
  arrangeMenu.hidden = false;
  const r = $('arrange').getBoundingClientRect(), w = arrangeMenu.offsetWidth;
  Object.assign(arrangeMenu.style, { top: 'auto', bottom: innerHeight - r.top + 8 + 'px', right: 'auto',
    left: Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px', transformOrigin: 'bottom center' });
}
$('arrange').onclick = toggleArrange;
for (const b of arrangeMenu.querySelectorAll('[data-dir]')) b.onclick = () => { arrangeMenu.hidden = true; arrangeFlow(b.dataset.dir); };
document.addEventListener('pointerdown', e => { if (!arrangeMenu.hidden && !e.target.closest('#arrangeMenu, #arrange')) arrangeMenu.hidden = true; }, true);

/* A dragged point, pulled onto the lines of other shapes when it comes close. */
function snapped(x, y, e, skip) {
  guides = [];
  if (!Snap.on || e.altKey) return [x, y];
  action.snapTo ??= Snap.targets(elements, skip);
  const s = Snap.point(x, y, action.snapTo, 6 / view.z);
  guides = s.guides;
  return [s.x, s.y];
}
function cancelAction() {
  if (action?.before) elements = JSON.parse(action.before);
  action = null; guides = [];
}
const touches = () => [...pointers.values()].filter(p => p.type === 'touch');
function pinchState() {
  const [a, b] = touches();
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
}

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (editor) { finishText(); return; }
  $('drawer').hidden = true;
  $('network').hidden = true;
  closeMenu();
  document.activeElement?.blur();
  if (e.pointerType === 'pen') penSeen = true;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  if (touches().length === 2 && action?.pointerType !== 'pen') { lastTap = null; cancelAction(); action = { kind: 'pinch', last: pinchState() }; render(); return; }
  if (action) return;

  const [x, y] = world(e);
  const base = { id: e.pointerId, pointerType: e.pointerType, x, y, sx: e.clientX, sy: e.clientY, time: e.timeStamp, far: 0 };
  if (tool === 'laser' && e.button === 0 && !spaceHeld && !(penSeen && e.pointerType === 'touch')) {
    action = { ...base, kind: 'laser' };
    Laser.add([x, y], true);
    return;
  }
  // Pressing outside a selection made for editing goes straight back to the pen.
  if (tool === 'select' && editing && e.button === 0 && !spaceHeld && !(penSeen && e.pointerType === 'touch') &&
      !handleAt(e, x, y) && !topHit(x, y) && !insideSelection(x, y)) {
    setTool('pen');
    base.leaving = true;
  }
  // Once a stylus has been used, a finger only pans, so a resting palm cannot draw.
  if (tool === 'hand' || spaceHeld || e.button === 1 || (penSeen && e.pointerType === 'touch'))
    action = { ...base, kind: 'pan', vx: view.x, vy: view.y };
  else if (e.button !== 0) return;
  else if (tool === 'select') startSelect(e, base);
  else if (tool === 'eraser') { action = { ...base, kind: 'erase', before: snapshot() }; erase(x, y); }
  else if (tool === 'text') action = { ...base, kind: 'text' };
  else {
    const el = { id: newId(), seed: newSeed(), type: tool, ...style, size: 24, text: '' };
    if (isDevice(el)) el.size = 18;
    if (PATHS.includes(tool)) el.points = tool === 'pen' ? [[x, y]] : [[x, y], [x, y]];
    else {
      let [sx, sy] = [x, y]; // a new shape's first corner lines up with the others too
      if (!isDevice(el) && Snap.on && !e.altKey) ({ x: sx, y: sy } = Snap.point(x, y, Snap.targets(elements, new Set()), 6 / view.z));
      Object.assign(el, { x: sx, y: sy, w: 0, h: 0 });
      base.x = sx; base.y = sy;
    }
    action = { ...base, kind: 'create', el, before: snapshot() };
    selected.clear();
    elements.push(el);
  }
  render();
});

function handleAt(e, x, y) {
  const near = h => Math.hypot(h.x - x, h.y - y);
  return handles().filter(h => near(h) <= (e.pointerType === 'mouse' ? (h.toggle === undefined ? 9 : 12) : 20) / view.z)
    .sort((a, b) => near(a) - near(b))[0];
}
function insideSelection(x, y) {
  if (!selected.size) return false;
  const list = picked();
  if (turnable(list)) return inside(x, y, cornersOf(list[0]));
  const b = unionBounds(list);
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

/* A line being moved by itself lets go of shapes that are not moving with it. A dragged end lets go too. */
function detach(el, handle) {
  if (!el.bind) return el;
  if (handle?.bend) return el;
  const bind = el.bind.map((b, end) => !b || (handle?.end !== undefined ? (end ? handle.end !== 0 : handle.end === 0) : !selected.has(b.id)) ? null : b);
  return { ...el, bind };
}

function startSelect(e, base) {
  const { x, y } = base;
  base.had = selected.size > 0;
  const handle = handleAt(e, x, y);
  if (handle && handle.toggle !== undefined) {
    const before = snapshot(), [line] = picked(), heads = [hasHead(line, 0), hasHead(line, 1)];
    heads[handle.toggle] = !heads[handle.toggle];
    replace([setHeads(line, ...heads)]);
    commit(before);
    return;
  }
  if (handle) {
    const from = unionBounds(picked());
    action = { ...base, kind: handle.rotate ? 'rotate' : handle.bend ? 'bend' : handle.end === undefined ? 'resize' : 'endpoint',
      handle, before: snapshot(), from, originals: picked().map(o => detach(o, handle)),
      pivot: turnable(picked()) ? centerOf(localBounds(picked()[0])) : centerOf(from) };
    return;
  }
  let hit = topHit(x, y);
  if (!hit && !e.shiftKey && insideSelection(x, y)) hit = picked()[0];
  if (!hit) {
    if (!e.shiftKey) selected.clear();
    action = { ...base, kind: 'marquee', box: { x, y, w: 0, h: 0 }, keep: new Set(selected), had: !!base.had };
  } else {
    if (e.shiftKey && selected.has(hit.id)) selected.delete(hit.id);
    else {
      if (!e.shiftKey && !selected.has(hit.id)) selected.clear();
      selected.add(hit.id);
    }
    if (selected.size) action = { ...base, kind: 'move', before: snapshot(), from: unionBounds(picked()), originals: picked().map(o => detach(o)) };
  }
  refresh();
}

function erase(x, y) {
  const hit = topHit(x, y);
  if (hit) elements = elements.filter(e => e !== hit);
}
const replace = list => {
  const byId = new Map(list.map(e => [e.id, e]));
  elements = elements.map(e => byId.get(e.id) || e);
};

canvas.addEventListener('pointerleave', () => { pointer = null; if (!action) Laser.point(null); });
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') pointer = { x: e.clientX, y: e.clientY };
  const p = pointers.get(e.pointerId);
  if (p) { p.x = e.clientX; p.y = e.clientY; }
  if (tool === 'laser' && !action && e.pointerType !== 'touch') Laser.point(world(e)); // the dot follows a hovering mouse
  if (!action) return;
  if (action.kind === 'pinch') {
    if (touches().length < 2) return;
    const now = pinchState(), last = action.last;
    view.x += now.cx - last.cx; view.y += now.cy - last.cy;
    action.last = now;
    return zoomAt(now.cx, now.cy, view.z * now.d / last.d);
  }
  if (e.pointerId !== action.id) return;
  action.far = Math.max(action.far, Math.hypot(e.clientX - action.sx, e.clientY - action.sy));
  let [x, y] = world(e);
  const dx = x - action.x, dy = y - action.y, { el } = action;
  switch (action.kind) {
    case 'pan':
      view.x = action.vx + e.clientX - action.sx; view.y = action.vy + e.clientY - action.sy; break;
    case 'create':
      if (el.type === 'pen') for (const c of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) el.points.push(world(c));
      else if (el.points) el.points[1] = e.shiftKey ? snapAngle(action.x, action.y, x, y) : [x, y];
      else {
        if (!isDevice(el)) [x, y] = snapped(x, y, e, new Set([el.id]));
        if (isDevice(el)) {
          const { w, h } = DEVICES[el.type], scale = Math.max(Math.abs(dx) / w, Math.abs(dy) / h);
          x = action.x + w * scale * (Math.sign(dx) || 1); y = action.y + h * scale * (Math.sign(dy) || 1);
        } else if (e.shiftKey) { const s = Math.max(Math.abs(dx), Math.abs(dy)); x = action.x + s * (Math.sign(dx) || 1); y = action.y + s * (Math.sign(dy) || 1); }
        Object.assign(el, boxBetween(action.x, action.y, x, y));
      }
      break;
    case 'move':
      if (Math.hypot(e.clientX - action.sx, e.clientY - action.sy) < 3 && !action.moved) return;
      action.moved = true;
      let mx = dx, my = dy;
      guides = [];
      if (Snap.on && !e.altKey) {
        action.snapTo ??= Snap.targets(elements, selected);
        const s = Snap.move({ ...action.from, x: action.from.x + dx, y: action.from.y + dy }, action.snapTo, 6 / view.z);
        mx += s.dx; my += s.dy; guides = s.guides;
      }
      replace(action.originals.map(o => mapElement(o, action.from, { ...action.from, x: action.from.x + mx, y: action.from.y + my })));
      break;
    case 'rotate': {
      const [cx, cy] = action.pivot, only = action.originals.length === 1 && action.originals[0];
      let delta = Math.atan2(y - cy, x - cx) - Math.atan2(action.y - cy, action.x - cx);
      const start = only && !isPath(only) ? only.angle || 0 : 0, quarter = Math.PI / 2;
      let total = start + delta;
      if (e.shiftKey) total = Math.round(total / (Math.PI / 12)) * (Math.PI / 12);
      else if (Math.abs(total - Math.round(total / quarter) * quarter) < .07) total = Math.round(total / quarter) * quarter;
      delta = total - start;
      replace(action.originals.map(o => {
        if (isPath(o)) return { ...o, points: o.points.map(p => rotatePoint(p, action.pivot, delta)) };
        const b = localBounds(o), [mx, my] = rotatePoint(centerOf(b), action.pivot, delta);
        return { ...o, x: mx - b.w / 2, y: my - b.h / 2, angle: (o.angle || 0) + delta };
      }));
      break;
    }
    case 'resize': {
      const { handle } = action, only = action.originals[0];
      if (turnable(action.originals)) { // work in the shape's own, unturned frame
        const from = localBounds(only), c = centerOf(from), angle = only.angle || 0;
        const [px, py] = rotatePoint(angle ? [x, y] : snapped(x, y, e, selected), c, -angle);
        const to = boxBetween(from.x + (1 - handle.cx) * from.w, from.y + (1 - handle.cy) * from.h, px, py);
        to.w = Math.max(to.w, 4); to.h = Math.max(to.h, 4);
        const next = mapElement({ ...only, angle: 0 }, from, to), size = localBounds(next);
        const [mx, my] = rotatePoint(centerOf({ ...size, x: to.x, y: to.y }), c, angle);
        replace([{ ...next, angle, x: mx - size.w / 2, y: my - size.h / 2 }]);
        break;
      }
      const { from } = action;
      const ax = from.x + (1 - handle.cx) * from.w, ay = from.y + (1 - handle.cy) * from.h; // fixed corner
      const [sx, sy] = snapped(x, y, e, selected);
      const to = boxBetween(ax, ay, sx, sy);
      to.w = Math.max(to.w, 4); to.h = Math.max(to.h, 4);
      replace(action.originals.map(o => mapElement(o, from, to)));
      break;
    }
    case 'endpoint': {
      const o = action.originals[0], points = o.points.map(q => [...q]);
      const other = points[action.handle.end ? action.handle.end - 1 : 1];
      points[action.handle.end] = e.shiftKey ? snapAngle(...other, x, y) : [x, y - (action.handle.lift || 0)];
      replace([{ ...o, points }]);
      break;
    }
    case 'bend': {
      const o = action.originals[0], [a, b] = o.points;
      replace([{ ...o, curve: true, points: [a, [x, y - (action.handle.lift || 0)], b] }]);
      break;
    }
    case 'marquee':
      action.box = boxBetween(action.x, action.y, x, y);
      selected = new Set(action.keep);
      for (const item of elements) {
        const b = bounds(item), m = action.box;
        if (b.x >= m.x && b.y >= m.y && b.x + b.w <= m.x + m.w && b.y + b.h <= m.y + m.h) selected.add(item.id);
      }
      break;
    case 'erase': erase(x, y); break;
    case 'laser': Laser.add([x, y]); return;
  }
  if (['move', 'resize', 'rotate', 'endpoint', 'bend'].includes(action.kind)) elements = reflow(elements);
  render();
});

function snapAngle(ax, ay, x, y) {
  const step = Math.PI / 4, a = Math.round(Math.atan2(y - ay, x - ax) / step) * step, d = Math.hypot(x - ax, y - ay);
  return [ax + Math.cos(a) * d, ay + Math.sin(a) * d];
}

function release(e) {
  pointers.delete(e.pointerId);
  if (!action) return;
  if (action.kind === 'pinch') { if (touches().length < 2) action = null; return; }
  if (e.pointerId !== action.id) return;
  if (e.type === 'pointercancel') { cancelAction(); render(); return; }
  const done = action;
  action = null; guides = [];
  if (done.kind === 'laser') { if (e.pointerType !== 'mouse') Laser.point(null); lastTap = null; return; }
  if (done.kind === 'create' && isDevice(done.el) && (done.far < (e.pointerType === 'mouse' ? 5 : 10))) {
    const { w, h } = DEVICES[done.el.type];
    Object.assign(done.el, { x: done.x - w / 2, y: done.y - h / 2, w, h });
    lastTap = null;
    commit(done.before); edit(done.el.id);
    return;
  }
  if (isTap(done, e)) return tapped(done);
  lastTap = null;
  if (done.kind === 'endpoint') {
    const [line] = done.originals, last = line.points.length - 1;
    const end = done.handle.end === 0 ? 0 : done.handle.end === last ? 1 : null; // not for a middle point
    if (end !== null) replace([attach(picked()[0], elements, view.z, [end])]);
  }
  if (done.kind === 'create' && isLink(done.el)) replace([attach(done.el, elements, view.z)]);
  if (done.kind === 'create') {
    const b = bounds(done.el);
    if (done.el.type !== 'pen' && Math.hypot(b.w, b.h) * view.z < 5) elements = elements.filter(x => x.id !== done.el.id);
    else if (done.el.type !== 'pen') edit(done.el.id);
  }
  if (done.kind === 'text') editText(textTarget(done.x, done.y), done.x, done.y);
  if (smart && done.kind === 'create' && done.el.type === 'pen') tidy(done.el, done.before);
  else if (done.before) commit(done.before);
  render(); refresh();
}
/* Smart draw keeps shapes only: a stroke becomes one, or is removed. */
function tidy(stroke, before) {
  // Is this a head for a line or arrow already on the canvas? Take the end it fits best.
  let best = null;
  for (const line of elements) {
    if (line === stroke || (line.type !== 'line' && line.type !== 'arrow')) continue;
    const match = arrowHead(trace(line), stroke.points, view.z);
    if (match && (!best || match.score <= best.score)) best = { ...match, line };
  }
  if (best) {
    const { line, end } = best;
    elements = elements.filter(e => e !== stroke);
    if (!hasHead(line, end)) replace([setHeads(line, end === 0 || hasHead(line, 0), end === 1 || hasHead(line, 1))]);
  } else {
    const shape = recognize(stroke.points, view.z);
    const { points, ...keep } = stroke;
    if (shape) replace([isLink(shape) ? attach({ ...keep, ...shape }, elements, view.z) : { ...keep, ...shape }]);
    else {
      elements = elements.filter(e => e !== stroke);
      const b = bounds(stroke);
      if (Math.hypot(b.w, b.h) * view.z > 10) toast('Shape not recognised. Try drawing it again.');
    }
  }
  commit(before);
}
function setSmart(on) {
  smart = on;
  try { localStorage.setItem('sketchpad:smart', on ? 'on' : 'off'); } catch {}
  if (on) setTool('pen'); else refresh();
  toast(on ? 'Smart draw on: only recognised shapes are kept' : 'Smart draw off');
}
/* ---------- clicks: two select, three type ---------- */
const isTap = (done, e) => !['text', 'erase', 'pan'].includes(done.kind) || (done.kind === 'pan' && penSeen && tool !== 'hand')
  ? done.far < (e.pointerType === 'mouse' ? 5 : 10) && e.timeStamp - done.time < 350 &&
    !['resize', 'rotate', 'endpoint'].includes(done.kind) && tool !== 'eraser'
  : false;

function edit(ids) {
  setTool('select');
  selected = new Set(typeof ids === 'string' ? [ids] : ids);
  editing = true;
  render(); refresh();
}

function tapped(done) {
  const again = lastTap && done.time - lastTap.time < 450 && Math.hypot(done.sx - lastTap.sx, done.sy - lastTap.sy) < 24;
  const count = again ? lastTap.count + 1 : 1;
  const tap = { time: done.time, sx: done.sx, sy: done.sy, count, dot: again ? lastTap.dot : null };
  if (done.kind === 'create') {
    elements = elements.filter(el => el !== done.el);
    // With Smart draw off, a single click still makes a dot. A second click takes it back.
    if (count === 1 && !smart && !done.leaving && done.el.type === 'pen') {
      elements.push(done.el); commit(done.before); tap.dot = done.el.id;
    }
  } else if (done.before) elements = JSON.parse(done.before); // a click never nudges anything
  if (count > 1 && tap.dot) {
    elements = elements.filter(el => el.id !== tap.dot);
    past.pop(); tap.dot = null; changed();
  }
  lastTap = tap;

  const target = itemAt(done.x, done.y);
  if (count === 3) { lastTap = null; editText(target, done.x, done.y); }
  else if (count === 2 && target) edit(target.id);
  else if (done.kind === 'marquee' && done.had) setTool('pen');
  else if (done.kind === 'move' && target) { selected = new Set([target.id]); }
  render(); refresh();
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (editor) finishText();
  closeMenu();
  if (e.ctrlKey || e.metaKey) return zoomAt(e.clientX, e.clientY, view.z * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) / 100));
  // Scrolling over selected text changes its size; anywhere else it moves the canvas.
  const [x, y] = world(e);
  if (tool === 'select' && picked().some(hasText) && (insideSelection(x, y) || picked().some(el => hits(el, x, y, 8 / view.z)))) {
    const pixels = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY; // some browsers count lines
    scrolled += Math.max(-40, Math.min(40, pixels)); // one wheel notch is one step
    const steps = Math.trunc(scrolled / 40);
    if (steps) { scrolled -= steps * 40; resizeText(-steps); }
    return;
  }
  view.x -= e.deltaX; view.y -= e.deltaY; render(); Laser.redraw();
}, { passive: false });
canvas.addEventListener('contextmenu', e => { e.preventDefault(); openMenu(e.clientX, e.clientY); });
// Press and hold does the same on a tablet, where there is no right button.
canvas.addEventListener('pointerdown', e => {
  clearTimeout(holdTimer);
  if (e.pointerType === 'mouse') return;
  holdTimer = setTimeout(() => {
    if (action?.id === e.pointerId && action.far < 8 && tool !== 'hand' && tool !== 'eraser') openMenu(e.clientX, e.clientY);
  }, 550);
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => clearTimeout(holdTimer));

/* ---------- text editing ---------- */
function editText(target, x, y) {
  finishText();
  const usable = target && (target.type === 'text' || canLabel(target));
  const before = snapshot();
  let el = usable ? target : null;
  if (!el) {
    el = { id: newId(), seed: newSeed(), type: 'text', x, y: y - 15, ...style, fill: 'none', size: 24, text: '' };
    elements.push(el);
  }
  const link = LINKS.includes(el.type);
  const device = isDevice(el), outside = link || device;
  if (link && !el.text) el.size = 20;
  if (device && !el.text) el.size = 18;
  const box = BOXES.includes(el.type) && !device, area = document.createElement('textarea');
  area.className = 'editor';
  area.value = el.text;
  area.setAttribute('aria-label', 'Text');
  const fit = () => {
    const t = textSize(area.value || ' ', el.size, el.bold), w = Math.max(t.w + el.size, 40);
    const at = outside ? labelBox({ ...el, text: area.value || ' ' }) : null;
    const left = at ? at.x + at.w / 2 - w / 2 : box ? el.x + el.w / 2 - w / 2 : el.x;
    const top = at ? at.y : box ? el.y + (el.h - t.h) / 2 : el.y;
    Object.assign(area.style, {
      left: left * view.z + view.x + 'px', top: top * view.z + view.y + 'px',
      width: w * view.z + 'px', height: t.h * view.z + 'px', color: Theme.ink(el.stroke),
      font: fontOf(el.size * view.z, el.bold), lineHeight: LINE_HEIGHT, textAlign: box || outside ? 'center' : 'left',
      transform: `rotate(${el.angle || 0}rad)`,
    });
  };
  editor = { id: el.id, area, before, el, fit };
  selected.clear();
  area.addEventListener('input', () => {
    fit(); render();
    // Keep what is being typed, so a refresh in the middle of a sentence loses nothing.
    elements = elements.map(e => e.id === el.id ? { ...e, text: area.value } : e);
    changed();
  });
  area.addEventListener('blur', finishText);
  area.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'b') { ev.preventDefault(); toggleBold(); }
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey))) finishText();
  });
  document.body.append(area);
  fit(); area.focus(); render();
}
function finishText() {
  if (!editor) return;
  const { id, area, before } = editor;
  editor = null;
  const el = elements.find(e => e.id === id), text = area.value.replace(/\s+$/, '');
  area.remove();
  if (el) {
    elements = elements.map(e => e === el ? { ...el, text } : e);
    if (el.type === 'text' && !text) elements = elements.filter(e => e.id !== id);
  }
  setTool('pen');
  commit(before); render();
}

/* ---------- controls ---------- */
function setTool(next) {
  tool = next;
  $('network').hidden = true;
  editing = false;
  if (next !== 'select') selected.clear();
  if (next !== 'laser') Laser.clear();
  canvas.style.cursor = next === 'laser' ? 'none' : next === 'select' ? 'default' : next === 'hand' ? 'grab' : next === 'text' ? 'text' : 'crosshair';
  render(); refresh();
}
function applyStyle(patch) {
  finishText();
  Object.assign(style, patch);
  if (selected.size) {
    const before = snapshot();
    replace(picked().map(e => ({ ...e, ...patch })));
    commit(before); render();
  }
  refresh();
}
function refresh() {
  for (const b of $('tools').querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === tool);
  $('tools').querySelector('[data-network]').classList.toggle('on', Object.hasOwn(DEVICES, tool));
  for (const b of $('network').children) b.classList.toggle('on', b.dataset.device === tool);
  const toggle = $('tools').querySelector('.smart');
  toggle.classList.toggle('on', smart);
  toggle.setAttribute('aria-pressed', smart);
  for (const [id, prop] of [['strokes', 'stroke'], ['fills', 'fill'], ['widths', 'sw']])
    for (const b of $(id).children) b.classList.toggle('on', b.dataset.value === String((picked()[0] || style)[prop]));
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  const fillToggle = $('fillstyle').firstChild;
  if (fillToggle) {
    const on = !(picked()[0] || style).solid;
    fillToggle.classList.toggle('on', on); fillToggle.setAttribute('aria-pressed', on);
  }
  $('smaller').hidden = $('bigger').hidden = !picked().some(hasText);
  const bold = !!(editor ? editor.el : picked().find(hasText) || style).bold;
  $('bold').classList.toggle('on', bold); $('bold').setAttribute('aria-pressed', bold);
  $('snap').classList.toggle('on', Snap.on); $('snap').setAttribute('aria-pressed', Snap.on);
  $('dup').disabled = $('del').disabled = !selected.size;
  $('zoom').textContent = Math.round(view.z * 100) + '%';
}

function makeButton(parent, html, label, data, onClick) {
  const b = document.createElement('button');
  b.innerHTML = html; b.dataset.tip = label; b.setAttribute('aria-label', label.replace(/ \(.+\)$/, ''));
  Object.assign(b.dataset, data);
  b.onclick = onClick;
  parent.append(b);
}
for (const [name, key, path] of TOOLS)
  makeButton($('tools'), icon(path), `${LABELS[name]} (${key})`, { tool: name }, () => { finishText(); setTool(name); });
/* Network shapes share one toolbar button, which opens a panel to pick from. */
const deviceIcon = type => {
  const d = DEVICES[type], wide = 36, k = wide / Math.max(d.w, d.h * 1.3);
  const path = list => 'M' + list.map(([x, y]) => `${(x * d.w * k + 2).toFixed(1)} ${(y * d.h * k + 2).toFixed(1)}`).join('L');
  return `<svg viewBox="0 0 ${d.w * k + 4} ${d.h * k + 4}" width="${d.w * k + 4}" height="${d.h * k + 4}" aria-hidden="true"><path d="${[d.body, ...d.lines].map(path).join('')}"/></svg>`;
};
for (const [type, d] of Object.entries(DEVICES))
  makeButton($('network'), `${deviceIcon(type)}<span>${d.name}</span>`, d.name, { device: type }, () => { $('network').hidden = true; setTool(type); });
makeButton($('tools'), icon('M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4'), 'Network shapes (N)', { network: '' },
  () => { finishText(); closeMenu(); $('network').hidden = !$('network').hidden; });
$('tools').insertBefore($('tools').lastChild, $('tools').querySelector('[data-tool="laser"]'));
makeButton($('tools'), `${icon(ICONS.sparkle)}Smart`, 'Smart draw: turns rough shapes into clean ones (S)', {}, () => { finishText(); setSmart(!smart); });
$('tools').lastChild.className = 'smart';
// Thin dividers group the tools by purpose.
for (const before of ['[data-tool="rounded"]', '[data-tool="arrow"]', '[data-tool="pen"]', '[data-network]', '[data-tool="laser"]', '.smart']) {
  const sep = document.createElement('span'); sep.className = 'sep';
  $('tools').insertBefore(sep, $('tools').querySelector(before));
}
for (const c of STROKES) makeButton($('strokes'), `<span class="swatch" style="background:${c}"></span>`, 'Line color ' + c, { value: c }, () => applyStyle({ stroke: c }));
for (const c of FILLS) makeButton($('fills'), c === 'none' ? '<span class="swatch none"></span>' : `<span class="swatch" style="background:${c}"></span>`, c === 'none' ? 'No fill' : 'Fill ' + c, { value: c }, () => applyStyle({ fill: c }));
for (const w of WIDTHS) makeButton($('widths'), `<span style="display:inline-block;width:20px;height:${w}px;background:currentColor;vertical-align:middle;border-radius:4px"></span>`, 'Line width ' + w, { value: w }, () => applyStyle({ sw: w }));

makeButton($('fillstyle'), '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" style="vertical-align:middle"><path d="M4 9l5-5M4 15L15 4M5 20L20 5M10 21l11-11M16 21l5-5"/></svg>',
  'Scribble fill', {}, () => applyStyle({ solid: !(picked()[0] || style).solid }));

/* ---------- right-click (or press and hold) menu ---------- */
let holdTimer = 0;
const closeMenu = () => { $('menu').hidden = true; };
function openMenu(clientX, clientY) {
  if (editor || tool === 'laser') return;
  const x = (clientX - view.x) / view.z, y = (clientY - view.y) / view.z;
  const item = insideSelection(x, y) && tool === 'select' ? picked()[0] : itemAt(x, y);
  if (!item && !clipboard().length) return closeMenu();
  cancelAction(); lastTap = null;
  if (item && !(tool === 'select' && selected.has(item.id))) {
    if (tool === 'select' && !editing) selected = new Set([item.id]);
    else edit(item.id);
  }
  render(); refresh();
  const menu = $('menu');
  for (const button of menu.children) button.hidden = !item && button.id !== 'menuPaste';
  $('menuPaste').disabled = !clipboard().length;
  menu.hidden = false;
  menu.style.left = Math.max(8, Math.min(clientX, innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(clientY, innerHeight - menu.offsetHeight - 8)) + 'px';
  menu.at = { x: clientX, y: clientY };
}
for (const [id, run] of [['menuCut', cutSelected], ['menuCopy', copySelected], ['menuPaste', () => paste($('menu').at)],
  ['menuDup', duplicate], ['menuFront', () => reorder(true)], ['menuBack', () => reorder(false)]])
  $(id).onclick = () => { closeMenu(); run(); };
$('menuDel').onclick = () => {
  const back = editing;
  closeMenu(); removeSelected();
  if (back) setTool('pen');
};

$('undo').onclick = () => travel(past, future);
$('redo').onclick = () => travel(future, past);
$('dup').onclick = duplicate;
$('smaller').onclick = () => resizeText(-1);
$('bold').onpointerdown = e => e.preventDefault(); // keep the text box open while typing
$('bold').onclick = toggleBold;
$('bigger').onclick = () => resizeText(1);
$('del').onclick = removeSelected;
$('zoom').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1);
$('tidy').onclick = tidyUp;
$('snap').onclick = () => { Snap.on = !Snap.on; refresh(); toast(Snap.on ? 'Snap guides on. Hold Alt to drag freely.' : 'Snap guides off'); };
$('zoomIn').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, view.z * 1.25);
$('zoomOut').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, view.z / 1.25);

/* Icons for the fixed buttons, and a tooltip with the shortcut in place of the slow built-in one. */
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(ICONS[el.dataset.icon]);
for (const el of document.querySelectorAll('[title]')) { el.dataset.tip = el.title; el.removeAttribute('title'); }
{
  const tip = $('tip');
  let tipTimer = 0;
  const hideTip = () => { clearTimeout(tipTimer); tip.hidden = true; };
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest?.('[data-tip]');
    hideTip();
    if (!el || el.disabled) return;
    tipTimer = setTimeout(() => {
      const [, label, key] = el.dataset.tip.match(/^(.*?)(?: \((.+)\))?$/s);
      tip.replaceChildren(label);
      if (key) { const k = document.createElement('kbd'); k.textContent = key; tip.append(k); }
      tip.hidden = false;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
      tip.style.top = (r.top > innerHeight / 2 ? r.top - h - 8 : r.bottom + 8) + 'px';
    }, 400);
  });
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('pointerleave', hideTip);
}

/* Fullscreen, and Present, which also hides every toolbar. */
const root = document.documentElement, fsOn = () => document.fullscreenElement || document.webkitFullscreenElement;
const fsOk = !!(root.requestFullscreen || root.webkitRequestFullscreen) && !/iPhone|iPod/.test(navigator.userAgent);
$('fullscreen').hidden = !fsOk;
async function toggleFullscreen() {
  if (!fsOk) return toast('This browser cannot show a page fullscreen.');
  try {
    if (fsOn()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  } catch { toast('Fullscreen is not allowed in this view. Open Sketchpad in its own browser tab to use it.'); }
}
function syncFullscreen() {
  const on = !!fsOn();
  $('fullscreen').innerHTML = icon(ICONS[on ? 'compress' : 'expand']);
  $('fullscreen').dataset.tip = on ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
  $('fullscreen').setAttribute('aria-label', on ? 'Exit fullscreen' : 'Fullscreen');
  $('fullscreen').classList.toggle('on', on);
}
document.addEventListener('fullscreenchange', syncFullscreen);
document.addEventListener('webkitfullscreenchange', syncFullscreen);
$('fullscreen').onclick = toggleFullscreen;

let peekTimer = 0;
function setPresent(on) {
  finishText(); closeMenu(); $('network').hidden = true; $('drawer').hidden = true;
  root.classList.toggle('present', on); root.classList.remove('peek');
  $('exitPresent').hidden = !on; $('present').classList.toggle('on', on);
  if (on) toast('Present mode. Move to the top or bottom edge for the toolbars, Esc to exit.');
}
const presenting = () => root.classList.contains('present');
$('present').onclick = () => setPresent(!presenting());
$('exitPresent').onclick = () => setPresent(false);
// In present mode the toolbars come back while the pointer rests near the top or bottom edge.
addEventListener('pointermove', e => {
  if (!presenting() || e.pointerType === 'touch' || action) return;
  const near = e.clientY < 64 || e.clientY > innerHeight - 76;
  clearTimeout(peekTimer);
  if (near) root.classList.add('peek'); else peekTimer = setTimeout(() => root.classList.remove('peek'), 700);
});

/* Export menu */
const exportMenu = $('exportMenu'), closeExport = () => { exportMenu.hidden = true; $('exportBtn').setAttribute('aria-expanded', 'false'); };
$('exportBtn').onclick = () => {
  finishText(); closeMenu(); $('network').hidden = true;
  exportMenu.hidden = !exportMenu.hidden; $('exportBtn').setAttribute('aria-expanded', String(!exportMenu.hidden));
};
for (const id of ['png', 'save', 'open']) $(id).addEventListener('click', closeExport);
document.addEventListener('pointerdown', e => { if (!exportMenu.hidden && !e.target.closest('#exportMenu, #exportBtn')) closeExport(); }, true);

addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  const k = e.key.toLowerCase();
  closeMenu();
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z') { e.preventDefault(); e.shiftKey ? travel(future, past) : travel(past, future); }
    else if (k === 'y') { e.preventDefault(); travel(future, past); }
    else if (k === 'd') { e.preventDefault(); duplicate(); }
    else if (k === 'b') { e.preventDefault(); toggleBold(); }
    else if (k === 'c') { e.preventDefault(); copySelected(); }
    else if (k === 'x') { e.preventDefault(); cutSelected(); }
    else if (k === 'v') { e.preventDefault(); paste(); }
    else if (k === 'a') { e.preventDefault(); setTool('select'); selected = new Set(elements.map(x => x.id)); render(); refresh(); }
    return;
  }
  if (e.altKey) return;
  if (k === ' ' && !e.target.matches('button')) { e.preventDefault(); spaceHeld = true; }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); removeSelected(); }
  else if (k === '{') reorder(false);
  else if (k === '}') reorder(true);
  else if (k === '[') resizeText(-1);
  else if (k === ']') resizeText(1);
  else if (k === 's') setSmart(!smart);
  else if (k === 'n') $('network').hidden = !$('network').hidden;
  else if (k === 'a' && e.shiftKey) { e.preventDefault(); toggleArrange(); }
  else if (k === 't' && e.shiftKey) { e.preventDefault(); tidyUp(); }
  else if (k === 'g') { Snap.on = !Snap.on; refresh(); toast(Snap.on ? 'Snap guides on. Hold Alt to drag freely.' : 'Snap guides off'); }
  else if (k === 'f') { e.preventDefault(); e.shiftKey ? setPresent(!presenting()) : toggleFullscreen(); }
  else if (k === 'escape' && presenting()) setPresent(false);
  else if (k === 'escape') { arrangeMenu.hidden = true; closeExport(); $('drawer').hidden = true; $('network').hidden = true; const back = editing || tool === 'laser' ? 'pen' : 'select'; selected.clear(); setTool(back); }
  else { const t = TOOLS.find(t => t[1].toLowerCase() === k); if (t) setTool(t[0]); }
});
addEventListener('keyup', e => { if (e.key === ' ') spaceHeld = false; });
addEventListener('blur', () => { spaceHeld = false; });

/* ---------- diagram list, import and export ---------- */
function toast(message, label, run) {
  const t = $('toast');
  t.textContent = message; t.hidden = false;
  if (label) { // a message with one button, such as Undo
    const b = document.createElement('button');
    b.textContent = label; b.onclick = () => { t.hidden = true; run(); };
    t.append(b);
  }
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.hidden = true, label ? 7000 : 3500);
}
function showList() {
  persist();
  if (!Store.list().some(d => d.id === doc.id)) { dirty = true; persist(); }
  $('list').replaceChildren(...Store.list().map(d => {
    const li = document.createElement('li');
    makeButton(li, '', 'Open diagram', {}, () => { persist(); const next = Store.load(d.id); if (next) openDoc(next); $('drawer').hidden = true; });
    li.firstChild.className = 'pick' + (d.id === doc.id ? ' on' : '');
    li.firstChild.textContent = d.name;
    makeButton(li, icon(ICONS.trash), 'Delete ' + d.name, {}, function () {
      if (!this.classList.contains('confirm')) {
        this.classList.add('confirm'); this.textContent = 'Delete?';
        setTimeout(() => { this.classList.remove('confirm'); this.innerHTML = icon(ICONS.trash); }, 3000);
        return;
      }
      Store.remove(d.id); Cloud.remove(d.id);
      if (d.id === doc.id) {
        dirty = false;
        const next = Store.list().map(x => Store.load(x.id)).find(Boolean);
        openDoc(next || blankDoc('Untitled'));
        if (!next) { dirty = true; persist(); }
      }
      showList();
    });
    return li;
  }));
  $('drawer').hidden = false;
}
$('theme').onclick = () => {
  themeSetting = THEMES[(THEMES.indexOf(themeSetting) + 1) % 3];
  try { localStorage.setItem('sketchpad:theme', themeSetting); } catch {}
  applyTheme(); toast(`Theme: ${themeSetting}`);
};
$('btnList').onclick = () => { finishText(); $('drawer').hidden ? showList() : $('drawer').hidden = true; };
$('close').onclick = () => $('drawer').hidden = true;
$('new').onclick = () => { persist(); openDoc(blankDoc('Untitled ' + (Store.list().length + 1))); dirty = true; persist(); $('drawer').hidden = true; };
$('name').oninput = () => { doc.name = $('name').value.trim() || 'Untitled'; changed(); };

/* Inside a claude.ai artifact, downloads go through the platform; elsewhere, a normal link. */
const platform = window.claude?.use ? window.claude.use('downloads') : null;
async function download(blob, filename) {
  if (platform) {
    const downloads = await platform;
    if (!downloads) return toast('Downloads are not available in this view.');
    try { await downloads.save({ filename, data: blob }); } catch { toast('The file was not saved.'); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const fileName = ext => (doc.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'diagram') + ext;

$('save').onclick = () => {
  const data = { app: 'sketchpad', version: 1, name: doc.name, elements };
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), fileName('.json'));
};
$('png').onclick = () => {
  if (!elements.length) return toast('Draw something first.');
  const b = drawnBounds(elements), pad = 30;
  const scale = Math.min(2, 6000 / (b.w + pad * 2), 6000 / (b.h + pad * 2));
  const out = document.createElement('canvas'), c = out.getContext('2d');
  out.width = (b.w + pad * 2) * scale; out.height = (b.h + pad * 2) * scale;
  c.fillStyle = Theme.paper(); c.fillRect(0, 0, out.width, out.height);
  c.scale(scale, scale); c.translate(pad - b.x, pad - b.y);
  elements.forEach(el => drawElement(c, el));
  drawNames(c, elements);
  out.toBlob(blob => blob ? download(blob, fileName('.png')) : toast('Could not make the image.'));
};
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data?.app !== 'sketchpad' || !Array.isArray(data.elements)) throw 0;
    persist();
    openDoc({ id: newId(), name: String(data.name || 'Imported').slice(0, 80), elements: data.elements });
    dirty = true; persist();
    $('drawer').hidden = true;
  } catch { toast('That is not a Sketchpad file.'); }
};

/* ---------- start ---------- */
addEventListener('resize', resize);
addEventListener('pagehide', () => { finishText(); persist(); Cloud.flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { finishText(); persist(); Cloud.flush(); } });
// If another tab saves the diagram open here, show the newer copy.
addEventListener('storage', e => {
  if (doc && e.key === Store.key(doc.id) && e.newValue && !dirty && !action && !editor) {
    const next = Store.load(doc.id), keep = { ...view };
    if (next) { openDoc(next); view = keep; render(); refresh(); }
  }
});
/* Once the account copy is reachable: show where diagrams are kept, fetch newer or missing ones,
   and send up any the account does not have yet. */
Cloud.onState = on => { if (on) $('where').textContent = 'Diagrams are saved in this browser and backed up to your Claude account, so a refresh or a new browser keeps them. You can also export a file.'; };
Cloud.ready.then(async link => {
  if (!link) return;
  const remote = await Cloud.pull(), had = new Set(remote.map(r => r.id));
  const blank = !dirty && !elements.length && !Store.list().some(d => d.id === doc.id);
  let reopen = null;
  for (const r of remote) {
    const local = Store.load(r.id);
    if (local && (local.t || 0) >= r.t) continue;
    const next = { id: r.id, name: r.name, elements: r.elements };
    Store.save(next, r.t);
    if (r.id === doc.id && !dirty && !action && !editor) reopen = next;
  }
  if (!reopen && blank && remote.length) reopen = Store.load([...remote].sort((a, b) => b.t - a.t)[0].id);
  if (reopen) { const same = reopen.id === doc.id, keep = { ...view }; openDoc(reopen); if (same) { view = keep; render(); refresh(); } }
  for (const entry of Store.list()) { // anything only this browser has goes up too
    const local = Store.load(entry.id);
    if (local && (!had.has(entry.id) || remote.find(r => r.id === entry.id).t < (local.t || 0))) Cloud.push(local);
  }
});
applyTheme();
openDoc(Store.load(Store.current) || blankDoc('Untitled'));
setTool('pen');
resize();
// The canvas cannot wait for a font by itself: draw again once it has arrived.
for (const weight of [300, 700]) document.fonts?.load(`${weight} 24px 'Kalam'`).then(render, () => {});
