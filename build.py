"""Builds the website into the _site folder.

You normally never run this yourself: GitHub runs it automatically every time
you change something (see .github/workflows/deploy.yml).

To preview on your own computer:
    pip install -r requirements.txt
    python build.py
    python -m http.server 8000 --directory _site      (then open http://localhost:8000)

Content stays where it always was:
    _publications/   papers, theses, op-eds        (one .md file each)
    _talks/          talks and posters
    _posts/          essays / blog posts
    _teaching/       teaching
    _pages/cv.md     CV text
    _data/site.yml   name, tagline, links, research themes, journey
    _data/gallery.yml  photo albums
    _data/places.yml   map coordinates for talk locations
"""
from __future__ import annotations

import hashlib
import html
import json
import os
import re
import shutil
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.parse import quote

import markdown
import yaml
from jinja2 import Environment, FileSystemLoader, select_autoescape

ROOT = Path(__file__).parent
OUT = ROOT / "_site"
CACHE = ROOT / ".cache" / "images"
THEME = ROOT / "site"
# Where the site lives. "" for a root address (nishani53.github.io or a custom domain),
# "/website" for a project address like nishani53.github.io/website/. GitHub fills this in automatically.
BASE = os.environ.get("SITE_BASE", "").rstrip("/")
MAX_IMAGE = 2000      # longest side of photos on the site, in pixels
THUMB = 720           # gallery thumbnails

# ---------------------------------------------------------------------------
# Reading content
# ---------------------------------------------------------------------------
FRONT = re.compile(r"^---\s*\n(.*?)\n---\s*\n?(.*)$", re.S)


def read_doc(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    m = FRONT.match(text)
    meta, body = ({}, text) if not m else (yaml.safe_load(m.group(1)) or {}, m.group(2))
    meta["_body"] = body
    meta["_path"] = path
    return meta


def as_date(value) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return date(1900, 1, 1)


def clean_url(value) -> str:
    """Accept plain URLs and '[text](url)' markdown links; fix a common DOI typo."""
    v = str(value or "").strip()
    m = re.search(r"\((https?://[^)\s]+)\)", v)
    if m:
        v = m.group(1)
    v = v.strip("[]() ")
    v = v.replace("doi.org/10.101016/", "doi.org/10.1016/")
    return v if v.startswith(("http://", "https://", "/")) else ""


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:80]


def encode_path(p: str) -> str:
    """URL-encode a site path (spaces in folder names etc.)."""
    return quote(p, safe="/:%#?=&")


MD = markdown.Markdown(extensions=["extra", "sane_lists", "smarty"])
LIQUID = re.compile(r"{%.*?%}|{{.*?}}", re.S)


def md_to_html(text: str) -> str:
    text = LIQUID.sub("", text)
    MD.reset()
    out = MD.convert(text)
    # local images: encode the path and let the gallery viewer open them full screen
    def fix(m):
        return f'src="{encode_path(m.group(1))}" loading="lazy" data-zoom'
    out = re.sub(r'src="(/images/[^"]+)"', fix, out)
    out = re.sub(r'\swidth="\d+%"', "", out)
    return out


def plain(text: str, limit: int = 220) -> str:
    t = re.sub(r"<[^>]+>", " ", md_to_html(text))
    t = html.unescape(re.sub(r"\s+", " ", t)).strip()
    return t if len(t) <= limit else t[: limit].rsplit(" ", 1)[0] + "…"


def load_collection(folder: str, default_prefix: str) -> list[dict]:
    items = []
    for path in sorted((ROOT / folder).glob("*.md")):
        d = read_doc(path)
        if d.get("published") is False:
            continue
        d["date"] = as_date(d.get("date") or path.name[:10])
        slug = slugify(re.sub(r"^\d{4}-\d{2}-\d{2}-", "", path.stem))
        url = d.get("permalink") or f"/{default_prefix}/{path.stem}/"
        d["url"] = "/" + url.strip("/") + "/"
        d["slug"] = slug
        d["html"] = md_to_html(d["_body"])
        d["link"] = clean_url(d.get("paperurl") or d.get("link"))
        d["summary"] = (d.get("excerpt") and plain(str(d["excerpt"]), 260)) or plain(d["_body"], 260)
        d["venue"] = re.sub(r"\.$", "", str(d.get("venue") or "").strip())
        items.append(d)
    return sorted(items, key=lambda x: x["date"], reverse=True)


