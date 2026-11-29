// "Bluesky" page: shows the latest posts from the Bluesky account set in _data/site.yml.
// Reads Bluesky's free public feed straight from the visitor's browser, so new posts
// appear here on their own. Nothing to update by hand.
(() => {
  const root = document.getElementById("bsky");
  if (!root) return;
  const handle = root.dataset.handle;
  const actor = root.dataset.actor || handle;   // the account id (did:plc:…) works even if the handle is unverified
  const API = "https://public.api.bsky.app/xrpc/";
  const list = document.getElementById("bsky-posts");
  const more = document.getElementById("bsky-more");
  const status = document.getElementById("bsky-status");
  const profileUrl = `https://bsky.app/profile/${handle}`;
  let cursor = null;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = new Intl.NumberFormat("en-US", { notation: "compact" });
  const when = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const postUrl = (post) => `https://bsky.app/profile/${post.author.did || post.author.handle}/post/${post.uri.split("/").pop()}`;
  const shownHandle = (h) => (!h || h === "handle.invalid" ? handle : h);
  const safeUrl = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);
  const get = (method, params) => fetch(API + method + "?" + new URLSearchParams(params)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });

  // text with links, @mentions and #tags (Bluesky marks them by byte position)
  function richText(text, facets) {
    const out = document.createDocumentFragment();
    const addText = (t) => t.split("\n").forEach((line, i) => { if (i) out.append(el("br")); if (line) out.append(line); });
    if (!facets || !facets.length) { addText(text || ""); return out; }
    const bytes = new TextEncoder().encode(text), dec = new TextDecoder();
    let pos = 0;
    for (const f of [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart)) {
      const { byteStart: s, byteEnd: e } = f.index;
      if (s < pos || e > bytes.length) continue;
      addText(dec.decode(bytes.slice(pos, s)));
      const label = dec.decode(bytes.slice(s, e));
      const feat = (f.features || [])[0] || {};
      let href = null;
      if (feat.$type === "app.bsky.richtext.facet#link") href = safeUrl(feat.uri);
      else if (feat.$type === "app.bsky.richtext.facet#mention") href = `https://bsky.app/profile/${encodeURIComponent(feat.did)}`;
      else if (feat.$type === "app.bsky.richtext.facet#tag") href = `https://bsky.app/hashtag/${encodeURIComponent(feat.tag)}`;
      if (href) { const a = el("a", null, label); a.href = href; a.target = "_blank"; a.rel = "noopener"; out.append(a); }
      else addText(label);
      pos = e;
    }
    addText(dec.decode(bytes.slice(pos)));
    return out;
  }

  function media(embed, post) {
    if (!embed) return null;
    const t = embed.$type || "";
    if (t.startsWith("app.bsky.embed.images")) {
      const imgs = embed.images || [];
      const box = el("div", "bsky-imgs n" + Math.min(imgs.length, 4));
      imgs.slice(0, 4).forEach((im) => {
        const a = el("a"); a.href = safeUrl(im.fullsize) || postUrl(post); a.target = "_blank"; a.rel = "noopener";
        const img = el("img"); img.src = im.thumb; img.alt = im.alt || ""; img.loading = "lazy";
        a.append(img); box.append(a);
      });
      return box;
    }
    if (t.startsWith("app.bsky.embed.video")) {
      const a = el("a", "bsky-video"); a.href = postUrl(post); a.target = "_blank"; a.rel = "noopener";
      if (embed.thumbnail) { const img = el("img"); img.src = embed.thumbnail; img.alt = embed.alt || "Video"; img.loading = "lazy"; a.append(img); }
      a.append(el("span", "bsky-play", "▶ Watch on Bluesky"));
      return a;
    }
    if (t.startsWith("app.bsky.embed.external")) {
      const x = embed.external || {}, href = safeUrl(x.uri);
      if (!href) return null;
      const a = el("a", "bsky-card"); a.href = href; a.target = "_blank"; a.rel = "noopener";
      if (x.thumb) { const img = el("img"); img.src = x.thumb; img.alt = ""; img.loading = "lazy"; a.append(img); }
      const body = el("span", "bsky-card-body");
      body.append(el("span", "bsky-card-host", new URL(href).hostname.replace(/^www\./, "")));
      if (x.title) body.append(el("strong", null, x.title));
      if (x.description) body.append(el("span", "bsky-card-desc", x.description));
      a.append(body);
      return a;
    }
    if (t.startsWith("app.bsky.embed.recordWithMedia")) {
      const wrap = el("div");
      const m = media(embed.media, post); if (m) wrap.append(m);
      const q = media(embed.record, post); if (q) wrap.append(q);
      return wrap;
    }
    if (t.startsWith("app.bsky.embed.record")) {
      const r = embed.record || {};
      if (!r.author || !r.value) return null;
      const a = el("a", "bsky-quote"); a.href = postUrl(r); a.target = "_blank"; a.rel = "noopener";
      a.append(el("span", "bsky-quote-who", (r.author.displayName || r.author.handle) + "  @" + r.author.handle));
      a.append(el("span", "bsky-quote-text", (r.value.text || "").slice(0, 280)));
      return a;
    }
    return null;
  }

  function card(item) {
    const post = item.post;
    const repost = item.reason && (item.reason.$type || "").includes("reasonRepost");
    const art = el("article", "bsky-post");
    if (repost) art.append(el("p", "bsky-repost", "↻ Reposted"));
    const head = el("header", "bsky-head");
    if (post.author.avatar) { const av = el("img", "bsky-av"); av.src = post.author.avatar; av.alt = ""; av.loading = "lazy"; head.append(av); }
    const who = el("span", "bsky-who");
    who.append(el("strong", null, post.author.displayName || shownHandle(post.author.handle)), el("span", null, "@" + shownHandle(post.author.handle)));
    head.append(who);
    art.append(head);
    const text = el("p", "bsky-text"); text.append(richText(post.record.text, post.record.facets));
    if (post.record.text) art.append(text);
    const m = media(post.embed, post); if (m) art.append(m);
    const foot = el("footer", "bsky-foot");
    const date = el("a", "bsky-date", when(post.record.createdAt || post.indexedAt)); date.href = postUrl(post); date.target = "_blank"; date.rel = "noopener";
    const counts = el("span", "bsky-counts");
    counts.append(el("span", null, `💬 ${fmt.format(post.replyCount || 0)}`), el("span", null, `↻ ${fmt.format((post.repostCount || 0) + (post.quoteCount || 0))}`), el("span", null, `♥ ${fmt.format(post.likeCount || 0)}`));
    counts.setAttribute("aria-label", `${post.replyCount || 0} replies, ${post.repostCount || 0} reposts, ${post.likeCount || 0} likes`);
    foot.append(date, counts);
    art.append(foot);
    return art;
  }

  function load() {
    more.disabled = true;
    status.textContent = list.children.length ? "Loading more…" : "Loading posts…";
    const params = { actor, limit: 20, filter: "posts_no_replies" };
    if (cursor) params.cursor = cursor;
    get("app.bsky.feed.getAuthorFeed", params).then((d) => {
      (d.feed || []).forEach((item) => { if (item.post && item.post.record) list.append(card(item)); });
      cursor = d.cursor || null;
      more.hidden = !cursor || !(d.feed || []).length;
      more.disabled = false;
      status.textContent = list.children.length ? "" : "No posts yet.";
    }).catch(() => {
      more.disabled = false;
      status.textContent = "";
      const p = el("p", "bsky-error");
      const a = el("a", null, "see them on Bluesky"); a.href = profileUrl; a.target = "_blank"; a.rel = "noopener";
      p.append("The posts could not be loaded right now. You can ", a, ".");
      status.replaceChildren(p);
    });
  }

  // profile header
  get("app.bsky.actor.getProfile", { actor }).then((p) => {
    if (p.avatar) { const av = document.getElementById("bsky-avatar"); av.src = p.avatar; av.hidden = false; }
    document.getElementById("bsky-name").textContent = p.displayName || shownHandle(p.handle);
    if (p.description) document.getElementById("bsky-bio").textContent = p.description;
    document.getElementById("bsky-stats").textContent =
      `${fmt.format(p.postsCount || 0)} posts · ${fmt.format(p.followersCount || 0)} followers · ${fmt.format(p.followsCount || 0)} following`;
  }).catch(() => { /* the header keeps its defaults */ });

  more.addEventListener("click", load);
  load();
})();
