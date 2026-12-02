// Menu, filters and full-screen photo viewer.
(() => {
  // mobile menu
  const btn = document.querySelector(".menu");
  const nav = document.getElementById("nav-links");
  if (btn && nav) btn.addEventListener("click", () => {
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("menu-open", open);
  });

  // dropdown menus (About, Research, Writing): click or tap to open, Esc or a click elsewhere to close
  const groups = [...document.querySelectorAll(".nav-group")];
  const closeAll = (except) => groups.forEach((g) => {
    if (g === except) return;
    g.classList.remove("open");
    g.querySelector(".nav-top").setAttribute("aria-expanded", "false");
  });
  groups.forEach((g) => g.querySelector(".nav-top").addEventListener("click", () => {
    const open = !g.classList.contains("open");
    closeAll(g);
    g.classList.toggle("open", open);
    g.querySelector(".nav-top").setAttribute("aria-expanded", String(open));
  }));
  document.addEventListener("click", (e) => { if (!e.target.closest(".nav-group")) closeAll(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const openGroup = groups.find((g) => g.classList.contains("open"));
    closeAll();
    if (openGroup) openGroup.querySelector(".nav-top").focus();
  });

  // things glide into view as you scroll (skipped for people who prefer less motion)
  const motionOK = !matchMedia("(prefers-reduced-motion: reduce)").matches && "IntersectionObserver" in window;
  if (motionOK) {
    const SELECT = [".intro .portrait", ".intro-text", ".section-head", ".outlets li", ".game-side", ".board", ".themes-side", ".theme",
      ".atlas-wrap", ".journey li", ".pstrip", ".strip-track", ".numbers li", ".contact .wrap > *", ".r-card", ".entries > li",
      ".pchapter .prail", ".pcard", ".aw-year", ".vcards li", ".vtable", ".bsky-profile", ".album", ".cv-section", ".year-block",
      ".latest-list li", ".vhome-text", ".vglobe-box"].join(",");
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      e.target.classList.add("in");
    }), { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    const seen = new Map();
    document.querySelectorAll(SELECT).forEach((el) => {
      if (el.closest(".hero, .nav, .palette, .lightbox")) return;
      const parent = el.parentElement, i = seen.get(parent) || 0;   // stagger siblings: 0, 70, 140 ms...
      seen.set(parent, i + 1);
      el.style.setProperty("--rv-d", Math.min(i, 6) * 70 + "ms");
      el.classList.add("rv");
      // once it has arrived, give the element back its own hover effects
      el.addEventListener("transitionend", function done(ev) {
        if (ev.target !== el || ev.propertyName !== "opacity") return;
        el.classList.remove("rv", "in"); el.style.removeProperty("--rv-d"); el.removeEventListener("transitionend", done);
      });
      io.observe(el);
    });
  }

  // numbers that count up when they come into view (home page "at a glance")
  const counters = document.querySelectorAll("[data-count]");
  const countUp = (el) => {
    const target = +el.dataset.count, fmt = new Intl.NumberFormat("en-US");
    if (!motionOK || !target) { el.textContent = fmt.format(target); return; }
    const t0 = performance.now(), dur = 1400 + Math.min(target, 400) * 2;
    (function step(now) {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt.format(Math.round(target * e));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  };
  if (counters.length) {
    const co = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { co.unobserve(e.target); countUp(e.target); }
    }), { threshold: 0.6 });
    counters.forEach((el) => { if (motionOK) el.textContent = "0"; co.observe(el); });
  }
  // the live "countries" number arrives from the visitor counter (globe.js)
  addEventListener("visitors:summary", (e) => {
    const li = document.getElementById("num-countries");
    if (!li || !e.detail || !e.detail.countries) return;
    const el = li.querySelector("strong");
    el.dataset.count = e.detail.countries; li.hidden = false;
    countUp(el);
  });

  // light / dark mode
  const themeBtn = document.querySelector(".theme-btn");
  if (themeBtn) themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) { /* private mode */ }
    dispatchEvent(new Event("themechange"));
  });

  // reading progress bar on long pages (essays)
  if (document.querySelector(".essay-page")) {
    const bar = document.createElement("div");
    bar.className = "progress"; document.body.append(bar);
    const upd = () => { const h = document.documentElement.scrollHeight - innerHeight; bar.style.width = (h > 0 ? (scrollY / h) * 100 : 0) + "%"; };
    addEventListener("scroll", upd, { passive: true }); upd();
  }

  // search palette (Ctrl/Cmd + K)
  const pal = document.getElementById("palette");
  if (pal) {
    const input = pal.querySelector("input"), list = pal.querySelector("ul");
    let index = null, results = [], sel = 0, lastFocus = null;
    const base = window.SITE_BASE || "";
    const load = () => index ? Promise.resolve(index) :
      fetch(base + "/search.json").then((r) => r.json()).then((d) => (index = d)).catch(() => (index = []));
    function render() {
      const q = input.value.trim().toLowerCase();
      const words = q.split(/\s+/).filter(Boolean);
      results = (index || []).filter((x) => words.every((w) => x.text.includes(w))).slice(0, 12);
      if (!q) results = (index || []).slice(0, 8);
      sel = 0;
      list.replaceChildren();
      if (!results.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = "Nothing found. Try another word."; list.append(li); return; }
      results.forEach((r, i) => {
        const li = document.createElement("li"); li.setAttribute("role", "option");
        const a = document.createElement("a"); a.href = r.url.startsWith("http") ? r.url : base + r.url;
        if (r.url.startsWith("http")) { a.target = "_blank"; a.rel = "noopener"; }
        const k = document.createElement("span"); k.className = "k"; k.textContent = `${r.kind}, ${r.year}`;
        const t = document.createElement("span"); t.className = "t"; t.textContent = r.title;
        a.append(k, t); li.append(a); list.append(li);
        li.setAttribute("aria-selected", String(i === sel));
      });
    }
    function mark() { [...list.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === sel))); list.children[sel]?.scrollIntoView({ block: "nearest" }); }
    function openPal() { lastFocus = document.activeElement; pal.hidden = false; document.body.classList.add("pal-open"); input.value = ""; load().then(render); setTimeout(() => input.focus(), 10); }
    function closePal() { pal.hidden = true; document.body.classList.remove("pal-open"); lastFocus && lastFocus.focus(); }
    document.querySelectorAll(".search-btn").forEach((b) => b.addEventListener("click", openPal));
    input.addEventListener("input", render);
    pal.addEventListener("click", (e) => { if (e.target === pal) closePal(); });
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); pal.hidden ? openPal() : closePal(); return; }
      if (e.key === "/" && pal.hidden && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); openPal(); return; }
      if (pal.hidden) return;
      if (e.key === "Escape") closePal();
      if (e.key === "ArrowDown") { sel = Math.min(results.length - 1, sel + 1); mark(); e.preventDefault(); }
      if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); mark(); e.preventDefault(); }
      if (e.key === "Enter" && results[sel]) { list.children[sel].querySelector("a").click(); }
    });
  }

  // nav gets a solid background once you scroll past the hero
  const header = document.querySelector(".nav");
  const onScroll = () => header && header.classList.toggle("scrolled", scrollY > 40);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // list filters (Research, Writing)
  const list = document.querySelector("[data-filterable]");
  document.querySelectorAll(".filter").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll(".filter").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const k = b.dataset.filter;
    list.querySelectorAll("[data-kind]").forEach((li) => { li.hidden = Boolean(k) && li.dataset.kind !== k; });
    document.querySelectorAll("[data-show-with-all]").forEach((el) => { el.hidden = Boolean(k); });
    try { history.replaceState(null, "", k ? "?show=" + k : location.pathname); } catch (e) { /* ignore */ }
  }));
  // links like /writing/?show=oped open with that filter already chosen
  const showKind = new URLSearchParams(location.search).get("show");
  const preset = showKind && document.querySelector(`.filter[data-filter="${CSS.escape(showKind)}"]`);
  if (preset) preset.click();
  else if (showKind === "contribution") { const also = document.getElementById("also"); if (also) also.scrollIntoView(); }

  // home photo strip: arrow buttons scroll it sideways
  const track = document.querySelector(".strip-track");
  const btns = [...document.querySelectorAll(".strip-btn")];
  if (track && btns.length) {
    const sync = () => {
      const max = track.scrollWidth - track.clientWidth - 4;
      btns.forEach((b) => { b.disabled = b.dataset.strip === "-1" ? track.scrollLeft <= 4 : track.scrollLeft >= max; });
    };
    btns.forEach((b) => b.addEventListener("click", () => {
      track.scrollBy({ left: Number(b.dataset.strip) * track.clientWidth * 0.8, behavior: "smooth" });
    }));
    track.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    // photos load lazily, so the strip grows as they arrive: check again each time
    track.querySelectorAll("img").forEach((im) => im.addEventListener("load", sync));
    if ("ResizeObserver" in window) { const ro = new ResizeObserver(sync); track.querySelectorAll(".strip-item").forEach((it) => ro.observe(it)); }
    sync();
  }

  // photo viewer: gallery links, the home photo strip, and photos inside pages
  const box = document.getElementById("lightbox");
  if (!box) return;
  const img = box.querySelector("img"), count = box.querySelector(".lb-count");
  let group = [], idx = 0, opener = null;
  function show(i) {
    idx = (i + group.length) % group.length;
    img.src = group[idx];
    count.textContent = group.length > 1 ? `${idx + 1} / ${group.length}` : "";
  }
  function open(urls, i, from) {
    group = urls; opener = from; box.hidden = false; document.body.classList.add("lb-open");
    show(i); box.querySelector(".lb-close").focus();
  }
  function close() { box.hidden = true; document.body.classList.remove("lb-open"); img.src = ""; opener && opener.focus(); }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-zoom-group]");
    if (a) {
      e.preventDefault();
      const links = [...document.querySelectorAll(`a[data-zoom-group="${a.dataset.zoomGroup}"]`)];
      open(links.map((l) => l.href), links.indexOf(a), a);
      return;
    }
    const pic = e.target.closest("img[data-zoom]");
    if (pic) {
      const pics = [...document.querySelectorAll("img[data-zoom]")];
      open(pics.map((p) => p.src), pics.indexOf(pic), pic);
    }
  });
  box.querySelector(".lb-close").addEventListener("click", close);
  box.querySelector(".lb-prev").addEventListener("click", () => show(idx - 1));
  box.querySelector(".lb-next").addEventListener("click", () => show(idx + 1));
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  document.addEventListener("keydown", (e) => {
    if (box.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight") show(idx + 1);
    if (e.key === "ArrowLeft") show(idx - 1);
  });
  // swipe on phones
  let x0 = null;
  box.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1));
    x0 = null;
  });
})();

