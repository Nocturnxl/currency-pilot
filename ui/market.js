// Integer quotes, one closed pair per market per hour. No order-book claims.
export const HOUR = 3600
export const majors = ['divine', 'exalted', 'chaos']
export const settings = {
  base: 'divine',
  budget: 20,
  gold: null,
  target: 8,
  slip: 2,
  share: 1,
  size: 0,
  scope: 'currency',
  payout: 'either',
  steady: true,
}
const EPS = 1e-8
const floor = (x) => Math.floor(x + EPS)
const ceil = (x) => Math.ceil(x - EPS)
const number = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
const whole = (v, lo = 1, hi = 1e12) => Number.isSafeInteger(v) && number(v, lo, hi)
const invariant = (bool, msg) => {
  if (!bool) throw new Error(msg)
}
export function config(partial = {}) {
  const q = { ...settings, ...partial }
  invariant(majors.includes(q.base), 'Select Divine, Exalted or Chaos Orbs.')
  invariant(whole(q.budget, 1, 1000000), 'Enter a budget between 1 and 1,000,000 whole orbs.')
  invariant(q.gold === null || whole(q.gold, 0, 1e12), 'Gold must be blank or a nonnegative whole number.')
  invariant(number(q.target, 0, 100), 'Choose a minimum return between 0% and 100%.')
  invariant(number(q.slip, 0, 20), 'Use a per-order buffer between 0% and 20%.')
  invariant(number(q.share, 0.05, 10), 'Limit each order to 0.05%–10% of the last hour’s trades.')
  invariant(
    [0, 3, 4].includes(q.size) &&
      ['currency', 'all'].includes(q.scope) &&
      ['either', 'base', 'change'].includes(q.payout) &&
      typeof q.steady === 'boolean',
    'Unknown scan settings.',
  )
  return q
}
export function assemble(frame, catalog) {
  invariant(
    whole(frame.start) &&
      frame.start % HOUR === 0 &&
      typeof frame.league === 'string' &&
      Array.isArray(frame.pairs) &&
      frame.pairs.length <= 50000,
    'Invalid hourly snapshot.',
  )
  const g = new Map()
  const put = (a, b, input, output, peak) => {
    if (!g.has(a)) g.set(a, new Map())
    invariant(!g.get(a).has(b), 'Duplicate exchange pair.')
    g.get(a).set(b, { from: a, to: b, input, output, peak, raw: output / input, gold: catalog[b].gold })
  }
  for (const [a, b, x, y, stockA, stockB] of frame.pairs) {
    if (!Object.hasOwn(catalog, a) || !Object.hasOwn(catalog, b)) continue
    if (!whole(catalog[a].gold) || !whole(catalog[b].gold)) continue
    invariant(
      a !== b && whole(x) && whole(y) && whole(stockA, 0) && whole(stockB, 0),
      'Invalid exchange volume.',
    )
    put(a, b, x, y, stockB)
    put(b, a, y, x, stockA)
  }
  return {
    start: frame.start,
    league: frame.league,
    graph: g,
    count: [...g.values()].reduce((n, m) => n + m.size, 0) / 2,
    omitted: frame.omitted || 0,
  }
}
export function history(frames, catalog) {
  invariant(frames.length > 0, 'No market hours available.')
  const result = frames.map((f) => assemble(f, catalog)).sort((a, b) => b.start - a.start)
  invariant(
    result.every((f, i) => f.league === result[0].league && (!i || f.start < result[i - 1].start)),
    'Hours must be distinct and in the same league.',
  )
  return result
}
export function edgesFor(frame, path) {
  const edges = []
  for (let i = 0; i < path.length - 1; i++) {
    const pair = frame.graph.get(path[i])?.get(path[i + 1])
    if (!pair) return null
    edges.push(pair)
  }
  return edges
}
const adjust = (e, q) => ({
  ...e,
  rate: e.raw * (1 - q.slip / 100),
  maxIn: floor((e.input * q.share) / 100),
  maxOut: floor((e.output * q.share) / 100),
})
const goldLimit = (q) => q.gold ?? Number.MAX_SAFE_INTEGER
const freshLot = (edges, due, first = 0) => {
  // Backward sizing gives the smallest integral input for exactly 'due'
  // terminal orbs. No value is assigned to unsold intermediate items.
  const amounts = new Array(edges.length + 1)
  amounts[edges.length] = due
  let gold = 0
  for (let i = edges.length - 1; i >= first; i--) {
    const edge = edges[i],
      need = amounts[i + 1]
    if (need > edge.maxOut) return null
    const pay = Math.max(1, ceil(need / edge.rate))
    if (pay > edge.maxIn || !whole(pay)) return null
    amounts[i] = pay
    gold += need * edge.gold
  }
  return { amounts, gold }
}

