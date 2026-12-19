import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  assemble,
  checkOrders,
  config,
  edgesFor,
  examine,
  history,
  optimize,
  replayStake,
  scan,
} from '../ui/market.js'
import { smallest } from '../ui/detail.js'
const load = (name) => JSON.parse(readFileSync(new URL('../ui/' + name + '.json', import.meta.url)))
const catalog = load('catalog'),
  frames = load('sample'),
  books = history(frames, catalog)
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-7, (msg || '') + ' ' + a + ' != ' + b)
const fake = {
  divine: { gold: 2, name: 'Divine' },
  chaos: { gold: 1, name: 'Chaos' },
  a: { gold: 3 },
  b: { gold: 1 },
}
// An independent forward search pays the full available balance at each step,
// except for liquid change after order 1. All small volumes have integral 10% caps.
function enumerate(es, q, accept) {
  let best = 0
  for (let stake = 1; stake <= q.budget; stake++) {
    function next(i, amount, left, gold) {
      if (i === es.length) {
        if (left ? amount !== stake || q.payout === 'base' : amount <= stake || q.payout === 'change') return
        if (!accept({ spend: stake, change: left > 0 })) return
        const value = left ? (left * es[0].input) / es[0].output : amount - stake
        if (100 * value >= stake * q.target - 1e-9) best = Math.max(best, value)
        return
      }
      const edge = es[i]
      for (
        let spend = i === 1 && edge.from === 'chaos' && q.payout !== 'base' ? 1 : amount;
        spend <= amount && spend * 10 <= edge.input;
        spend++
      ) {
        for (
          let take = 1;
          take * 10 <= edge.output && take * edge.input * 100 <= spend * edge.output * (100 - q.slip);
          take++
        ) {
          const cost = gold + take * edge.gold
          if (cost > (q.gold ?? Infinity)) break
          next(i + 1, take, left + amount - spend, cost)
        }
      }
    }
    next(0, stake, 0, 0)
  }
  return best
}
test('integer optimizer agrees with exhaustive forward trading over 3,000 random small markets', () => {
  let seed = 10949,
    ledger = 0
  const rnd = (n) => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * n)
  }
  for (let i = 0; i < 3000; i++) {
    const path = ['divine', 'chaos', 'a', ...(rnd(2) ? ['b'] : []), 'divine']
    const pairs = path.slice(1).map((k, j) => [path[j], k, 10 * (1 + rnd(12)), 10 * (1 + rnd(12)), 0, 0])
    const raw = edgesFor(assemble({ league: 't', start: 3600, pairs }, fake), path)
    const q = config({
      budget: 1 + rnd(6),
      gold: rnd(3) ? 2 + rnd(66) : null,
      target: [0, 5, 20, 70][rnd(4)],
      slip: [0, 2, 10][rnd(3)],
      share: 10,
      payout: ['base', 'change', 'either'][rnd(3)],
    })
    // A historical cap is monotone in stake. Avoid artificial constraints
    // that can reward deliberately paying more for exactly the same request.
    const accept = i % 5 === 0 ? ({ spend }) => spend <= 3 : () => true
    const want = enumerate(raw, q, accept)
    const result = optimize(raw, q, accept)
    near(result?.equiv ?? 0, want, 'case ' + i + ' ' + JSON.stringify([q, pairs, result]))
    if (result) {
      const c = checkOrders(result.orders, q, fake)
      assert.ok(c.ok && c.enough)
      assert.equal(c.gold, result.gold)
      near(c.roi, result.roi)
      ledger++
    }
  }
  assert.ok(ledger > 100)
})
test('real snapshot recommendations are funded, capped and replayable at the selected stake', () => {
  let count = 0
  for (const opts of [
    {},
    { budget: 1 },
    { budget: 2 },
    { gold: 80000 },
    { gold: 0 },
    { payout: 'base', target: 0 },
    { payout: 'change', slip: 5 },
    { scope: 'all' },
    { base: 'exalted', budget: 3000, size: 3, steady: false },
    { base: 'chaos', budget: 200, steady: false, size: 4 },
  ]) {
    const q = config(opts),
      { found } = scan(books, catalog, q)
    assert.equal(new Set(found.map((p) => p.id)).size, found.length)
    if (q.gold === 0) assert.equal(found.length, 0)
    let prev = Infinity
    for (const p of found) {
      count++
      assert.ok(p.equiv <= prev + 1e-8 && p.equiv > 0)
      prev = p.equiv
      assert.equal(p.path.at(-1), q.base)
      assert.equal(new Set(p.path).size, p.orders.length)
      assert.ok(!q.size || p.orders.length === q.size)
      assert.ok(!q.steady || p.holds >= 2)
      assert.ok(q.payout === 'either' || p.change === (q.payout === 'change'))
      assert.ok(p.spend <= q.budget && p.maxShare <= q.share + 1e-9)
      for (const o of p.orders) {
        assert.ok(o.give * o.output * (100 - q.slip) >= 100 * o.input * o.want - 1e-6)
        assert.equal(o.gold, o.want * catalog[o.to].gold)
      }
      const c = checkOrders(p.orders, q, catalog)
      assert.ok(c.ok && c.enough)
      assert.equal(c.extra.length, 0)
      near(c.equiv, p.equiv)
      near(c.gold, p.gold)
      near(c.final, q.budget - p.spend + p.final)
      const raw = edgesFor(books[0], p.path)
      near(replayStake(raw, q, p), p.roi)
      const analysis = examine(books, p.path, q, p)
      near(analysis.forecast.latest, p.roi)
      const trial = smallest(books, p, q)
      assert.ok(trial.spend <= p.spend)
      if (trial.spend > 1) assert.equal(optimize(raw, { ...q, budget: trial.spend - 1 }), null)
    }
  }
  assert.ok(count > 10)
})
test('manual quotes report actual gold, overcommitments, leftover currencies, and losses', () => {
  const q = config({ budget: 20 })
  const orders = [
    { from: 'divine', to: 'chaos', give: 2, want: 48, raw: 22 },
    { from: 'chaos', to: 'annul', give: 44, want: 8 },
    { from: 'annul', to: 'divine', give: 7, want: 2 },
  ]
  const c = checkOrders(orders, q, catalog)
  assert.equal(c.change, 4)
  assert.equal(c.profit, 0)
  assert.equal(c.final, 20)
  assert.equal(c.gold, 48 * 160 + 8 * 1000 + 2 * 800)
  near(c.equiv, 4 / 22)
  assert.ok(c.enough)
  assert.deepEqual(c.extra, [['annul', 1]])
  assert.equal(checkOrders(orders, { ...q, gold: c.gold - 1 }, catalog).enough, false)
  assert.equal(checkOrders(orders, { ...q, payout: 'base' }, catalog).enough, false)
  assert.equal(checkOrders(orders, { ...q, budget: 1 }, catalog).at, 0)
  orders[2].give = 9
  assert.equal(checkOrders(orders, q, catalog).at, 2)
  orders[2].give = 7
  orders[2].want = 1
  assert.equal(checkOrders(orders, q, catalog).recovered, false)
  orders[2].want = 0.4
  assert.throws(() => checkOrders(orders, q, catalog), /whole/)
})
test('invalid budgets, mixed hours and duplicate pairs are rejected', () => {
  for (const x of [0, NaN, 1.5, -9, Infinity, 1e6 + 1]) assert.throws(() => config({ budget: x }))
  for (const x of [
    { share: 0 },
    { gold: -1 },
    { size: 2 },
    { slip: 101 },
    { base: 'mirror' },
    { target: Infinity },
  ])
    assert.throws(() => config(x))
  const first = frames[0]
  assert.throws(() => history([first, first], catalog), /distinct/)
  assert.throws(() => history([first, { ...frames[1], league: 'Other' }], catalog), /same league/)
  const [a, b, x, y, j, k] = first.pairs[0]
  assert.throws(
    () =>
      assemble(
        {
          ...first,
          pairs: [
            [a, b, x, y, j, k],
            [b, a, y, x, k, j],
          ],
        },
        catalog,
      ),
    /Duplicate/,
  )
  assert.throws(() => assemble({ ...first, pairs: [[a, b, 0, y, j, k]] }, catalog), /volume/)
})
