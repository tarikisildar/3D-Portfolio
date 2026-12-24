/**
 * Whether this browser can read the light maps, asked with a picture of four
 * pixels made the same way (AVIF, 4:4:4). There is no way to ask without one.
 *
 * Copied into the page as text like the rest of early.ts: self-contained.
 */
export function readsAvif(): Promise<boolean> {
  const sample =
    'AAAAHGZ0eXBhdmlmAAAAAG1pZjFhdmlmbWlhZgAAANZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAAA+gABAAAAAAAAAD0AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABhdjAxAAAAAA5waXRtAAAAAAABAAAAVmlwcnAAAAA4aXBjbwAAAAxhdjFDgSACAAAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAABZpcG1hAAAAAAAAAAEAAQOBAgMAAABFbWRhdBIACgc4ADbQENBpMjAXgmMEwAAyuuAAAAD2bpmmUPLfBThtMufSw1UccaxxaSh69Tox+GSmpT7EyjyuSaA='
  try {
    const bytes = Uint8Array.from(atob(sample), (c) => c.charCodeAt(0))
    return createImageBitmap(new Blob([bytes], { type: 'image/avif' })).then(
      () => true,
      () => false
    )
  } catch {
    return Promise.resolve(false)
  }
}
