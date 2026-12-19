const paths = {
  book: 'M3 4h5l4 2 4-2h5v15h-5l-4 2-4-2H3ZM12 6v15M6 8h2m-2 4h2m8-4h2m-2 4h2',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3h.01',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
  refresh: 'M20 4v6h-6M4 20v-6h6M5 9a8 8 0 0 1 15-1l.2 2M19 15a8 8 0 0 1-15 1l-.2-2',
  filters: 'M3 8h5m4 0h9M3 16h10m4 0h4M8 8a2 2 0 1 1 4 0 2 2 0 1 1-4 0Zm5 8a2 2 0 1 1 4 0 2 2 0 1 1-4 0Z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  close: 'M5 5l14 14M5 19 19 5',
  pencil: 'M4 16 17 3l4 4-13 13-5 1ZM14 6l4 4',
  check: 'm4 12 5 5L20 6',
  copy: 'M8 8h12v13H8zM4 16H3V3h12v1',
  trend: 'm2 18 7-8 5 4 8-10M16 4h6v6',
  trade: 'M3 7h17l-4-4m5 14H4l4 4',
  down: 'm6 9 6 6 6-6',
  coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-9-5 4 5-4 5-4-5Z',
}
export const icon = (name) =>
  '<svg class="icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[name] +
  '"/></svg>'
export const fmt = (x, d = 0) => x.toLocaleString('en-US', { maximumFractionDigits: d })
export const signed = (x, d = 0) => (x > 0 ? '+' : '') + fmt(x, d)
export const percent = (x) => signed(x, 2) + '%'
export const stamp = (t) =>
  new Date(t * 1000).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