def outlet_name(venue: str) -> str:
    """'The Oregonian/OregonLive (Portland Oregon)' -> 'The Oregonian'."""
    v = re.sub(r"\s*\(.*?\)", "", venue)
    v = v.split("/")[0].strip()
    return v


# ---------------------------------------------------------------------------
# CV
# ---------------------------------------------------------------------------
def load_cv() -> list[dict]:
    """Split _pages/cv.md into its sections (headings underlined with ======)."""
    body = read_doc(ROOT / "_pages" / "cv.md")["_body"]
    body = LIQUID.sub("", body)
    parts = re.split(r"^(.+)\n=+\s*$", body, flags=re.M)
    sections = []
    for i in range(1, len(parts), 2):
        title = parts[i].strip().title().replace("&", "and").replace("And", "and")
        content = parts[i + 1]
        content = re.sub(r"<ul>\s*</ul>|<br>|<a [^>]*btn[^>]*>.*?</a>", "", content, flags=re.S).strip()
        sections.append({"title": title, "html": md_to_html(content) if content else "", "key": slugify(title)})
    return sections


# ---------------------------------------------------------------------------
# Images: shrink big photos, keep the same file names so every old link works
# ---------------------------------------------------------------------------
RASTER = {".jpg", ".jpeg", ".png", ".webp"}


def optimize_images() -> dict[str, str]:
    """Copy images/ to _site/images/, shrinking photos. Returns {path: thumb_path}."""
    from PIL import Image, ImageOps
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except ImportError:
        pass
    thumbs = {}
    src_root = ROOT / "images"
    for src in sorted(src_root.rglob("*")):
        if not src.is_file():
            continue
        rel = src.relative_to(src_root).as_posix()
        dest = OUT / "images" / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        if src.suffix.lower() not in RASTER:
            shutil.copy2(src, dest)
            continue
        stat = src.stat()
        key = hashlib.sha1(f"{rel}|{stat.st_size}|{int(stat.st_mtime)}|{MAX_IMAGE}|{THUMB}".encode()).hexdigest()
        cached, cached_thumb = CACHE / f"{key}{src.suffix.lower()}", CACHE / f"{key}.thumb.webp"
        if not cached.exists() or not cached_thumb.exists():
            CACHE.mkdir(parents=True, exist_ok=True)
            try:
                with Image.open(src) as im:
                    im = ImageOps.exif_transpose(im)
                    big = im.copy()
                    big.thumbnail((MAX_IMAGE, MAX_IMAGE))
                    if src.suffix.lower() in (".jpg", ".jpeg"):
                        big.convert("RGB").save(cached, "JPEG", quality=82, optimize=True, progressive=True)
                    elif src.suffix.lower() == ".png":
                        big.save(cached, "PNG", optimize=True)
                    else:
                        big.save(cached, quality=82)
                    if cached.stat().st_size > stat.st_size:  # never make a file bigger
                        shutil.copy2(src, cached)
                    small = im.convert("RGB")
                    small.thumbnail((THUMB, THUMB))
                    small.save(cached_thumb, "WEBP", quality=78)
            except Exception as exc:  # noqa: BLE001 - a broken image should not stop the build
                print(f"  ! could not process {rel}: {exc}")
                shutil.copy2(src, dest)
                continue
        shutil.copy2(cached, dest)
        tdest = OUT / "images" / "_thumbs" / (rel + ".webp")
        tdest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(cached_thumb, tdest)
        thumbs["/images/" + rel] = "/images/_thumbs/" + rel + ".webp"
    return thumbs


