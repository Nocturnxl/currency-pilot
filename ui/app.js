import { config, settings, history, scan } from './market.js'
import { readMarket, jsonFile, closeTest } from './load.js'
import { icon, fmt, stamp, esc, percent } from './charts.js'
import { renderPlan, units, money, short, gainText } from './detail.js'
import { pairCheck } from './pair.js'

const $ = (id) => document.getElementById(id)
const show = (id, on) => {
  $(id).hidden = !on
}
const msg = (id, value) => {
  $(id).textContent = value
  show(id, !!value)
}
for (const tag of document.querySelectorAll('[data-icon]')) tag.innerHTML = icon(tag.dataset.icon)
const showBaseIcon = () => {
  $('base-icon').dataset.orb = $('base').value
}
$('base').addEventListener('change', showBaseIcon)
showBaseIcon()
const catalogue = jsonFile('catalog')
let cat,
  books = [],
  q,
  scanData,
  view = [],
  selected = null,
  sample = false,
  choice,
  loading = null,
  feed = null
let editing = false,
  stopDetail = () => {},
  timeout,
  debounce
let checks = new Map()
const report = (e) => e?.message || String(e)
const num = (id) => $(id).valueAsNumber
const moneyCap = (id) => ($(id).value.trim() === '' ? null : num(id))
const seconds = () => Math.floor(Date.now() / 1000)
const age = () => (sample ? 0 : Math.max(0, (seconds() - books[0].start - 3600) / 3600))
function notify(text) {
  clearTimeout(timeout)
  msg('toast', text)
  timeout = setTimeout(() => show('toast', false), 3700)
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    notify('Orders copied. No trade was placed.')
  } catch {
    $('manual-head').textContent = 'Copy orders'
    $('manual-body').innerHTML = '<textarea id="copy-manual" rows="8" readonly></textarea>'
    $('copy-manual').value = text
    $('manual').showModal()
    $('copy-manual').select()
  }
}
function page(mode) {
  document.body.dataset.view = mode
  clearTimeout(timeout)
  show('toast', false)
  if (mode === 'intro') showBaseIcon()
  for (const s of ['intro', 'waiting', 'main']) show(s, s === mode)
  show('rescan', mode === 'main')
  show('pair', mode === 'main')
  $(mode).scrollIntoView({ block: 'nearest' })
  window.scrollTo(0, 0)
}
function goHome() {
  loading?.abort()
  clearTimeout(debounce)
  stopDetail()
  if (q) {
    $('stake').value = q.budget
    $('base').value = q.base
    $('gold-start').value = q.gold ?? ''
    $('goal').value = q.target
  }
  msg('start-error', '')
  page('intro')
  $('stake').focus()
}
function readSettings() {
  return config({
    ...q,
    budget: num('budget'),
    gold: moneyCap('gold'),
    target: num('target'),
    scope: $('scope').value,
    slip: num('slip'),
    share: num('share'),
    size: +$('size').value,
    payout: $('payout').value,
    steady: $('steady').checked,
  })
}
function setFilters() {
  for (const id of ['budget', 'gold', 'target', 'scope', 'slip', 'share', 'size', 'payout'])
    $(id).value = q[id] ?? ''
  $('steady').checked = q.steady
  $('denom').textContent = units(q.base)
}
function meta() {
  if (!books.length || !feed) return
  const newest = books[0],
    n = books.length
  $('league-name').textContent = newest.league
  const stale = !sample && age() >= 1
  $('source').className = 'source' + (stale || sample ? ' old' : '')
  $('source').textContent = sample ? 'Recorded example' : stale ? 'Delayed data' : 'Hourly market'
  $('asof').textContent = 'Trades through ' + stamp(newest.start + 3600)
  $('progress-note').textContent = feed.done
    ? n + ' hours loaded'
    : 'Loading history · ' + n + ' / ' + feed.limit + ' h'
  const notes = []
  if (sample) notes.push('Recorded example only. Prices and outlook refer to the shown date.')
  else if (stale)
    notes.push(
      'The latest loaded hour ended ' + fmt(age(), 1) + ' hours ago. Scan again before using these prices.',
    )
  if (feed.note) notes.push(feed.note)
  if (feed.missing) notes.push(feed.missing + ' missing hour(s).')
  if (!sample && feed.done && books.length < 3 && q.steady)
    notes.push(
      'Historical confirmation needs at least two prior hours. You can turn it off under More filters.',
    )
  msg('offline', notes.join(' '))
  $('rescan').disabled = !feed.done
}
async function begin(useSample = false, again = false) {
  let next
  try {
    next = again
      ? readSettings()
      : config({
          budget: num('stake'),
          base: $('base').value,
          gold: moneyCap('gold-start'),
          target: num('goal'),
        })
  } catch (e) {
    msg(again ? 'filter-error' : 'start-error', report(e))
    if (!again) $('stake').focus()
    return
  }
  const old = { books, feed, sample, q, selected, checks }
  stopDetail()
  clearTimeout(debounce)
  loading?.abort()
  const load = (loading = new AbortController())
  msg('start-error', '')
  msg('filter-error', '')
  q = next
  if (!again) {
    choice = $('league').value
    advanced(false)
  }
  sample = useSample
  checks = new Map()
  editing = false
  selected = null
  feed = null
  books = []
  $('search').value = ''
  $('sort').value = 'profit'
  setFilters()
  $('progress').value = 0
  $('wait-title').textContent = useSample ? 'Opening recorded market' : 'Checking the last completed hour'
  $('wait-text').textContent =
    money(q.budget, q.base) + ' budget · ' + (useSample ? 'Historical example' : 'GGG Currency Exchange')
  page('waiting')
  let shown = false
  function update(data) {
    if (load.signal.aborted) return
    feed = data
    if (!shown && data.frames.length < 4 && !data.done) {
      $('wait-title').textContent = 'Checking recent trading volume'
      $('wait-text').textContent =
        data.frames[0].league +
        ' · ' +
        data.frames.length +
        ' market hour' +
        (data.frames.length === 1 ? '' : 's') +
        ' loaded'
      $('progress').max = 4
      $('progress').value = data.frames.length
      return
    }
    const prev = books.length
    if (!prev) books = history(data.frames, cat)
    else if (data.frames.length > prev) books.push(...history(data.frames.slice(prev), cat))
    if (!shown) {
      shown = true
      page('main')
      meta()
      recalc()
    } else {
      meta()
      if (data.done || [6, 8, 12, 18, 24].includes(books.length)) {
        if (!editing) stopDetail.refresh?.()
      }
    }
  }
  try {
    cat = await catalogue
    if (load.signal.aborted) return
    if (useSample) {
      const frames = await jsonFile('sample')
      update({ frames, done: true, note: '', missing: 0, limit: frames.length })
    } else await readMarket({ choice, signal: load.signal, notify: update })
  } catch (e) {
    if (load.signal.aborted) return
    let text = report(e)
    if (!useSample) text += ' You can still explore the recorded example.'
    if (again && old.feed && old.books.length) {
      books = old.books
      feed = { ...old.feed, note: text, done: true }
      sample = old.sample
      q = old.q
      selected = old.selected
      checks = old.checks
      page('main')
      setFilters()
      meta()
      recalc()
    } else {
      page('intro')
      msg('start-error', text)
    }
  }
}

