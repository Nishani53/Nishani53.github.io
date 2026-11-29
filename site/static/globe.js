// Spinning visitor globe (home page) and the full visitors page.
// Data comes from the visitor counter (see visitors-counter/worker.js);
// the map itself uses d3-geo + the world outline stored on this site.
(() => {
  const API = (window.VISITORS_API || "").replace(/\/$/, "");
  const base = window.SITE_BASE || "";
  const homeBox = document.getElementById("visitors-home");
  const page = document.getElementById("visitors-page");
  if (!API || (!homeBox && !page) || !window.d3 || !window.topojson) return;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmt = new Intl.NumberFormat("en-US");
  let names;
  try { names = new Intl.DisplayNames(["en"], { type: "region" }); } catch (e) { names = null; }
  const country = (cc) => { try { return (names && names.of(cc)) || cc; } catch (e) { return cc; } };
  const niceDay = (d) => d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
  const world = fetch(base + "/assets/geo/countries-110m.json").then((r) => r.json());
  const getJSON = (path) => fetch(API + path).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });

  // ------------------------------------------------------------------ globe
  class Globe {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.opts = opts;
      this.points = [];
      this.rot = [opts.lon != null ? -opts.lon : 70, -18];
      this.spin = reduce ? 0 : (opts.speed || 4);   // degrees per second
      this.visible = true;
      this.dragging = false;
      this.resumeAt = 0;
      this.proj = d3.geoOrthographic().clipAngle(90).precision(0.4);
      this.path = d3.geoPath(this.proj, this.ctx);
      this.grat = d3.geoGraticule10();
      this.resize();
      new ResizeObserver(() => { this.resize(); this.draw(); }).observe(canvas);
      new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }).observe(canvas);
      document.addEventListener("visibilitychange", () => this.kick());
      this.bindPointer();
      world.then((w) => {
        this.land = topojson.feature(w, w.objects.land);
        this.borders = topojson.mesh(w, w.objects.countries, (a, b) => a !== b);
        this.draw();
        this.kick();
      });
    }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height;
      this.canvas.width = Math.round(r.width * dpr);
      this.canvas.height = Math.round(r.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.radius = (Math.min(r.width, r.height) / 2) * 0.87;   // leaves room for the glow
      this.proj.translate([r.width / 2, r.height / 2]).scale(this.radius);
    }
    setPoints(points) {
      this.points = points || [];
      this.max = Math.max(1, ...this.points.map((p) => p.n));
      if (!this.turned && this.points.length) {        // start facing where most visitors are
        let x = 0, y = 0;
        for (const p of this.points) { x += p.n * Math.cos(p.lon * Math.PI / 180); y += p.n * Math.sin(p.lon * Math.PI / 180); }
        this.rot[0] = -Math.atan2(y, x) * 180 / Math.PI;
        this.turned = true;
      }
      this.draw();
    }
    radiusOf(p) { return (2.2 + 8 * Math.sqrt(p.n / this.max)) * Math.max(0.6, Math.min(1.1, this.radius / 260)); }
    kick() {
      if (this.raf || !this.visible || document.hidden) return;
      let last = performance.now();
      const step = (t) => {
        this.raf = 0;
        const dt = Math.min(0.1, (t - last) / 1000); last = t;
        const moving = this.spin && !this.dragging && t > this.resumeAt;
        if (moving) this.rot[0] = (this.rot[0] + this.spin * dt) % 360;
        this.t = t / 1000;
        this.draw();
        if (this.visible && !document.hidden && (moving || this.dragging || t <= this.resumeAt || !reduce)) this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }
    draw() {
      const { ctx, w, h, radius: R } = this;
      if (!w || !h) return;
      const cx = w / 2, cy = h / 2;
      this.proj.rotate(this.rot);
      ctx.clearRect(0, 0, w, h);
      // soft atmosphere
      let g = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.12);
      g.addColorStop(0, "rgba(220,245,232,0.45)"); g.addColorStop(1, "rgba(220,245,232,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, 2 * Math.PI); ctx.fill();
      // ocean
      g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
      g.addColorStop(0, "#2f7f66"); g.addColorStop(1, "#164a3a");
      ctx.fillStyle = g; ctx.beginPath(); this.path({ type: "Sphere" }); ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 0.6; ctx.beginPath(); this.path(this.grat); ctx.stroke();
      if (this.land) {
        ctx.fillStyle = "#86c4a3"; ctx.beginPath(); this.path(this.land); ctx.fill();
        ctx.strokeStyle = "rgba(22,74,58,0.55)"; ctx.lineWidth = 0.6; ctx.beginPath(); this.path(this.borders); ctx.stroke();
      }
      // visitors
      const center = [-this.rot[0], -this.rot[1]];
      const t = this.t || 0;
      this.onscreen = [];
      for (let i = 0; i < this.points.length; i++) {
        const p = this.points[i];
        if (d3.geoDistance([p.lon, p.lat], center) > Math.PI / 2 - 0.12) continue;   // hide dots right at the edge
        const [x, y] = this.proj([p.lon, p.lat]);
        const r = this.radiusOf(p);
        const pulse = reduce ? 1 : 1 + 0.25 * Math.sin(t * 2 + i * 1.7);
        ctx.fillStyle = "rgba(255,206,98,0.35)"; ctx.beginPath(); ctx.arc(x, y, r * 2.1 * pulse, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = p === this.hover ? "#fff3cf" : "#f6b93b"; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill();
        ctx.strokeStyle = "rgba(92,56,0,0.55)"; ctx.lineWidth = 1; ctx.stroke();
        this.onscreen.push({ p, x, y, r });
      }
      // light from the top left
      g = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.5, 0, cx, cy, R * 1.05);
      g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(0.5, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,0.25)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fill();
    }
    bindPointer() {
      const c = this.canvas;
      let sx = 0, sy = 0, start = null;
      c.addEventListener("pointerdown", (e) => {
        this.dragging = true; sx = e.clientX; sy = e.clientY; start = this.rot.slice();
        c.setPointerCapture(e.pointerId); c.classList.add("grabbing"); this.kick();
      });
      c.addEventListener("pointermove", (e) => {
        if (this.dragging) {
          const k = 90 / this.radius;
          this.rot = [start[0] + (e.clientX - sx) * k, Math.max(-70, Math.min(70, start[1] - (e.clientY - sy) * k))];
          this.draw();
        } else if (this.opts.onHover) {
          const b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
          let best = null, bd = 1e9;
          for (const o of this.onscreen || []) { const d = Math.hypot(o.x - x, o.y - y); if (d < o.r + 6 && d < bd) { best = o; bd = d; } }
          if ((best && best.p) !== this.hover) { this.hover = best && best.p; this.draw(); }
          this.opts.onHover(best, x, y);
        }
      });
      const end = () => { if (!this.dragging) return; this.dragging = false; this.resumeAt = performance.now() + 2500; c.classList.remove("grabbing"); this.kick(); };
      c.addEventListener("pointerup", end);
      c.addEventListener("pointercancel", end);
      c.addEventListener("pointerleave", () => { if (this.opts.onHover && this.hover) { this.hover = null; this.draw(); this.opts.onHover(null); } });
    }
  }

  // ------------------------------------------------------------- home page
  if (homeBox) {
    const globe = new Globe(document.getElementById("visit-globe"), { speed: 4 });
    getJSON("/summary").then((s) => {
      document.getElementById("v-total").textContent = fmt.format(s.total);
      document.getElementById("v-today").textContent = fmt.format(s.today);
      const extra = document.getElementById("v-extra");
      extra.textContent = s.total
        ? `from ${fmt.format(s.countries)} ${s.countries === 1 ? "country" : "countries"} since ${niceDay(s.since)}`
        : "Counting has just started.";
      globe.setPoints(s.points);
      homeBox.classList.add("ready");
      dispatchEvent(new CustomEvent("visitors:summary", { detail: s }));
    }).catch(() => { homeBox.hidden = true; });
  }

  // --------------------------------------------------------- visitors page
  if (page) {
    const $ = (id) => document.getElementById(id);
    const tip = $("vglobe-tip");
    const globe = new Globe($("visit-globe"), {
      speed: 3,
      onHover(o, x, y) {
        if (!o) { tip.hidden = true; return; }
        const p = o.p;
        tip.textContent = `${[p.city, p.region, country(p.cc)].filter(Boolean).join(", ")} · ${fmt.format(p.n)} ${p.n === 1 ? "visit" : "visits"}`;
        const c = $("visit-globe");
        tip.style.left = x + c.offsetLeft + "px"; tip.style.top = y + c.offsetTop + "px"; tip.hidden = false;
      },
    });
    const startIn = $("v-start"), endIn = $("v-end");
    const todayUTC = () => new Date().toISOString().slice(0, 10);

    const cell = (tr, text, cls) => { const td = document.createElement("td"); td.textContent = text; if (cls) td.className = cls; tr.append(td); return td; };
    function fillTable(tbody, rows, make, limit, moreBtn) {
      let shown = 0;
      tbody.replaceChildren();
      const more = () => {
        const next = rows.slice(shown, shown + limit);
        for (const r of next) tbody.append(make(r));
        shown += next.length;
        moreBtn.hidden = shown >= rows.length;
        moreBtn.textContent = `Show more (${fmt.format(rows.length - shown)} left)`;
      };
      moreBtn.onclick = more;
      more();
      if (!rows.length) {
        const tr = document.createElement("tr"); const td = cell(tr, "No visits in this period yet.", "empty");
        td.colSpan = 5; tbody.append(tr);
      }
    }

    function load() {
      const s = startIn.value, e = endIn.value;
      const q = new URLSearchParams();
      if (s) q.set("start", s);
      if (e) q.set("end", e);
      $("v-status").textContent = "Loading…";
      getJSON("/stats" + (q.toString() ? "?" + q : "")).then((d) => {
        $("c-today").textContent = fmt.format(d.cards.today);
        $("c-7").textContent = fmt.format(d.cards.d7);
        $("c-30").textContent = fmt.format(d.cards.d30);
        $("c-all").textContent = fmt.format(d.cards.all);
        $("v-since").textContent = d.since ? `Counting since ${niceDay(d.since)}.` : "Counting has just started.";
        const label = !s && !e ? "All dates" : s && e && s === e ? niceDay(s) : `${s ? niceDay(s) : "the start"} to ${e ? niceDay(e) : "today"}`;
        $("v-status").textContent = `${fmt.format(d.range.total)} ${d.range.total === 1 ? "visit" : "visits"} · ${label} (UTC). The globe and tables below show this period.`;
        globe.setPoints(d.points);
        const top = Math.max(1, ...d.countries.map((c) => c.n));
        fillTable($("t-countries"), d.countries, (c) => {
          const tr = document.createElement("tr");
          cell(tr, country(c.cc));
          const td = cell(tr, fmt.format(c.n), "num");
          const bar = document.createElement("i"); bar.className = "bar"; bar.style.width = Math.max(3, Math.round(90 * c.n / top)) + "px";
          td.prepend(bar);
          return tr;
        }, 15, $("m-countries"));
        fillTable($("t-cities"), d.cities, (c) => {
          const tr = document.createElement("tr");
          cell(tr, country(c.cc)); cell(tr, c.region || "–"); cell(tr, c.city || "–");
          cell(tr, fmt.format(c.n), "num"); cell(tr, c.last, "date");
          return tr;
        }, 25, $("m-cities"));
        fillTable($("t-recent"), d.recent, (r) => {
          const tr = document.createElement("tr");
          cell(tr, r.day, "date"); cell(tr, country(r.cc)); cell(tr, r.region || "–"); cell(tr, r.city || "–");
          return tr;
        }, 25, $("m-recent"));
      }).catch(() => { $("v-status").textContent = "The visitor counter could not be reached right now. Please try again later."; });
    }

    $("v-apply").onclick = load;
    $("v-todaybtn").onclick = () => { startIn.value = endIn.value = todayUTC(); load(); };
    $("v-allbtn").onclick = () => { startIn.value = endIn.value = ""; load(); };
    [startIn, endIn].forEach((i) => i.addEventListener("keydown", (ev) => { if (ev.key === "Enter") load(); }));
    load();

    const ignore = $("v-ignore");
    try { ignore.checked = localStorage.getItem("visitors-ignore") === "1"; } catch (e) { /* storage blocked */ }
    ignore.addEventListener("change", () => {
      try { ignore.checked ? localStorage.setItem("visitors-ignore", "1") : localStorage.removeItem("visitors-ignore"); } catch (e) { /* storage blocked */ }
    });
  }
})();
