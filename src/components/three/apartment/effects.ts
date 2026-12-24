import * as THREE from 'three'

/** Short-lived extras for the things in the room: steam, and a warm glow. */

export type Effect = 'steam' | 'glow'
/** Which part of a thing's front glows, in metres from its sides, the floor and its foremost point. */
export type Pane = { sides: number; bottom: number; top: number; back: number }

const SECONDS: Record<Effect, number> = { steam: 6, glow: 5 }

export class Effects {
  private readonly running: { mesh: THREE.Object3D; material: THREE.Material; effect: Effect; t: number; key: string }[] = []
  private readonly quad = new THREE.PlaneGeometry(1, 1)

  constructor(private readonly parent: THREE.Object3D) {}

  /** On the thing with these room-space bounds: above it for steam, on its front for a glow. */
  play(effect: Effect, key: string, bounds: THREE.Box3, pane?: Pane) {
    const already = this.running.find((r) => r.key === key)
    if (already) {
      // Clicked again: carry on for longer rather than start over.
      already.t = Math.min(already.t, 0.25)
      return
    }
    const material = effect === 'steam' ? steam() : glow()
    const mesh = new THREE.Mesh(this.quad, material)
    bounds.getCenter(mesh.position)
    if (effect === 'steam') {
      mesh.scale.set(0.2, 0.42, 1)
      mesh.position.y = bounds.max.y + 0.19
    } else {
      const { sides, bottom, top, back } = pane ?? { sides: 0, bottom: bounds.min.y, top: bounds.max.y, back: 0 }
      mesh.scale.set(bounds.max.x - bounds.min.x - sides * 2, top - bottom, 1)
      mesh.position.y = (top + bottom) / 2
      mesh.position.z = bounds.max.z - back + 0.002
    }
    mesh.renderOrder = 5
    mesh.raycast = () => {}
    this.parent.add(mesh)
    this.running.push({ mesh, material, effect, t: 0, key })
  }

  /** True while anything is still in the air. */
  step(dt: number, camera: THREE.Camera, light: number) {
    for (let i = this.running.length - 1; i >= 0; i--) {
      const item = this.running[i]
      item.t += dt / SECONDS[item.effect]
      const { uniforms } = item.material as THREE.ShaderMaterial
      uniforms.uT.value = item.t
      uniforms.uLight.value = light
      if (item.effect === 'steam') {
        // Face the camera, but stay upright.
        const eye = item.mesh.parent!.worldToLocal(_eye.setFromMatrixPosition(camera.matrixWorld))
        item.mesh.rotation.y = Math.atan2(eye.x - item.mesh.position.x, eye.z - item.mesh.position.z)
      }
      if (item.t >= 1) {
        this.parent.remove(item.mesh)
        item.material.dispose()
        this.running.splice(i, 1)
      }
    }
    return this.running.length > 0
  }

  dispose() {
    for (const { mesh, material } of this.running) {
      this.parent.remove(mesh)
      material.dispose()
    }
    this.running.length = 0
    this.quad.dispose()
  }
}

const _eye = new THREE.Vector3()

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const make = (fragment: string, blending: THREE.Blending) =>
  new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uLight: { value: 1 } },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uT;
      uniform float uLight;
      ${fragment}
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending,
  })

/** Two thin wisps that wander more the higher they get. */
const steam = () =>
  make(
    /* glsl */ `
    float wisp(float x, float y, float phase) {
      float bend = sin(y * 7.0 - uT * 26.0 + phase) * 0.16 * y + sin(y * 13.0 - uT * 34.0 + phase * 2.0) * 0.06 * y;
      float width = 0.035 + 0.13 * y;
      float d = (x - bend) / width;
      return exp(-d * d) * (0.55 + 0.45 * sin(y * 9.0 - uT * 30.0 + phase * 3.0));
    }
    void main() {
      float x = vUv.x - 0.5;
      float y = vUv.y;
      float body = wisp(x + 0.03, y, 0.0) + 0.7 * wisp(x - 0.05, y, 2.4);
      float rise = smoothstep(0.0, 0.12, uT) * (1.0 - smoothstep(0.65, 1.0, uT));
      float ends = smoothstep(0.0, 0.08, y) * pow(1.0 - y, 1.3) * (1.0 - smoothstep(uT * 9.0 - 0.3, uT * 9.0, y));
      // White on dark, and on a pale wall the shade of it: thin parts are drawn
      // darker than the wall, thick ones lighter.
      float thick = clamp(body * rise * ends, 0.0, 1.0);
      vec3 shade = mix(vec3(0.42, 0.46, 0.5), vec3(1.0), smoothstep(0.12, 0.75, thick));
      vec3 color = shade * mix(vec3(0.94, 0.88, 0.8), vec3(1.0), uLight);
      gl_FragColor = vec4(color, thick * 0.95);
    }`,
    THREE.NormalBlending
  )

const glow = () =>
  make(
    /* glsl */ `
    void main() {
      vec2 in01 = smoothstep(-0.12, 0.3, vUv) * smoothstep(-0.12, 0.3, 1.0 - vUv);
      float level = smoothstep(0.0, 0.2, uT) * (1.0 - smoothstep(0.6, 1.0, uT));
      // The element is at the bottom, and flickers a little.
      float heat = (0.55 + 0.45 * (1.0 - vUv.y)) * (0.94 + 0.06 * sin(uT * 90.0));
      gl_FragColor = vec4(vec3(1.0, 0.4, 0.09) * level * 0.6 * heat * in01.x * in01.y, 1.0);
    }`,
    THREE.AdditiveBlending
  )