// Share buttons on papers, op-eds and essays: "Copy link", and the phone's own share menu where available.
(() => {
  document.querySelectorAll(".share").forEach((box) => {
    const copy = box.querySelector("[data-copy]");
    if (copy) copy.addEventListener("click", () => {
      const url = copy.dataset.copy, label = copy.querySelector("span");
      const done = () => { label.textContent = "Copied!"; setTimeout(() => { label.textContent = "Copy link"; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => window.prompt("Copy this link:", url));
      else window.prompt("Copy this link:", url);
    });
    const native = box.querySelector(".share-native");
    if (native && navigator.share) {
      native.hidden = false;
      native.addEventListener("click", () => navigator.share({ title: document.title, url: copy ? copy.dataset.copy : location.href }).catch(() => {}));
    }
  });
})();

// Home: today's number of open positions on Grad Assistantships USA (same website address, so no special permission needed)
(() => {
  const box = document.querySelector("[data-opps]");
  if (!box) return;
  fetch(box.dataset.opps, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const n = d && Number(d.count);
    if (!n) return;
    box.hidden = false;
    const num = box.querySelector(".opps-num");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) { num.textContent = n.toLocaleString(); return; }
    const t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / 1000); num.textContent = Math.round(n * (1 - Math.pow(1 - p, 3))).toLocaleString(); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }).catch(() => {});
})();
