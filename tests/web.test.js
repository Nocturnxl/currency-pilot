import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { assemble, config, history, scan } from '../ui/market.js'
import { readMarket } from '../ui/load.js'
import { lookup, normalize, requestHour } from '../web/normalize.js'
import worker, { exchange } from '../web/worker.js'

const catalog = JSON.parse(await readFile(new URL('../ui/catalog.json', import.meta.url)))
const sample = JSON.parse(await readFile(new URL('../ui/sample.json', import.meta.url)))
const keys = lookup(catalog)
const start = sample[0].start
const now = start + 3900
const league = sample[0].league
const host = 'https://pilot.test'
const path = host + '/api/hour/'
const request = (epoch, init) => new Request(path + epoch, init)
const row = ([ak, bk, x, y, a, b], name = league) => {
  const p = catalog[ak].metadata,
    q = catalog[bk].metadata
  return {
    league: name,
    market_pair: [p, q],
    volume_traded: { [p]: x, [q]: y },
    highest_stock: { [p]: a, [q]: b },
  }
}
const raw = (frame) => ({
  next_change_id: frame.start + 3600,
  markets: frame.pairs.map((pair) => row(pair, frame.league)),
})
const book = raw(sample[0])
const first = book.markets[0]

test('web transport reconstructs all 24 recorded hours and the desktop ranking', async () => {
  const frames = []
  const opts = {
    signal: new AbortController().signal,
    choice: '@sc',
    now,
    notify: (data) => {
      if (data.done) frames.push(...data.frames)
    },
    get: async (end) =>
      requestHour(end, keys, async (url, init) => {
        assert.equal(init.credentials, 'omit')
        assert.equal(url, './api/hour/' + end)
        const frame = sample[(start - end) / 3600]
        return Response.json(raw(frame))
      }),
  }
  await readMarket(opts)
  assert.equal(frames.length, 24)
  for (let i = 0; i < frames.length; i++) {
    assert.equal(frames[i].start, sample[i].start)
    assert.equal(frames[i].league, league)
    assert.deepEqual(frames[i].pairs, sample[i].pairs)
  }
  const from = (rows) => scan(history(rows, catalog), catalog, config())
  const a = from(frames),
    b = from(sample)
  assert(a.found.length > 0)
  assert.deepEqual(a.found, b.found)
  assert.equal(a.found[0].gold, 435280)
})

test('hour validation preserves league boundaries, skips missing fees, rejects duplicate pairs', () => {
  const unknown = { ...first, market_pair: ['future', 'item'], volume_traded: { future: 77, item: 5 } }
  const bad = { ...first, volume_traded: {} }
  const named = (name) => ({ ...first, league: name })
  const markets = [
    first,
    unknown,
    bad,
    named('Private (PL1123)'),
    named('constructor'),
    named('__proto__'),
    named('HC ' + league),
  ]
  const data = normalize({ ...book, markets }, start, keys)
  assert.deepEqual(Object.keys(data.leagues), [league, 'HC ' + league])
  assert.equal(data.leagues[league].omitted, 1)
  assert.equal(assemble({ start, league, ...data.leagues[league] }, catalog).count, 1)
  assert.throws(
    () =>
      normalize(
        { ...book, markets: [first, { ...first, market_pair: first.market_pair.toReversed() }] },
        start,
        keys,
      ),
    /Duplicate/,
  )
  assert.throws(() => normalize({ ...book, markets: [bad] }, start, keys), /recognized/)
  assert.throws(() => normalize({ ...book, next_change_id: start }, start, keys), /published/)
  assert.throws(() => normalize({ ...book, next_change_id: now }, start, keys), /different hour/)
})

test('a missing report, invalid content, oversized body, timeout status or throttling never becomes a price', async () => {
  for (const [response, err] of [
    [new Response('not here', { status: 404 }), /Not published/],
    [new Response('', { status: 429 }), /slow down/],
    [new Response('', { status: 504 }), /temporarily unavailable/],
    [new Response('<html></html>'), /unavailable/],
    [new Response('invalid', { headers: { 'Content-Type': 'application/json' } }), /Invalid/],
    [Response.json({}, { headers: { 'Content-Length': '26000000' } }), /too large/],
  ])
    await assert.rejects(
      requestHour(start, keys, async () => response),
      err,
    )
})

test('only aligned closed PoE 2 hours are forwarded', async () => {
  let forwarded = 0
  const opts = {
    now,
    upstream: async () => {
      forwarded++
      return Response.json({})
    },
  }
  for (const bad of [
    start - 25 * 3600,
    start + 3600,
    start - 1,
    123,
    start + '?budget=20',
    start + '/extra',
    'sample.json',
  ]) {
    const response = await exchange(request(bad), null, opts)
    assert([400, 404].includes(response.status))
    assert.equal(response.headers.get('cache-control'), 'no-store')
  }
  assert.equal((await exchange(request(start, { method: 'POST' }), null, opts)).status, 405)
  assert.equal(forwarded, 0)
  const archived = await exchange(request(start - 24 * 3600), null, opts)
  assert.equal(archived.status, 200)
  assert.equal(forwarded, 1)
  assert.equal(
    (await worker.fetch(new Request(host + '/'), { ASSETS: { fetch: () => new Response('ok') } })).status,
    200,
  )
})

test('public archive uses a fixed URL and no player headers, caches a good response', async () => {
  let calls = 0
  const opts = {
    now,
    cache: {
      memory: new Map(),
      async match(key) {
        return this.memory.get(key.url)?.clone()
      },
      async put(key, response) {
        this.memory.set(key.url, response)
      },
    },
    upstream: async (url, init) => {
      calls++
      assert.equal(url, 'https://web.poecdn.com/api/currency-exchange/poe2/' + start)
      assert.equal(init.redirect, 'manual')
      assert.deepEqual(Object.keys(init.headers).sort(), ['Accept', 'User-Agent'])
      return Response.json(
        { next_change_id: start + 3600, markets: [first] },
        { headers: { 'Set-Cookie': 'unused=true' } },
      )
    },
  }
  const tasks = [],
    ctx = { waitUntil: (task) => tasks.push(task) }
  for (let i = 0; i < 2; i++) {
    const r = await exchange(
      request(start, { headers: { Cookie: 'unused=true', 'X-Budget': '20' } }),
      ctx,
      opts,
    )
    assert.equal(r.status, 200)
    assert.equal(r.headers.get('Set-Cookie'), null)
    assert.equal(r.headers.get('Cache-Control'), 'public, max-age=60')
    assert.equal((await r.json()).next_change_id, start + 3600)
    await Promise.all(tasks)
  }
  assert.equal(calls, 1)
})

test('edge handles insufficient upstream responses and rate limits without caching them as a report', async () => {
  for (const [upstream, status] of [
    [async () => new Response('', { status: 429 }), 429],
    [async () => new Response('', { status: 404 }), 404],
    [async () => new Response('', { status: 503 }), 502],
    [async () => new Response('Not a digest'), 502],
    [async () => Response.json({}, { headers: { 'Content-Length': '30000000' } }), 502],
    [
      async () => {
        throw Error('unreachable')
      },
      502,
    ],
  ]) {
    const r = await exchange(request(start), null, { now, upstream })
    assert.equal(r.status, status)
    assert.equal(r.headers.get('cache-control'), 'no-store')
  }
})