def load_people() -> dict | None:
    """Mentors and collaborators from _data/people.yml (the People page)."""
    path = ROOT / "_data" / "people.yml"
    if not path.exists():
        return None
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    data.setdefault("chapters", [])
    data["collaborators"] = data.get("collaborators") or []
    accents = ["forest", "sap", "sky"]
    everyone = []
    for i, chapter in enumerate(data["chapters"]):
        chapter["people"] = chapter.get("people") or []
        for p in chapter["people"]:
            p["accent"] = accents[i % 3]
            everyone.append(p)
    for p in data["collaborators"]:
        p["accent"] = "sap"
        everyone.append(p)
    for p in everyone:
        words = [w for w in re.split(r"[\s\-]+", str(p.get("name", ""))) if w]
        p["initials"] = (words[0][0] + (words[-1][0] if len(words) > 1 else "")).upper() if words else "?"
        photo = p.get("photo")
        if photo and not (ROOT / str(photo).lstrip("/")).exists():
            print(f"  ! people.yml: photo not found for {p.get('name')}: {photo}")
            p["photo"] = None
    data["all"] = everyone
    data["mentor_count"] = sum(len(c["people"]) for c in data["chapters"])
    return data if everyone else None


# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------
LOCAL_LINK = re.compile(r'((?:href|src|content|action)=")/(?!/)|(url=)/(?!/)')


def with_base(page: str) -> str:
    """Prefix every site-internal link with BASE, so the site works at a sub-address too."""
    if not BASE:
        return page
    return LOCAL_LINK.sub(lambda m: (m.group(1) or m.group(2)) + BASE + "/", page)

