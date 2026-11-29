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
    try { history.replaceState(null, "", k ? "?show=" + k : location.pathname); } catch (e) { /* ignore */ }
  }));
  // links like /writing/?show=oped open with that filter already chosen
  const showKind = new URLSearchParams(location.search).get("show");
  const preset = showKind && document.querySelector(`.filter[data-filter="${CSS.escape(showKind)}"]`);
  if (preset) preset.click();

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
