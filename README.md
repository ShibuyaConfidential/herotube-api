# HeroTube JSON API

HeroTube is a pay-to-unlock video platform running entirely on the Internet Computer. Its backend canister serves four read-only JSON endpoints over HTTP, documented here, plus a dependency-free Node test suite that exercises them.

**Base URL:** `https://4gmyu-iqaaa-aaacr-aaafq-cai.raw.icp.net`

No authentication, no write operations, published content only.

## Endpoints

All four are `GET`. Any other method returns `405`. An unknown path returns `404` with the list of valid paths in the body.

| Path | Returns | Shape |
| --- | --- | --- |
| `/api/health` | Canister liveness, demo flag, content counts, canister time | Object |
| `/api/prices` | Subscription price, HERO flat prices, both exchange rates and their validity | Object |
| `/api/videos` | Every published video, without the file bytes or cover image | Array |
| `/api/posts` | Every published post | Array |

Responses carry `content-type: application/json; charset=utf-8`, `access-control-allow-origin: *` and `cache-control: no-store`.

```bash
curl -s https://4gmyu-iqaaa-aaacr-aaafq-cai.raw.icp.net/api/health
```

```json
{"ok":true,"demoMode":false,"videos":1,"posts":0,"time":1796543228506898357}
```

## Fields

All timestamps are canister time in **nanoseconds** since the Unix epoch, not milliseconds.

### /api/videos

| Key | Type | Meaning |
| --- | --- | --- |
| `id` | string | Video identifier |
| `title` | string | Display title |
| `description` | string | Display description |
| `priceCents` | number | Price in euro cents. The euro price is fixed; the token amount is worked out at payment time |
| `mime` | string | Media type of the stored file |
| `sizeBytes` | number | Total size of the stored file |
| `chunks` | number | Number of pieces the file is stored in |
| `short` | boolean | Whether it appears under the Shorts tab |
| `likes` | number | Like count |
| `comments` | number | Comment count |
| `created` | number | Upload time, nanoseconds |

The cover image is deliberately omitted. It is stored as a base64 `data:` URL of one video frame, and including it would make a single response several hundred kilobytes.

### /api/prices

| Key | Type | Meaning |
| --- | --- | --- |
| `subPriceCents` | number | Monthly subscription price in euro cents |
| `subsOpen` | boolean | Whether subscriptions are being sold |
| `heroSubUnits` | number | Subscription price in HERO base units |
| `heroVideoUnits` | number | Single-video price in HERO base units |
| `heroDecimals` | number | Base units per whole HERO, as a power of ten |
| `icp` | object | ICP/EUR rate from the exchange rate canister |
| `hero` | object | HERO/EUR rate, set manually from ICPSwap |

Each rate object holds `rate`, `decimals`, `fetched` and `valid`. The euro value is `rate / 10^decimals`. `valid` is false once the rate is older than fifteen minutes; a quote request refreshes it automatically.

HERO prices are flat token amounts rather than euro conversions, so the HERO rate is published for display only and is never used to work out what anyone pays.

## Limits

**Responses are not certified, so the API is served only on the raw domain.** `http_request` is a query call, and a query reply carries no `IC-Certificate` header. The certified gateway refuses to pass it on, returning `backend_response_verification` with `Certification values not found`. The raw domain bypasses that check, which is why the base URL contains `.raw.`.

The practical consequence: a client cannot prove a response came from this canister. Nothing that decides access, payment or entitlement should read this API. It is for display and inspection. Access decisions stay in authenticated agent calls to the canister.

Adding certification is possible but is separate work: the response would have to be certified during an update call and served with the v2 response verification headers.

Further limits, all deliberate:

- **No authentication and no per-caller data.** Every caller sees the same bytes. Unlock state, access expiry and linked wallets are absent, because they depend on who is asking.
- **No writes.** Any method other than `GET` or `HEAD` returns `405`. Writes require signed agent calls, which no HTTP client can construct from a URL alone.
- **Unpublished content is invisible.** Both list endpoints filter on the published flag, so drafts never appear.
- **No pagination.** Both lists return everything.
- **One cosmetic gap.** A trailing slash, `/api/health/`, returns `404`.

## Tests

Ten assertions across nine tests, no dependencies — Node's built-in `node:test` and `fetch`. Requires Node 18 or newer.

```bash
node --test tests/
```

Override the target with `BASE`:

```bash
BASE=https://your-canister.raw.icp.net node --test tests/
```

The suite checks response schemas, the price and chunk ranges the backend itself enforces, duplicate ids, that cover bytes never leak into a response, `404` and `405` behaviour, CORS, and that the certified domain still refuses the uncertified responses.

## Licence

MIT. Covers this documentation and the test suite only; the HeroTube platform source is not part of this repository.