def main() -> None:
    started = datetime.now()
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    site = yaml.safe_load((ROOT / "_data" / "site.yml").read_text(encoding="utf-8"))
    gallery = yaml.safe_load((ROOT / "_data" / "gallery.yml").read_text(encoding="utf-8"))
    places = yaml.safe_load((ROOT / "_data" / "places.yml").read_text(encoding="utf-8"))
    people = load_people()
    for item in site.get("nav", []):
        if item.get("children"):
            item["children"] = [c for c in item["children"] if not c.get("needs") or site.get(c["needs"])]
            for c in item["children"]:
                c["path"] = c["url"].split("?")[0].split("#")[0]

    print("Optimizing images…")
    thumbs = optimize_images()

    pubs = load_collection("_publications", "publication")
    talks = load_collection("_talks", "talks")
    posts = load_collection("_posts", "posts")
    teaching = load_collection("_teaching", "teaching")
    for p in posts:
        p["type"] = "Essay"
        p["kind"] = "essay"
        p["minutes"] = max(1, round(len(re.findall(r"\w+", p["_body"])) / 230))
    for p in pubs:
        p["kind"] = {"Journal Article": "article", "Thesis": "thesis", "OpEd": "oped",
                     "Acknowledged Contributor": "contribution"}.get(p.get("type"), "article")
        if p["kind"] == "oped":
            p["outlet"] = outlet_name(p["venue"])

    articles = [p for p in pubs if p["kind"] == "article"]
    opeds = [p for p in pubs if p["kind"] == "oped"]
    writing = sorted(pubs + posts, key=lambda x: x["date"], reverse=True)

    # one entry per newspaper for the "In print" band (newest article from each)
    outlets, seen = [], set()
    for p in sorted(opeds, key=lambda x: x["date"], reverse=True):
        if p["outlet"] not in seen:
            seen.add(p["outlet"])
            outlets.append(p)

    for theme in site.get("themes", []):
        theme["items"] = [p for p in pubs if any(k.lower() in p["title"].lower() for k in theme.get("papers", []))]

    # Map points: talks grouped by place + extra places + study places
    points = {}
    for t in talks:
        loc = str(t.get("location") or "")
        if loc in places:
            pt = points.setdefault(loc, {"name": loc, "latlng": places[loc], "kind": "Talk", "items": []})
            pt["items"].append({"title": re.sub(r"^(Oral|Poster) Presentation:\s*", "", t["title"]),
                                "url": t["url"], "year": t["date"].year, "venue": t["venue"]})
    route = []
    for stop in places.get("route", []):
        name = stop.get("place")
        latlng = places.get(name) if isinstance(places.get(name), list) else next(
            (e["latlng"] for e in places.get("extra", []) if e.get("name") == name), None)
        if latlng:
            route.append({"name": name, "latlng": latlng, "label": stop.get("label", name)})
        else:
            print(f"  ! places.yml route: no coordinates for {name}")
    for extra in places.get("extra", []):
        points[extra["name"]] = {**extra, "items": []}
    for t in teaching:
        loc = str(t.get("location") or "")
        if loc in places and loc not in points:
            points[loc] = {"name": loc, "latlng": places[loc], "kind": "Study", "items": [],
                           "text": t["venue"]}
    map_points = list(points.values())

    for t in talks:
        t["short_title"] = re.sub(r"^(Oral|Poster) Presentation:\s*", "", t["title"])
        t["format"] = "Poster" if "Poster" in str(t.get("type")) else "Talk"
    talk_years = {}
    for t in talks:
        talk_years.setdefault(t["date"].year, []).append(t)

    # Gallery: add thumbnails and encoded URLs
    photo_count = 0
    for g in gallery["groups"]:
        for a in g["albums"]:
            a["html"] = md_to_html(a.get("text", ""))
            a["slug"] = slugify(a["title"])
            a["items"] = []
            for ph in a["photos"]:
                if ph not in thumbs:
                    print(f"  ! gallery photo not found: {ph}")
                    continue
                a["items"].append({"full": encode_path(ph), "thumb": encode_path(thumbs[ph])})
                photo_count += 1
    strip = []
    for want in ["/images/Forestry dialogue 2025/3.JPG", "/images/IUFRO3.JPG", "/images/BNP/IMG_2385.JPG",
                 "/images/mt1.jpg", "/images/Forestry dialogue 2025/1.JPG", "/images/IUFRO6.jpg",
                 "/images/BNP/IMG_1312.JPG", "/images/cali1.jpg", "/images/BNP/IMG_3081.JPG"]:
        if want in thumbs:
            strip.append({"full": encode_path(want), "thumb": encode_path(thumbs[want])})

    env = Environment(loader=FileSystemLoader(THEME / "templates"), autoescape=select_autoescape(["html"]),
                      trim_blocks=True, lstrip_blocks=True)
    env.filters["enc"] = encode_path
    env.filters["month"] = lambda d: d.strftime("%B %Y")
    env.filters["nice"] = lambda d: d.strftime("%b %-d, %Y")
    env.globals.update(site=site, year=date.today().year, thumbs=thumbs, base=BASE, people=people,
                       asset_version=hashlib.sha1(b"".join(p.read_bytes() for p in sorted((THEME / "static").glob("*.*")) if p.is_file())).hexdigest()[:8])

    def render(template: str, url: str, **ctx) -> None:
        dest = OUT / url.strip("/") / "index.html" if url not in ("/404.html",) else OUT / "404.html"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(with_base(env.get_template(template).render(page_url=url, **ctx)), encoding="utf-8")
        pages.append(url)

    pages: list[str] = []
    game_paper = next((p for p in articles if "mass timber processing facilities in Michigan" in p["title"]), None)
    render("home.html", "/", outlets=outlets, themes=site.get("themes", []), articles=articles, game_paper=game_paper,
           map_points=json.dumps(map_points), map_route=json.dumps(route, ensure_ascii=False), strip=strip, counts=dict(papers=len(articles), opeds=len(opeds),
           talks=len(talks), countries=3), latest_writing=writing[:4])
    render("research.html", "/publications/", title="Research", pubs=pubs, themes=site.get("themes", []), articles=articles)
    render("writing.html", "/writing/", title="Writing", writing=writing, outlets=outlets)
    render("redirect.html", "/year-archive/", target="/writing/")
    render("talks.html", "/talks/", title="Talks", talk_years=talk_years, talks=talks, map_points=json.dumps(map_points))
    render("teaching.html", "/teaching/", title="Teaching", teaching=teaching)
    render("gallery.html", "/photographs/", title="Gallery", gallery=gallery, photo_count=photo_count)
    render("cv.html", "/cv/", title="CV", sections=load_cv(), pubs=pubs, talks=talks, teaching=teaching)
    for p in pubs:
        render("item.html", p["url"], title=p["title"], item=p, section=("Writing", "/writing/") if p["kind"] == "oped" else ("Research", "/publications/"))
    for t in talks:
        render("item.html", t["url"], title=t["short_title"], item=t, section=("Talks", "/talks/"))
    for t in teaching:
        render("item.html", t["url"], title=t["title"], item=t, section=("Teaching", "/teaching/"))
    for p in posts:
        render("item.html", p["url"], title=p["title"], item=p, section=("Writing", "/writing/"), essay=True)
    if site.get("visitors_api"):
        render("visitors.html", "/visitors/", title="Visitors around the world",
               description="Where visitors to this site come from: countries, cities and a live globe.")
    if site.get("bluesky"):
        render("bluesky.html", "/bluesky/", title="Bluesky",
               description="Short notes on forests, markets and Nepal, live from Bluesky.")
    if people:
        render("people.html", "/people/", title="People",
               description="Mentors and collaborators: the labs and teams I have worked in at Michigan State, Oregon State and the University of Maine.")
    render("404.html", "/404.html", title="Page not found")

    # static files
    shutil.copytree(THEME / "static", OUT / "assets")
    if (ROOT / "files").exists():
        shutil.copytree(ROOT / "files", OUT / "files")
    for extra in ROOT.glob("google*.html"):
        shutil.copy2(extra, OUT / extra.name)
    (OUT / ".nojekyll").write_text("")
    # search index for the Ctrl+K palette
    kinds = {"article": "Peer-reviewed article", "thesis": "Thesis", "oped": "Op-ed", "essay": "Essay",
             "contribution": "Contribution"}
    index = [{"title": w["title"], "url": w["url"], "kind": kinds[w["kind"]], "year": w["date"].year,
              "text": " ".join([w["title"], w.get("venue", ""), w.get("outlet", ""), w["summary"], kinds[w["kind"]]]).lower()}
             for w in writing]
    index += [{"title": t["short_title"], "url": t["url"], "kind": t["format"], "year": t["date"].year,
               "text": " ".join([t["title"], t["venue"], str(t.get("location", ""))]).lower()} for t in talks]
    index += [{"title": t["title"], "url": t["url"], "kind": "Teaching", "year": t["date"].year,
               "text": " ".join([t["title"], t["venue"]]).lower()} for t in teaching]
    index += [{"title": label, "url": url, "kind": "Page", "year": "", "text": label.lower()} for label, url in
              [("Research", "/publications/"), ("Writing", "/writing/"), ("Talks", "/talks/"), ("Teaching", "/teaching/"),
               ("Gallery", "/photographs/"), ("CV", "/cv/"), ("Where would you build the mill? (game)", "/#mill-game")]
              + ([("Visitors around the world", "/visitors/")] if site.get("visitors_api") else [])
              + ([("People: mentors and collaborators", "/people/")] if people else [])
              + ([("Bluesky posts", "/bluesky/")] if site.get("bluesky") else [])]
    if people:
        index += [{"title": p["name"], "url": "/people/", "kind": "Person", "year": "",
                   "text": " ".join([p["name"], p.get("title", ""), p.get("text", "")]).lower()} for p in people["all"]]
    (OUT / "search.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
    (OUT / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {site['url']}{BASE}/sitemap.xml\n")
    urls = "".join(f"<url><loc>{site['url']}{BASE}{encode_path(u)}</loc></url>" for u in pages if u != "/404.html")
    (OUT / "sitemap.xml").write_text(
        f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>')
    print(f"Site address prefix: '{BASE or '/'}'")
    print(f"Built {len(pages)} pages and {len(thumbs)} images in {(datetime.now() - started).seconds}s -> {OUT}")


if __name__ == "__main__":
    sys.exit(main())
