import { HOUR } from './market.js'

// Every book is for exactly one end time and league. Never splice an example
// into an online scan, combine old/new prices, or use the current partial hour.
const native = (cmd, args) => window.__TAURI__.core.invoke(cmd, args)
export function chooseLeague(names, choice) {
  if (choice !== '@sc' && choice !== '@hc') return names.includes(choice) ? choice : null
  const current = names
    .filter(
      (name) =>
        !['Standard', 'Hardcore', 'Early Access', 'HC Early Access'].includes(name) && !name.includes('(PL'),
    )
    .filter((n) => (choice === '@hc' ? n.startsWith('HC ') : !n.startsWith('HC ')))
  return current.length === 1 ? current[0] : null
}
export function frameFor(payload, league) {
  const raw = Object.hasOwn(payload.leagues, league) ? payload.leagues[league] : null
  return { league, start: payload.start, pairs: raw?.pairs || [], omitted: raw?.omitted || 0 }
}
export function validateBook(book, start) {
  if (book?.version !== 1 || book.start !== start || !book.leagues || typeof book.leagues !== 'object')
    throw Error('The exchange returned the wrong hour.')
  return book
}
export async function readMarket({
  choice,
  signal,
  notify,
  get = async (start) => native('hour', { start }),
  now = Math.floor(Date.now() / 1000),
  limit = 24,
}) {
  const end = Math.floor(now / HOUR) * HOUR
  const frames = []
  let league = null,
    missing = 0,
    note = ''
  for (let i = 1; i <= limit + 1; i++) {
    if (signal.aborted) return
    const start = end - i * HOUR
    let raw
    try {
      raw = validateBook(await get(start), start)
    } catch (e) {
      if (signal.aborted) return
      if (String(e).includes('Not published yet') && i === 1) {
        note = 'The newest hour has not been published yet.'
        continue
      }
      if (frames.length === 0) throw e
      note = 'History is incomplete. ' + String(e.message || e)
      break
    }
    if (signal.aborted) return
    if (league === null) {
      league = chooseLeague(Object.keys(raw.leagues), choice)
      if (!league)
        throw Error(
          'No unambiguous completed market for that league. Try another league or wait for the next digest.',
        )
    }
    const frame = frameFor(raw, league)
    if (!frame.pairs.length && frames.length === 0)
      throw Error('This league has no priced trades in the latest digest.')
    if (!frame.pairs.length) missing++
    frames.push(frame)
    notify({ frames: frames.slice(), note, missing, limit, done: false })
    if (frames.length >= limit) break
  }
  if (!signal.aborted) notify({ frames: frames.slice(), note, missing, limit, done: true })
}

export const closeTest = (passed) => native('finish_check', { passed })
export async function jsonFile(name) {
  const response = await fetch('./' + name + '.json')
  if (!response.ok) throw Error('The local ' + name + ' file is unavailable.')
  return response.json()
}
