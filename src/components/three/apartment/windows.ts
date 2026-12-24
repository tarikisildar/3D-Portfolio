import * as THREE from 'three'
import type { RoomUniforms } from './materials'
import { REFLECTION, ROOM_VERTEX_PARS, TONE, WASH } from './shaders'

/**
 * What is outside the windows: an invented old town under a sky that follows
 * the clock. None of it is the view from the real flat.
 *
 * It is painted straight onto the panes. Each pixel of glass works out which
 * way it is being looked through and reads a drawing wrapped around the flat
 * at a distance, so there is no scenery to load, nothing shows outside the
 * walls in the overview, and it still slides past the frames as you move.
 */

/** Painted range of the panorama: half a turn, and this band of elevation. */
const LOW = -38
const HIGH = 14

export type WindowUniforms = {
  uSkyline: { value: THREE.Texture | null }
  uSkylineLights: { value: THREE.Texture | null }
  /** Shares of day, dusk and night in the sky. */
  uSkyMix: { value: THREE.Vector3 }
  /** Cloud, rain, snow and fog, 0..1 each; see AIR in weather.ts. */
  uAir: { value: THREE.Vector4 }
  /** How much of what falls is to be seen falling just now. */
  uFall: { value: number }
  /** 0 in the overview, where the panes are cut open and show nothing. */
  uView: { value: number }
}

export function createWindowUniforms(): WindowUniforms {
  return {
    uSkyline: { value: null },
    uSkylineLights: { value: null },
    uSkyMix: { value: new THREE.Vector3(1, 0, 0) },
    uAir: { value: new THREE.Vector4() },
    uFall: { value: 0 },
    uView: { value: 0 },
  }
}

