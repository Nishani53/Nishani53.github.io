// Visitor counter for nareshkhanal.com.np (formerly nishani53.github.io)
// Runs on Cloudflare Workers (free plan) with a D1 database bound as "DB".
//
// What it stores for each visit: the UTC date and time, and the approximate
// country, region, city and map position that Cloudflare works out from the
// visitor's network. It never stores IP addresses and sets no cookies.
// A browser is counted once per 30 minutes of activity, like a "visit".
//
// Endpoints
//   POST /hit                      record a visit (sent by the website)
//   GET  /summary                  totals + globe points (home page)
//   GET  /stats?start=&end=        everything for the visitors page (dates YYYY-MM-DD, UTC, optional)

const ALLOWED_ORIGINS = [
  "https://nareshkhanal.com.np",
  "https://www.nareshkhanal.com.np",
  "https://nishani53.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
];
const VISIT_WINDOW = 30 * 60 * 1000;   // 30 minutes
const CACHE_FOR = 10 * 60 * 1000;      // stats are recomputed at most every 10 minutes
const MAX_PER_MINUTE = 120;            // simple flood protection

// Networks that belong to cloud and hosting companies. Visits from them are
// almost always bots and crawlers, not people. (Cloudflare itself is NOT listed,
// because people using the WARP app appear on Cloudflare's network.)
const DATACENTER_ASNS = new Set([
  8075,            // Microsoft (Azure) - e.g. Boydton VA, Moses Lake WA, Des Moines IA
  15169, 396982,   // Google, Google Cloud
  16509, 14618,    // Amazon AWS
  14061,           // DigitalOcean
  16276,           // OVH
  24940,           // Hetzner
  63949,           // Akamai / Linode
  20473,           // Vultr
  45102, 37963,    // Alibaba Cloud
  132203,          // Tencent Cloud
  31898,           // Oracle Cloud
  8100,            // QuadraNet
  36352,           // ColoCrossing
  51167,           // Contabo
]);
const BOT_UA = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|curl|wget|python|httpclient|okhttp|java\/|go-http|axios|node-fetch|facebookexternalhit|embedly|monitor|uptime|pingdom|scan|phantom|selenium|puppeteer|playwright/i;

// ---------------------------------------------------------------------------

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
      await ensureSchema(env);
      if (url.pathname === "/hit" && request.method === "POST") return await hit(request, env, ctx);
      if (url.pathname === "/summary" && request.method === "GET") return json(request, await cached(env, "summary", () => summary(env)));
      if (url.pathname === "/stats" && request.method === "GET") {
        const start = validDay(url.searchParams.get("start"));
        const end = validDay(url.searchParams.get("end"));
        return json(request, await cached(env, `stats:${start || ""}:${end || ""}`, () => stats(env, start, end)));
      }
      if (url.pathname === "/") return new Response("Visitor counter is running.\n", { headers: cors(request) });
      return new Response("Not found\n", { status: 404, headers: cors(request) });
    } catch (err) {
      console.error(err);
      return new Response("Server error\n", { status: 500, headers: cors(request) });
    }
  },
};

// ---------------------------------------------------------------------------
// Recording a visit

