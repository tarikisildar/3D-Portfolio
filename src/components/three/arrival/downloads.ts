/**
 * Downloads that can be watched, and that are never made twice.
 *
 * The room's files are asked for by a few lines of script in the page itself,
 * before React or three.js have arrived, and picked up later by the code that
 * uses them. `createDownloads` is what both sides share; it is copied into the
 * page as text (see StageSheet.tsx), so it has to stay self-contained.
 */
type Entry = { size: number; loaded: number; first: boolean; done: Promise<Blob> }

export type Downloads = {
  /**
   * The file, from the download already under way if there is one. `first`
   * marks what the room cannot be shown without; that is what progress counts.
   */
  get(url: string, size: number, first?: boolean): Promise<Blob>
  /** Let go of a file that has been used up. */
  drop(url: string): void
  /** Share of the first files that has arrived, 0..1. */
  progress(): number
}

export function createDownloads(): Downloads {
  const entries: Record<string, Entry> = {}

  const start = (url: string, size: number, first: boolean) => {
    const entry = { size, loaded: 0, first } as Entry
    entries[url] = entry
    // A connection that has gone quiet fails like any other, so that somebody
    // can try again; fetch alone would wait for ever.
    const control = new AbortController()
    let timer = 0
    const heard = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => control.abort(), 20000)
    }
    heard()
    entry.done = fetch(url, { priority: 'low', signal: control.signal } as RequestInit).then((response) => {
      heard()
      if (!response.ok) throw new Error(url + ': ' + response.status)
      const type = response.headers.get('content-type') || ''
      if (!response.body) return response.blob()
      const reader = response.body.getReader()
      const parts: Uint8Array<ArrayBuffer>[] = []
      const next = (): Promise<Blob> =>
        reader.read().then((chunk) => {
          if (chunk.done) return new Blob(parts, { type })
          heard()
          parts.push(chunk.value)
          entry.loaded += chunk.value.length
          return next()
        })
      return next()
    })
    entry.done.then(
      () => {
        clearTimeout(timer)
        entry.loaded = entry.size
      },
      // Not remembered, or a lamp whose map failed once would stay dead.
      () => {
        clearTimeout(timer)
        delete entries[url]
      }
    )
    return entry
  }

  return {
    get(url, size, first) {
      const entry = entries[url] || start(url, size, Boolean(first))
      return entry.done
    },
    drop(url) {
      delete entries[url]
    },
    progress() {
      let loaded = 0
      let size = 0
      for (const url in entries) {
        const entry = entries[url]
        if (!entry.first) continue
        loaded += Math.min(entry.loaded, entry.size)
        size += entry.size
      }
      return size ? loaded / size : 0
    },
  }
}

/** The page's own downloads, or new ones where its script did not run. */
let shared: Downloads | null = null
export function downloads(): Downloads {
  shared ??= window.__early?.downloads ?? createDownloads()
  return shared
}

/** Contents of a file that may or may not still be gzipped. */
export async function unpack(blob: Blob): Promise<ArrayBuffer> {
  const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer())
  if (a !== 0x1f || b !== 0x8b) return blob.arrayBuffer()
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