function asOrders(edges, a, residue) {
  return edges.map((e, i) => {
    const give = a[i],
      want = a[i + 1] + (i === 0 ? residue : 0)
    return {
      from: e.from,
      to: e.to,
      give,
      want,
      gold: want * e.gold,
      raw: e.raw,
      share: 100 * Math.max(give / e.input, want / e.output),
      input: e.input,
      output: e.output,
      peak: e.peak,
    }
  })
}

function lastAffordable(limit, affords) {
  let lo = 0,
    hi = limit
  while (lo < hi) {
    const mid = lo + Math.ceil((hi - lo) / 2)
    if (affords(mid)) lo = mid
    else hi = mid - 1
  }
  return lo
}
function outputCeiling(edges, capital) {
  for (const e of edges) {
    capital = Math.min(e.maxOut, floor(Math.min(capital, e.maxIn) * e.rate))
    if (!capital) break
  }
  return capital
}

// Each output quantity is considered until an upper bound proves that all
// smaller quantities earn less. The cap and the minimum gold cost are monotone.
export function optimize(raw, q, accept = null) {
  const es = raw.map((e) => adjust(e, q)),
    first = es[0],
    budget = q.budget,
    feeCap = goldLimit(q)
  const factor = es.reduce((n, e) => n * e.rate, 1)
  if (!(factor > 1 + 1e-12) || 100 * (factor - 1) + EPS < q.target) return null
  if (es.some((e) => !e.maxIn || !e.maxOut)) return null
  let best = null
  function consider(lot, residue, spend, gold) {
    const final = lot.amounts.at(-1)
    const gain = residue || final - spend
    const equiv = residue ? gain / first.raw : gain
    const roi = (100 * equiv) / spend
    if (gain <= 0 || roi + EPS < q.target || gold > feeCap) return
    if (
      best &&
      (best.equiv > equiv + EPS ||
        (Math.abs(best.equiv - equiv) <= EPS &&
          (best.gold < gold || (best.gold === gold && best.spend <= spend))))
    )
      return
    if (accept && !accept({ spend, change: residue > 0 })) return
    lot.amounts[0] = spend
    best = {
      spend,
      final,
      gold,
      gain,
      equiv,
      roi,
      profitId: residue ? first.to : q.base,
      change: residue > 0,
      orders: asOrders(es, lot.amounts, residue),
    }
  }
  const capacity = outputCeiling(es, budget)
  if (q.payout !== 'change' && capacity > 1) {
    const max = lastAffordable(capacity, (y) => {
      const lot = freshLot(es, y)
      return lot && lot.amounts[0] <= budget && lot.gold <= feeCap
    })
    for (let y = max; y >= 2; --y) {
      // Over-paying cannot improve a closed return or lower gold costs.
      if (best && y * (1 - 1 / factor) + EPS < best.equiv) break
      const lot = freshLot(es, y)
      if (!lot) continue
      consider(lot, 0, lot.amounts[0], lot.gold)
    }
  }
  if (q.payout !== 'base' && majors.includes(first.to)) {
    // Recover the entire stake. Keep only surplus from the first conversion.
    // Value that surplus at the unbuffered first-pair rate, never as paid Divines.
    const max = lastAffordable(Math.min(budget, capacity, first.maxIn), (n) => {
      const lot = freshLot(es, n, 1)
      return lot && lot.amounts[1] <= first.maxOut && lot.gold + lot.amounts[1] * first.gold <= feeCap
    })
    for (let n = max; n >= 1; --n) {
      const bound = (n * first.rate * (1 - 1 / factor)) / first.raw
      if (bound + EPS < (n * q.target) / 100 || (best && bound + EPS < best.equiv)) break
      const lot = freshLot(es, n, 1)
      if (!lot) continue
      const received = Math.min(floor(n * first.rate), first.maxOut, floor((feeCap - lot.gold) / first.gold))
      const surplus = received - lot.amounts[1]
      if (surplus > 0) consider(lot, surplus, n, lot.gold + received * first.gold)
    }
  }
  return best
}

