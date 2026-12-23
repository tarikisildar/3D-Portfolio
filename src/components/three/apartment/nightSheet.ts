import type { CSSProperties } from 'react'

/**
 * The stage chrome after dark: the site's palette turned negative, so crop
 * marks, title block and sheet stay legible on the night drawing. Set on the
 * stage only; the page below keeps its paper.
 */
export const NIGHT_SHEET = {
  '--ink': '#ede4d6',
  '--ink-soft': '#aeb0ad',
  '--rule': '#5d656c',
  '--rule-soft': '#454d55',
  '--sheet-line': '#7d848a',
  '--plaster': '#262d35',
  '--plaster-lift': '#38424b',
  '--plaster-deep': '#20262d',
  '--veil': 'rgba(38, 45, 53, 0.82)',
  '--veil-strong': 'rgba(33, 40, 47, 0.93)',
  '--live-ink': '#ff8066',
  color: '#ede4d6',
} as CSSProperties
