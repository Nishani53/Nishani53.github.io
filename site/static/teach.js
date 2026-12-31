/* Teaching page: the state outlines, the forest that you cut, and the map that finds twins.
   Nothing about the visitor is sent anywhere. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, NS = "http://www.w3.org/2000/svg";
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function s(tag, attrs, kids) {
    var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (typeof kids === "string") e.textContent = kids; else (kids || []).forEach(function (c) { e.append(c); });
    return e;
  }
  function h(tag, cls, kids) { var e = document.createElement(tag); if (cls) e.className = cls; [].concat(kids || []).forEach(function (c) { e.append(c); }); return e; }
  function money(v) { return (v < 0 ? "-$" : "$") + Math.abs(Math.round(v)).toLocaleString("en-US"); }

  /* ---------- 1. courses ---------- */
  var states = document.querySelector(".states");
  if (states && !still && window.IntersectionObserver) {
    states.classList.add("wait");
    var so = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { so.disconnect(); requestAnimationFrame(function () { states.classList.remove("wait"); }); } }, { threshold: .3 });
    so.observe(states);
  }

  /* ---------- 2. when would you cut? ----------
     A simple teaching model, per hectare: wood = 420 (1 - e^(-0.032 age))^3 cubic metres at $38, planting costs $450,
     and the discount rate is 4%. The score is the land value when you repeat the same choice forever (Faustmann). */
  (function () {
    var svg = $("cut-svg"), go = $("cut-go"), said = $("cut-said"); if (!svg) return;
    var LAST = 100, R = .04;
    function wood(t) { return 420 * Math.pow(1 - Math.exp(-.032 * t), 3) * 38; }
    function land(t) { return (wood(t) * Math.exp(-R * t) - 450) / (1 - Math.exp(-R * t)); }
    var best = 10; for (var i = 10; i <= LAST; i++) if (land(i) > land(best)) best = i;
    var trees = [], age = 0, state = "idle", from, seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    svg.append(s("circle", { cx: 545, cy: 76, r: 30, fill: "#f2c14e" }), s("path", { class: "cut-hill", d: "M0 262Q150 168 330 236T640 206V380H0Z" }), s("path", { class: "cut-ground", d: "M0 288Q320 262 640 288V380H0Z" }));
    var stand = s("g", {}), stumps = s("g", {}), chart = s("g", { class: "cut-chart" }); svg.append(stumps, stand, chart);
    [[290, 13, .74], [318, 11, .9], [352, 9, 1.08]].forEach(function (row, r) {
      for (var k = 0; k < row[1]; k++) {
        var x = (k + .5 + (rnd() - .5) * .5) * 640 / row[1], y = row[0] + (rnd() - .5) * 9, g = s("g", { class: "cut-tree " + "abc"[Math.floor(rnd() * 3)] }, [
          s("rect", { class: "trunk", x: -4, y: -22, width: 8, height: 24 }), s("path", { class: "leaf", d: "M0-172L27-112H15L37-66H20L46-18H-46L-20-66H-37L-15-112H-27Z" })]);
        var place = s("g", { transform: "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")" }, [g]);
        stand.append(place); trees.push({ g: g, x: x, y: y, big: row[2] * (.82 + rnd() * .36), side: rnd() < .5 ? -1 : 1, late: rnd() * 350 });
      }
    });
    function draw() {
      var grow = .06 + .94 * Math.pow(1 - Math.exp(-.034 * age), 1.25);
      trees.forEach(function (t, k) { var sway = still ? 0 : Math.sin(age * .8 + k) * 1.1; t.g.style.transform = "rotate(" + sway.toFixed(2) + "deg) scale(" + (grow * t.big * .92).toFixed(3) + ")"; });
      $("cut-age").textContent = Math.floor(age); $("cut-value").textContent = money(wood(Math.floor(age)));
    }
    function clear() {
      stumps.textContent = chart.textContent = said.textContent = ""; age = 0;
      trees.forEach(function (t) { t.g.classList.remove("down"); t.g.style.transitionDelay = ""; });
    }
    function tick(now) {
      if (state !== "grow") return;
      if (from == null) from = now;
      var a = Math.min(LAST, (now - from) / 1000 * 7); if (still) a = Math.floor(a / 5) * 5;
      age = a; draw(); if (age >= LAST) cut(); else requestAnimationFrame(tick);
    }
    function cut() {
      state = "done"; age = Math.floor(age); draw();
      trees.forEach(function (t) {
        stumps.append(s("ellipse", { class: "cut-stump", cx: t.x, cy: t.y, rx: 7 * t.big, ry: 3.4 * t.big }));
        t.g.style.transitionDelay = still ? "" : t.late + "ms"; t.g.classList.add("down"); t.g.style.transform = "rotate(" + 84 * t.side + "deg) scale(" + (t.big * .8 * (1 - Math.exp(-.034 * age))).toFixed(3) + ")";
      });
      var share = age < 5 ? -1 : land(age) / land(best), p = Math.round(share * 100), t;
      if (Math.abs(age - best) <= 1) t = "You cut at " + age + " years. Perfect: nobody can do better than that here.";
      else if (share <= 0) t = "You cut at " + age + " years, and the land lost money. " + (age < best ? "The trees were too small to pay for the planting." : "The wood was worth more, but you waited so long that the same money in a bank would have grown faster.") + " The best age was " + best + ".";
      else t = "You cut at " + age + " years and earned " + p + "% of the best possible. " + (age < best ? "A little more patience would have paid." : "The trees kept growing, but slower than money in a bank.") + " The best age was " + best + ".";
      said.textContent = t; go.textContent = "Plant again"; setTimeout(curve, still ? 0 : 1100);
    }
    function curve() {                                     /* what every possible age would have earned */
      if (state !== "done") return;
      var X = function (a) { return 60 + a / LAST * 520; }, lo = Math.min(0, land(LAST)), Y = function (v) { return 236 - (v - lo) / (land(best) - lo) * 150; }, d = "";
      for (var a = 19; a <= LAST; a++) if (land(a) > lo - 1) d += (d ? "L" : "M") + X(a).toFixed(1) + " " + Y(land(a)).toFixed(1);
      chart.append(s("path", { d: d, pathLength: 1 }));
      var y = Math.max(lo, age < 5 ? lo : land(age)), end = X(best) > 400;
      chart.append(s("circle", { cx: X(best), cy: Y(land(best)), r: 9, fill: "#e9a92c" }), s("text", { x: X(best), y: Y(land(best)) - 18, "text-anchor": "middle" }, "best: " + best + " years"));
      if (Math.abs(age - best) > 1) chart.append(s("circle", { cx: X(age), cy: Y(y), r: 9, fill: "#c2452d" }), s("text", { x: X(age) + (age > 80 ? 4 : 16), y: Y(y) + (age > 80 ? -18 : age < best ? 26 : 2), "text-anchor": age > 80 ? "end" : "start" }, "you: " + age));
      chart.append(s("text", { class: "soft", x: 26, y: 34 }, "What the land earns, by cutting age"));
    }
    go.addEventListener("click", function () {
      if (state === "grow") return cut();
      clear(); state = "grow"; from = null; go.textContent = "Cut now"; requestAnimationFrame(tick);
    });
    age = 26; draw(); $("cut-age").textContent = "0"; $("cut-value").textContent = "$0";
  })();

  /* ---------- 3. Time Twin ---------- the same matching as /time-twin/, with its data */
  (function () {
    var stage = $("twin-stage"), map = $("twin-map"), box = $("twin-card"), pause = $("twin-pause"); if (!stage || !window.IntersectionObserver) return;
    var D, M, over, seen = false, auto = !still, timer, now, line = ["np", "in", "ke", "pl", "mx", "et", "ph", "us", "br", "bd", "tr", "gh", "id", "pk", "ro", "eg"], at = 0;
    function point(r) { return r.map(function (v, i) { return ((D.log[i] ? Math.log(Math.max(v, .05)) : v) - D.mean[i]) / D.sd[i]; }); }
    function twin(c) {
      var n = D.numbers[c], y = D.lands[c].latest, a = point(n.v[n.y.indexOf(y)]), best = null;
      for (var k in D.numbers) if (k !== c) {
        var q = D.numbers[k]; if (!q.p) q.p = q.v.map(point);
        for (var i = 0; i < q.y.length; i++) if (q.y[i] <= y - D.gap && q.ok[i] === "1") {
          var d = 0; for (var j = 0; j < a.length; j++) d += D.weights[j] * (a[j] - q.p[i][j]) * (a[j] - q.p[i][j]);
          if (!best || d < best.d) best = { d: d, c: k, y: q.y[i], v: q.v[i] };
        }
      }
      best.mine = n.v[n.y.indexOf(y)]; best.d = Math.sqrt(best.d / D.weights.reduce(function (p, w) { return p + w; }, 0)); return best;
    }
    function count(e, to, form) {
      if (still) { e.textContent = form(to); return; }
      var t0 = performance.now() + 1200, run = now; e.textContent = form(0);
      (function step(t) { if (run !== now) return; var k = Math.min(1, Math.max(0, (t - t0) / 900)); e.textContent = form(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); })(t0);
    }
    function show(c) {
      now = c; var t = twin(c), a = M.spot[c], b = M.spot[t.c], far = Math.hypot(b[0] - a[0], b[1] - a[1]);
      map.querySelectorAll(".is-now,.is-then").forEach(function (p) { p.classList.remove("is-now", "is-then"); });
      [[c, "is-now"], [t.c, "is-then"]].forEach(function (x) { var p = map.querySelector('[data-c="' + x[0] + '"]'); if (p) p.classList.add(x[1]); });
      over.textContent = "";
      over.append(s("path", { class: "arc", pathLength: 1, d: "M" + a + "Q" + (a[0] + b[0]) / 2 + "," + (Math.min(a[1], b[1]) - Math.min(120, 14 + far * .25)) + " " + b }),
        s("circle", { class: "is-now", cx: a[0], cy: a[1], r: 8, stroke: "#fff", "stroke-width": 2.5 }), s("circle", { class: "is-then", cx: b[0], cy: b[1], r: 8, stroke: "#fff", "stroke-width": 2.5 }));
      function half(cls, k, when) { var im = h("img"); im.src = "/time-twin/flags/" + k + ".svg"; im.alt = ""; return h("div", cls, [im, h("b", "", D.lands[k].name), h("span", "", when)]); }
      var link = h("a"), url = "/time-twin/" + D.lands[c].slug + "/"; link.href = $("twin-open").href = url;
      link.append(h("div", "twin-half", [half("n", c, "today"), half("t", t.c, (t.d < D.loose ? "in " : "nearest, in ") + t.y)]));
      [["income", "income per person", money], ["life", "years of life", function (v) { return v.toFixed(0); }], ["children", "children per woman", function (v) { return v.toFixed(1); }]].forEach(function (m, i) {
        var k = D.names.indexOf(m[0]), x = h("b"), y = h("b"), r = h("div", "twin-row", [h("small", "", m[1]), x, y]); r.style.setProperty("--i", i); link.append(r); count(x, t.mine[k], m[2]); count(y, t.v[k], m[2]);
      });
      box.textContent = ""; box.append(link);
    }
    function next() { clearTimeout(timer); if (!auto || !seen || document.hidden) return; show(line[at++ % line.length]); timer = setTimeout(next, 6500); }
    function play(on) { auto = on; pause.textContent = on ? "Pause" : "Play"; clearTimeout(timer); if (on) next(); }
    function start(r) {
      D = r[0]; M = r[1]; map.append(s("path", { class: "l", d: M.other }));
      for (var c in M.land) { var p = s("path", { class: "l", d: M.land[c], "data-c": c }); if (D.lands[c] && D.lands[c].latest) { p.classList.add("c"); p.append(s("title", {}, D.lands[c].name)); } map.append(p); }
      over = s("g", { "pointer-events": "none" }); map.append(over);
      line = line.filter(function (c) { return D.lands[c] && D.lands[c].latest; });
      map.addEventListener("click", function (e) { var c = e.target.closest("[data-c]"); c = c && c.dataset.c; if (c && D.lands[c] && D.lands[c].latest) { play(false); show(c); } });
      pause.hidden = false; pause.textContent = auto ? "Pause" : "Play"; pause.addEventListener("click", function () { play(!auto); });
      document.addEventListener("visibilitychange", next);
      new IntersectionObserver(function (e) { seen = e[0].isIntersecting; if (seen) next(); else clearTimeout(timer); }, { threshold: .25 }).observe(stage);
      if (!auto) show(line[0]);
    }
    var lo = new IntersectionObserver(function (e) {
      if (!e[0].isIntersecting) return; lo.disconnect();
      Promise.all(["data.json", "map.json"].map(function (f) { return fetch("/time-twin/" + f).then(function (r) { if (!r.ok) throw 0; return r.json(); }); })).then(start).catch(function () { stage.hidden = true; document.querySelector(".twin-hint").hidden = true; });
    }, { rootMargin: "700px" }); lo.observe(stage);
  })();
})();
