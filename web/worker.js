// Cloudflare only ever fetches a public PoE 2 digest. No user-supplied URLs,
// cookies, request bodies, league names, settings or credentials go to GGG.
const HOUR = 3600
const ARCHIVE = 'https://web.poecdn.com/api/currency-exchange/poe2/'
const AGENT = 'OAuth CurrencyPilot/1.1.0 (contact: https://github.com/Nocturnxl/currency-pilot/issues)'
const common = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Type': 'application/json; charset=utf-8',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
}
function failure(status, error, extra = {}) {
  return Response.json({ error }, { status, headers: { ...common, 'Cache-Control': 'no-store', ...extra } })
}

export async function exchange(
  request,
  ctx,
  { now = Math.floor(Date.now() / 1000), cache = globalThis.caches?.default, upstream = fetch } = {},
) {
  if (request.method !== 'GET') return failure(405, 'GET required', { Allow: 'GET' })
  const url = new URL(request.url)
  const match = /^\/api\/hour\/([1-9]\d{9})$/.exec(url.pathname)
  if (!match || url.search) return failure(404, 'Unknown market request')
  const start = Number(match[1])
  const end = Math.floor(now / HOUR) * HOUR
  // 24 displayed hours, plus a single slot if the latest is not yet published.
  if (start % HOUR || start >= end || start < end - 25 * HOUR) {
    return failure(400, 'Use a completed hour in the last 25 hours')
  }
  const key = new Request(url.origin + url.pathname)
  try {
    const cached = await cache?.match(key)
    if (cached) return cached
  } catch {
    /* A cache miss must not prevent use of the public archive. */
  }

  const newest = start === end - HOUR
  let response
  try {
    response = await upstream(ARCHIVE + start, {
      headers: { Accept: 'application/json', 'User-Agent': AGENT },
      redirect: 'manual',
      signal: AbortSignal.timeout(16000),
    })
  } catch {
    return failure(502, 'Exchange unavailable')
  }

  if (response.status === 429) {
    const wait = Math.max(1, Math.min(3600, Number(response.headers.get('Retry-After')) || 60))
    return failure(429, 'Rate limited', { 'Retry-After': String(wait) })
  }
  if (response.status === 404 && newest) return failure(404, 'Not published yet')
  if (response.status !== 200 || !/^application\/json\b/i.test(response.headers.get('Content-Type') || '')) {
    return failure(502, 'Exchange unavailable')
  }
  const length = Number(response.headers.get('Content-Length'))
  if (length > 24 * 1024 * 1024) return failure(502, 'Report too large')

  // Stream the original body. Parsing all 24 market books at the edge would
  // exhaust a free Worker's CPU budget. The browser verifies every hour.
  const headers = new Headers(common)
  const encoding = response.headers.get('Content-Encoding')
  if (encoding) headers.set('Content-Encoding', encoding)
  // A tiny digest may be the not-yet-published marker. Never retain a new
  // hour across the next boundary until it has been checked again.
  const ttl = newest || (length && length < 128) ? Math.min(60, end + HOUR - now) : 21600
  headers.set('Cache-Control', 'public, max-age=' + ttl)
  const out = new Response(response.body, { headers })
  if (cache && ctx && ttl > 0) ctx.waitUntil(cache.put(key, out.clone()).catch(() => {}))
  return out
}

export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url)
    if (pathname === '/api' || pathname.startsWith('/api/')) return exchange(request, ctx)
    return env.ASSETS.fetch(request)
  },
}
