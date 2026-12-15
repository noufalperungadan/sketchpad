/* Laser pointer: a glowing trail that fades. Drawn on its own layer, never saved or exported. */
const Laser = (() => {
  const LIFE = 1200; // milliseconds a point stays visible
  const canvas = document.getElementById('laser'), ctx = canvas.getContext('2d');
  let points = [], dot = null, frame = 0;

  function draw() {
    frame = 0;
    const r = devicePixelRatio || 1, now = performance.now();
    points = points.filter(p => now - p.time < LIFE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Points are kept in canvas coordinates, so the trail stays put when the view moves.
    ctx.setTransform(r, 0, 0, r, 0, 0);
    const at = p => [p.x * view.z + view.x, p.y * view.z + view.y];
    ctx.lineCap = 'round'; ctx.shadowColor = '#ff2020'; ctx.shadowBlur = 10;
    for (let i = 1; i < points.length; i++) {
      if (points[i].start) continue;
      const left = 1 - (now - points[i].time) / LIFE;
      ctx.strokeStyle = `rgba(255, 36, 36, ${left})`; ctx.lineWidth = 1.5 + 4 * left;
      ctx.beginPath(); ctx.moveTo(...at(points[i - 1])); ctx.lineTo(...at(points[i])); ctx.stroke();
    }
    if (dot) { ctx.fillStyle = '#ff2424'; ctx.beginPath(); ctx.arc(...at(dot), 5, 0, Math.PI * 2); ctx.fill(); }
    if (points.length) schedule();
  }
  const schedule = () => { frame ||= requestAnimationFrame(draw); };

  return {
    add([x, y], start = false) { points.push({ x, y, start, time: performance.now() }); dot = { x, y }; schedule(); },
    point(p) { dot = p && { x: p[0], y: p[1] }; schedule(); }, // the dot alone, or null to hide it
    clear() { points = []; dot = null; schedule(); },
    resize() { const r = devicePixelRatio || 1; canvas.width = innerWidth * r; canvas.height = innerHeight * r; schedule(); },
    redraw: schedule,
  };
})();
