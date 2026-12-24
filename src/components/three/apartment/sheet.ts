import * as THREE from 'three'
import type { RoomUniforms } from './materials'
import { ROOM_VERTEX_PARS } from './shaders'

/**
 * The drawing sheet under the flat in the overview: a faint metre grid that
 * fades out before it meets the edge of the stage, and a soft shadow that sets
 * the model down on the paper.
 */
export function createSheet(shared: RoomUniforms, footprint: THREE.Vector4) {
  const geometry = new THREE.PlaneGeometry(44, 44).rotateX(-Math.PI / 2)
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, uFootprint: { value: footprint } },
    vertexShader: /* glsl */ `
      ${ROOM_VERTEX_PARS}
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vRoom = (uRoomInverse * world).xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vRoom;
      uniform vec3 uPaper;
      uniform vec3 uLine;
      uniform vec3 uInk;
      uniform vec4 uFootprint;
      uniform float uOpen;
      uniform float uWash;

      float grid(vec2 p) {
        vec2 width = fwidth(p);
        vec2 off = abs(fract(p - 0.5) - 0.5);
        // One pixel wide at any distance, and fainter instead of thinner.
        vec2 line = (1.0 - smoothstep(width * 0.5, width * 1.5, off)) * (1.0 - smoothstep(0.08, 0.35, width));
        return max(line.x, line.y);
      }

      void main() {
        vec2 p = vRoom.xz;
        vec2 centre = (uFootprint.xy + uFootprint.zw) * 0.5;
        vec2 beyond = max(uFootprint.xy - p, p - uFootprint.zw);
        float away = length(max(beyond, 0.0));
        float fade = 1.0 - smoothstep(5.0, 14.0, length((p - centre) * vec2(0.8, 1.0)));
        float lines = grid(p) * 0.09 + grid(p / 5.0) * 0.09;
        // Light on dark carries further than dark on light.
        float quiet = mix(0.5, 1.0, smoothstep(0.1, 0.5, uPaper.r));
        vec3 color = mix(uPaper, uLine, lines * fade * uOpen * quiet * uWash);
        color = mix(color, uInk, 0.3 * exp(-away * 2.6) * uOpen * uWash);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
    // Drawn first and without depth: nothing may be hidden by it, not even a
    // floor a hair below.
    depthWrite: false,
  })
  const sheet = new THREE.Mesh(geometry, material)
  sheet.position.y = -0.03
  sheet.renderOrder = -20
  sheet.raycast = () => {}
  return sheet
}

export const LABEL_OPACITY = 0.5

/** A word lettered on the floor plan, in the sheet's own style. */
export function paintLabel(text: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 96
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.font = `600 54px ${getComputedStyle(document.body).fontFamily || 'sans-serif'}`
  if ('letterSpacing' in ctx) ctx.letterSpacing = '10px'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text.toUpperCase(), 256, 50)
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: LABEL_OPACITY,
    depthWrite: false,
    toneMapped: false,
  })
  return { geometry: new THREE.PlaneGeometry(1.9, 0.356), material, texture }
}
