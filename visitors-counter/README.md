# Visitor counter

`worker.js` is the small program that counts visits for the globe on the home page
and the "Visitors around the world" page (`/visitors/`). It runs on Cloudflare Workers
(free plan) with a Cloudflare D1 database. It is kept here only as a record: GitHub
does not run it. The live copy is the one pasted into the Cloudflare dashboard.

- It counts a browser once per 30 minutes, not every page.
- It stores the date and the approximate country, region and city. No IP addresses, no cookies.
- It ignores search engines, bots, cloud data centers, Tor, and requests from other websites.
- Its tables are created automatically the first time it runs.

To change the counter: edit the code in the Cloudflare dashboard (Workers & Pages →
visitors → Edit code → Deploy), then copy the new version here so the record stays up to date.

To switch the globe and the visitors page off: set `visitors_api: ""` in `_data/site.yml`.