const byGold = (r) => r.equiv / Math.max(1, r.gold)
function saveQuote(c) {
  checks.set(c.id, c)
  updateChecks()
  listOnly()
  notify('Check saved for this scan.')
}
function openPair(initial) {
  $('manual-head').textContent = 'Check a buy and resale'
  pairCheck({
    dialog: $('manual'),
    host: $('manual-body'),
    q,
    market: books[0],
    cat,
    checks,
    save: saveQuote,
    initial,
    sample,
  })
}
$('pair').onclick = () => {
  clearTimeout(debounce)
  if (!$('filter-error').hidden) return
  openPair()
}
const routeName = (r) =>
  r.path
    .slice(1, -1)
    .map((k) => short(k, cat))
    .join(' → ')
const matches = (route, needle) =>
  route.path.some((k) => (cat[k].name + ' ' + k + ' ' + (units(k) || '')).toLowerCase().includes(needle))
function updateChecks() {
  const eligible = [...checks.values()]
    .filter((c) => c.result.enough)
    .sort((a, b) => b.result.equiv - a.result.equiv)
  let box = $('saved')
  if (!box) {
    box = document.createElement('div')
    box.id = 'saved'
    $('dashboard').before(box)
  }
  box.hidden = !checks.size
  if (!checks.size) return
  const c = eligible[0],
    r = c?.result
  const time = c ? new Date(c.stamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''
  box.innerHTML =
    '<span>' +
    checks.size +
    ' manual check' +
    (checks.size === 1 ? '' : 's') +
    ' · ' +
    eligible.length +
    ' meet' +
    (eligible.length === 1 ? 's' : '') +
    ' target</span>' +
    (c
      ? '<span>Best checked · <strong>' +
        esc(routeName({ path: c.id.split('>') })) +
        '</strong> · ' +
        percent(r.roi) +
        ' · ' +
        money(r.equiv, q.base, 3) +
        ' equivalent · ' +
        time +
        '</span><button class="small-link" id="show-check">View check</button><button class="small-link" id="copy-check">Copy checked orders</button>'
      : '<span>No checked trade clears all limits.</span>') +
    '<button class="quiet" id="clear-checks">Clear</button>'
  if (c)
    $('copy-check').onclick = async () => {
      const lines = c.orders.map(
        (o, i) =>
          i +
          1 +
          '. Give ' +
          fmt(o.give) +
          ' ' +
          cat[o.from].name +
          '  →  Want ' +
          fmt(o.want) +
          ' ' +
          cat[o.to].name,
      )
      await copyText(
        [
          books[0].league + (sample ? ' · RECORDED EXAMPLE' : ''),
          'Manually checked at ' + new Date(c.stamp).toISOString(),
          ...lines,
          fmt(c.result.gold) +
            ' gold · ' +
            percent(c.result.roi) +
            ' estimated return. Verify each quote and stock again.',
        ].join('\n'),
      )
    }
  if (c)
    $('show-check').onclick = () => {
      if (c.pair) {
        openPair(c)
        return
      }
      selected = c.id
      $('search').value = ''
      filterList()
      if (c.trial) $('trial')?.click()
      $('check')?.click()
      $('detail').scrollIntoView({ block: 'start' })
    }
  $('clear-checks').onclick = () => {
    checks.clear()
    updateChecks()
    listOnly()
    detail()
  }
}

function recalc() {
  try {
    const next = readSettings()
    if (JSON.stringify(next) !== JSON.stringify(q)) checks.clear()
    q = next
    meta()
    msg('filter-error', '')
    show('dashboard', true)
    $('pair').disabled = false
    scanData = scan(books, cat, q)
    const s = scanData.summary
    $('summary').textContent =
      fmt(s.pairs) +
      ' pairs · ' +
      fmt(s.examined) +
      ' cycles checked · ' +
      fmt(scanData.found.length) +
      ' match'
    $('assumptions').textContent =
      fmt(q.slip, 2) +
      '% per-order buffer · ' +
      fmt(q.share, 2) +
      '% volume cap · ' +
      (q.steady ? 'History check on' : 'Latest hour only')
    selected = null
    filterList()
    updateChecks()
  } catch (e) {
    show('dashboard', false)
    $('pair').disabled = true
    msg('filter-error', report(e))
    $('summary').textContent = ''
    $('assumptions').textContent = ''
    if ($('saved')) show('saved', false)
  }
}
function listOnly() {
  const host = $('routes'),
    needle = $('search').value.trim(),
    chosen = selected
  $('count').textContent = fmt(view.length)
  if (!view.length) {
    host.innerHTML =
      '<div class="none">' +
      (needle ? 'No matches for “' + esc(needle) + '”.' : 'No rotations match your limits.') +
      '</div>'
    return
  }
  const per = 45
  function add(start) {
    host.querySelector('#more')?.remove()
    const group = view
      .slice(start, start + per)
      .map((r, index) => {
        const stamp = checks.get(r.id)
        const tag = stamp
          ? '<span class="checked">' + (stamp.result.enough ? 'Checked ✓' : 'Checked ×') + '</span>'
          : ''
        const focus = $('sort').value
        const label =
          focus === 'roi'
            ? percent(r.roi)
            : focus === 'gold'
              ? money(byGold(r) * 100000, q.base, 3) + ' / 100k'
              : money(r.equiv, q.base, 3) + (r.change ? ' eq.' : '')
        return (
          '<button class="route" data-index="' +
          (start + index) +
          '" aria-pressed="' +
          (r.id === chosen) +
          '">' +
          '<div class="spread"><span class="rank">#' +
          (start + index + 1) +
          ' · ' +
          r.orders.length +
          ' orders</span>' +
          tag +
          '<strong>' +
          label +
          '</strong></div>' +
          '<div class="route-name">' +
          esc(routeName(r)) +
          '</div>' +
          '<div class="spread small muted"><span>' +
          gainText(r) +
          ' · ' +
          percent(r.roi) +
          '</span><span>' +
          fmt(r.gold) +
          ' gold</span></div></button>'
        )
      })
      .join('')
    host.insertAdjacentHTML('beforeend', group)
    if (start + per < view.length) {
      host.insertAdjacentHTML(
        'beforeend',
        '<button id="more" class="quiet">Show ' + Math.min(per, view.length - start - per) + ' more</button>',
      )
      $('more').onclick = () => add(start + per)
    }
  }
  host.innerHTML = ''
  let k = 0
  do {
    add(k)
    k += per
  } while (view.findIndex((r) => r.id === chosen) >= k)
}
function filterList() {
  if (!scanData) return
  const needle = $('search').value.trim().toLowerCase()
  view = scanData.found.filter((r) => !needle || matches(r, needle))
  const sort = $('sort').value
  if (sort === 'roi') view.sort((a, b) => b.roi - a.roi)
  if (sort === 'gold') view.sort((a, b) => byGold(b) - byGold(a))
  if (!view.some((r) => r.id === selected)) selected = view[0]?.id || null
  listOnly()
  $('routes').scrollTop = 0
  detail()
}
function detail() {
  stopDetail()
  editing = false
  const rank = view.findIndex((r) => r.id === selected),
    item = view[rank]
  if (!item) {
    const empty = scanData?.found.length === 0
    const text =
      q.gold !== null && q.gold < cat[q.base].gold
        ? 'The final order alone would exceed this gold limit.'
        : q.steady && scanData?.summary.fragile
          ? 'Some trades met the latest price target but failed the historical size check.'
          : 'Try a smaller minimum return, a different budget or a wider market.'
    $('detail').innerHTML =
      '<div class="card empty"><h2>' +
      (empty ? 'No qualifying trade' : 'No routes match this search') +
      '</h2><p>' +
      (empty ? text : 'Clear the currency search to show all ranked routes.') +
      '</p><button class="secondary" id="empty-button">' +
      (empty ? 'Review filters' : 'Clear search') +
      '</button></div>'
    $('empty-button').onclick = () => {
      if (empty) advanced(true)
      else {
        $('search').value = ''
        filterList()
      }
    }
    stopDetail = () => {}
    return
  }
  stopDetail = renderPlan({
    host: $('detail'),
    item,
    rank: rank + 1,
    sort: $('sort').value,
    q,
    books,
    cat,
    getAge: age,
    sample,
    notify,
    copyText,
    searching: !!$('search').value.trim(),
    editQuotes: (v) => {
      editing = v
    },
    existing: () => checks.get(item.id),
    saveQuote,
  })
}
function advanced(open) {
  show('advanced', open)
  $('toggle').setAttribute('aria-expanded', String(open))
}
$('routes').onclick = (e) => {
  const button = e.target.closest('[data-index]')
  if (!button) return
  const r = view[+button.dataset.index]
  $('routes').querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false')
  button.setAttribute('aria-pressed', 'true')
  selected = r.id
  detail()
  if (window.innerWidth <= 880) $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' })
}
$('filters').onsubmit = (e) => {
  e.preventDefault()
  clearTimeout(debounce)
  recalc()
}
$('filters').oninput = () => {
  clearTimeout(debounce)
  $('pair').disabled = true
  debounce = setTimeout(recalc, 200)
}
$('search').oninput = () => {
  selected = null
  filterList()
}
$('sort').onchange = () => {
  selected = null
  filterList()
}
$('toggle').onclick = () => advanced($('advanced').hidden)
$('defaults').onclick = () => {
  checks.clear()
  q = config({ ...settings, base: q.base, budget: q.budget, gold: q.gold })
  setFilters()
  recalc()
}
$('start-form').onsubmit = (e) => {
  e.preventDefault()
  begin()
}
$('sample').onclick = () => {
  if ($('stake').value === '') $('stake').value = 20
  begin(true)
}
$('edit').onclick = $('home').onclick = $('stop').onclick = goHome
$('rescan').onclick = () => begin(false, true)
$('close-help').onclick = () => $('manual').close()
$('manual').onclick = (e) => {
  if (e.target === $('manual')) $('manual').close()
}
$('help').onclick = () => {
  $('manual-head').textContent = 'How the scan works'
  $('manual-body').innerHTML = guide()
  $('manual').showModal()
}
function guide() {
  const audit = books.length
    ? '<h3>Current coverage</h3><p>' +
      fmt(books[0].count) +
      ' recognized exchange pairs in the last hour. ' +
      fmt(books[0].omitted) +
      ' other pairs were left out because a mapping or fee was missing. Your filters narrow this set further.</p>'
    : ''
  return (
    '<h3>Read the result</h3><p>Start with your available currency and gold. Top profit ranks a single rotation by estimated gain, with any unspent stake held back. Check the final trade first at the in-game exchange. Under Check quotes, enter all the actual amounts. Keep check compares those quotes until your next scan or settings change.</p>' +
    '<h3>What gets compared</h3><p>Every simple three- and four-order loop among covered pairs, starting and ending with your chosen currency. A pair needs trading activity on both sides. Public data has no live order book. Choose Check a pair to compare a buy and resale using the two quotes you see in game. The tool places no orders.</p>' +
    '<p>Each hourly ratio uses quantities actually exchanged. A 2% buffer means each order receives 2% fewer units per payment before rounding. Quantities are whole. Each leg must fit your share of that hour’s volume on both sides. Gold costs are per item requested and are kept separate from profit. Confirm those fees in game.</p>' +
    '<h3>Where the profit goes</h3><p>You can earn extra starting currency, or recover your principal and keep change from the first conversion. Only Divine, Exalted or Chaos change is counted. The first market ratio values that change for ranking. The actual orbs you keep appear in the headline. The percentage is based on the amount committed.</p>' +
    '<h3>Margin outlook</h3><p>The history check requires the same stake to hit the target in two of three previous hours under the same limits. Smaller tests are sized for the latest hour alone. The chart replays the stake at earlier prices. Hollow marks indicate that earlier volume would limit the trade. Gaps indicate insufficient data.</p>' +
    '<p>The dotted projection starts at the latest return. Its slope is the median of all pairwise hourly slopes across up to eight consecutive prices. The shaded area uses the middle half of slopes. Fewer than six prices or erratic moves prevent a timed estimate. Forecasts stop at six hours. This is a price scenario, with no promise of order availability, fill time or future profit.</p>' +
    '<p>The estimated window also considers how often a qualifying hour at your stake passed again in the next hour. Recent observations count more, with weights halving every eight hours. After five follow-ups, the model uses the earlier of the price crossing and the estimated time for the continuation chance to fall to half. Sparse size history gets a price projection only. A delayed scan needs refreshing.</p>' +
    audit +
    '<h3>Sources and privacy</h3><p>GGG public Currency Exchange hourly digests · PoE2 Scout item identities · PoE2DB gold schedule. The program requests only completed hours and caches up to 72 public snapshots. Budgets and manual quotes stay in this session. No game login, game files, input automation or background monitoring.</p>'
  )
}
let lastAge = 0
setInterval(() => {
  if (!books.length || sample || $('main').hidden) return
  meta()
  const nowAge = Math.floor(age() * 12)
  if (nowAge !== lastAge && !editing) {
    lastAge = nowAge
    stopDetail.refresh?.()
  }
}, 60000)
let testing = false
window.pilotTest = async (online) => {
  if (testing) return
  testing = true
  try {
    $('stake').value = 20
    await begin(!online)
    if (
      $('main').hidden ||
      $('filter-error').textContent ||
      books.length !== 24 ||
      !feed.done ||
      !books[0].count ||
      !document.querySelector('.mark')?.naturalWidth ||
      (online && sample) ||
      (!online && !view.length)
    )
      throw Error('Missing scan results')
    if (view.length) {
      if (!document.querySelector('.chain .orb')) throw Error('Missing currency artwork')
      $('check').click()
      if (!$('quote-result').textContent.includes('target')) throw Error('Manual quote failed')
    }
    await closeTest(true)
  } catch {
    await closeTest(false)
  }
}
