# How this website works

The site is built by `build.py` from the same content files as before. GitHub rebuilds and publishes it
automatically each time you change something (about 2 minutes).

## Adding things (same as before)
- **New paper, thesis or op-ed:** add a `.md` file to `_publications/` (copy an existing one).
  Use `type: "Journal Article"`, `"Thesis"`, `"OpEd"` or `"Acknowledged Contributor"`.
- **New talk:** add a `.md` file to `_talks/`. If its `location` is a new city, add the city's
  coordinates to `_data/places.yml` so it appears on the map.
- **New essay:** add a `.md` file to `_posts/`.
- **CV:** edit `_pages/cv.md`. Replace `files/Khanal_CV 2026.pdf` to update the PDF.
- **Photos:** put them in `images/` and list them in `_data/gallery.yml`. Big photos are shrunk
  automatically on the website; your originals stay untouched.

## Changing the home page
Edit `_data/site.yml`: your one-line tagline, profile links, the three research themes,
and the "road so far" timeline.

## Design files
`site/templates/` (page layouts), `site/static/style.css` (colors, fonts, spacing),
`site/static/hero.js` (the animated forest-to-mill map).

## Visitor globe and visitors page
The spinning globe on the home page and the page at `/visitors/` get their numbers from a small
counter on Cloudflare (see `visitors-counter/README.md`). Its address is `visitors_api` in
`_data/site.yml`; set it to `""` to switch the globe, the page and the counting off.
Numbers refresh about every 10 minutes. To stop counting your own visits, tick
"Don't count my own visits from this browser" at the bottom of `/visitors/` (once per browser).

## News, awards, people and the moving map
- **Latest news / News and media page:** papers, op-eds, essays and talks appear on their own.
  For anything else (a new job, an award, an interview) add one line to `_data/news.yml`.
- **Awards page:** made from the "AWARDS & GRANTS" list in `_pages/cv.md`. Edit the CV and the page follows.
- **People page:** `_data/people.yml`. Photos go in `images/people/`.
- **Moving map route:** the `route:` list at the bottom of `_data/places.yml`.

## Citation counts and link previews
- "Cited by N" comes from OpenAlex (free) each time the site is rebuilt, for papers whose link is a DOI.
- Every page gets its own preview picture for LinkedIn, Bluesky and email, drawn automatically.

## Your own domain
The site lives at **https://nareshkhanal.com.np** (Settings → Pages → Custom domain; DNS at Cloudflare).
`url:` in `_data/site.yml` is that address. Old `nishani53.github.io` links redirect automatically
as long as the custom domain stays set. The `.np` registry sometimes asks owners to re-verify:
answer those emails quickly, or the domain can be suspended.

## Built to run unattended (checked December 2026)
- The site rebuilds when you upload files and once a week by itself (Mondays), which refreshes
  citation counts and the © year. If OpenAlex can't be reached, the last numbers are kept.
- GitHub switches off scheduled runs after 60 days without activity; the `keepalive` job in
  `deploy.yml` re-enables the workflow on every run, so the weekly rebuild never stops.
- `requirements.txt` caps each library below its next major version, and the workflow uses
  current GitHub actions (checkout v6, Pages v5/v6). `include-hidden-files: true` keeps the
  `.well-known/` folder, which Bluesky needs for the @nareshkhanal.com.np handle.
- Tested: the site builds the same way when the date is set to 2027, 2028 and 2029.

## Going back to the old design
Settings → Pages → Source: "Deploy from a branch". The old Jekyll files are still in the repository.
