/**
 * Versions and sizes of the files under public/models/, for next.config.mjs.
 *
 * The version is a hash of the content and goes into the URL (?v=…), so
 * browsers may keep a room for a year and still fetch a new one the moment it
 * is replaced. The sizes let the page say how far a download really is.
 *
 * Production builds also get a gzipped copy of each room under
 * public/models/packed/ (not in git): hosts do not compress .glb on their own,
 * and it takes the flat from 3.3 MB to 1.9. The browser unpacks it itself, so
 * nothing depends on how the host labels the file.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const PACKED = '/models/packed/'

export function roomFiles(publicDir, { pack = false } = {}) {
  const packedDir = path.join(publicDir, PACKED)
  const files = {}
  const current = new Set()

  for (const name of readdirSync(path.join(publicDir, 'models/rooms'), { recursive: true })) {
    const file = path.join(publicDir, 'models/rooms', name)
    if (!statSync(file).isFile() || path.basename(name).startsWith('.')) continue
    const content = readFileSync(file)
    const version = createHash('sha256').update(content).digest('hex').slice(0, 8)
    const entry = [version, content.length]

    if (name.endsWith('.glb')) {
      const copy = `${path.basename(name, '.glb')}-${version}.gz`
      const target = path.join(packedDir, copy)
      current.add(copy)
      if (pack && !existsSync(target)) {
        mkdirSync(packedDir, { recursive: true })
        // Several build workers may get here at once; a rename is all or nothing.
        const draft = `${target}.${process.pid}`
        writeFileSync(draft, gzipSync(content, { level: 9 }))
        renameSync(draft, target)
      }
      if (pack) entry.push(PACKED + copy, statSync(target).size)
    }
    files[`/models/rooms/${name.split(path.sep).join('/')}`] = entry
  }

  if (pack && existsSync(packedDir)) {
    for (const name of readdirSync(packedDir)) {
      if (name.endsWith('.gz') && !current.has(name)) rmSync(path.join(packedDir, name))
    }
  }
  return files
}
