// "Plant a tree": a little forest above the footer that grows where visitors click.
// Planted trees last until the page is reloaded (they are not saved), and "Clear" removes them.
(() => {
  const grove = document.getElementById("grove");
  const canvas = document.getElementById("grove-canvas");
  if (!grove || !canvas) return;
  const ctx = canvas.getContext("2d");
  const countEl = document.getElementById("grove-count");
  const clearBtn = document.getElementById("grove-clear");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const KEY = "planted-trees";
  let trees = [], W = 0, H = 0, dpr = 1;
  try { localStorage.removeItem(KEY); } catch (e) { /* trees used to be saved; clear what older visits left */ }
  // a few trees that were always here
  const native = [0.04, 0.11, 0.19, 0.83, 0.9, 0.96].map((x, i) => ({ x, h: 0.45 + (i % 3) * 0.12, k: i % 2, born: 0 }));

  function col(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function size() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect(); W = r.width; H = r.height;
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function tree(t, g) {
    const x = t.x * W, ground = H - 2, h = t.h * H * g;
    if (h < 2) return;
    ctx.fillStyle = col("--ink-soft");
    ctx.fillRect(x - 1.5, ground - h * 0.25, 3, h * 0.25);
    ctx.fillStyle = t.k ? col("--forest") : col("--forest-deep");
    if (t.k) { // conifer: three stacked triangles
      for (let i = 0; i < 3; i++) {
        const w = h * (0.42 - i * 0.09), y = ground - h * 0.18 - i * h * 0.24;
        ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x, y - h * 0.42); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
      }
    } else { // broadleaf: round crown
      ctx.beginPath(); ctx.arc(x, ground - h * 0.62, h * 0.36, 0, Math.PI * 2); ctx.fill();
    }
  }
  function draw(now = performance.now()) {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = col("--rule"); ctx.fillRect(0, H - 2, W, 2);
    let growing = false;
    for (const t of native.concat(trees)) {
      const g = !t.born || reduce ? 1 : Math.min(1, (now - t.born) / 900);
      if (g < 1) growing = true;
      tree(t, 1 - Math.pow(1 - g, 3));
    }
    countEl.textContent = trees.length ? `You've planted ${trees.length} tree${trees.length === 1 ? "" : "s"}.` : "";
    clearBtn.hidden = !trees.length;
    if (growing) requestAnimationFrame(draw);
  }
  grove.addEventListener("click", (e) => {
    const r = canvas.getBoundingClientRect();
    trees.push({ x: (e.clientX - r.left) / r.width, h: 0.35 + Math.random() * 0.45, k: Math.random() < 0.6 ? 1 : 0, born: performance.now() });
    if (trees.length > 120) trees.shift();
    draw();
  });
  clearBtn.addEventListener("click", (e) => { e.stopPropagation(); trees = []; draw(); });
  addEventListener("themechange", () => draw());
  addEventListener("resize", size);
  size();
})();
