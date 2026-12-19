// Static bundle assembled from an allowlist. Do not deploy the project root.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const root = fileURLToPath(new URL('../', import.meta.url))
const dest = join(root, 'release', 'web')
const read = async (path) => (await readFile(join(root, path), 'utf8')).replaceAll('\r\n', '\n')
const files = new Map()
const put = (name, data) => {
  if (files.has(name)) throw Error('Duplicate ' + name)
  files.set(name, typeof data === 'string' ? Buffer.from(data) : data)
}
function replace(text, anchor, next) {
  assert.equal(text.split(anchor).length, 2, 'Expected one ' + anchor)
  return text.replace(anchor, () => next)
}

const repo = 'https://github.com/Nocturnxl/currency-pilot'
const head = [
  '<title>Currency Pilot · Path of Exile 2 currency calculator</title>',
  '<meta name="description" content="Find PoE 2 currency flips for your budget, check the gold cost and test your exchange quotes. No login or installation required.">',
  '<meta name="theme-color" content="#100e0c">',
  '<meta property="og:title" content="Currency Pilot">',
  '<meta property="og:type" content="website">',
  '<meta property="og:description" content="Plan a Path of Exile 2 currency rotation, check gold costs and compare your in-game quotes.">',
  '<meta property="og:image" content="https://raw.githubusercontent.com/Nocturnxl/currency-pilot/main/docs/brand/share.jpg">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta property="og:image:alt" content="Currency Pilot • Path of Exile 2. A masked broker holds a bronze armillary sphere beside the compass logo.">',
  '<meta name="twitter:card" content="summary_large_image">',
  '<meta name="apple-mobile-web-app-title" content="Currency Pilot">',
  '<link rel="icon" type="image/png" href="art/pilot-64.png">',
  '<link rel="apple-touch-icon" href="art/pilot-180.png">',
  '<link rel="manifest" href="manifest.webmanifest">',
  '<link rel="preload" href="type/cinzel.ttf" as="font" type="font/ttf" crossorigin>',
].join('\n    ')
const mobile = [
  '<nav id="mobile-nav" aria-label="Scan results">',
  '<button type="button" data-pane="orders" aria-controls="detail">Orders</button>',
  '<button type="button" data-pane="rotations" aria-controls="routes">Rotations <span id="mobile-count"></span></button>',
  '<button type="button" data-pane="filters" aria-controls="filters"><span data-icon="filters"></span>Filters</button>',
  '</nav>',
].join('\n')
const footer = [
  '<footer><div class="foot-links">',
  '<a href="' + repo + '" target="_blank" rel="noopener noreferrer">GitHub</a>',
  '<a href="' + repo + '/releases/latest" target="_blank" rel="noopener noreferrer">Windows version</a>',
  '<button id="install" class="small-link" type="button">Add to device</button>',
  '</div>',
  '<span id="install-note" hidden>Offline storage unavailable. Use this page online.</span>',
  "<span>This product isn't affiliated with or endorsed by Grinding Gear Games in any way.</span></footer>",
].join('\n')

let html = await read('ui/index.html')
html = replace(html, '<title>Currency Pilot</title>', head)
html = replace(html, '</head>', '<link rel="stylesheet" href="web.css">\n  </head>')
html = replace(
  html,
  '<main class="wrap">',
  '<main class="wrap"><div class="alert" id="network" hidden role="status">Offline · You can explore the recorded market. Reconnect for a fresh scan.</div>',
)
html = replace(html, '<form id="filters" novalidate>', mobile + '\n<form id="filters" novalidate>')
html = replace(
  html,
  '</form>\n        <div id="filter-error"',
  '<button type="submit" id="apply" class="primary">Show results</button></form>\n        <div id="filter-error"',
)
html = replace(html, '<script type="module" src="app.js">', '<script type="module" src="enhance.js">')
html = replace(html, 'autofocus', 'inputmode="numeric"')
html = html
  .replace(/<footer>[\s\S]*?<\/footer>/, () => footer)
  .replaceAll('art/armillary.png', 'art/pilot-192.png')