const vertexShader = /* glsl */ `
  ${ROOM_VERTEX_PARS}
  varying vec3 vEye;
  varying vec3 vNormalRoom;
  uniform mat3 uToRoom;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vRoom = (uRoomInverse * world).xyz;
    vEye = (uRoomInverse * vec4(cameraPosition, 1.0)).xyz;
    vNormalRoom = normalize(uToRoom * mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

export function createOutlook(shared: RoomUniforms, windows: WindowUniforms) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, ...windows },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vRoom;
      varying vec3 vEye;
      varying vec3 vNormalRoom;
      uniform float uCut;
      uniform sampler2D uSkyline;
      uniform sampler2D uSkylineLights;
      uniform vec3 uSkyMix;
      // Out of focus, so the eye stays in the room.
      const float BLUR = 4.3;
      const float HEIGHT = ${(HIGH - LOW).toFixed(1)};
      uniform vec4 uAir;
      uniform float uFall;
      uniform vec4 uOuter;
      uniform float uView;
      uniform float uTime;
      ${TONE}

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }

      /** One sheet of flakes; smaller cells are farther away. */
      float flakes(vec2 at, float cells, float speed) {
        vec2 p = at * cells;
        p.y += uTime * speed * cells * 0.02;
        p.x += sin(p.y * 0.35 + cells) * 0.45;
        vec2 cell = floor(p);
        float seed = hash(cell);
        vec2 centre = vec2(0.25 + 0.5 * hash(cell + 7.1), 0.25 + 0.5 * hash(cell + 3.7));
        float d = length(fract(p) - centre);
        return step(0.62, seed) * (1.0 - smoothstep(0.03, 0.11 + 0.05 * seed, d));
      }

      /** Streaks of rain, blurred by their own speed. */
      float streaks(vec2 at, float cells, float speed) {
        vec2 p = vec2(at.x * cells + at.y * cells * 0.06, at.y * cells * 0.11);
        float column = floor(p.x);
        p.y += uTime * speed + hash(vec2(column, cells)) * 17.0;
        vec2 f = fract(p);
        float drop = step(0.62, hash(vec2(column, floor(p.y))));
        return drop * (1.0 - smoothstep(0.0, 0.09, abs(f.x - 0.5))) * smoothstep(0.0, 0.5, f.y) * (1.0 - smoothstep(0.6, 1.0, f.y));
      }

      /**
       * Water on the pane, p in metres: which way it bends the view (xy), and
       * how much of a drop is here (z). Small beads that stay, and larger ones
       * that let go and run. When the clock stops they are simply drops.
       */
      vec3 beads(vec2 p, float size, float chance) {
        vec2 q = p / size;
        vec2 cell = floor(q);
        float seed = hash(cell + size * 1000.0);
        vec2 centre = 0.3 + 0.4 * vec2(hash(cell + 1.7), hash(cell + 9.2));
        float radius = 0.12 + 0.2 * seed / chance;
        vec2 from = (fract(q) - centre) / radius;
        return seed < chance ? vec3(from, 1.0 - smoothstep(0.75, 1.0, length(from))) : vec3(0.0);
      }
      vec3 runner(vec2 p) {
        float column = floor(p.x / 0.09);
        float seed = hash(vec2(column, 5.0));
        // Sticks, slides, sticks.
        float clock = uTime * (0.05 + 0.05 * seed) + seed * 9.0;
        float head = 2.6 * (1.0 - fract(clock + 0.05 * sin(clock * 40.0)));
        float x = (fract(p.x / 0.09) - 0.5) * 0.09 - 0.02 * sin(p.y * 9.0 + seed * 20.0) * seed;
        vec2 from = vec2(x, p.y - head) / vec2(0.009, p.y > head ? 0.022 : 0.0105);
        return seed > 0.45 ? vec3(from, 1.0 - smoothstep(0.75, 1.0, length(from))) : vec3(0.0);
      }

      void main() {
        if (vRoom.y > uCut || uView <= 0.0) discard;
        vec3 dir = normalize(vRoom - vEye);
        // From outside you look in, not out. Which side is out follows from
        // where the pane is in the flat.
        vec2 middle = (uOuter.xy + uOuter.zw) * 0.5;
        vec2 across = normalize(vNormalRoom.xz + 1e-5);
        if (dot(dir.xz, across) * dot(vRoom.xz - middle, across) < 0.0) discard;

        // Where the ray leaves a drum 45 m across around the flat.
        float r = 45.0;
        vec2 o = vEye.xz, d = dir.xz;
        float dd = max(dot(d, d), 1e-5);
        float b = dot(o, d);
        float t = (-b + sqrt(max(b * b - dd * (dot(o, o) - r * r), 0.0))) / dd;
        vec3 hit = vEye + dir * t;
        float azimuth = degrees(atan(hit.z, abs(hit.x)));
        float elevation = degrees(atan((hit.y - 1.5) / r));

        // Measured before drops bend the view: next to one, the change from
        // pixel to pixel says nothing about how fine the picture should be.
        vec2 straight = vec2(azimuth / 180.0, elevation / HEIGHT);
        float soft = BLUR * (1.0 + 0.5 * uAir.y);
        vec2 dx = dFdx(straight) * soft;
        vec2 dy = dFdy(straight) * soft;

        vec3 water = vec3(0.0);
        if (uAir.y > 0.0) {
          vec2 pane = vec2(dot(vRoom.xz, vec2(-across.y, across.x)), vRoom.y);
          water = beads(pane, 0.042, 0.36);
          vec3 fine = beads(pane + 3.1, 0.021, 0.42);
          if (fine.z > water.z) water = fine;
          vec3 run = runner(pane);
          if (run.z > water.z) water = run;
          // Too small to make out from across the room.
          water.z *= uAir.y * (1.0 - smoothstep(0.003, 0.008, max(fwidth(pane.x), fwidth(pane.y))));
          // A drop is a lens: it shows the view upside down.
          azimuth -= water.x * water.z * 7.0;
          elevation -= water.y * water.z * 9.0;
        }

        // Colours are chosen as they should look, before tone mapping.
        float up = clamp(elevation / 34.0, 0.0, 1.0);
        float climb = pow(up, 0.6);
        vec3 day = mix(vec3(1.35, 1.42, 1.5), vec3(0.42, 0.72, 1.25), climb);
        vec3 dusk = mix(vec3(1.5, 0.62, 0.28), vec3(0.34, 0.3, 0.52), smoothstep(0.0, 0.75, climb));
        dusk = mix(dusk, vec3(0.85, 0.42, 0.42), 0.35 * exp(-pow((climb - 0.42) * 4.0, 2.0)));
        vec3 night = mix(vec3(0.075, 0.1, 0.17), vec3(0.014, 0.022, 0.055), climb);

        vec2 drift = vec2(azimuth * 0.045, elevation * 0.13);
        float cloud = noise(drift) * 0.55 + noise(drift * 2.3 + 4.0) * 0.3 + noise(drift * 5.1) * 0.15;
        // Fair weather has clouds as well; overcast, they close up.
        float cover = uAir.x;
        cloud = mix(smoothstep(0.42, 0.85, cloud) * smoothstep(0.0, 6.0, elevation), 0.82 + 0.18 * cloud, cover);
        float folds = 0.86 + 0.28 * noise(drift * vec2(1.4, 3.0) + 9.0);
        day = mix(day, mix(vec3(1.5), vec3(0.78, 0.84, 0.92) * folds, cover), cloud * mix(0.6, 1.0, cover));
        dusk = mix(dusk, mix(vec3(1.25, 0.5, 0.36), vec3(0.44, 0.34, 0.38) * folds, cover), cloud * mix(0.5, 0.88, cover));
        // Over a town, low cloud gives its lights back.
        night = mix(night, mix(vec3(0.05, 0.06, 0.1), vec3(0.075, 0.07, 0.085) * folds, cover), cloud * mix(0.7, 1.0, cover));

        float stars = step(0.985, hash(floor(vec2(azimuth, elevation) * 3.0)));
        vec2 star = fract(vec2(azimuth, elevation) * 3.0) - 0.5;
        night += stars * (1.0 - cloud) * (1.0 - smoothstep(0.05, 0.2, length(star))) * 0.35
          * smoothstep(5.0, 18.0, elevation) * (1.0 - cover);

        vec3 sky = day * uSkyMix.x + dusk * uSkyMix.y + night * uSkyMix.z;

        vec2 at = vec2(azimuth / 180.0 + 0.5, (elevation - ${LOW.toFixed(1)}) / HEIGHT);
        vec4 town = textureGrad(uSkyline, clamp(at, 0.002, 0.998), dx, dy);
        vec4 lights = textureGrad(uSkylineLights, clamp(at, 0.002, 0.998), dx, dy);
        vec3 lightOnTown = vec3(1.05, 1.0, 0.92) * uSkyMix.x + vec3(0.42, 0.27, 0.26) * uSkyMix.y
          + vec3(0.035, 0.048, 0.085) * uSkyMix.z;
        lightOnTown *= mix(vec3(1.0), vec3(0.66, 0.7, 0.76), cover * (1.0 - uSkyMix.z));
        // Distance: the far roofs take on the colour of the sky behind them.
        vec3 horizon = vec3(1.2, 1.28, 1.38) * uSkyMix.x + vec3(0.95, 0.45, 0.3) * uSkyMix.y
          + vec3(0.06, 0.08, 0.14) * uSkyMix.z;
        horizon = mix(horizon, sky, cover);
        // Where snow lies was painted along with the roofs.
        vec3 tiles = mix(town.rgb, vec3(0.88, 0.91, 0.96), lights.b * uAir.z);
        float haze = mix(lights.g * 0.75, 0.55 + 0.45 * smoothstep(0.1, 0.6, lights.g), uAir.w * 0.92);
        vec3 roofs = mix(tiles * lightOnTown, horizon, haze);
        // Windows light up one by one: each pane was painted with its own hour.
        float dark = uSkyMix.z + uSkyMix.y * 0.45;
        roofs += vec3(0.95, 0.43, 0.13) * smoothstep(0.0, 0.12, lights.r - (1.0 - dark * 0.92)) * (1.0 - lights.g * 0.6)
          * (1.0 - uAir.w * 0.75 * smoothstep(0.1, 0.5, lights.g));
        vec3 color = mix(sky, roofs, town.a);

        vec2 air = vec2(azimuth, elevation) / 10.0;
        if (uAir.z * uFall > 0.0) {
          float snow = flakes(air, 3.0, 9.0) * 0.8 + flakes(air + 3.3, 6.0, 5.5) * 0.55
            + flakes(air + 8.1, 11.0, 3.6) * 0.35;
          color = mix(color, color * 0.6 + vec3(1.0, 1.0, 1.05) * dot(lightOnTown, vec3(0.45)) + 0.02,
            clamp(snow * uAir.z * uFall, 0.0, 0.9));
        }
        if (uAir.y > 0.0) {
          if (uFall > 0.0) {
            float rain = streaks(air, 26.0, 7.0) * 0.5 + streaks(air + 5.1, 48.0, 5.0) * 0.35;
            color += (dot(sky, vec3(0.33)) * 0.45 + 0.012) * rain * uFall * uAir.y;
          }
          // Dark at the rim, with a spark of the room or the sky on it.
          float rim = smoothstep(0.35, 1.0, length(water.xy));
          float spark = 1.0 - smoothstep(0.08, 0.3, length(water.xy - vec2(-0.32, 0.42)));
          color *= 1.0 - 0.45 * rim * water.z;
          color += (vec3(0.55, 0.36, 0.18) * uSkyMix.z * 0.5 + sky * 0.7) * spark * water.z;
        }

        gl_FragColor = vec4(look(color), 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
    // Drawn first and without depth, so whatever stands outside the glass (the
    // balcony railing) is painted over it like everything in front.
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
  })
  return material
}

/** The room mirrored in its own windows: faint by day, clear at night. */
export function createPane(shared: RoomUniforms, windows: WindowUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...windows },
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vRoom;
      varying vec3 vEye;
      varying vec3 vNormalRoom;
      uniform float uCut;
      ${TONE}
      ${REFLECTION}
      void main() {
        if (vRoom.y > uCut) discard;
        vec3 dir = normalize(vRoom - vEye);
        vec3 n = vNormalRoom * -sign(dot(dir, vNormalRoom));
        float facing = clamp(-dot(dir, n), 0.0, 1.0);
        // Two panes, four surfaces.
        float fresnel = 0.045 + 0.955 * pow(1.0 - facing, 5.0);
        vec3 color = roomReflection(vRoom + n * 0.01, reflect(dir, n), 0.05) * fresnel;
        gl_FragColor = vec4(roomTone(color), 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    // Screen: adds light without burning out the sky behind.
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcColorFactor,
    side: THREE.DoubleSide,
  })
}

/** The round mirror: the same reflection, nearly all of it. */
export function createMirror(shared: RoomUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vRoom;
      varying vec3 vEye;
      varying vec3 vNormalRoom;
      ${TONE}
      ${REFLECTION}
      uniform vec4 uOuter;
      ${WASH}
      void main() {
        vec3 dir = normalize(vRoom - vEye);
        vec3 n = normalize(vNormalRoom);
        n *= -sign(dot(dir, n));
        gl_FragColor = vec4(roomTone(roomReflection(vRoom, reflect(dir, n), 0.06) * vec3(0.9, 0.93, 0.92)), 1.0);
        gl_FragColor.rgb = mix(uPaper, gl_FragColor.rgb, washed(vRoom));
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
    side: THREE.DoubleSide,
  })
}

// ------------------------------------------------------------- the drawing

function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/**
 * Paint the town: a far ridge with a keep and two spires, a middle distance of
 * gables, and a few big roofs close by. The second image carries, per pixel,
 * the hour a window lights up (red), how far away it is (green), and where snow
 * would lie (blue). A plain town has neither keep nor spires.
 */
export function paintSkyline(small: boolean, plain = false) {
  const W = small ? 1024 : 2048
  const H = small ? 256 : 512
  const make = () => {
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    return canvas
  }
  const colour = make()
  const light = make()
  const c = colour.getContext('2d')
  const l = light.getContext('2d')
  if (!c || !l) return null

  const rand = random(plain ? 90210 : 4711)
  const px = W / 180
  const py = H / (HIGH - LOW)
  const X = (azimuth: number) => (azimuth + 90) * px
  const Y = (elevation: number) => H - (elevation - LOW) * py

  l.fillStyle = 'rgb(0,0,0)'
  l.fillRect(0, 0, W, H)

  const shape = (points: [number, number][], fill: string, haze: number) => {
    for (const [ctx, style] of [
      [c, fill],
      [l, `rgb(0,${Math.round(haze * 255)},0)`],
    ] as const) {
      ctx.fillStyle = style
      ctx.beginPath()
      points.forEach(([a, e], i) => (i ? ctx.lineTo(X(a), Y(e)) : ctx.moveTo(X(a), Y(e))))
      ctx.closePath()
      ctx.fill()
    }
  }
  const pane = (a: number, e: number, w: number, h: number, haze: number, chance: number) => {
    c.fillStyle = 'rgba(46,46,52,0.85)'
    c.fillRect(X(a), Y(e + h), w * px, h * py)
    if (rand() < chance) {
      // Brighter red comes on earlier.
      l.fillStyle = `rgb(${Math.round(70 + rand() * 185)},${Math.round(haze * 255)},0)`
      l.fillRect(X(a), Y(e + h), w * px, h * py)
    }
  }
  const tint = (hue: number, sat: number, lum: number) => `hsl(${hue} ${sat}% ${lum}%)`

  // Ridge
  const ridge: [number, number][] = [[-90, LOW]]
  for (let a = -90; a <= 90; a += 3) {
    ridge.push([a, 1.4 + 1.6 * Math.exp(-(((a + 28) / 22) ** 2)) + 0.35 * Math.sin(a * 0.21) + rand() * 0.25])
  }
  ridge.push([90, LOW])
  shape(ridge, '#7d8a74', 0.92)
  const roofOf = (a: number, e: number, w: number, wall: number, roof: number, fill: string, haze: number) => {
    shape([[a, e - 6], [a, e + wall], [a + w, e + wall], [a + w, e - 6]], fill, haze)
    shape([[a - 0.1, e + wall], [a + w * 0.5, e + wall + roof], [a + w + 0.1, e + wall]], '#8a5444', haze)
  }
  if (!plain) {
    // Keep with a cap, and its hall
    shape([[-31, 2], [-31, 5.6], [-29.4, 5.6], [-29.4, 2]], '#a08a76', 0.8)
    shape([[-31.2, 5.6], [-30.2, 7.2], [-29.2, 5.6]], '#7b4d40', 0.8)
    roofOf(-28.8, 2.6, 5.2, 1.2, 1.3, '#a08a76', 0.8)
    // Two spires
    for (const a of [16, 18.3]) {
      shape([[a, 0], [a, 4.8], [a + 1.1, 4.8], [a + 1.1, 0]], '#94826f', 0.74)
      shape([[a - 0.05, 4.8], [a + 0.55, 8.9], [a + 1.15, 4.8]], '#5f7a70', 0.74)
    }
    roofOf(12.4, 0.6, 9.5, 1.1, 2.1, '#94826f', 0.76)
  }

  // Rows of gables, nearer and larger each time
  const rows = [
    { e: -1.2, w: 3.4, wall: 1.2, roof: 2.1, haze: 0.62, windows: 0.1 },
    { e: -5, w: 6, wall: 2.6, roof: 3.6, haze: 0.4, windows: 0.2 },
    { e: -12.5, w: 11, wall: 5.2, roof: 6, haze: 0.18, windows: 0.2 },
  ]
  for (const row of rows) {
    let a = -92 - rand() * row.w
    while (a < 92) {
      const w = row.w * (0.7 + rand() * 0.7)
      const e = row.e + (rand() - 0.5) * row.wall * 0.7
      const wall = row.wall * (0.8 + rand() * 0.5)
      const roof = row.roof * (0.75 + rand() * 0.5)
      const plaster = tint([36, 28, 42, 18, 50][Math.floor(rand() * 5)], 24 + rand() * 20, 62 + rand() * 16)
      const tiles = tint(10 + rand() * 9, 34 + rand() * 14, 33 + rand() * 10)
      const gableFront = rand() < 0.42
      shape([[a, LOW], [a, e + wall], [a + w, e + wall], [a + w, LOW]], plaster, row.haze)
      if (gableFront) {
        shape([[a, e + wall - 0.02], [a + w / 2, e + wall + roof], [a + w, e + wall - 0.02]], plaster, row.haze)
        // The roof shows as its two edges.
        const t = 0.12 * row.w ** 0.5
        shape([[a - t, e + wall - t], [a + w / 2, e + wall + roof + t], [a + w / 2, e + wall + roof - t], [a + t, e + wall - t]], tiles, row.haze)
        shape([[a + w + t, e + wall - t], [a + w / 2, e + wall + roof + t], [a + w / 2, e + wall + roof - t], [a + w - t, e + wall - t]], tiles, row.haze)
      } else {
        const lean = w * 0.09
        shape([[a - 0.15, e + wall], [a + lean, e + wall + roof], [a + w - lean, e + wall + roof], [a + w + 0.15, e + wall]], tiles, row.haze)
        // Tile courses
        c.strokeStyle = 'rgba(30,14,10,0.16)'
        c.lineWidth = Math.max(0.6, W / 2400)
        for (let k = 1; k < 9; k++) {
          const y = Y(e + wall + (roof * k) / 9)
          c.beginPath()
          c.moveTo(X(a + (lean * k) / 9), y)
          c.lineTo(X(a + w - (lean * k) / 9), y)
          c.stroke()
        }
        const haze = Math.round(row.haze * 255)
        const snow = l.createLinearGradient(0, Y(e + wall + roof), 0, Y(e + wall))
        snow.addColorStop(0, `rgb(0,${haze},235)`)
        snow.addColorStop(0.7, `rgb(0,${haze},190)`)
        snow.addColorStop(1, `rgb(0,${haze},90)`)
        l.fillStyle = snow
        l.beginPath()
        l.moveTo(X(a - 0.15), Y(e + wall))
        l.lineTo(X(a + lean), Y(e + wall + roof))
        l.lineTo(X(a + w - lean), Y(e + wall + roof))
        l.lineTo(X(a + w + 0.15), Y(e + wall))
        l.fill()
        // Dormers
        const count = Math.floor(rand() * 3) + (row.w > 5 ? 1 : 0)
        for (let k = 0; k < count; k++) {
          const s = row.w * 0.075
          const at = a + (w * (k + 1)) / (count + 1) - s
          const y = e + wall + roof * 0.3
          shape([[at, y], [at, y + s * 1.7], [at + s, y + s * 2.9], [at + s * 2, y + s * 1.7], [at + s * 2, y]], plaster, row.haze)
          pane(at + s * 0.45, y + s * 0.35, s * 1.1, s * 1.15, row.haze, row.windows * 1.4)
        }
      }
      // Chimney
      if (rand() < 0.6) {
        const at = a + w * (0.2 + rand() * 0.55)
        const s = row.w * 0.045
        shape([[at, e + wall + roof * 0.55], [at, e + wall + roof * 1.16], [at + s, e + wall + roof * 1.16], [at + s, e + wall + roof * 0.55]], '#7a5a4c', row.haze)
      }
      // Windows in even storeys
      const s = row.w * 0.085
      for (let y = e + wall - s * 2.6; y > Math.max(LOW, e - row.wall * 2.2); y -= s * 3.4) {
        for (let x = a + s * 1.1; x < a + w - s * 1.6; x += s * 2.3) {
          pane(x, y, s, s * 1.6, row.haze, row.windows)
        }
      }
      a += w + (rand() < 0.15 ? row.w * 0.3 : 0.05)
    }
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    texture.anisotropy = 2
    return texture
  }
  return { colour: wrap(colour, true), lights: wrap(light, false) }
}