// Re-price the selected stake without scaling it to the data in earlier hours.
// Missing markets are gaps. Do not smooth them into tradeable hours.
export function replayStake(raw, q, plan, priceOnly = false) {
  if (!raw) return null
  const es = raw.map((e) => adjust(e, q)),
    n = plan.spend,
    feeCap = goldLimit(q)
  if (priceOnly) for (const e of es) e.maxIn = e.maxOut = Number.MAX_SAFE_INTEGER
  if (es[0].maxIn < n) return null
  if (plan.change) {
    const lot = freshLot(es, n, 1),
      first = es[0]
    if (!lot || lot.amounts[1] > first.maxOut) return null
    const got = Math.min(floor(n * first.rate), first.maxOut, floor((feeCap - lot.gold) / first.gold))
    if (got <= 0) return null
    return (100 * (got - lot.amounts[1])) / (n * first.raw)
  }
  const cap = outputCeiling(es, n)
  const y = lastAffordable(cap, (y) => {
    const lot = freshLot(es, y)
    return lot && lot.amounts[0] <= n && lot.gold <= feeCap
  })
  if (!y) return null
  return (100 * (y - n)) / n
}

function seriesFor(books, path, q, plan, limit = 24, priceHistory = false) {
  const byTime = new Map(books.map((f) => [f.start, f]))
  const list = []
  for (let i = 0; i < limit; i++) {
    const start = books[0].start - i * HOUR
    const book = byTime.get(start)
    if (start < books.at(-1).start) break
    const edges = book ? edgesFor(book, path) : null
    const sized = replayStake(edges, q, plan)
    const price = priceHistory && i ? replayStake(edges, q, plan, true) : sized
    const value = price ?? sized
    list.push({
      start,
      value,
      thin: value !== null && (sized === null || sized + EPS < value),
      sized,
      published: !!book?.count,
    })
  }
  return list.reverse()
}
const median = (arr) => {
  const a = [...arr].sort((a, b) => a - b)
  const i = Math.floor(a.length / 2)
  return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2
}
function quantile(arr, q) {
  const a = [...arr].sort((a, b) => a - b),
    x = (a.length - 1) * q,
    k = Math.floor(x)
  return a[k] + (a[Math.min(a.length - 1, k + 1)] - a[k]) * (x - k)
}
export function trend(series, floorPct) {
  const latest = series.at(-1)?.value
  const good = (v) => Number.isFinite(v) && v > 0 && v + EPS >= floorPct
  let streak = 0
  for (let i = series.length - 1; i >= 0 && good(series[i].value); --i) streak++
  let contiguous = []
  for (let i = series.length - 1; i >= 0 && contiguous.length < 8; --i) {
    if (
      !Number.isFinite(series[i].value) ||
      (i < series.length - 1 && series[i + 1].start - series[i].start !== HOUR)
    )
      break
    contiguous.unshift(series[i].value)
  }
  const result = {
    latest,
    streak,
    observations: contiguous.length,
    status: 'short',
    slope: null,
    expires: null,
    projected: [],
    horizon: 6,
    passed: series.filter((p) => good(p.value)).length,
    valid: series.filter((p) => Number.isFinite(p.value)).length,
  }
  if (!good(latest)) return { ...result, status: 'below', expires: 0 }
  if (contiguous.length < 6) return result
  const slopes = []
  for (let i = 0; i < contiguous.length; i++)
    for (let j = i + 1; j < contiguous.length; j++) slopes.push((contiguous[j] - contiguous[i]) / (j - i))
  const slope = median(slopes)
  const residuals = contiguous.slice(1).map((v, i) => Math.abs(v - contiguous[i] - slope))
  const noise = median(residuals)
  const low = quantile(slopes, 0.25),
    high = quantile(slopes, 0.75)
  const projected = Array.from({ length: 6 }, (_, i) => ({
    hours: i + 1,
    value: latest + (i + 1) * slope,
    low: latest + (i + 1) * low,
    high: latest + (i + 1) * high,
  }))
  const cross = (rate) => (rate < 0 ? Math.max(0, (latest - floorPct) / -rate) : Infinity)
  const expiry = cross(slope)
  let status = 'open'
  if (streak < 2 || noise > Math.max(0.5, latest - floorPct) || (low < 0 && high > 0 && cross(low) <= 2))
    status = 'volatile'
  else if (expiry <= 6) status = 'closing'
  return {
    ...result,
    slope,
    noise,
    low,
    high,
    projected,
    status,
    expires: status === 'closing' ? expiry : null,
    earliest: cross(low) <= 6 ? cross(low) : null,
    latestCross: cross(high) <= 6 ? cross(high) : null,
  }
}
// Estimate how long the *same stake* normally stays above target, including
// the cap and fees. One observation is a prior qualifying hour followed by
// a published hour. Missing feed data is censored. A missing pair in a
// published book is a failure. Recent observations carry more weight.
export function sizeWindow(series, floorPct, f) {
  const good = (t) => t.sized > 0 && t.sized + EPS >= floorPct
  let trials = 0,
    held = 0,
    weight = 0,
    success = 0,
    streak = 0
  for (let i = series.length - 1; i >= 0 && good(series[i]); --i) streak++
  for (let i = 1; i < series.length; i++) {
    if (
      series[i].published === false ||
      series[i].start - series[i - 1].start !== HOUR ||
      !good(series[i - 1])
    )
      continue
    trials++
    const w = 2 ** (-(series.length - 1 - i) / 8)
    weight += w
    if (good(series[i])) {
      success += w
      held++
    }
  }
  const keep = trials >= 5 ? success / weight : null
  // With a constant one-hour continuation chance p, p^h falls to 1/2 at h.
  // The price crossing can shorten this horizon. Never extend the projection.
  const half = keep === null || keep >= 1 ? null : keep <= 0 ? 0 : Math.log(0.5) / Math.log(keep)
  const info = { trials, held, streak, keep, half, expires: null, horizon: f.horizon }
  if (!streak || f.status === 'below') return { ...info, status: 'below', expires: 0 }
  if (f.status === 'volatile' || f.status === 'short') return { ...info, status: f.status }
  if (keep === null) return { ...info, status: 'limited', expires: f.expires }
  const stop = Math.min(half ?? Infinity, f.expires ?? Infinity)
  if (stop > f.horizon) return { ...info, status: 'open' }
  return {
    ...info,
    status: 'closing',
    expires: stop,
    driver: half !== null && half === stop ? 'persistence' : 'price',
  }
}
export function examine(books, path, q, plan) {
  const series = seriesFor(books, path, q, plan, 24, true)
  const forecast = trend(series, q.target)
  forecast.depthHours = series.filter((t) => t.sized > 0 && t.sized + EPS >= q.target).length
  forecast.thin = series.filter((t) => t.thin).length
  forecast.window = sizeWindow(series, q.target, forecast)
  return { series, forecast }
}

