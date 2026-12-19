import { jsonFile as fetchFile } from './load.js'

let catalog
export function jsonFile(name) {
  if (name === 'catalog') return (catalog ??= fetchFile('catalog'))
  return fetchFile(name)
}

// Keep the same callbacks as the desktop reader. Termination stops any pending
// requests, parsing and late updates when a player leaves the scan.
export async function readMarket({ choice, signal, notify }) {
  const items = await jsonFile('catalog')
  if (signal.aborted) return
  const worker = new Worker(new URL('./reader.js', import.meta.url), {
    type: 'module',
    name: 'PoE 2 market reports',
  })
  return new Promise((resolve, reject) => {
    const frames = []
    let closed = false
    const stop = () => {
      if (closed) return
      closed = true
      worker.terminate()
      signal.removeEventListener('abort', stop)
      resolve()
    }
    const fail = (message) => {
      if (closed) return
      reject(Error(message))
      stop()
    }
    signal.addEventListener('abort', stop, { once: true })
    worker.onerror = () => fail('Could not start the market reader. Reload this page or try another browser.')
    worker.onmessageerror = () => fail('Could not read the exchange report.')
    worker.onmessage = ({ data }) => {
      if (closed || signal.aborted) return
      if (data.error) {
        fail(data.error)
        return
      }
      const { frame, ...rest } = data
      if (frame) frames.push(frame)
      try {
        notify({ ...rest, frames: frames.slice() })
        if (data.done) stop()
      } catch (e) {
        fail(e.message)
      }
    }
    worker.postMessage({ choice, items })
  })
}
