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

type Props = {
  drawable: boolean
  /** Which room this is. After a failure the next one gets a fresh start. */
  room: string
  onFail: (failed: boolean) => void
  children: ReactNode
}

/**
 * Keeps the page alive when the room cannot be drawn: no WebGL, a graphics
 * driver that gives up, or a mistake of ours. The floor plan under it stays on
 * the stage then, and everything the site says is in the page below.
 */
export class StageFallback extends Component<Props, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onFail(true)
  }

  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.room !== this.props.room) {
      this.setState({ failed: false })
      this.props.onFail(false)
    }
  }

  render() {
    return this.props.drawable && !this.state.failed ? this.props.children : null
  }
}
