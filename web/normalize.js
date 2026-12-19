// Same compact book format as desktop/src/feed.rs. This runs on the
// player's device. The server never needs to know the selected league.
const safe = (n) => Number.isSafeInteger(n) && n > 0 && n <= 1e12
export function lookup(catalog) {
  return new Map(Object.entries(catalog).map(([k, v]) => [v.metadata, k]))
}
export function normalize(data, start, keys) {
  if (data?.next_change_id === start) throw Error('Not published yet')
  if (data?.next_change_id !== start + 3600) throw Error('The archive returned a different hour.')
  if (!Array.isArray(data.markets) || data.markets.length > 50000) throw Error('Invalid exchange report.')
  const leagues = Object.create(null)
  const seen = new Set()
  for (const row of data.markets) {
    const league = row?.league
    if (
      typeof league !== 'string' ||
      !league ||
      league.length > 110 ||
      league.includes('(PL') ||
      ['__proto__', 'constructor', 'prototype'].includes(league)
    )
      continue
    if (!Array.isArray(row.market_pair) || row.market_pair.length !== 2) continue
    const [a, b] = row.market_pair
    if (typeof a !== 'string' || typeof b !== 'string' || !a || !b || a === b) continue
    const x = row.volume_traded?.[a],
      y = row.volume_traded?.[b]
    if (!safe(x) || !safe(y)) continue
    const id = JSON.stringify(a < b ? [league, a, b] : [league, b, a])
    if (seen.has(id)) throw Error('Duplicate markets in one digest.')
    seen.add(id)
    const frame = (leagues[league] ??= { pairs: [], omitted: 0 })
    const k1 = keys.get(a),
      k2 = keys.get(b)
    if (!k1 || !k2) {
      frame.omitted++
      continue
    }
    const s1 = row.highest_stock?.[a],
      s2 = row.highest_stock?.[b]
    frame.pairs.push([k1, k2, x, y, safe(s1) ? s1 : 0, safe(s2) ? s2 : 0])
  }
  if (!Object.values(leagues).some((f) => f.pairs.length))
    throw Error('No recognized trades in the exchange report.')
  return { start, version: 1, leagues }
}

const limit = 24 * 1024 * 1024
async function jsonWithLimit(response) {
  if (Number(response.headers.get('content-length')) > limit) throw Error('Market report too large.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0,
    body = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw Error('Market report too large.')
    }
    body += decoder.decode(value, { stream: true })
  }
  try {
    return JSON.parse(body + decoder.decode())
  } catch {
    throw Error('Invalid exchange report.')
  }
}
export async function requestHour(start, keys, get = fetch) {
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), 22000)
  try {
    const response = await get('./api/hour/' + start, {
      credentials: 'omit',
      redirect: 'error',
      signal: timeout.signal,
    })
    if (response.status === 404) throw Error('Not published yet')
    if (response.status === 429)
      throw Error('The exchange has asked us to slow down. Wait a minute and try again.')
    if (response.status === 400) throw Error('Check the date and time on this device, then scan again.')
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/json'))
      throw Error('The public exchange is temporarily unavailable.')
    return normalize(await jsonWithLimit(response), start, keys)
  } catch (e) {
    if (timeout.signal.aborted) throw Error('The exchange took too long to respond. Try again.')
    if (e instanceof TypeError) throw Error('Cannot reach the exchange. Check your connection and try again.')
    throw e
  } finally {
    clearTimeout(timer)
  }
}
