/* Teaching page: the newest long videos, and the newest forest and economics Shorts, from 21st Century Stats.
   The lists are read from the public project on GitHub. If they cannot be read, the section stays hidden.
   Nothing is loaded from the YouTube player until someone presses play. */
(function () {
  var box = document.getElementById("videos");
  if (!box || !window.fetch) return;
  var kinds = box.dataset.kinds.split(" "), hide = box.dataset.hide.split(" "), seen = {}, tiktok = {};

  function card(v, id) {
    var li = document.createElement("li"), b = document.createElement("button"), pic = document.createElement("span"),
        img = document.createElement("img"), title = document.createElement("span"), date = document.createElement("span");
    b.type = "button"; b.className = "short"; b.setAttribute("aria-label", "Play video: " + v.title);
    pic.className = "short-pic"; title.className = "short-title"; date.className = "short-date";
    img.alt = ""; img.loading = "lazy";
    var tries = ["hq720", "hqdefault"];
    function next() { var n = tries.shift(); if (n) img.src = "https://i.ytimg.com/vi/" + id + "/" + n + ".jpg"; else img.remove(); }
    img.onerror = next;
    img.onload = function () { if (img.naturalWidth <= 120) next(); };   /* YouTube's grey "no picture" image */
    next();
    title.textContent = v.title;
    date.textContent = new Date(v.time).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    pic.appendChild(img); b.appendChild(pic); b.appendChild(title); b.appendChild(date); li.appendChild(b);
    var on = document.createElement("span"); on.className = "short-on"; on.appendChild(document.createTextNode("Open on "));
    [["YouTube", "https://www.youtube.com/watch?v=" + id], ["TikTok", tiktok[id]]].forEach(function (x, n) {
      if (!x[1]) return;
      var a = document.createElement("a"); a.href = x[1]; a.textContent = x[0]; a.setAttribute("aria-label", x[0] + ": " + v.title);
      if (n) on.appendChild(document.createTextNode(" or ")); on.appendChild(a);
    });
    li.appendChild(on);
    b.addEventListener("click", function () {
      if (pic.classList.contains("playing")) return;
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1";
      f.title = v.title; f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.allowFullscreen = true;
      f.referrerPolicy = "strict-origin-when-cross-origin";
      pic.classList.add("playing"); pic.appendChild(f);
    });
    return li;
  }

  function get(name) { return fetch(box.dataset.from + name).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return []; }); }

  function fill(name, all, max, ok) {
    var list = box.querySelector(name);
    all.slice().reverse().forEach(function (v) {
      var id = String(v.video || "").split("/").pop();
      if (v.privacy !== "public" || !ok(v) || hide.indexOf(id) >= 0 || seen[id] || !/^[\w-]{11}$/.test(id) || list.children.length >= max) return;
      seen[id] = 1; list.appendChild(card(v, id));
    });
    list.parentNode.hidden = !list.children.length;
    return list.children.length;
  }

  Promise.all(["posted.json", "long.json", "tiktok.json"].map(get)).then(function (d) {
    d[2].forEach(function (t) { if (t.status === "sent" && /^https:\/\/(www\.)?tiktok\.com\//.test(t.link || "")) tiktok[t.video] = t.link; });
    var a = fill(".longs", d[1], +box.dataset.maxLong, function () { return true; }), b = fill(".brief", d[0], +box.dataset.max, function (v) { return kinds.indexOf(v.cat) >= 0; });
    if (!a && !b) return;
    box.classList.toggle("few", a < 2 && b < 2);      /* one of each: side by side, next to the heading */
    box.hidden = false;
    document.getElementById("videos-link").hidden = false;
    if (location.hash === "#videos") box.scrollIntoView();
  }).catch(function () {});
})();
