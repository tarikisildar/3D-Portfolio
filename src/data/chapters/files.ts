/**
 * Addresses of the files under public/models/, with what is known about them.
 * The table is made by scripts/room-files.mjs when the site is built.
 */
export type RoomFile = {
  /** With the version in it, so the browser may keep the file for good. */
  url: string
  /** Bytes to download, or 0 if unknown. */
  size: number
}

type Entry = [version: string, size: number, packed?: string, packedSize?: number]

const files = JSON.parse(process.env.ROOM_FILES ?? '{}') as Record<string, Entry>

/** `path` as it stands in the chapter data, e.g. /models/rooms/apartment.glb. */
export function roomFile(path: string): RoomFile {
  const entry = files[path]
  if (!entry) return { url: path, size: 0 }
  const [version, size] = entry
  return { url: `${path}?v=${version}`, size }
}

/** The gzipped copy, where the build made one; see openPacked in downloads.ts. */
export function packedFile(path: string): RoomFile | null {
  const [, , url, size] = files[path] ?? []
  return url && size ? { url, size } : null
}

/**
 * One light map. Whole and half size come as AVIF; browsers that cannot read it
 * get the half-size WebP for both.
 */
export function lightFile(folder: string, group: string, half: boolean, avif: boolean): RoomFile {
  const name = `${folder}${group}${half ? '-half' : ''}`
  const known = [avif && `${name}.avif`, `${name}.webp`].find((path) => path && path in files)
  return roomFile(known || `${folder}${group}-half.webp`)
}
