// "Where would you build the mill?"  A toy facility-location game.
// Each forest stand can sell some wood per day. A mill pays a delivered price,
// minus what the wood costs on the stump, minus trucking per km. The mill has a
// daily capacity, so it buys the most profitable wood first. Visitors click to
// place a mill; the computer checks every spot on a grid to find the best one.
(() => {
  const canvas = document.getElementById("mill-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const board = document.getElementById("board");
  const youEl = document.getElementById("you-score");
  const bestEl = document.getElementById("best-score");
  const verdictEl = document.getElementById("verdict");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MAP_KM = 200;          // the map is 200 km wide
  const PRICE = 62;            // $ per green ton delivered to the mill
  const STUMPAGE = 24;         // $ per ton paid to the landowner
  const HAUL = 0.32;           // $ per ton per km of trucking
  const CAPACITY = 1400;       // tons per day the mill can process

  let W = 0, H = 0, dpr = 1, seed = 7, stands = [], lakes = [];
  let you = null, best = null, showBest = false, ghost = null, anim = 0;
  const C = {};

  function rgb(name) {
    const h = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace("#", "");
    const n = parseInt(h, 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }
  function colors() {
    C.bg = rgb("--card"); C.land = rgb("--paper-2"); C.forest = rgb("--forest"); C.sap = rgb("--sap");
    C.sky = rgb("--sky"); C.ink = rgb("--ink"); C.rule = rgb("--rule");
  }

  let s0 = 1;
  const rand = () => ((s0 = (s0 * 1664525 + 1013904223) >>> 0) / 4294967296);

  function generate() {
    s0 = seed * 2654435761 >>> 0;
    lakes = [];
    for (let i = 0; i < 3; i++) lakes.push({ x: 0.1 + rand() * 0.8, y: 0.15 + rand() * 0.7, rx: 0.04 + rand() * 0.06, ry: 0.03 + rand() * 0.05 });
    stands = [];
    const clusters = 6 + Math.floor(rand() * 4);
    for (let c = 0; c < clusters; c++) {
      const cx = 0.06 + rand() * 0.88, cy = 0.08 + rand() * 0.84, spread = 0.05 + rand() * 0.11;
      const rich = 0.5 + rand() * 1.2;               // some forests are much richer than others
      const n = 10 + Math.floor(rand() * 22);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * spread;
        const x = cx + Math.cos(a) * d * 1.4, y = cy + Math.sin(a) * d;
        if (x < 0.02 || x > 0.98 || y < 0.03 || y > 0.97) continue;
        if (lakes.some((l) => ((x - l.x) / l.rx) ** 2 + ((y - l.y) / l.ry) ** 2 < 1.3)) continue;
        stands.push({ x, y, tons: Math.round((6 + rand() * 30) * rich) });
      }
    }
    // a scatter of small woodlots everywhere
    for (let i = 0; i < 40; i++) stands.push({ x: 0.03 + rand() * 0.94, y: 0.04 + rand() * 0.92, tons: Math.round(3 + rand() * 8) });
    you = null; best = null; showBest = false;
    board.classList.remove("played");
    youEl.textContent = "–"; bestEl.textContent = "?"; verdictEl.textContent = "Pick a spot.";
  }

  // Profit for a mill at (mx, my) in map fractions. Returns {profit, used}.
  function evaluate(mx, my) {
    const kmPerUnitX = MAP_KM, kmPerUnitY = MAP_KM * (H / W || 0.625);
    const offers = [];
    for (let i = 0; i < stands.length; i++) {
      const s = stands[i];
      const km = Math.hypot((s.x - mx) * kmPerUnitX, (s.y - my) * kmPerUnitY) * 1.25; // roads wind
      const margin = PRICE - STUMPAGE - HAUL * km;
      if (margin > 0) offers.push({ i, margin, tons: s.tons });
    }
    offers.sort((a, b) => b.margin - a.margin);
    let room = CAPACITY, profit = 0;
    const used = [];
    for (const o of offers) {
      if (room <= 0) break;
      const t = Math.min(room, o.tons);
      profit += t * o.margin; room -= t; used.push(o.i);
    }
    return { profit: Math.round(profit), used, tons: CAPACITY - room };
  }

  function findBest() {
    let top = null;
    const nx = 60, ny = 38;
    for (let gx = 0; gx <= nx; gx++) for (let gy = 0; gy <= ny; gy++) {
      const x = gx / nx, y = gy / ny;
      const r = evaluate(x, y);
      if (!top || r.profit > top.profit) top = { x, y, ...r };
    }
    // refine around the best grid point
    for (let k = 0; k < 2; k++) {
      const step = 1 / (nx * (k + 2));
      for (let dx = -3; dx <= 3; dx++) for (let dy = -3; dy <= 3; dy++) {
        const x = Math.min(1, Math.max(0, top.x + dx * step)), y = Math.min(1, Math.max(0, top.y + dy * step));
        const r = evaluate(x, y);
        if (r.profit > top.profit) top = { x, y, ...r };
      }
    }
    return top;
  }

  const money = (v) => "$" + Math.round(v).toLocaleString() + "/day";

  function countUp(el, value) {
    if (reduce) { el.textContent = money(value); return; }
    const t0 = performance.now();
    (function f(now) {
      const t = Math.min(1, (now - t0) / 700);
      el.textContent = money(value * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(f);
    })(t0);
  }

  function place(x, y) {
    you = { x, y, ...evaluate(x, y) };
    if (!best) best = findBest();
    board.classList.add("played");
    countUp(youEl, you.profit);
    const share = best.profit ? you.profit / best.profit : 0;
    verdictEl.textContent =
      share >= 0.985 ? "Perfect. You found the best site." :
      share >= 0.9 ? `Excellent: ${Math.round(share * 100)}% of the best possible.` :
      share >= 0.7 ? `Not bad: ${Math.round(share * 100)}% of the best. Richer wood is nearby.` :
      share > 0 ? `Only ${Math.round(share * 100)}% of the best. Long hauls are eating the profit.` :
      "This mill loses money: the wood is too far away.";
    if (showBest) bestEl.textContent = money(best.profit);
    anim = performance.now();
    loop();
  }

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function drawMill(x, y, color, ring) {
    const px = x * W, py = y * H;
    if (ring) {
      ctx.strokeStyle = `rgba(${color}, .55)`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(px, py, 20, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = `rgb(${color})`;
    ctx.beginPath(); ctx.moveTo(px - 12, py - 1); ctx.lineTo(px, py - 12); ctx.lineTo(px + 12, py - 1); ctx.closePath(); ctx.fill();
    ctx.fillRect(px - 9, py - 1, 18, 12);
    ctx.fillStyle = `rgb(${C.bg})`; ctx.fillRect(px - 3, py + 4, 6, 7);
  }

  function draw(now = performance.now()) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = `rgb(${C.land})`; ctx.fillRect(0, 0, W, H);
    // faint grid: 20 km squares
    ctx.strokeStyle = `rgba(${C.rule}, .7)`; ctx.lineWidth = 1;
    for (let k = 1; k < 10; k++) { const x = (k / 10) * W; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let k = 1; k < 7; k++) { const y = (k / 6.25) * H; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (const l of lakes) {
      ctx.fillStyle = `rgba(${C.sky}, .35)`;
      ctx.beginPath(); ctx.ellipse(l.x * W, l.y * H, l.rx * W, l.ry * H, 0.3, 0, Math.PI * 2); ctx.fill();
    }
    const grow = you && !reduce ? Math.min(1, (now - anim) / 900) : 1;
    const usedSet = new Set(you ? you.used : []);
    const bestSet = new Set(best && showBest ? best.used : []);
    // haul lines
    if (best && showBest) {
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = `rgba(${C.sky}, .7)`; ctx.lineWidth = 1.2;
      for (const i of best.used) { const s = stands[i]; ctx.beginPath(); ctx.moveTo(best.x * W, best.y * H); ctx.lineTo(s.x * W, s.y * H); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    if (you) {
      ctx.strokeStyle = `rgba(${C.sap}, .85)`; ctx.lineWidth = 1.6;
      for (const i of you.used) {
        const s = stands[i];
        const ex = you.x * W + (s.x - you.x) * W * grow, ey = you.y * H + (s.y - you.y) * H * grow;
        ctx.beginPath(); ctx.moveTo(you.x * W, you.y * H); ctx.lineTo(ex, ey); ctx.stroke();
      }
    }
    // stands
    for (let i = 0; i < stands.length; i++) {
      const s = stands[i];
      const r = 1.6 + Math.sqrt(s.tons) * 0.9;
      const on = usedSet.has(i) || bestSet.has(i);
      ctx.fillStyle = `rgba(${C.forest}, ${you ? (on ? 0.95 : 0.35) : 0.75})`;
      ctx.beginPath(); ctx.arc(s.x * W, s.y * H, r, 0, Math.PI * 2); ctx.fill();
    }
    if (best && showBest) drawMill(best.x, best.y, C.sky, true);
    if (you) drawMill(you.x, you.y, C.sap, true);
    if (ghost && !you) drawMill(ghost.x, ghost.y, C.ink, false);
    // scale bar
    ctx.fillStyle = `rgba(${C.ink}, .75)`; ctx.font = "600 13px Bricolage Grotesque, system-ui, sans-serif";
    ctx.fillRect(W - 116, H - 22, W / 10, 3);
    ctx.fillText("20 km", W - 116, H - 30);
  }
  function loop() {
    draw();
    if (you && performance.now() - anim < 950 && !reduce) requestAnimationFrame(loop);
  }

  const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  canvas.addEventListener("click", (e) => { const p = pos(e); place(p.x, p.y); });
  canvas.addEventListener("pointermove", (e) => { if (!you) { ghost = pos(e); draw(); } });
  canvas.addEventListener("pointerleave", () => { ghost = null; draw(); });
  // keyboard: arrows move a cursor, Enter builds
  canvas.tabIndex = 0;
  canvas.addEventListener("keydown", (e) => {
    const step = 0.03; ghost = ghost || { x: 0.5, y: 0.5 };
    if (e.key === "ArrowLeft") ghost.x = Math.max(0, ghost.x - step);
    else if (e.key === "ArrowRight") ghost.x = Math.min(1, ghost.x + step);
    else if (e.key === "ArrowUp") ghost.y = Math.max(0, ghost.y - step);
    else if (e.key === "ArrowDown") ghost.y = Math.min(1, ghost.y + step);
    else if (e.key === "Enter" || e.key === " ") { place(ghost.x, ghost.y); e.preventDefault(); return; }
    else return;
    e.preventDefault(); if (you) { you = null; board.classList.remove("played"); } draw();
  });
  document.getElementById("show-best").addEventListener("click", () => {
    if (!best) best = findBest();
    showBest = true; bestEl.textContent = money(best.profit);
    if (!you) verdictEl.textContent = "That's the best site. Now try a new forest and beat your instinct.";
    draw();
  });
  document.getElementById("new-forest").addEventListener("click", () => { seed += 1; generate(); draw(); });
  addEventListener("themechange", () => { colors(); draw(); });
  addEventListener("resize", size);
  colors(); generate(); size();
})();