export function scan(books, catalog, input) {
  const q = config(input)
  invariant(books.length, 'Missing market history.')
  const m = books[0].graph,
    base = q.base
  const summary = { examined: 0, positive: 0, feasible: 0, fragile: 0, pairs: 0 }
  const found = []
  const include = (k) => q.scope === 'all' || catalog[k].category === 'currency'
  const adj = new Map()
  for (const [a, items] of m) {
    if (!include(a)) continue
    const eligible = [...items.values()].filter((e) => include(e.to))
    summary.pairs += eligible.length
    // A leg that cannot move a single unit at the chosen volume cap is unusable.
    adj.set(
      a,
      eligible.filter((e) => floor((Math.min(e.input, e.output) * q.share) / 100) > 0),
    )
  }
  summary.pairs /= 2
  const finish = new Map()
  for (const [a, es] of adj) for (const e of es) if (e.to === base) finish.set(a, e)
  function close(path, edges) {
    const last = finish.get(path.at(-1))
    if (!last) return
    summary.examined++
    const raw = [...edges, last]
    const ratio = raw.reduce((n, e) => n * e.raw, 1)
    if (ratio <= 1) return
    summary.positive++
    let best = optimize(raw, q)
    if (!best) return
    summary.feasible++
    const route = [...path, base]
    const previous = books
      .slice(1, 4)
      .filter((b) => books[0].start - b.start <= 3 * HOUR)
      .map((b) => edgesFor(b, route))
      .filter(Boolean)
    const support = (lot) =>
      previous.reduce((count, edges) => {
        const r = replayStake(edges, q, lot)
        return count + Number(r > 0 && r + EPS >= q.target)
      }, 0)
    let holds = support(best)
    if (q.steady && holds < 2) {
      const viable = previous.filter(
        (edges) => edges.reduce((v, e) => v * e.raw * (1 - q.slip / 100), 1) + EPS >= 1 + q.target / 100,
      )
      best = viable.length >= 2 ? optimize(raw, q, (b) => support(b) >= 2) : null
      if (!best) {
        summary.fragile++
        return
      }
      holds = support(best)
    }
    if (holds < 2) summary.fragile++
    found.push({
      ...best,
      path: route,
      id: route.join('>'),
      holds,
      rawRoi: 100 * (ratio - 1),
      maxShare: Math.max(...best.orders.map((o) => o.share)),
    })
  }
  const walk = (path, es) => {
    if (es.length >= 2 && (!q.size || q.size === es.length + 1)) close(path, es)
    if (es.length === (q.size || 4) - 1) return
    for (const e of adj.get(path.at(-1)) || []) {
      if (path.includes(e.to)) continue
      walk([...path, e.to], [...es, e])
    }
  }
  walk([base], [])
  found.sort((a, b) => b.equiv - a.equiv || a.gold - b.gold || b.roi - a.roi || a.id.localeCompare(b.id))
  return { summary, found }
}