export const hour = (t) =>
  new Date(t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
export const esc = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
export const duration = (h) =>
  h < 0.25 ? '<15 min' : h < 1 ? '~' + Math.round(h * 60) + ' min' : '~' + fmt(h, 1) + ' h'

export function outlook(f, age = 0) {
  if (f.status === 'short') return ['Building history', f.observations + ' of 6 consecutive hours']
  if (f.status === 'below') return ['Below target', 'The most recent return missed your floor.']
  if (f.status === 'volatile') return ['Too volatile', 'Recent swings make a crossing time unreliable.']
  const hours = Math.max(0, (f.expires ?? f.horizon) - age)
  if (!hours) return ['Recheck now', 'The projection window has elapsed.']
  if (f.status === 'closing')
    return [duration(hours) + ' left', 'Estimated time until the return falls below your target.']
  return [
    'Price holds for ' + fmt(Math.max(0.1, Math.floor(hours * 10) / 10), 1) + ' h',
    'The trend stays above your floor through the forecast window.',
  ]
}

export function windowLabel(f, age = 0) {
  const w = f.window
  if (age >= 1) return ['Refresh needed', 'The last trade hour is stale.']
  if (w.status === 'short') return ['Too little history', f.observations + ' of 6 consecutive hours']
  if (w.status === 'volatile') return ['Too volatile to time', 'Recheck all quotes before trading.']
  if (w.status === 'below') return ['Below target', 'The stake misses your limits.']
  const hours = (w.expires ?? w.horizon) - age
  if (hours <= 0) return ['Recheck now', 'The estimated window has elapsed.']
  const clock = w.expires === null ? '≥ ' + fmt(Math.floor(hours * 10) / 10, 1) + ' h' : duration(hours)
  if (w.status === 'limited')
    return ['Size uncertain', 'Price trend ' + clock + ' · only ' + w.trials + ' follow-up hours']
  if (w.status === 'open') return [clock, 'No break projected within the forecast window.']
  return [
    clock,
    w.driver === 'price' ? 'Limited by falling prices.' : 'Limited by how often this stake kept working.',
  ]
}

// A step with no quotes breaks the price line. Historical volume failures get
// an open amber dot. A fan traces the middle half of recent pairwise slopes.
export function plot(host, series, f, target) {
  const width = Math.max(263, host.clientWidth),
    height = 169
  const L = 43,
    R = 16,
    T = 13,
    B = 28
  const points = series.map((p, i) => ({ ...p, i }))
  const all = points.filter((p) => p.value !== null)
  if (!all.length) {
    host.textContent = 'No consecutive prices for this route.'
    return
  }
  const last = points.at(-1)
  const forecast = ['open', 'closing'].includes(f.status) ? f.projected : []
  const values = [0, target, ...all.map((p) => p.value), ...forecast.flatMap((p) => [p.value, p.low, p.high])]
  const max = Math.max(...values),
    min = Math.min(...values)
  const rough = Math.max(1, (max - min) / 3),
    power = 10 ** Math.floor(Math.log10(rough))
  const gap = [1, 2, 2.5, 5, 10].map((v) => v * power).find((v) => v >= rough) || rough
  const lo = Math.floor(min / gap) * gap,
    hi = Math.max(lo + gap, Math.ceil(max / gap) * gap)
  const x = (i) => L + (i * (width - L - R)) / Math.max(1, last.i + forecast.length)
  const y = (v) => T + ((height - T - B) * (hi - v)) / (hi - lo)
  const coords = (p, v) => x(p).toFixed(1) + ',' + y(v).toFixed(1)
  const path = (d) => '<path class="trace" d="' + d + '"/>'
  const text = (a, b, str, pos = 'start') =>
    '<text x="' + a + '" y="' + b + '" text-anchor="' + pos + '">' + esc(str) + '</text>'
  const line = (a, b, c, d, cls) =>
    '<line class="' + cls + '" x1="' + a + '" y1="' + b + '" x2="' + c + '" y2="' + d + '"/>'
  let svg = ''
  if (forecast.length)
    svg +=
      '<rect x="' +
      x(last.i) +
      '" y="' +
      T +
      '" width="' +
      (x(last.i + 6) - x(last.i)) +
      '" height="' +
      (height - B - T) +
      '" fill="#a5bdf0" opacity=".04"/>'
  for (let v = lo; v < hi + 0.01; v += gap)
    svg += line(L, y(v), width - R, y(v), 'gridline') + text(L - 7, y(v) + 4, fmt(v, 1) + '%', 'end')
  svg += line(L, y(target), width - R, y(target), 'threshold')
  if (forecast.length) {
    const start = coords(last.i, last.value),
      offset = (p) => last.i + p.hours
    const area = [
      ...forecast.map((p) => coords(offset(p), p.high)),
      ...forecast
        .slice()
        .reverse()
        .map((p) => coords(offset(p), p.low)),
    ]
    svg += '<path d="M' + start + ' L' + area.join(' ') + ' Z" fill="#92b3f1" opacity=".12"/>'
    svg +=
      '<path d="M' +
      start +
      ' L' +
      forecast.map((p) => coords(offset(p), p.value)).join(' ') +
      '" class="projection"/>'
    svg += line(x(last.i), T, x(last.i), height - B, 'present')
  }
  let curve = '',
    connected = false
  for (const p of points) {
    if (p.value === null) {
      connected = false
      continue
    }
    curve += (connected ? ' L' : ' M') + coords(p.i, p.value)
    connected = true
  }
  svg += path(curve)
  for (const p of all)
    svg +=
      '<circle class="' +
      (p.thin ? 'hollow' : 'dot') +
      '" cx="' +
      x(p.i) +
      '" cy="' +
      y(p.value) +
      '" r="' +
      (p.i === last.i ? 4.3 : p.thin ? 2.6 : 1.6) +
      '"/>'
  const ticks = [0]
  const skip = Math.max(1, Math.ceil(56 / (x(1) - x(0))))
  for (let i = skip; i < last.i; i += skip) if (x(last.i) - x(i) > 53) ticks.push(i)
  if (x(last.i) - L > 40) ticks.push(last.i)
  for (const i of ticks)
    svg += text(
      x(i),
      height - 6,
      hour(points[i].start + 3600),
      i === 0 ? 'start' : i === last.i && !forecast.length ? 'end' : 'middle',
    )
  if (forecast.length) svg += text(width - R, height - 6, '+6 h', 'end')
  host.innerHTML =
    '<svg role="img" aria-label="Hourly return in percent. Last observation ' +
    fmt(last.value, 1) +
    ' percent." width="100%" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '">' +
    svg +
    '<line class="cursor" y1="' +
    T +
    '" y2="' +
    (height - B) +
    '" visibility="hidden"/></svg><div class="tip" hidden></div>'
  const tip = host.querySelector('.tip'),
    pointer = host.querySelector('.cursor')
  host.onpointermove = (e) => {
    const index = Math.max(
      0,
      Math.min(
        last.i + forecast.length,
        Math.round((e.clientX - host.getBoundingClientRect().left - L) / (x(1) - x(0))),
      ),
    )
    const p = points[index],
      pred = forecast[index - last.i - 1]
    if (!p && !pred) return
    const desc = pred
      ? 'Forecast +' + pred.hours + ' h · ' + percent(pred.value)
      : hour(p.start + 3600) +
        ' · ' +
        (p.value === null ? 'No price' : percent(p.value)) +
        (p.thin ? ' · Size limited' : '')
    pointer.setAttribute('x1', x(index))
    pointer.setAttribute('x2', x(index))
    pointer.setAttribute('visibility', 'visible')
    tip.textContent = desc
    tip.hidden = false
    tip.style.left = Math.max(0, Math.min(width - tip.offsetWidth, x(index) - tip.offsetWidth / 2)) + 'px'
  }
  host.onpointerleave = () => {
    tip.hidden = true
    pointer.setAttribute('visibility', 'hidden')
  }
}
