/** Where a video or page in a project's write-up comes from, and how to show it. */

const isYouTube = (url: string) => url.includes('youtube.com') || url.includes('youtu.be')
export const isVideoFile = (url: string) => /\.(mp4|webm|m4v|mov)(\?.*)?$/i.test(url)
export const isInstagram = (url: string) => /(^|\.)instagram\.com\//i.test(url.replace(/^https?:\/\//, ''))

export const driveId = (url: string) =>
  url.includes('drive.google.com')
    ? (url.match(/(?:\/file\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/)?.[1] ?? null)
    : null

/** `npm run videos` writes a poster frame for every video it compresses. */
export const posterFor = (url: string) => {
  const match = url.match(/^\/videos\/([^/]+)\.[a-z0-9]+$/i)
  return match ? `/videos/posters/${match[1]}.jpg` : undefined
}

/** '1h2m3s', '90s' or '90' -> seconds. */
function toSeconds(value: string) {
  if (/^\d+$/.test(value)) return Number(value)
  const part = (unit: string) => Number(value.match(new RegExp(`(\\d+)${unit}`))?.[1] ?? 0)
  return part('h') * 3600 + part('m') * 60 + part('s')
}

function youTube(url: string) {
  try {
    const u = new URL(url)
    const id = url.includes('youtu.be') ? u.pathname.split('/').pop() : u.searchParams.get('v')
    const start = toSeconds(u.searchParams.get('t') ?? u.searchParams.get('start') ?? '0')
    return {
      // The cookie-free host, and only once someone presses play.
      embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1${start ? `&start=${start}` : ''}`,
      still: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    }
  } catch {
    return { embed: url, still: undefined }
  }
}

/** The player to load for a video on another site, and a still to show until then. */
export function playerFor(url: string): { src: string; still?: string } {
  if (isYouTube(url)) {
    const { embed, still } = youTube(url)
    return { src: embed, still }
  }
  const id = driveId(url)
  if (!id) return { src: url }
  return {
    src: `https://drive.google.com/file/d/${id}/preview?autoplay=1`,
    still: `https://drive.google.com/thumbnail?id=${id}&sz=w1200`,
  }
}