async function hit(request, env, ctx) {
  const origin = request.headers.get("Origin") || "";
  const ok = new Response(null, { status: 204, headers: cors(request) });
  if (!ALLOWED_ORIGINS.includes(origin)) return ok;              // only count visits from the website itself

  const cf = testCf(request, env) || request.cf || {};
  const ua = request.headers.get("User-Agent") || "";
  const asn = Number(cf.asn || 0);
  const cc = String(cf.country || "").toUpperCase();
  if (!ua || BOT_UA.test(ua) || DATACENTER_ASNS.has(asn)) return ok;
  if (!/^[A-Z]{2}$/.test(cc) || cc === "XX" || cc === "T1") return ok; // unknown or Tor

  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const ip = (env.TEST === "1" && request.headers.get("X-Test-IP")) || request.headers.get("CF-Connecting-IP") || "";

  // Same browser within 30 minutes? Recognised by a one-way fingerprint of
  // network address + browser, mixed with a random secret that changes every day.
  const h = await sha256((await dailySalt(env, day)) + "|" + ip + "|" + ua);
  const seen = await env.DB.prepare("SELECT ts FROM seen WHERE h = ?").bind(h).first();
  await env.DB.prepare("INSERT INTO seen (h, ts) VALUES (?, ?) ON CONFLICT(h) DO UPDATE SET ts = excluded.ts").bind(h, now).run();
  if (seen && now - seen.ts < VISIT_WINDOW) return ok;

  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE ts > ?").bind(now - 60000).first();
  if (recent && recent.n >= MAX_PER_MINUTE) return ok;

  const region = clip(cf.region), city = clip(cf.city);
  const lat = round1(cf.latitude), lon = round1(cf.longitude);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO visits (ts, day, cc, region, city, lat, lon) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(now, day, cc, region, city, lat, lon),
    env.DB.prepare(`INSERT INTO daily (day, cc, region, city, lat, lon, n) VALUES (?, ?, ?, ?, ?, ?, 1)
                    ON CONFLICT(day, cc, region, city) DO UPDATE SET n = n + 1`)
      .bind(day, cc, region, city, lat, lon),
    env.DB.prepare(`INSERT INTO places (cc, region, city, lat, lon, n, last) VALUES (?, ?, ?, ?, ?, 1, ?)
                    ON CONFLICT(cc, region, city) DO UPDATE SET n = n + 1, last = excluded.last,
                    lat = COALESCE(excluded.lat, lat), lon = COALESCE(excluded.lon, lon)`)
      .bind(cc, region, city, lat, lon, day),
  ]);

  // now and then, tidy up old fingerprints and secrets
  if (Math.random() < 0.05) {
    ctx.waitUntil(env.DB.batch([
      env.DB.prepare("DELETE FROM seen WHERE ts < ?").bind(now - 2 * VISIT_WINDOW),
      env.DB.prepare("DELETE FROM salt WHERE day < ?").bind(day),
    ]));
  }
  return ok;
}

// ---------------------------------------------------------------------------
// Reading the numbers

async function summary(env) {
  const today = utcDay(0);
  const [tot, tod, first, pts] = await Promise.all([
    env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS n, COUNT(DISTINCT cc) AS countries FROM places").first(),
    env.DB.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE day = ?").bind(today).first(),
    env.DB.prepare("SELECT MIN(day) AS d FROM daily").first(),
    env.DB.prepare("SELECT lat, lon, SUM(n) AS n FROM places WHERE lat IS NOT NULL GROUP BY lat, lon ORDER BY n DESC LIMIT 2000").all(),
  ]);
  return { total: tot.n, today: tod.n, countries: tot.countries, since: first.d, points: pts.results,
           generated: new Date().toISOString() };
}

async function stats(env, start, end) {
  const today = utcDay(0);
  const all = !start && !end;
  const s = start || "0000-01-01", e = end || "9999-12-31";
  const cards = await env.DB.prepare(`SELECT
      COALESCE(SUM(CASE WHEN day = ?1 THEN n END), 0) AS today,
      COALESCE(SUM(CASE WHEN day >= ?2 THEN n END), 0) AS d7,
      COALESCE(SUM(CASE WHEN day >= ?3 THEN n END), 0) AS d30,
      COALESCE(SUM(n), 0) AS all_time, MIN(day) AS since
    FROM daily`).bind(today, utcDay(-6), utcDay(-29)).first();

  const groups = all
    ? env.DB.prepare("SELECT cc, region, city, lat, lon, n, last FROM places ORDER BY n DESC, last DESC LIMIT 2000")
    : env.DB.prepare(`SELECT cc, region, city, MAX(lat) AS lat, MAX(lon) AS lon, SUM(n) AS n, MAX(day) AS last
        FROM daily WHERE day BETWEEN ? AND ? GROUP BY cc, region, city ORDER BY n DESC, last DESC LIMIT 2000`).bind(s, e);
  const countries = all
    ? env.DB.prepare("SELECT cc, SUM(n) AS n FROM places GROUP BY cc ORDER BY n DESC")
    : env.DB.prepare("SELECT cc, SUM(n) AS n FROM daily WHERE day BETWEEN ? AND ? GROUP BY cc ORDER BY n DESC").bind(s, e);
  const recent = env.DB.prepare(`SELECT day, cc, region, city FROM visits WHERE day BETWEEN ? AND ?
        ORDER BY id DESC LIMIT 2000`).bind(s, e);
  const [g, c, r] = await env.DB.batch([groups, countries, recent]);

  const cities = g.results;
  return {
    since: cards.since,
    cards: { today: cards.today, d7: cards.d7, d30: cards.d30, all: cards.all_time },
    range: { start: start || null, end: end || null, total: c.results.reduce((a, x) => a + x.n, 0) },
    countries: c.results,
    cities: cities.map(({ cc, region, city, n, last }) => ({ cc, region, city, n, last })),
    points: cities.filter((x) => x.lat !== null).map(({ lat, lon, n, cc, region, city }) => ({ lat, lon, n, cc, region, city })),
    recent: r.results,
    generated: new Date().toISOString(),
  };
}

