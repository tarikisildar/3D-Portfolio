'use client'

import { Component, type ReactNode } from 'react'

/** Whether this browser can draw the room at all. */
export function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    // Browsers allow only a few contexts, so hand this one straight back.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return Boolean(gl)
  } catch {
    return false
  }
}

type Props = { drawable: boolean; onFail: () => void; children: ReactNode }

/**
 * Keeps the page alive when the room cannot be drawn: no WebGL, or a graphics
 * driver that gives up. Everything the site says is in the page below.
 */
export class StageFallback extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onFail()
  }

  render() {
    if (this.props.drawable && !this.state.failed) return this.props.children
    return (
      <p className="absolute inset-0 flex items-center justify-center px-8 text-center text-[0.9375rem] text-[var(--ink-soft)]">
        The room needs WebGL, which this browser has switched off. Everything else is below.
      </p>
    )
  }
}
