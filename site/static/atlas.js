// Hand-drawn atlas of talks, fieldwork and study places.
// Uses d3-geo + world map data stored on this site (no outside map service).
(() => {
  const svg = document.getElementById("atlas");
  if (!svg || !window.MAP_POINTS) return;
  const NS = "http://www.w3.org/2000/svg";
  const base = window.SITE_BASE || "";
  const pop = document.getElementById("atlas-pop");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const onlyTalks = Boolean(window.MAP_ONLY_TALKS);
  const COLORS = { Talk: "#e9a92c", Fieldwork: "#5f9e6e", Study: "#5fa8c8" };
  // rings must run clockwise for d3-geo, otherwise the box means "everything except this box"
  const box = (w, s, e, n) => ({ type: "Polygon", coordinates: [[[w, s], [w, n], [e, n], [e, s], [w, s]]] });
  const REGIONS = {
    world: { center: -25, shape: { type: "Sphere" } },
    na: { center: -96, shape: box(-126, 25, -67, 49.5) },
    nepal: { center: 84, shape: box(77.5, 24.5, 90.5, 31.5) },
    europe: { center: 15, shape: box(4, 50, 26, 62) },
  };
  const points = window.MAP_POINTS.filter((p) => !onlyTalks || p.kind === "Talk");

  function el(name, attrs, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.append(n);
    return n;
  }

  Promise.all([
    fetch(base + "/assets/geo/countries-110m.json").then((r) => r.json()),
    fetch(base + "/assets/geo/states-10m.json").then((r) => r.json()).catch(() => null),
  ]).then(([world, us]) => {
    let land = topojson.feature(world, world.objects.countries).features;
    const states = us ? topojson.mesh(us, us.objects.states, (a, b) => a !== b) : null;
    const graticule = d3.geoGraticule10();

    const gGrat = el("path", { class: "grat" }, svg);
    const gLand = el("g", {}, svg);
    let landPaths = land.map((f) => el("path", { class: "land" }, gLand));
    // Sharper borders for close-up views, loaded only when someone zooms in.
    let detailed = false;
    function loadDetail() {
      if (detailed) return;
      detailed = true;
      fetch(base + "/assets/geo/countries-50m.json").then((r) => r.json()).then((w50) => {
        land = topojson.feature(w50, w50.objects.countries).features;
        gLand.replaceChildren();
        landPaths = land.map(() => el("path", { class: "land" }, gLand));
        apply(view);
      }).catch(() => { detailed = false; });
    }
    const statePath = states ? el("path", { class: "state" }, svg) : null;
    const gLabels = el("g", { class: "labels" }, svg);
    const NAMES = { 524: "Nepal", 356: "India", 156: "China", 840: "United States", 124: "Canada", 752: "Sweden",
      578: "Norway", 246: "Finland", 484: "Mexico", 50: "Bangladesh", 64: "Bhutan" };
    const labels = Object.entries(NAMES).map(([id, name]) => {
      const f = land.find((x) => +x.id === +id);
      const t = el("text", { class: "country", dy: "2.4em" }, gLabels);
      t.textContent = name;
      return { t, c: f ? d3.geoCentroid(f) : null };
    });
    // journey route (home page): dotted arcs between the places in order, drawn under the pins
    const route = (window.MAP_ROUTE || []).map((s) => ({ ...s, ll: [s.latlng[1], s.latlng[0]] }));
    const legs = route.slice(1).map((s, i) => {
      const a = route[i].ll, b = s.ll;
      return { a, b, to: i + 1, interp: d3.geoInterpolate(a, b), dist: d3.geoDistance(a, b) };
    });
    const gRoute = el("g", { class: "route", "aria-hidden": "true" }, svg);
    const legPaths = legs.map(() => el("path", { class: "route-leg" }, gRoute));
    const tail = el("path", { class: "route-tail" }, gRoute);
    const glow = el("circle", { class: "traveler-glow", r: 11 }, gRoute);
    const dot = el("circle", { class: "traveler", r: 4.5 }, gRoute);
    const gFx = el("g", { class: "route-fx", "aria-hidden": "true" }, svg);
    if (!legs.length) { tail.remove(); glow.remove(); dot.remove(); }

    const gPins = el("g", {}, svg);

    const pins = points.map((p) => {
      const g = el("g", { class: "pin", tabindex: "0", role: "button", "aria-label": `${p.name}: ${p.kind}` }, gPins);
      const n = p.items ? p.items.length : 0;
      const r = 6 + Math.min(n, 4) * 1.6;
      el("circle", { class: "halo", r: r + 7, fill: COLORS[p.kind] }, g);
      g.style.setProperty("--d", ((points.indexOf(p) * 0.53) % 3).toFixed(2) + "s");   // pulses out of step
      el("circle", { class: "core", r, fill: COLORS[p.kind], stroke: "#fff", "stroke-width": 2 }, g);
      const open = (e) => { e.stopPropagation(); showPop(p, g); };
      g.addEventListener("click", open);
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(e); } });
      return { p, g };
    });

    let W = 0, H = 0, view = null, current = "world", active = null;
    const projection = d3.geoEqualEarth();
    const path = d3.geoPath(projection);

    function viewFor(name) {
      const r = REGIONS[name];
      const pad = Math.min(W, H) * (name === "world" ? 0.04 : 0.12);
      const p = d3.geoEqualEarth().rotate([-r.center, 0]).fitExtent([[pad, pad + 40], [W - pad, H - pad]], r.shape);
      return { lon: r.center, scale: p.scale(), tx: p.translate()[0], ty: p.translate()[1] };
    }
    function apply(v) {
      projection.rotate([-v.lon, 0]).scale(v.scale).translate([v.tx, v.ty]);
      gGrat.setAttribute("d", path(graticule));
      land.forEach((f, i) => landPaths[i].setAttribute("d", path(f) || ""));
      if (statePath) statePath.setAttribute("d", path(states) || "");
      const zoomed = v.scale > (Math.min(W, H) * 0.9);
      for (const { t, c } of labels) {
        const xy = c && projection(c);
        const show = zoomed && xy && xy[0] > 30 && xy[0] < W - 30 && xy[1] > 60 && xy[1] < H - 20;
        t.style.display = show ? "" : "none";
        if (xy) { t.setAttribute("x", xy[0]); t.setAttribute("y", xy[1]); }
      }
      for (const { p, g } of pins) {
        const xy = projection(p.latlng.slice().reverse());
        const visible = xy && d3.geoDistance(p.latlng.slice().reverse(), [v.lon, 0]) < Math.PI / 2 + 0.6
          && xy[0] > -20 && xy[0] < W + 20 && xy[1] > -20 && xy[1] < H + 20;   // hide pins outside the frame
        g.style.display = visible ? "" : "none";
        if (xy) g.setAttribute("transform", `translate(${xy[0]},${xy[1]})`);
      }
      drawRoute();
      if (active) placePop(active.g);
    }

    // ---- moving journey: arcs reveal one by one, then a light travels the route and loops
    const LEG_TIME = legs.map((l) => 1.1 + 2.4 * l.dist);   // seconds per leg, longer for long hops
    const LOOP = LEG_TIME.reduce((a, b) => a + b, 0) + 1.6;  // short rest at the end
    let reveal = reduce ? legs.length : 0;                   // how many legs are drawn (fractional)
    let clock = 0, lastLeg = -1, onScreen = false, raf = 0, last = 0;
    const line = (coords) => path({ type: "LineString", coordinates: coords }) || "";
    const partial = (leg, f) => line(d3.range(0, 1.0001, 1 / 24).map((t) => leg.interp(t * f)));
    function drawRoute() {
      legs.forEach((leg, i) => {
        const f = Math.max(0, Math.min(1, reveal - i));
        legPaths[i].setAttribute("d", f >= 1 ? line([leg.a, leg.b]) : f > 0 ? partial(leg, f) : "");
      });
      if (!legs.length || reduce || reveal < legs.length) { tail.setAttribute("d", ""); glow.style.display = dot.style.display = "none"; return; }
      // where is the light now?
      let t = clock % LOOP, i = 0;
      while (i < legs.length && t > LEG_TIME[i]) { t -= LEG_TIME[i]; i++; }
      if (i !== lastLeg) { lastLeg = i; arrive(route[i]); }   // reached stop i (the start of leg i, or the last stop)
      if (i >= legs.length) { tail.setAttribute("d", ""); glow.style.display = dot.style.display = "none"; return; }
      const f = t / LEG_TIME[i], leg = legs[i];
      const ease = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      const xy = projection(leg.interp(ease));
      glow.style.display = dot.style.display = "";
      for (const c of [glow, dot]) { c.setAttribute("cx", xy[0]); c.setAttribute("cy", xy[1]); }
      const back = Math.max(0, ease - 0.35);
      tail.setAttribute("d", line(d3.range(0, 1.0001, 1 / 14).map((k) => leg.interp(back + (ease - back) * k))));
    }
    function arrive(stop) {
      const xy = projection(stop.ll);
      if (!xy || xy[0] < 0 || xy[0] > W || xy[1] < 0 || xy[1] > H) return;
      const ring = el("circle", { class: "ping", cx: xy[0], cy: xy[1], r: 9 }, gFx);
      const tag = el("g", { class: "stop-tag" }, gFx);
      const bg = el("rect", { rx: 11, ry: 11 }, tag);
      const tx = el("text", {}, tag);
      tx.textContent = stop.label;
      const bb = tx.getBBox(), w = bb.width + 20, h = 24;
      let x = xy[0] - w / 2, y = xy[1] - 42;
      x = Math.max(6, Math.min(W - w - 6, x));
      if (y < 44) y = xy[1] + 18;
      bg.setAttribute("x", x); bg.setAttribute("y", y); bg.setAttribute("width", w); bg.setAttribute("height", h);
      tx.setAttribute("x", x + 10); tx.setAttribute("y", y + 16.5);
      setTimeout(() => { ring.remove(); tag.remove(); }, 2600);
    }
    function tick(now) {
      raf = 0;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (reveal < legs.length) reveal = Math.min(legs.length, reveal + dt * 1.6);   // draw-in at ~0.6 s per leg
      else clock += dt;
      drawRoute();
      if (onScreen && !document.hidden) raf = requestAnimationFrame(tick);
    }
    function run() {
      if (raf || reduce || !legs.length || !onScreen || document.hidden) return;
      last = performance.now(); raf = requestAnimationFrame(tick);
    }
    if (legs.length && !reduce) {
      new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) run(); }, { threshold: 0.25 }).observe(svg);
      document.addEventListener("visibilitychange", run);
      // a little legend entry for the route
      const legend = document.querySelector(".atlas-legend");
      if (legend) { const s = document.createElement("span"); s.innerHTML = '<i class="route-key"></i>My path'; legend.append(s); }
    }
    function size() {
      const r = svg.getBoundingClientRect();
      W = r.width; H = r.height;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
      view = viewFor(current);
      apply(view);
    }
    function go(name) {
      current = name;
      if (name === "nepal" || name === "europe") loadDetail();
      hidePop();
      const from = view, to = viewFor(name);
      document.querySelectorAll(".atlas-controls button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.region === name)));
      if (reduce) { view = to; apply(view); return; }
      const t0 = performance.now(), dur = 1100;
      const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
      (function frame(now) {
        const t = Math.min(1, (now - t0) / dur), k = ease(t);
        view = {
          lon: from.lon + (to.lon - from.lon) * k,
          scale: Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * k),
          tx: from.tx + (to.tx - from.tx) * k, ty: from.ty + (to.ty - from.ty) * k,
        };
        apply(view);
        if (t < 1) requestAnimationFrame(frame);
      })(t0);
    }

    function placePop(g) {
      const wrap = svg.getBoundingClientRect();
      const r = g.getBoundingClientRect();
      let x = r.left + r.width / 2 - wrap.left, y = r.top - wrap.top;
      const half = Math.min(170, wrap.width / 2 - 16);
      x = Math.max(half + 8, Math.min(wrap.width - half - 8, x));
      pop.style.left = x + "px";
      const below = y - pop.offsetHeight - 24 < 0;   // not enough room above the pin: open below it
      pop.style.top = (below ? y + r.height : y) + "px";
      pop.style.transform = below ? "translate(-50%, 14px)" : "";
    }
    function showPop(p, g) {
      pop.replaceChildren();
      const x = Object.assign(document.createElement("button"), { className: "x", type: "button", textContent: "✕" });
      x.setAttribute("aria-label", "Close");
      x.addEventListener("click", hidePop);
      const h = Object.assign(document.createElement("strong"), { textContent: p.name });
      const n = p.items ? p.items.length : 0;
      const kind = Object.assign(document.createElement("span"), { className: "pop-kind",
        textContent: p.kind === "Talk" ? (n === 1 ? "1 talk or poster" : `${n} talks and posters`) : p.kind });
      pop.append(x, h, kind);
      if (p.text) pop.append(Object.assign(document.createElement("p"), { textContent: p.text }));
      if (n) {
        const ul = document.createElement("ul");
        for (const it of p.items) {
          const a = Object.assign(document.createElement("a"), { href: base + it.url, textContent: `${it.year}: ${it.title}` });
          const li = document.createElement("li"); li.append(a); ul.append(li);
        }
        pop.append(ul);
      }
      pop.hidden = false;
      active = { p, g };
      placePop(g);
    }
    function hidePop() { pop.hidden = true; active = null; }

    document.querySelectorAll(".atlas-controls button").forEach((b) => b.addEventListener("click", () => go(b.dataset.region)));
    svg.addEventListener("click", hidePop);
    addEventListener("keydown", (e) => { if (e.key === "Escape") hidePop(); });
    addEventListener("resize", size);
    size();
  });
})();
