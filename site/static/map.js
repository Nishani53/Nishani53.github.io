// Map of talks, fieldwork and study locations (Leaflet + CARTO tiles).
(() => {
  const el = document.getElementById("map");
  if (!el || !window.MAP_POINTS) return;
  function start() {
    if (!window.L) return setTimeout(start, 80);
    const onlyTalks = Boolean(window.MAP_ONLY_TALKS);
    const points = window.MAP_POINTS.filter((p) => !onlyTalks || p.kind === "Talk");
    const map = L.map(el, { scrollWheelZoom: false, worldCopyJump: true, zoomControl: true, attributionControl: true });
    L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      subdomains: "abcd", maxZoom: 12,
    }).addTo(map);
    const colors = { Talk: "#e0a458", Fieldwork: "#a9c9a4", Study: "#f2efe6" };
    const bounds = [];
    for (const p of points) {
      const n = p.items ? p.items.length : 0;
      const marker = L.circleMarker(p.latlng, {
        radius: 6 + Math.min(n, 4) * 2, color: colors[p.kind] || "#fff", weight: 2,
        fillColor: colors[p.kind] || "#fff", fillOpacity: 0.35,
      }).addTo(map);
      const box = document.createElement("div");
      box.className = "pop";
      const h = document.createElement("strong");
      h.textContent = p.name;
      box.append(h);
      const kind = document.createElement("span");
      kind.className = "pop-kind";
      kind.textContent = p.kind === "Talk" ? `${n} talk${n === 1 ? "" : "s"} and posters` : p.kind;
      box.append(kind);
      if (p.text) { const t = document.createElement("p"); t.textContent = p.text; box.append(t); }
      if (n) {
        const ul = document.createElement("ul");
        for (const it of p.items) {
          const li = document.createElement("li");
          const a = document.createElement("a");
          a.href = (window.SITE_BASE || "") + it.url; a.textContent = `${it.year}: ${it.title}`;
          li.append(a); ul.append(li);
        }
        box.append(ul);
      }
      marker.bindPopup(box, { maxWidth: 320 });
      bounds.push(p.latlng);
    }
    if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 5 });
    el.addEventListener("click", () => map.scrollWheelZoom.enable(), { once: true });
  }
  start();
})();
