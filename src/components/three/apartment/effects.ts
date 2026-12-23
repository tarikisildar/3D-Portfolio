import * as THREE from 'three'

/** Short-lived extras for the things in the room: steam, and a warm glow. */

export type Effect = 'steam' | 'glow'

const SECONDS: Record<Effect, number> = { steam: 6, glow: 5 }

export class Effects {
  private readonly running: { mesh: THREE.Object3D; material: THREE.Material; effect: Effect; t: number; key: string }[] = []
  private readonly quad = new THREE.PlaneGeometry(1, 1)

  constructor(private readonly parent: THREE.Object3D) {}

  /** At a room-space point: the spout for steam, the middle for a glow. */
  play(effect: Effect, key: string, at: THREE.Vector3) {
    const already = this.running.find((r) => r.key === key)
    if (already) {
      // Clicked again: carry on for longer rather than start over.
      already.t = Math.min(already.t, 0.25)
      return
    }
    const material = effect === 'steam' ? steam() : glow()
    const mesh = new THREE.Mesh(this.quad, material)
    mesh.scale.set(effect === 'steam' ? 0.16 : 0.75, effect === 'steam' ? 0.34 : 0.75, 1)
    mesh.position.copy(at)
    if (effect === 'steam') mesh.position.y += 0.17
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
      // Face the camera, but stay upright.
      const eye = item.mesh.parent!.worldToLocal(_eye.setFromMatrixPosition(camera.matrixWorld))
      item.mesh.rotation.y = Math.atan2(eye.x - item.mesh.position.x, eye.z - item.mesh.position.z)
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
      gl_FragColor = vec4(vec3(0.62 + 0.36 * uLight), body * rise * ends * 0.5);
    }`,
    THREE.NormalBlending
  )

const glow = () =>
  make(
    /* glsl */ `
    void main() {
      float d = length(vUv - 0.5) * 2.0;
      float level = smoothstep(0.0, 0.2, uT) * (1.0 - smoothstep(0.6, 1.0, uT));
      gl_FragColor = vec4(vec3(1.0, 0.42, 0.1) * level * 0.55 * pow(max(0.0, 1.0 - d), 2.2), 1.0);
    }`,
    THREE.AdditiveBlending
  )
