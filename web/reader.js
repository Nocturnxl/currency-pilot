import { readMarket } from './load.js'
import { lookup, requestHour } from './normalize.js'

// The validated league choice and publication fallback are shared with Windows.
// Send new pairs once per hour, never a copy of the entire history on every update.
self.onmessage = async ({ data: { choice, items } }) => {
  try {
    const keys = lookup(items)
    const signal = new AbortController().signal
    await readMarket({
      choice,
      signal,
      get: (start) => requestHour(start, keys),
      notify: ({ frames, ...status }) =>
        self.postMessage({ ...status, frame: status.done ? null : frames.at(-1) }),
    })
  } catch (e) {
    self.postMessage({ error: e.message || 'Failed to read the public market.' })
  }
}
