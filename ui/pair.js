import { checkOrders } from './market.js'
import { fmt, esc } from './charts.js'
import { money, displayCheck } from './detail.js'

// A two-order spread needs two independently observed quotes. GGG publishes
// one historical aggregate, so no bid or ask is manufactured from that ratio.
export function pairCheck({ dialog, host, q, market, cat, checks, save, initial, sample }) {
  const base = q.base
  const pairs = [...(market.graph.get(base)?.values() || [])].filter(
    (e) => q.scope === 'all' || cat[e.to].category === 'currency',
  )
  pairs.sort((a, b) => cat[a.to].name.localeCompare(cat[b.to].name))
  if (!pairs.length) {
    host.textContent = 'No covered pairs in this market.'
    dialog.showModal()
    return
  }
  host.innerHTML =
    '<p class="small">Enter full buy and resale amounts from the in-game exchange. The public feed has no separate bid and ask prices, so this check has no automatic spread forecast.</p>' +
    '<div class="pair-context small">' +
    money(q.budget, base) +
    ' budget · ' +
    fmt(q.target, 2) +
    '% target · ' +
    (q.gold === null ? 'No gold limit' : fmt(q.gold) + ' gold') +
    (sample ? ' · Recorded example' : '') +
    '</div>' +
    '<label>Buy and resell<select id="pair-currency">' +
    pairs.map((e) => '<option value="' + esc(e.to) + '">' + esc(cat[e.to].name) + '</option>').join('') +
    '</select></label>' +
    '<div id="pair-fields"></div>'
  const $ = (id) => host.querySelector('#' + id),
    select = $('pair-currency')
  const choice = initial?.orders[0].to || (base === 'chaos' ? 'divine' : 'chaos')
  if (pairs.some((e) => e.to === choice)) select.value = choice
  function form() {
    const id = select.value,
      edge = market.graph.get(base).get(id)
    const key = [base, id, base].join('>')
    const kept = checks.get(key)
    const field = (n, side, k) =>
      '<label>' +
      side +
      ' · ' +
      esc(cat[k].name) +
      '<input type="number" min="1" max="1000000000" step="1" id="pair-' +
      n +
      '" placeholder="Whole amount" autocomplete="off"></label>'
    const reference =
      edge.raw >= 1
        ? fmt(edge.raw, 4) + ' ' + cat[id].name + ' per 1 ' + cat[base].name
        : fmt(1 / edge.raw, 4) + ' ' + cat[base].name + ' per 1 ' + cat[id].name
    $('pair-fields').innerHTML =
      '<div class="muted small pair-ref">Hourly reference · ' +
      esc(reference) +
      '</div>' +
      '<h3>1 · Buy</h3><div class="fields two">' +
      field(0, 'I have', base) +
      field(1, 'I want', id) +
      '</div>' +
      '<h3>2 · Resell</h3><div class="fields two">' +
      field(2, 'I have', id) +
      field(3, 'I want', base) +
      '</div>' +
      '<div class="quote" id="pair-result" role="status"></div>' +
      '<p class="tiny muted">Verify stock on both sides. Manual totals use your full quotes with no hourly volume limit or buffer. The scan’s profit currency and gold limit still apply.</p>' +
      '<div class="spread quote-save"><button id="pair-clear" class="small-link">Clear amounts</button><button class="primary slim" id="pair-keep">Keep check</button></div>'
    const fields = [0, 1, 2, 3].map((n) => $('pair-' + n))
    if (kept) kept.orders.flatMap((o) => [o.give, o.want]).forEach((v, i) => (fields[i].value = v))
    const box = $('pair-result'),
      button = $('pair-keep')
    let linked = !kept || fields[1].value === fields[2].value
    function update() {
      button.disabled = true
      const [a, b, c, d] = fields.map((n) => n.valueAsNumber)
      if (fields.some((n) => n.value === '')) {
        box.className = 'quote'
        let hint = 'Enter the buy and resale quotes to see your return.'
        if (Number.isSafeInteger(a) && a > 0 && q.payout !== 'change')
          hint =
            'Selling the full lot needs at least ' +
            money(a + Math.max(1, Math.ceil((a * q.target) / 100 - 1e-8)), base) +
            ' back to meet your target.'
        box.textContent = hint
        return
      }
      const orders = [
        { from: base, to: id, give: a, want: b, raw: edge.raw },
        { from: id, to: base, give: c, want: d, raw: 1 / edge.raw },
      ]
      let result
      try {
        result = checkOrders(orders, q, cat)
      } catch (e) {
        result = { ok: false, reason: e.message }
      }
      displayCheck(box, result, q, cat)
      if (!result.ok) return
      button.disabled = false
      button.onclick = () => {
        save({ id: key, pair: true, orders, result, stamp: Date.now() })
        dialog.close()
      }
    }
    for (const [i, input] of fields.entries())
      input.oninput = () => {
        if (i === 2) linked = false
        if (i === 1 && linked) fields[2].value = input.value
        update()
      }
    $('pair-clear').onclick = () => {
      fields.forEach((n) => (n.value = ''))
      linked = true
      fields[0].focus()
      update()
    }
    update()
  }
  select.onchange = form
  form()
  dialog.showModal()
}
