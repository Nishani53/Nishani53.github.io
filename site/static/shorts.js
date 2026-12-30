/* Teaching page: the newest forest and economics videos from 21st Century Stats.
   The list is read from the public project on GitHub. If it cannot be read, the section stays hidden.
   Nothing is loaded from the YouTube player until someone presses play. */
(function () {
  var box = document.getElementById("videos");
  if (!box || !window.fetch) return;
  var kinds = box.dataset.kinds.split(" "), hide = box.dataset.hide.split(" "), list = box.querySelector(".shorts");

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

  fetch(box.dataset.list).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (all) {
    var seen = {};
    all.slice().reverse().forEach(function (v) {
      var id = String(v.video || "").split("/").pop();
      if (v.privacy !== "public" || kinds.indexOf(v.cat) < 0 || hide.indexOf(id) >= 0 || seen[id] || !/^[\w-]{11}$/.test(id)) return;
      if (list.children.length >= +box.dataset.max) return;
      seen[id] = 1; list.appendChild(card(v, id));
    });
    if (!list.children.length) return;
    box.hidden = false;
    document.getElementById("videos-link").hidden = false;
    if (location.hash === "#videos") box.scrollIntoView();
  }).catch(function () {});
})();
