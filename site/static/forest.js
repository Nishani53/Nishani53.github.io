// "Plant a tree": a little forest above the footer that grows where visitors click.
// It follows the real season in Maine (set in <html data-season>): falling leaves in autumn,
// snow in winter, blossoms in spring, full green in summer.
// Planted trees last until the page is reloaded (they are not saved), and "Clear" removes them.
(() => {
  const grove = document.getElementById("grove");
  const canvas = document.getElementById("grove-canvas");
  if (!grove || !canvas) return;
  const ctx = canvas.getContext("2d");
  const countEl = document.getElementById("grove-count");
  const clearBtn = document.getElementById("grove-clear");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const season = document.documentElement.dataset.season || "summer";
  try { localStorage.removeItem("planted-trees"); } catch (e) { /* trees used to be saved; clear what older visits left */ }

  let trees = [], W = 0, H = 0, dpr = 1, flakes = [], visible = false, raf = 0, last = 0;
  // a few trees that were always here
  const native = [0.04, 0.11, 0.19, 0.83, 0.9, 0.96].map((x, i) => ({ x, h: 0.45 + (i % 3) * 0.12, k: i % 2, born: 0 }));
  const AUTUMN = ["#d9822b", "#c4532d", "#e3b23c", "#b8452f", "#e09a3a"];
  const SPRING_BLOSSOM = ["#f4b6c8", "#f7d2dc", "#ffffff"];

  function col(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  const pick = (arr, x) => arr[Math.floor(Math.abs(Math.sin(x * 99.7)) * arr.length) % arr.length];   // same colour for the same tree

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeFlakes();
    draw();
  }

  function tree(t, g) {
    const x = t.x * W, ground = H - 2, h = t.h * H * g;
    if (h < 2) return;
    ctx.fillStyle = col("--ink-soft");
    ctx.fillRect(x - 1.5, ground - h * 0.25, 3, h * 0.25);
    if (t.k) { // conifer: three stacked triangles (green all year; snow on top in winter)
      ctx.fillStyle = season === "spring" ? col("--forest") : t.x * 7 % 2 > 1 ? col("--forest") : col("--forest-deep");
      for (let i = 0; i < 3; i++) {
        const w = h * (0.42 - i * 0.09), y = ground - h * 0.18 - i * h * 0.24, top = y - h * 0.42;
        ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x, top); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
        if (season === "winter") {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath(); ctx.moveTo(x - w * 0.45, top + h * 0.42 * 0.45); ctx.lineTo(x, top); ctx.lineTo(x + w * 0.45, top + h * 0.42 * 0.45);
          ctx.quadraticCurveTo(x, top + h * 0.42 * 0.62, x - w * 0.45, top + h * 0.42 * 0.45); ctx.fill();
          ctx.fillStyle = t.x * 7 % 2 > 1 ? col("--forest") : col("--forest-deep");
        }
      }
    } else { // broadleaf
      const cy = ground - h * 0.62, r = h * 0.36;
      if (season === "winter") { // bare branches with a little snow
        ctx.strokeStyle = col("--ink-soft"); ctx.lineWidth = 2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(x, ground - h * 0.25); ctx.lineTo(x, cy - r * 0.6);
        for (const [dx, dy, l] of [[-1, -0.2, 0.7], [1, -0.4, 0.65], [-0.8, -0.7, 0.5], [0.7, -0.9, 0.45]]) {
          ctx.moveTo(x, cy + r * dy * 0.6 + r * 0.3); ctx.lineTo(x + dx * r * l, cy + r * dy - r * 0.2);
        }
        ctx.stroke();
        ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.ellipse(x, cy - r * 0.62, r * 0.18, r * 0.07, 0, 0, Math.PI * 2); ctx.fill();
        return;
      }
      ctx.fillStyle = season === "autumn" ? pick(AUTUMN, t.x + t.h) : season === "spring" ? "#7cc16a" : col("--forest-deep");
      ctx.beginPath(); ctx.arc(x, cy, r, 0, Math.PI * 2); ctx.fill();
      if (season === "spring") { // blossoms
        for (let i = 0; i < 9; i++) {
          const a = i * 2.4 + t.x * 10, d = r * (0.25 + (i % 3) * 0.25);
          ctx.fillStyle = SPRING_BLOSSOM[i % 3];
          ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, cy + Math.sin(a) * d, Math.max(1.6, r * 0.09), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
  }

  // falling leaves, snow or petals
  function makeFlakes() {
    const n = reduce ? 0 : { autumn: Math.round(W / 70), winter: Math.round(W / 22), spring: Math.round(W / 110), summer: 0 }[season] || 0;
    flakes = Array.from({ length: n }, () => newFlake(true));
  }
  function newFlake(anywhere) {
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -10, v: 8 + Math.random() * 16, sway: Math.random() * 6.28,
             r: season === "winter" ? 1 + Math.random() * 2.2 : 3 + Math.random() * 2.5, rot: Math.random() * 6.28,
             c: season === "autumn" ? AUTUMN[Math.floor(Math.random() * AUTUMN.length)] : season === "spring" ? SPRING_BLOSSOM[Math.floor(Math.random() * 2)] : "#ffffff" };
  }
  function drawFlakes(t) {
    for (const f of flakes) {
      const x = f.x + Math.sin(t / 1000 + f.sway) * 12;
      ctx.save(); ctx.translate(x, f.y);
      if (season === "winter") {
        ctx.fillStyle = "rgba(255,255,255,0.95)"; ctx.strokeStyle = "rgba(120,150,170,0.35)"; ctx.lineWidth = 0.6;
        ctx.beginPath(); ctx.arc(0, 0, f.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.rotate(f.rot + t / 900); ctx.fillStyle = f.c;
        ctx.beginPath(); ctx.ellipse(0, 0, f.r, f.r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function draw(now = performance.now()) {
    ctx.clearRect(0, 0, W, H);
    // ground (with snow in winter)
    ctx.fillStyle = col("--rule"); ctx.fillRect(0, H - 2, W, 2);
    let growing = false;
    for (const t of native.concat(trees)) {
      const g = !t.born || reduce ? 1 : Math.min(1, (now - t.born) / 900);
      if (g < 1) growing = true;
      tree(t, 1 - Math.pow(1 - g, 3));
    }
    if (season === "winter") { ctx.fillStyle = "#ffffff"; ctx.globalAlpha = 0.9; ctx.fillRect(0, H - 5, W, 4); ctx.globalAlpha = 1; }
    drawFlakes(now);
    countEl.textContent = trees.length ? `You've planted ${trees.length} tree${trees.length === 1 ? "" : "s"}.` : "";
    clearBtn.hidden = !trees.length;
    return growing;
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.y += f.v * dt;
      if (f.y > H - 4) flakes[i] = newFlake(false);
    }
    const growing = draw(now);
    if ((visible && flakes.length) || growing) raf = requestAnimationFrame(tick);
  }
  function run() { if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } }

  grove.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    trees.push({ x: (e.clientX - r.left) / r.width, h: 0.35 + Math.random() * 0.45, k: Math.random() < 0.6 ? 1 : 0, born: performance.now() });
    if (trees.length > 120) trees.shift();
    run();
  });
  clearBtn.addEventListener("click", (e) => { e.stopPropagation(); trees = []; draw(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) run(); }).observe(grove);
  document.addEventListener("visibilitychange", run);
  addEventListener("themechange", () => draw());
  addEventListener("resize", size);
  size();
})();
