import { checkOrders, examine, optimize, edgesFor } from './market.js'
import { esc, fmt, signed, percent, icon, outlook, plot, duration, windowLabel } from './charts.js'

const terse = {
  divine: 'Divine',
  chaos: 'Chaos',
  exalted: 'Exalted',
  annul: 'Annul',
  alch: 'Alchemy',
  scrap: 'Armourer’s Scrap',
  gcp: 'Gemcutter’s Prism',
  aug: 'Augmentation',
  transmute: 'Transmutation',
}
export const short = (k, cat) =>
  terse[k] ||
  cat[k].name
    .replace(/ Orb$/, '')
    .replace('Perfect Orb of ', 'Perfect ')
    .replace('Greater Orb of ', 'Greater ')
export const units = (k) => ({ divine: 'div', exalted: 'ex', chaos: 'c' })[k]
export const money = (v, k, places = 2) => fmt(v, places) + ' ' + units(k)
export const gainText = (r) => '+' + money(r.gain, r.profitId)
// Decorative currency family markers. The exact item and tier always appear as text.
const families = {
  divine: 'divine',
  exalted: 'exalted',
  chaos: 'chaos',
  annul: 'annul',
  aug: 'aug',
  vaal: 'vaal',
  gold: 'gold',
  'perfect-orb-of-augmentation': 'aug',
  'greater-orb-of-augmentation': 'aug',
  'perfect-exalted-orb': 'exalted',
  'greater-exalted-orb': 'exalted',
  'perfect-chaos-orb': 'chaos',
  'greater-chaos-orb': 'chaos',
  transmute: 'transmute',
  'perfect-orb-of-transmutation': 'transmute',
  'greater-orb-of-transmutation': 'transmute',
}
const orb = (key) =>
  '<span class="orb" aria-hidden="true" data-orb="' +
  (Object.hasOwn(families, key) ? families[key] : 'relic') +
  '"></span>'
const ratio = (r) => (r >= 1 ? fmt(r, 3) + ' per 1' : '1 per ' + fmt(1 / r, 3))
export function displayCheck(box, result, q, cat) {
  box.className = 'quote ' + (result.enough ? 'passes' : 'fails')
  if (!result.ok) {
    box.textContent = result.reason
    return
  }
  const message = !result.affordable
    ? 'Over gold budget'
    : !result.recovered
      ? 'Principal shortfall'
      : result.enough
        ? 'Meets target'
        : 'Below target'
  const gain = [
    result.profit || !result.change ? signed(result.profit) + ' ' + units(q.base) : '',
    result.change ? '+' + money(result.change, result.changeId) : '',
  ]
    .filter(Boolean)
    .join(' and ')
  const rate = result.change && q.payout !== 'base' ? ' with change valued at the hourly rate' : ''
  box.innerHTML =
    '<div class="spread"><strong>' +
    message +
    '</strong><strong>' +
    gain +
    '</strong></div>' +
    '<div class="spread small"><span>' +
    percent(result.roi) +
    rate +
    ' · ' +
    fmt(result.gold) +
    ' gold</span><span>Final balance ' +
    money(result.final, q.base) +
    '</span></div>' +
    (result.extra.length
      ? '<div class="small">Excluded leftovers · ' +
        result.extra.map(([k, n]) => fmt(n) + ' ' + esc(cat[k].name)).join(', ') +
        '</div>'
      : '')
}
const metric = (title, value, sub) =>
  '<div><div class="muted small">' +
  title +
  '</div><strong>' +
  value +
  '</strong><div class="tiny muted">' +
  sub +
  '</div></div>'
