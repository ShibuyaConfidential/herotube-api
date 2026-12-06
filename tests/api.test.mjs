import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE ?? "https://4gmyu-iqaaa-aaacr-aaafq-cai.raw.icp.net";
const TIMEOUT = 25000;

async function get(path) {
  const started = Date.now();
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(TIMEOUT) });
  const text = await res.text();
  return { res, text, ms: Date.now() - started };
}

const isNat = (v) => Number.isInteger(v) && v >= 0;

test("health: live, with counts and a sane clock", async () => {
  const { res, text, ms } = await get("/api/health");
  assert.equal(res.status, 200, text);
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
  const b = JSON.parse(text);
  assert.equal(b.ok, true);
  assert.equal(typeof b.demoMode, "boolean");
  assert(isNat(b.videos) && isNat(b.posts));
  // canister time is nanoseconds; must be within a day of this machine's clock
  const skewMs = Math.abs(Number(BigInt(b.time) / 1000000n) - Date.now());
  assert(skewMs < 86400000, `clock skew ${skewMs}ms`);
  console.log(`    health ${ms}ms  demoMode=${b.demoMode} videos=${b.videos} posts=${b.posts}`);
});

test("prices: coherent, and rate validity reported", async () => {
  const { res, text } = await get("/api/prices");
  assert.equal(res.status, 200, text);
  const b = JSON.parse(text);
  assert(isNat(b.subPriceCents) && b.subPriceCents >= 1 && b.subPriceCents <= 100000);
  assert.equal(typeof b.subsOpen, "boolean");
  assert(isNat(b.heroSubUnits) && b.heroSubUnits > 0);
  assert(isNat(b.heroVideoUnits) && b.heroVideoUnits > 0);
  assert.equal(b.heroDecimals, 8);
  // HERO prices must be whole tokens at 8 decimals
  const unit = 10 ** b.heroDecimals;
  assert.equal(b.heroSubUnits % unit, 0, "sub price is not a whole number of HERO");
  assert.equal(b.heroVideoUnits % unit, 0, "video price is not a whole number of HERO");
  for (const k of ["icp", "hero"]) {
    const r = b[k];
    assert(isNat(r.rate) && isNat(r.decimals), `${k} rate malformed`);
    assert.equal(typeof r.valid, "boolean");
    if (!r.valid) console.log(`    WARN ${k} rate is stale (valid=false)`);
  }
  // a valid ICP rate must be a plausible euro price
  if (b.icp.valid) {
    const eur = b.icp.rate / 10 ** b.icp.decimals;
    assert(eur > 0.01 && eur < 1000, `ICP/EUR implausible: ${eur}`);
  }
});

test("videos: array of published videos, no cover bytes", async () => {
  const { res, text } = await get("/api/videos");
  assert.equal(res.status, 200, text);
  const list = JSON.parse(text);
  assert(Array.isArray(list));
  const ids = new Set();
  for (const v of list) {
    for (const k of ["id", "title", "description", "mime"]) assert.equal(typeof v[k], "string", `${k} on ${v.id}`);
    for (const k of ["priceCents", "sizeBytes", "chunks", "likes", "comments"]) assert(isNat(v[k]), `${k} on ${v.id}`);
    assert.equal(typeof v.short, "boolean");
    assert(v.priceCents >= 1 && v.priceCents <= 100000, `price out of backend range on ${v.id}`);
    assert(v.chunks > 0 && v.chunks <= 2000, `chunks out of range on ${v.id}`);
    assert(!("cover" in v), "cover leaked into the API response");
    assert(!ids.has(v.id), `duplicate id ${v.id}`);
    ids.add(v.id);
  }
  console.log(`    videos: ${list.length}`);
});

test("posts: array of published posts", async () => {
  const { res, text } = await get("/api/posts");
  assert.equal(res.status, 200, text);
  const list = JSON.parse(text);
  assert(Array.isArray(list));
  for (const p of list) {
    for (const k of ["id", "title", "body"]) assert.equal(typeof p[k], "string");
    assert(!("published" in p));
  }
  console.log(`    posts: ${list.length}`);
});

test("unknown path: 404 listing the valid paths", async () => {
  const { res, text } = await get("/api/definitely-not-a-route");
  assert.equal(res.status, 404);
  const b = JSON.parse(text);
  assert.equal(b.error, "not found");
  assert.deepEqual(b.endpoints, ["/api/health", "/api/prices", "/api/videos", "/api/posts"]);
});

test("write methods are refused", async () => {
  for (const method of ["POST", "PUT", "DELETE"]) {
    const res = await fetch(BASE + "/api/health", { method, signal: AbortSignal.timeout(TIMEOUT) });
    assert.notEqual(res.status, 200, `${method} was accepted`);
    console.log(`    ${method} -> ${res.status}`);
  }
});

test("CORS is open", async () => {
  const { res } = await get("/api/health");
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("known gaps: trailing slash and HEAD body", async () => {
  const slash = await get("/api/health/");
  console.log(`    /api/health/ -> ${slash.res.status} (404 expected, documented gap)`);
  const head = await fetch(BASE + "/api/health", { method: "HEAD", signal: AbortSignal.timeout(TIMEOUT) });
  const body = await head.text();
  console.log(`    HEAD body length ${body.length} (non-zero is the documented gap)`);
});

test("certified domain refuses these responses", async () => {
  const res = await fetch("https://4gmyu-iqaaa-aaacr-aaafq-cai.icp.net/api/health", { signal: AbortSignal.timeout(TIMEOUT) });
  const text = await res.text();
  assert.notEqual(res.status, 200, "certified domain served an uncertified response");
  assert.match(text, /verification|Certification/i);
  console.log(`    certified domain -> ${res.status}, as documented`);
});