// Manual buy/sell amounts are full-lot quotes. Replay only orders supported by
// the user's cash. A leftover middle asset is reported but never booked as profit.
export function checkOrders(orders, q, catalog) {
  invariant(orders.length >= 2 && orders.length <= 4, 'Enter two to four orders.')
  const base = q.base
  const balances = new Map([[base, q.budget]])
  const start = orders[0].give
  let gold = 0
  for (let i = 0; i < orders.length; i++) {
    const o = orders[i]
    invariant(whole(o.give, 1, 1e9) && whole(o.want, 1, 1e9), 'Use positive whole amounts for every order.')
    invariant(
      Object.hasOwn(catalog, o.from) &&
        Object.hasOwn(catalog, o.to) &&
        o.from !== o.to &&
        o.from === (i ? orders[i - 1].to : base),
      'Check the trading sequence.',
    )
    const have = balances.get(o.from) || 0
    if (o.give > have)
      return {
        ok: false,
        reason:
          'Order ' +
          (i + 1) +
          ' needs ' +
          (o.give - have).toLocaleString('en-US') +
          ' more ' +
          catalog[o.from].name +
          '.',
        at: i,
      }
    balances.set(o.from, have - o.give)
    balances.set(o.to, (balances.get(o.to) || 0) + o.want)
    gold += o.want * catalog[o.to].gold
  }
  invariant(orders.at(-1).to === base, 'The last order has to return to your starting currency.')
  const changeId = orders[0].to
  const profit = balances.get(base) - q.budget
  const change = majors.includes(changeId) ? balances.get(changeId) : 0
  const extra = [...balances.entries()].filter(([k, n]) => k !== base && n > 0 && (k !== changeId || !change))
  const reference = orders[0].raw > 0 ? orders[0].raw : orders[0].want / start
  const equiv =
    (q.payout === 'change' ? Math.min(0, profit) : profit) + (q.payout === 'base' ? 0 : change / reference)
  const roi = (100 * equiv) / start
  const affordable = gold <= goldLimit(q)
  const recovered = profit >= 0
  const enough = affordable && recovered && equiv > EPS && roi + EPS >= q.target
  return {
    ok: true,
    profit,
    change,
    changeId,
    equiv,
    roi,
    extra,
    gold,
    affordable,
    recovered,
    enough,
    final: balances.get(base),
  }
}
