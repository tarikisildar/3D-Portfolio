let query: MediaQueryList | null = null

/** Whether the visitor asked for less movement. Cheap enough for every frame. */
export function reducedMotion() {
  if (typeof window === 'undefined') return false
  query ??= window.matchMedia('(prefers-reduced-motion: reduce)')
  return query.matches
}