// Results are kept in the database for a few minutes so that many page views
// cost only a few database reads (the free plan has a daily read allowance).
async function cached(env, key, compute) {
  const now = Date.now();
  const row = await env.DB.prepare("SELECT v, ts FROM cache WHERE k = ?").bind(key).first();
  if (row && now - row.ts < CACHE_FOR) return JSON.parse(row.v);
  const value = await compute();
  await env.DB.prepare("INSERT INTO cache (k, v, ts) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts")
    .bind(key, JSON.stringify(value), now).run();
  if (Math.random() < 0.05) await env.DB.prepare("DELETE FROM cache WHERE ts < ?").bind(now - 24 * 3600 * 1000).run();
  return value;
}

// ---------------------------------------------------------------------------
// Database tables (created automatically the first time the counter runs)

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  if (!env.DB) throw new Error('No database: add a D1 binding named "DB" in the Worker settings.');
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, day TEXT NOT NULL,
      cc TEXT NOT NULL, region TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', lat REAL, lon REAL)`),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS visits_day ON visits (day)"),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS visits_ts ON visits (ts)"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, cc TEXT NOT NULL, region TEXT NOT NULL,
      city TEXT NOT NULL, lat REAL, lon REAL, n INTEGER NOT NULL, PRIMARY KEY (day, cc, region, city))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS places (cc TEXT NOT NULL, region TEXT NOT NULL, city TEXT NOT NULL,
      lat REAL, lon REAL, n INTEGER NOT NULL, last TEXT NOT NULL, PRIMARY KEY (cc, region, city))`),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS seen (h TEXT PRIMARY KEY, ts INTEGER NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS salt (day TEXT PRIMARY KEY, v TEXT NOT NULL)"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS cache (k TEXT PRIMARY KEY, v TEXT NOT NULL, ts INTEGER NOT NULL)"),
  ]);
  schemaReady = true;
}

// ---------------------------------------------------------------------------
// Helpers

async function dailySalt(env, day) {
  const row = await env.DB.prepare("SELECT v FROM salt WHERE day = ?").bind(day).first();
  if (row) return row.v;
  const v = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.prepare("INSERT INTO salt (day, v) VALUES (?, ?) ON CONFLICT(day) DO NOTHING").bind(day, v).run();
  return (await env.DB.prepare("SELECT v FROM salt WHERE day = ?").bind(day).first()).v;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function cors(request) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

function json(request, data) {
  return new Response(JSON.stringify(data), {
    headers: { ...cors(request), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=120" },
  });
}

function utcDay(offsetDays) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
}
function validDay(v) { return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null; }
function clip(v) { return String(v || "").slice(0, 80); }
function round1(v) { const n = parseFloat(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 : null; }

// Local testing only: lets a test send a fake location. Ignored unless the
// Worker has a variable TEST set to "1", which the live Worker never has.
function testCf(request, env) {
  if (env.TEST !== "1") return null;
  const v = request.headers.get("X-Test-Cf");
  return v ? JSON.parse(v) : null;
}
