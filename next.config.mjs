import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from 'next/constants.js'
import { roomFiles } from './scripts/room-files.mjs'

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public')
const FOREVER = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]

/** @type {(phase: string) => import('next').NextConfig} */
const nextConfig = (phase) => ({
  reactStrictMode: true,
  // Read by src/data/chapters/files.ts.
  env: { ROOM_FILES: JSON.stringify(roomFiles(publicDir, { pack: phase === PHASE_PRODUCTION_BUILD })) },
  async headers() {
    // While developing, rooms are replaced without their address changing.
    if (phase === PHASE_DEVELOPMENT_SERVER) return []
    return [
      { source: '/models/rooms/:path*', has: [{ type: 'query', key: 'v' }], headers: FOREVER },
      { source: '/models/packed/:path*', headers: FOREVER },
    ]
  },
  images: {
    // AVIF first: the photo pages are the heaviest part of the site after the room.
    formats: ['image/avif', 'image/webp'],
  },
  // Disable error overlay in production
  onDemandEntries: {
    // Keep pages in memory for longer
    maxInactiveAge: 25 * 1000,
    // Don't show error overlay in production
    pagesBufferLength: 2,
  },
  // Add this to disable the error overlay
  devIndicators: {
    position: 'bottom-right',
  },
});

export default nextConfig;