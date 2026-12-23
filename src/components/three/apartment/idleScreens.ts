import * as THREE from 'three'

/**
 * A paused player for the monitor that otherwise only shows video: a screen
 * that is off says nothing, one with a play button says what it is for.
 */
export function createIdleScreen(name: string): THREE.CanvasTexture | null {
  if (name !== 'procrastinate') return null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 288
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const wash = ctx.createLinearGradient(0, 0, 512, 288)
  wash.addColorStop(0, '#2c3a44')
  wash.addColorStop(1, '#171b22')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, 512, 288)
  ctx.fillStyle = 'rgba(237,228,214,0.92)'
  ctx.beginPath()
  ctx.moveTo(232, 104)
  ctx.lineTo(292, 139)
  ctx.lineTo(232, 174)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(237,228,214,0.28)'
  ctx.fillRect(36, 246, 440, 4)
  ctx.fillStyle = '#e4462a'
  ctx.fillRect(36, 246, 128, 4)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  // glTF texture coordinates start at the top.
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}