assert(html.includes('id="install"'))
put('index.html', html)
for (const name of ['vault', 'exchange', 'style']) {
  const css = (await read('ui/' + name + '.css')).replaceAll(".png'", ".webp'")
  put(name + '.css', css)
}
for (const name of [
  'market.js',
  'pair.js',
  'load.js',
  'charts.js',
  'detail.js',
  'catalog.json',
  'sample.json',
  'type/cinzel.ttf',
  'type/OFL.txt',
]) {
  put(name, await readFile(join(root, 'ui', name)))
}
let app = await read('ui/app.js')
app = replace(app, "from './load.js'", "from './browser.js'")
app = replace(
  app,
  'The program requests only completed hours and caches up to 72 public snapshots.',
  'The site requests completed hours through a shared Cloudflare cache. The browser saves the app and the recorded example for offline use. A fresh scan requires a connection.',
)
// Tauri runs a hidden startup test. No desktop-only debug entry point on the website.
assert(app.includes('let testing = false\nwindow.pilotTest ='))
app = app
  .slice(0, app.indexOf('let testing = false\nwindow.pilotTest ='))
  .replace('jsonFile, closeTest', 'jsonFile')
put('app.js', app)
for (const file of ['web.css', 'browser.js', 'reader.js', 'normalize.js', 'enhance.js'])
  put(file, await read('web/' + file))
put('manifest.webmanifest', await read('web/manifest.json'))
for (const [name, width, quality] of [
  ['the-broker', 1672, 86],
  ['iron-frame', 936, 88],
  ['currencies', 600, 90],
  ['treasury', 1080, 86],
]) {
  put(
    'art/' + name + '.webp',
    await sharp(join(root, 'ui', 'art', name + '.png'))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality, effort: 5 })
      .toBuffer(),
  )
}
const logo = join(root, 'web', 'art', 'logo.png')
for (const side of [64, 180, 192, 512]) {
  const icon = sharp(logo).resize(side, side)
  if (side === 180) icon.flatten({ background: '#100e0c' })
  put('art/pilot-' + side + '.png', await icon.png({ compressionLevel: 9 }).toBuffer())
}
put(
  'art/pilot-maskable.png',
  await sharp(logo)
    .resize(512, 512)
    .extend({ top: 80, bottom: 80, left: 80, right: 80, background: '#100e0c' })
    .flatten({ background: '#100e0c' })
    .png()
    .toBuffer()
    .then((data) => sharp(data).resize(512, 512).png({ compressionLevel: 9 }).toBuffer()),
)
put(
  '_headers',
  [
    '/*',
    "  Content-Security-Policy: default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self'; font-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
    '  Referrer-Policy: no-referrer',
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '/sw.js',
    '  Cache-Control: no-cache',
    '/manifest.webmanifest',
    '  Content-Type: application/manifest+json',
    '',
  ].join('\n'),
)
const sw = await read('web/service-worker.js')
const hash = createHash('sha256').update(sw)
for (const [name, body] of files) hash.update(name).update(body)
const rev = hash.digest('hex').slice(0, 16)
const shell = [
  './',
  ...[...files.keys()].filter((name) => !['_headers', 'index.html', 'type/OFL.txt'].includes(name)),
]
put('sw.js', 'const VERSION=' + JSON.stringify(rev) + ', SHELL=' + JSON.stringify(shell) + '\n' + sw)
await mkdir(join(dest, 'art'), { recursive: true })
await mkdir(join(dest, 'type'), { recursive: true })
// Reject unexpected files rather than publishing stale or private local data.
for (const path of await readdir(dest, { recursive: true, withFileTypes: true })) {
  const rel = resolve(path.parentPath, path.name)
    .slice(dest.length + 1)
    .replaceAll('\\', '/')
  if (path.isDirectory() && ['art', 'type'].includes(rel)) continue
  if (!path.isFile() || !files.has(rel)) throw Error('Unexpected build output: ' + rel)
}
for (const [name, body] of files) {
  assert(body.byteLength > 0 && body.byteLength < 5 * 1024 * 1024, 'Invalid asset size: ' + name)
  await writeFile(join(dest, name), body)
}
const bytes = [...files.values()].reduce((n, b) => n + b.byteLength, 0)
console.log('Currency Pilot web', rev, files.size, 'files,', bytes, 'bytes including the offline example.')
