// Walk forward without seeing subsequent hours at the point of route selection.
// Report price-only and size-constrained persistence separately. Repeated
// selections of the same path are correlated and are not independent trials.
import { readFileSync } from 'node:fs'
import { config, edgesFor, examine, history, replayStake, scan, HOUR } from '../ui/market.js'
const load = (name) => JSON.parse(readFileSync(new URL('../ui/' + name + '.json', import.meta.url)))
const catalog = load('catalog'),
  books = history(load('sample'), catalog)
const experiments = [{ budget: 20 }, { budget: 2 }, { budget: 20, gold: 80000 }]
const rows = []
for (const params of experiments) {
  const q = config(params)
  for (let i = books.length - 8; i >= 1; i--) {
    const seen = books.slice(i)
    const item = scan(seen, catalog, q).found[0]
    if (!item) continue
    const { forecast: f, series } = examine(seen, item.path, q, item)
    const good = (x) => x > 0 && x + 1e-8 >= q.target
    const prior = series.slice(-8).filter((t) => good(t.sized)).length
    const survives = (priceOnly) => {
      let count = 0
      for (let j = i - 1; j >= 0; j--) {
        if (books[j].start - books[j + 1].start !== HOUR) break
        if (!good(replayStake(edgesFor(books[j], item.path), q, item, priceOnly))) break
        count++
      }
      return count
    }
    rows.push({
      budget: q.budget,
      gold: q.gold,
      i,
      id: item.id,
      spend: item.spend,
      prior,
      status: f.status,
      window: f.window?.status,
      hours: f.expires,
      price: survives(true),
      size: survives(false),
    })
  }
}
const summary = (group) => {
  const r = { observations: group.length }
  for (const h of [1, 3, 6]) {
    const subset = group.filter((row) => row.i >= h)
    r[h + 'h eligible'] = subset.length
    for (const kind of ['price', 'size'])
      r[kind + ' ' + h + 'h'] = subset.filter((row) => row[kind] >= h).length
  }
  return r
}
const by = (key) =>
  Object.fromEntries([...new Set(rows.map(key))].map((k) => [k, summary(rows.filter((r) => key(r) === k))]))
if (process.argv.includes('--rows')) console.table(rows)
console.log(
  books[0].league,
  'hours ending',
  new Date((books.at(-1).start + HOUR) * 1000).toISOString(),
  'to',
  new Date((books[0].start + HOUR) * 1000).toISOString(),
)
console.log('Top ranked opportunities only. Counts require every intervening hour to pass.')
console.table({
  All: summary(rows),
  ...by((r) => 'Budget ' + r.budget + ' div' + (r.gold ? ' · gold cap ' + r.gold : '')),
  ...by((r) => 'Price ' + r.status),
  ...by((r) => 'Size passes ' + r.prior + '/8'),
  ...by((r) => 'Window ' + (r.window || 'unrated')),
})
if (!rows.length || rows.some((r) => r.size > r.price)) throw Error('Unexpected replay result')