const orderTitle = (n, o, cat) => 'Order ' + (n + 1) + ' · ' + cat[o.from].name + ' to ' + cat[o.to].name
function amount(o, k, i, cat, editing, bal) {
  const id = k === 'give' ? o.from : o.to
  const label = (k === 'give' ? 'I have' : 'I want') + ' · ' + orderTitle(i, o, cat)
  return (
    '<div class="amount-cell">' +
    orb(id) +
    (editing
      ? '<input type="number" min="1" step="1" aria-label="' +
        esc(label) +
        '" value="' +
        o[k] +
        '" data-step="' +
        i +
        '" data-side="' +
        k +
        '">'
      : '<b>' + fmt(o[k]) + '</b>') +
    '<span class="amount-label">' +
    esc(cat[id].name) +
    '</span>' +
    (bal ? '<span class="retained">+' + fmt(bal) + ' kept</span>' : '') +
    '</div>'
  )
}

export function smallest(books, plan, q) {
  const raw = edgesFor(books[0], plan.path)
  let lo = 1,
    hi = plan.spend
  while (lo < hi) {
    const mid = Math.floor((hi + lo) / 2)
    if (optimize(raw, { ...q, budget: mid })) hi = mid
    else lo = mid + 1
  }
  const lot = optimize(raw, { ...q, budget: lo })
  return { ...plan, ...lot, maxShare: Math.max(...lot.orders.map((o) => o.share)) }
}
export function renderPlan({
  host,
  item,
  rank,
  sort,
  q,
  books,
  cat,
  getAge,
  sample,
  notify,
  editQuotes,
  saveQuote,
  existing,
  copyText,
  searching,
}) {
  let trial = false,
    plan = item
  let editing = false,
    draft = null
  let ro = null,
    plotData = null
  const stop = () => {
    ro?.disconnect()
    ro = null
  }
  function drawPlot() {
    const box = host.querySelector('.chart')
    if (!box || !plotData) return
    plot(box, plotData.series, plotData.forecast, q.target)
  }
  let timer
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(drawPlot, 45)
  }
  function template() {
    const p = plan,
      orders = p.orders,
      age = getAge()
    const { series, forecast: f } = examine(books, p.path, q, p)
    plotData = { series, forecast: f }
    const [title, caption] = outlook(f, age >= 1 ? 0 : age)
    const [windowTime, reason] = windowLabel(f, age)
    const w = f.window
    const nextHour = w.trials
      ? w.held + ' of ' + w.trials + ' qualifying hours also passed the next hour.'
      : 'No follow-up hours yet.'
    const chain = p.path
      .map((k) => '<span class="chain-item">' + orb(k) + esc(short(k, cat)) + '</span>')
      .join(icon('arrow'))
    const top = rank === 1 && !trial
    const rankLabel = trial
      ? 'Smallest test · latest hour'
      : top
        ? searching
          ? 'Top search result'
          : { profit: 'Highest estimated profit', roi: 'Highest return', gold: 'Best profit per gold' }[sort]
        : 'Rotation ' + rank
    const retained = p.change
      ? '<span class="equiv">≈ ' + money(p.equiv, q.base, 3) + ' equivalent</span>'
      : '<span class="equiv">in starting currency</span>'
    const pctper = fmt(p.maxShare, 2) + '% of hourly volume'
    const gainSummary = p.change ? 'Principal recovered' : 'Includes profit'
    const pending = orders
      .map((o, i) => {
        const value = editing ? draft[i] : o
        const goldCell = '<td class="num" data-fee="' + i + '">' + fmt(o.gold) + '</td>'
        return (
          '<tr><td class="seq">' +
          (i + 1) +
          '</td><td>' +
          amount(value, 'give', i, cat, editing, 0) +
          '</td><td class="direction">' +
          icon('arrow') +
          '</td><td>' +
          amount(value, 'want', i, cat, editing, !editing && p.change && !i ? p.gain : 0) +
          '</td>' +
          goldCell +
          '</tr>'
        )
      })
      .join('')
    const orderButton =
      '<button class="secondary slim" id="check">' +
      (editing ? icon('close') + 'Close edit' : icon('pencil') + 'Check quotes') +
      '</button>'
    const historyNote =
      f.slope === null ? 'Waiting for comparable hours' : signed(f.slope, 2) + ' percentage points per hour'
    const early =
      f.earliest !== null && f.earliest !== undefined && ['open', 'closing'].includes(f.status)
        ? 'Steeper decline · ' + (f.earliest > age ? esc(duration(f.earliest - age)) : 'recheck now')
        : ''
    const sampled = sample || age >= 1 ? 'At snapshot · ' : ''
    const capacity = f.depthHours + ' / ' + series.length
    const dynamic = editing
      ? '<div class="quote-head"><span>Replace the totals with in-game quotes. The forecast stays on hourly prices.</span><button class="small-link" id="restore">Restore model</button></div>'
      : ''
    host.innerHTML =
      '<section class="card proposal">' +
      '<div class="spread head"><div class="eyebrow">' +
      rankLabel +
      '</div></div>' +
      '<div class="profit-line"><h1>' +
      orb(p.profitId) +
      '+' +
      fmt(p.gain) +
      ' ' +
      esc(short(p.profitId, cat)) +
      '</h1><span class="return">' +
      percent(p.roi) +
      '</span>' +
      retained +
      '</div>' +
      '<div class="chain">' +
      chain +
      '</div>' +
      '<div class="ledger">' +
      metric('Stake', money(p.spend, q.base), money(q.budget - p.spend, q.base) + ' in reserve') +
      metric('Returned', money(p.final, q.base), gainSummary) +
      metric(
        'Gold needed',
        orb('gold') + fmt(p.gold),
        q.gold === null ? 'No cap set' : fmt(q.gold - p.gold) + ' left',
      ) +
      metric('Largest order share', fmt(p.maxShare, 2) + '%', fmt(q.share, 2) + '% limit per pair') +
      '</div>' +
      '<div class="lifespan small" data-window="' +
      w.status +
      '">' +
      icon('clock') +
      '<span>Estimated window</span><b>' +
      esc(windowTime) +
      '</b><span class="muted">' +
      esc(reason) +
      '</span>' +
      (item.spend > 1
        ? '<button class="small-link" type="button" id="trial" ' +
          (editing ? 'disabled' : '') +
          '>' +
          (trial ? 'Show ranked lot' : 'Try a smaller lot') +
          '</button>'
        : '') +
      '</div>' +
      '</section>' +
      '<section class="card execution' +
      (editing ? ' editing' : '') +
      '">' +
      '<div class="spread order-head"><h2>' +
      icon('trade') +
      'Exchange orders</h2><div class="button-row">' +
      (editing ? '' : '<button id="copy" class="quiet">' + icon('copy') + 'Copy model</button>') +
      orderButton +
      '</div></div>' +
      dynamic +
      '<table aria-label="Exchange orders"><thead><tr><th>#</th><th>I have</th><th></th><th>I want</th><th class="num">Gold</th></tr></thead><tbody>' +
      pending +
      '</tbody></table>' +
      (editing
        ? '<div id="quote-result" class="quote" aria-live="polite"></div><div class="spread quote-save"><span class="muted tiny">Manual check only. The app never places orders.</span><button class="primary slim" id="save-quote">Keep check</button></div>'
        : '<div class="order-note">Check the last order first. A partial fill can leave you holding currency.</div>') +
      '<details class="rates"><summary>Hourly ratios and order limits</summary><div class="table-wrap"><table><thead><tr><th>#</th><th>Received per unit</th><th>After buffer</th><th class="num">Units traded¹</th><th class="num">Share</th></tr></thead><tbody>' +
      orders
        .map(
          (o, i) =>
            '<tr><td>' +
            (i + 1) +
            '</td><td>' +
            ratio(o.raw) +
            '</td><td>' +
            ratio(o.raw * (1 - q.slip / 100)) +
            '</td><td class="num">' +
            fmt(o.output) +
            '</td><td class="num">' +
            fmt(o.share, 3) +
            '%</td></tr>',
        )
        .join('') +
      '</tbody></table></div><p class="tiny muted">¹ Quantity of the wanted item traded in this pair during the hour. Peak order share is ' +
      pctper +
      '. Buffers reduce the expected quantity on every order.</p></details></section>' +
      '<section class="card forecast"><div class="spread"><h2>' +
      icon('trend') +
      'Margin outlook</h2><span class="tiny muted">' +
      sampled +
      fmt(q.target, 2) +
      '% floor</span></div>' +
      '<div class="outlook"><div><h3>' +
      esc(title) +
      '</h3><p class="small muted">' +
      esc(caption) +
      '</p></div><div class="slope small">' +
      historyNote +
      (early ? '<div class="tiny muted">' + early + '</div>' : '') +
      '</div></div>' +
      '<div class="chart"></div>' +
      '<div class="legend"><span><i></i>Return</span><span><i class="target"></i>Target</span>' +
      (f.thin ? '<span><i class="thin"></i>Size limited</span>' : '') +
      (['open', 'closing'].includes(f.status) ? '<span><i class="future"></i>Trend &amp; range</span>' : '') +
      '</div>' +
      '<div class="lookback"><span>Above target by price <b>' +
      f.passed +
      ' / ' +
      f.valid +
      ' h</b></span><span>Also fits size and gold <b>' +
      capacity +
      ' h</b></span></div>' +
      '<p class="muted small">' +
      nextHour +
      ' ' +
      (w.status === 'limited' && p.spend > 1 ? 'Try a smaller lot. ' : '') +
      'The chart models prices at this stake. Order availability and fill times can change.</p></section>'
    stop()
    ro = new ResizeObserver(schedule)
    ro.observe(host.querySelector('.chart'))
    drawPlot()
    host.querySelector('#trial')?.addEventListener('click', () => {
      if (trial) {
        trial = false
        plan = item
      } else {
        plan = smallest(books, item, q)
        if (plan.spend === item.spend) {
          notify('Already the smallest lot that clears your target.')
          return
        }
        trial = true
      }
      template()
    })
    host.querySelector('#copy')?.addEventListener('click', async () => {
      const lines = orders.map(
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
          'Hourly estimate through ' + new Date((books[0].start + 3600) * 1000).toISOString(),
          ...lines,
          'Expected gain ' + gainText(p) + ' · ' + fmt(p.gold) + ' gold. Verify all legs in the game.',
        ].join('\n'),
      )
    })
    host.querySelector('#check').onclick = () => {
      editing = !editing
      editQuotes(editing)
      const previous = existing()?.trial === trial ? existing() : null
      draft = (previous?.orders ?? p.orders).map((o) => ({ ...o }))
      template()
    }
    if (editing) {
      function update() {
        let result
        try {
          result = checkOrders(draft, q, cat)
        } catch (e) {
          result = { ok: false, reason: e.message }
        }
        for (let i = 0; i < draft.length; i++) {
          const o = draft[i]
          host.querySelector('[data-fee="' + i + '"]').textContent =
            Number.isSafeInteger(o.want) && o.want > 0 ? fmt(o.want * cat[o.to].gold) : '—'
        }
        const box = host.querySelector('#quote-result')
        const keep = host.querySelector('#save-quote')
        keep.disabled = !result.ok
        displayCheck(box, result, q, cat)
        if (!result.ok) return
        keep.onclick = () => {
          saveQuote({ id: item.id, orders: draft.map((o) => ({ ...o })), trial, result, stamp: Date.now() })
          editing = false
          editQuotes(false)
          template()
        }
      }
      for (const box of host.querySelectorAll('input[data-side]')) {
        box.oninput = () => {
          draft[+box.dataset.step][box.dataset.side] = box.valueAsNumber
          update()
        }
      }
      host.querySelector('#restore').onclick = () => {
        draft = p.orders.map((o) => ({ ...o }))
        template()
      }
      update()
    }
  }
  template()
  const destroy = () => {
    clearTimeout(timer)
    stop()
  }
  destroy.refresh = () => {
    if (editing) return
    const expanded = host.querySelector('.rates')?.open
    template()
    if (expanded) host.querySelector('.rates').open = true
  }
  return destroy
}
