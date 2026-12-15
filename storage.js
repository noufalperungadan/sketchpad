/* Diagrams live in this browser's localStorage: one index plus one entry per diagram. */
const Store = (() => {
  const INDEX = 'sketchpad:index', CURRENT = 'sketchpad:current', key = id => 'sketchpad:doc:' + id;
  const memory = new Map(); // fallback when storage is blocked
  const read = k => { try { return localStorage.getItem(k) ?? memory.get(k) ?? null; } catch { return memory.get(k) ?? null; } };
  const write = (k, v) => {
    try { localStorage.setItem(k, v); memory.delete(k); return true; } catch { memory.set(k, v); return false; }
  };
  const parse = (text, fallback) => { try { return JSON.parse(text) ?? fallback; } catch { return fallback; } };
  const list = () => parse(read(INDEX), []);
  return {
    list,
    load: id => parse(read(key(id)), null),
    /* `stamp` is the time it was last changed; a copy fetched from the account keeps its own. */
    save(doc, stamp = Date.now()) {
      doc.t = stamp;
      const index = list().filter(d => d.id !== doc.id);
      index.unshift({ id: doc.id, name: doc.name, t: stamp });
      const a = write(key(doc.id), JSON.stringify(doc)), b = write(INDEX, JSON.stringify(index));
      return a && b;
    },
    remove(id) {
      write(INDEX, JSON.stringify(list().filter(d => d.id !== id)));
      memory.delete(key(id));
      try { localStorage.removeItem(key(id)); } catch {}
    },
    get current() { return read(CURRENT); },
    set current(id) { write(CURRENT, id); },
    key,
  };
})();

const newSeed = () => 1 + Math.floor(Math.random() * 1e6);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* Accept only well-formed elements from an imported or stored file. */
function cleanElements(list) {
  const seen = new Set();
  const keepId = id => typeof id === 'string' && /^[a-z0-9]{4,40}$/.test(id) && !seen.has(id) ? (seen.add(id), id) : newId();
  const num = v => Number.isFinite(v);
  const color = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
  return (Array.isArray(list) ? list : []).flatMap(e => {
    if (!e || !color(e.stroke)) return [];
    const el = { id: keepId(e.id), bold: e.bold === true, solid: e.solid === true, angle: num(e.angle) ? e.angle : 0, seed: num(e.seed) ? e.seed : newSeed(), type: e.type === 'rectangle' ? 'rounded' : e.type, stroke: e.stroke, fill: color(e.fill) ? e.fill : 'none',
      sw: num(e.sw) ? Math.min(Math.max(e.sw, 1), 20) : 2, size: num(e.size) ? Math.min(Math.max(e.size, 8), 400) : 20,
      text: typeof e.text === 'string' ? e.text.slice(0, 5000) : '' };
    if (PATHS.includes(e.type)) {
      const ok = Array.isArray(e.points) && e.points.length >= (e.type === 'pen' ? 1 : 2) &&
        e.points.every(p => Array.isArray(p) && num(p[0]) && num(p[1]));
      const spot = b => b && typeof b.id === 'string' && num(b.u) && num(b.v) ? { id: b.id, u: b.u, v: b.v } : null;
      const bind = e.type !== 'pen' && Array.isArray(e.bind) ? [spot(e.bind[0]), spot(e.bind[1])] : null;
      return ok ? [{ ...el, bind, curve: e.curve === true, both: e.both === true, points: e.points.map(p => [p[0], p[1]]) }] : [];
    }
    if (!num(e.x) || !num(e.y)) return [];
    if (e.type === 'text') return el.text ? [{ ...el, x: e.x, y: e.y }] : [];
    return BOXES.includes(e.type) && num(e.w) && num(e.h) ? [{ ...el, x: e.x, y: e.y, w: e.w, h: e.h }] : [];
  });
}
