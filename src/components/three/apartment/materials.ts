import * as THREE from 'three'
import type { Rect } from '@/data/chapters'
import { REFLECTION, ROOM_VERTEX_PARS, TONE, WASH } from './shaders'
import { PACKED_RANGE } from './lightmaps'

/**
 * The flat's materials.
 *
 * They start from the glTF ones and stay MeshStandardMaterial, so textures,
 * vertex colours and the energy bookkeeping are three's. What changes is where
 * light comes from: there are no lights in the scene. Diffuse light is the
 * baked lightmap and nothing else, reflections are the room's own cube map,
 * and tone mapping happens at the end of the shader (see shaders.ts).
 */

/** Uniform objects shared by every material: set once, seen everywhere. */
export function createRoomUniforms(rooms: Rect[], extent: Rect) {
  return {
    uRoomInverse: { value: new THREE.Matrix4() },
    uToRoom: { value: new THREE.Matrix3() },
    uExposure: { value: 1 },
    /** Height of the section plane in the room, in metres. */
    uCut: { value: 10 },
    uInk: { value: new THREE.Color('#2e3338') },
    uHatch: { value: new THREE.Color('#5a6067') },
    /** The sheet: its paper, and the lines drawn on it. */
    uPaper: { value: new THREE.Color('#ede4d6') },
    uLine: { value: new THREE.Color('#2e3338') },
    /** Outside faces of the walls, when seen as a model from above. */
    uExterior: { value: new THREE.Color('#d9ccb9') },
    uBalance: { value: new THREE.Color(1, 1, 1) },
    uContrast: { value: 1.2 },
    uSqueeze: { value: 0.5 },
    uSheen: { value: 1 },
    /** Outer walls: x and z of two corners. */
    uOuter: { value: new THREE.Vector4(...extent) },
    /** Rooms of the plan, x and z of two corners, and how far each is lifted. */
    uRooms: { value: rooms.map((r) => new THREE.Vector4(...r)) },
    uGain: { value: rooms.map(() => 1) },
    /** Light that is everywhere; see lights_fragment_maps. */
    uFloor: { value: new THREE.Color(0, 0, 0) },
    /** How far light has spread over the bare model on arrival; 1 is all of it. */
    uWash: { value: 1 },
    /** By day it comes in at the windows; at night the room just emerges. */
    uWashSpread: { value: 0 },
    /** 1 in the overview, 0 at eye level. */
    uOpen: { value: 1 },
    /** Areas that are not shown: x and z of two corners each. */
    uPrivate: { value: [new THREE.Vector4(9, 9, 9, 9), new THREE.Vector4(9, 9, 9, 9)] },
    /** Light for surfaces with nothing baked, as if they were lightmapped. */
    uFlat: { value: new THREE.Color(0, 0, 0) },
    uSky: { value: new THREE.Color(0, 0, 0) },
    uRoomCube: { value: null as THREE.CubeTexture | null },
    uCubeSize: { value: 128 },
    uCubeAt: { value: new THREE.Vector3() },
    uBoxMin: { value: new THREE.Vector3() },
    uBoxMax: { value: new THREE.Vector3() },
    uReflect: { value: 0 },
    /** Light level at which a surface reflects the room in full. */
    uLit: { value: 0.05 },
    uTime: { value: 0 },
    /** Turns a width in drawn pixels into one that is the same at 1.5 and 2 to a point. */
    uGrain: { value: 1 },
  }
}
export type RoomUniforms = ReturnType<typeof createRoomUniforms>

type Emission = {
  uGlow: { value: THREE.Color }
}
export type ShadeUniforms = Emission & {
  uShadeMin: { value: THREE.Vector3 }
  uShadeMax: { value: THREE.Vector3 }
  uBulb: { value: THREE.Vector3 }
}

type Options = {
  lightMap?: THREE.Texture
  packed?: boolean
  /** Clip at the section plane, and draw what the cut exposes in ink. */
  cut?: 'clip' | 'fade'
  /** Light for unbaked surfaces: the room's average, or the sky. */
  flat?: 'uFlat' | 'uSky'
  /** Even glow over the whole surface. */
  glow?: Emission
  /** A shade lit from inside. */
  shade?: ShadeUniforms
  /** Loudspeakers drawn on this surface: they move with uPulse. */
  cones?: ConeUniforms
}

/**
 * The section plane. Left to the fragment shader the cut is decided once per
 * pixel, which no amount of multisampling can smooth, and it is the first edge
 * anybody sees. So the triangles themselves are cut where the graphics card
 * can do that, a hair above the cap so that no gap shows between the two.
 * Elsewhere the last pixel fades out over the samples it has.
 */
const CLIP = 'gl_ClipDistance[0] = uCut + 0.0006 - vRoom.y;'
const CUT_FADE = /* glsl */ `
  diffuseColor.a = clamp((uCut - vRoom.y) / max(fwidth(vRoom.y), 1e-5) + 0.5, 0.0, 1.0);
  if (diffuseColor.a <= 0.0) discard;
`

const CLIP_DISTANCE0 = 0x3000
/** Whether triangles can be cut on this graphics card. */
export const canClip = (gl: THREE.WebGLRenderer) => gl.extensions.has('WEBGL_clip_cull_distance')
/**
 * Clipping is switched on per mesh: while it is, a shader that does not say
 * where to cut would be cut anywhere.
 */
export function clipWhileDrawn(mesh: THREE.Mesh, material: THREE.Material) {
  mesh.onBeforeRender = (gl, _scene, _camera, _geometry, drawn) => {
    if (drawn === material) gl.state.enable(CLIP_DISTANCE0)
  }
  mesh.onAfterRender = (gl) => gl.state.disable(CLIP_DISTANCE0)
}

/**
 * Frames and doors are hollow boxes. Seen from above, a cut one shows the
 * inside of its far wall; painting that in ink makes the cut look solid, the
 * way a section is drawn. Only near the plane: elsewhere a back face is just
 * the far side of a thin surface.
 */
const CUT_INK = /* glsl */ `
  #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing && uCut - vRoom.y < 0.09) {
      gl_FragColor = vec4(uInk, diffuseColor.a);
      #include <colorspace_fragment>
      return;
    }
  #endif
`

/**
 * The bake lit the outside of the walls by open sky, which at night turns them
 * into bright slabs around a lamplit room. A section model's outside is just
 * card, so in the overview that is what they become. A wall face belongs to
 * the outside if it lies beyond the outer walls' inner faces, or against an
 * area that is not shown; 6 cm is less than half the thinnest wall.
 */
const EXTERIOR = /* glsl */ `
  if (uOpen > 0.0) {
    vec2 at = vRoom.xz;
    vec3 n = uToRoom * inverseTransformDirection(normal, viewMatrix);
    vec2 past = max(uOuter.xy + 0.205 - at, at - uOuter.zw + 0.205);
    // The ends of inner walls lie level with those faces, but look outwards.
    vec2 looks = step(0.5, sign(at) * n.xz) * 0.03;
    float outside = step(0.0, max(past.x + looks.x, past.y + looks.y));
    // Door jambs run the whole depth of the wall, and light from the area
    // behind falls on all of it.
    vec2 reach = 0.06 + 0.09 * step(0.5, abs(n.zx));
    for (int i = 0; i < 2; i++) {
      vec2 within = step(uPrivate[i].xy - reach, at) * step(at, uPrivate[i].zw + reach);
      outside = max(outside, within.x * within.y);
    }
    vec3 card = uExterior * (0.9 + 0.1 * n.y + 0.07 * n.x);
    exterior = vec4(card, outside * uOpen);
  }
`

/**
 * Cloth and paper lit from within. uGlow is the lamp's colour at the level the
 * screen shows as fully lit, so a shade is the brightest thing in the picture
 * whatever the exposure.
 */
const SHADE_LIGHT = /* glsl */ `
  {
    vec3 size = max(uShadeMax - uShadeMin, vec3(1e-3));
    // Brightest level with the bulb, falling off towards both rims. Tall
    // shades have a tall bulb.
    float off = (vRoom.y - uBulb.y) / size.y;
    float level = exp(-off * off * 3.4);
    // Seen edge-on, light has crossed more cloth: dimmer, and redder.
    float facing = abs(dot(normalize(vViewPosition), normal));
    float core = level * level * pow(facing, 1.4);
    // Fibres, and the wire hoops of a paper lantern pressing through.
    vec2 weave = vec2(atan(vRoom.z - uBulb.z, vRoom.x - uBulb.x) * 9.0, vRoom.y * 90.0);
    float fibre = 0.97 + 0.03 * sin(weave.x * 7.0 + sin(weave.y)) * sin(weave.y * 1.7);
    float hoops = size.y > 0.6 ? 1.0 - 0.3 * pow(0.5 + 0.5 * cos(vRoom.y * 6.2832 / 0.0375), 6.0) : 1.0;
    vec3 rim = uGlow * vec3(0.95, 0.6, 0.26);
    vec3 heart = mix(uGlow, vec3(max(uGlow.r, max(uGlow.g, uGlow.b))), 0.2) * vec3(6.4, 6.0, 4.4);
    vec3 cloth = mix(vec3(1.0), diffuseColor.rgb / max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 0.05)), 0.7);
    totalEmissiveRadiance += cloth * mix(rim, heart, core) * fibre * hoops;
  }
`

/** The bulb is inside the shade: this close the bake has no detail left. */
const HOLD_BACK = 'baked /= 1.0 + dot(baked, vec3(0.3, 0.6, 0.1)) * uExposure * 1.8 + max(uGlow.r, uGlow.g) * uExposure * 8.0;'

export type ConeUniforms = {
  /** Where the picture lies in its texture: u, v, width, height. */
  uConeRect: { value: THREE.Vector4 }
  uPulse: { value: number }
}

/** The boombox front is a picture; swelling the middle of each cone moves it. */
const CONES = /* glsl */ `
  #ifdef USE_MAP
    vec2 front = (vMapUv - uConeRect.xy) / uConeRect.zw;
    for (int i = 0; i < 2; i++) {
      vec2 cone = vec2(i == 0 ? 0.18 : 0.82, 0.611);
      vec2 from = front - cone;
      float r = length(from * vec2(1.0, 0.392)) / 0.125;
      if (r < 1.0) front = cone + from * (1.0 - uPulse * 0.3 * (1.0 - r * r));
    }
    diffuseColor *= texture2D(map, uConeRect.xy + front * uConeRect.zw);
  #endif
`

export function createMaterial(
  source: THREE.MeshStandardMaterial,
  shared: RoomUniforms,
  { lightMap, packed, cut, flat, glow, shade, cones }: Options,
  hasColor: boolean
) {
  const material = new THREE.MeshStandardMaterial({
    name: source.name,
    color: source.color,
    map: source.map,
    roughness: source.roughness,
    metalness: source.metalness,
    side: source.side,
    vertexColors: hasColor,
    lightMap: lightMap ?? null,
    // three divides by PI for a Lambert surface; the bake already has.
    lightMapIntensity: Math.PI,
    // Lamp light over wide plain walls bands without it.
    dithering: true,
  })
  if (cut === 'clip') Object.assign(material, { extensions: { clipCullDistance: true } })
  else if (cut) {
    material.alphaToCoverage = true
    // The alpha only says how many samples to take. Kept in the picture, it
    // would let the page behind shine through.
    material.blending = THREE.CustomBlending
    material.blendSrc = THREE.OneFactor
    material.blendDst = THREE.ZeroFactor
    material.blendSrcAlpha = THREE.ZeroFactor
    material.blendDstAlpha = THREE.OneFactor
  }
  // Ours happens in the shader; this keeps three's out of it.
  material.toneMapped = false

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, glow, shade, cones)

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${ROOM_VERTEX_PARS}${cut === 'clip' ? 'uniform float uCut;' : ''}`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vRoom = (uRoomInverse * modelMatrix * vec4(transformed, 1.0)).xyz;
        ${cut === 'clip' ? CLIP : ''}`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRoom;
        uniform float uCut;
        uniform float uLit;
        uniform vec3 uFloor;
        uniform float uSqueeze;
        uniform float uSheen;
        #define ROOMS ${shared.uRooms.value.length}
        uniform vec4 uRooms[ROOMS];
        uniform float uGain[ROOMS];
        uniform vec3 uInk;
        uniform vec3 uExterior;
        uniform float uOpen;
        uniform vec4 uPrivate[2];
        uniform vec4 uOuter;
        ${flat ? `uniform vec3 ${flat};` : ''}
        ${glow || shade ? 'uniform vec3 uGlow;' : ''}
        ${shade ? 'uniform vec3 uShadeMin; uniform vec3 uShadeMax; uniform vec3 uBulb;' : ''}
        ${cones ? 'uniform vec4 uConeRect; uniform float uPulse;' : ''}
        ${TONE}
        ${WASH}
        ${REFLECTION}`
      )
      .replace('#include <map_fragment>', cones ? CONES : '#include <map_fragment>')
      .replace(
        '#include <clipping_planes_fragment>',
        cut ? `${cut === 'fade' ? CUT_FADE : ''}\n${material.map ? '' : CUT_INK}` : ''
      )
      .replace(
        '#include <lights_fragment_maps>',
        `
        #ifdef USE_LIGHTMAP
          vec3 baked = texture2D(lightMap, vLightMapUv).rgb;
          ${packed ? `baked = baked * baked * baked * ${PACKED_RANGE.toFixed(1)};` : ''}
        #else
          vec3 baked = ${flat ?? 'vec3(0.0)'};
        #endif
        ${shade ? HOLD_BACK : ''}
        // The bake counts a few bounces; the rest is an even trace of light that
        // keeps the far corners from being holes.
        if (uOpen > 0.0) {
          // Seen as a model, every room has to read at once: the darker ones
          // are lifted towards the brightest, blending across the doorways.
          float gain = 1.0;
          for (int i = 0; i < ROOMS; i++) {
            vec2 in0 = smoothstep(-0.2, 0.2, vRoom.xz - uRooms[i].xy);
            vec2 in1 = smoothstep(-0.2, 0.2, uRooms[i].zw - vRoom.xz);
            gain = mix(gain, uGain[i], in0.x * in0.y * in1.x * in1.y);
          }
          baked *= mix(1.0, gain, uOpen);
        }
        baked += uFloor;
        // Right beside a lamp there is more light than the screen has. Squeeze
        // that range logarithmically: curtains keep their folds, and stay
        // darker than the shade that lights them.
        float exposed = max(max(baked.r, baked.g), baked.b) * uExposure;
        if (exposed > 0.7) baked *= 0.7 * (1.0 + uSqueeze * log(exposed / 0.7)) / exposed;
        irradiance += baked * PI;

        vec3 bounce = reflect(-geometryViewDir, geometryNormal);
        // Rough surfaces reflect more of what is straight above them.
        bounce = normalize(mix(bounce, geometryNormal, material.roughness * material.roughness));
        bounce = uToRoom * inverseTransformDirection(bounce, viewMatrix);
        // A corner no light reaches has nothing to reflect either: the cube
        // map was taken in the middle of the room and cannot know that.
        float reached = sqrt(clamp(dot(baked, vec3(0.2126, 0.7152, 0.0722)) / uLit, 0.0, 1.0));
        radiance += roomReflection(vRoom, bounce, material.roughness) * reached;
        // Black cloth and plastic are not black holes: they scatter a little of
        // the light straight back, most of it at a glancing angle.
        float black = 1.0 - smoothstep(0.0, 0.12, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
        float graze = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
        reflectedLight.indirectSpecular += baked * black * uSheen * (0.03 + 0.3 * graze * graze);
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        cut ? `vec4 exterior = vec4(0.0);\n${EXTERIOR}` : shade ? SHADE_LIGHT : glow ? 'totalEmissiveRadiance += diffuseColor.rgb * uGlow;' : ''
      )
      .replace(
        '#include <tonemapping_fragment>',
        `${
          // A lit shade is the light: it may go on to white where walls may not.
          shade
            ? 'gl_FragColor.rgb = look(gl_FragColor.rgb * uExposure * uBalance);'
            : 'gl_FragColor.rgb = roomTone(gl_FragColor.rgb);'
        }
        ${cut ? 'gl_FragColor.rgb = mix(gl_FragColor.rgb, exterior.rgb, exterior.a);' : ''}
        if (uWash < 1.0) {
          float up = (uToRoom * inverseTransformDirection(normal, viewMatrix)).y;
          gl_FragColor.rgb = mix(uPaper * (0.93 + 0.07 * up), gl_FragColor.rgb, washed(vRoom));
        }`
      )
  }
  // three caches programs by source text of onBeforeCompile, which is the same
  // for every variant here; name them apart.
  const variant = `flat:${[lightMap ? 'baked' : flat, packed, cut, Boolean(glow), Boolean(shade), Boolean(cones), Boolean(material.map)].join()}`
  material.customProgramCacheKey = () => variant
  return material
}

/**
 * Hatching. For the tops of the cut walls, fine lines on ink; for the areas
 * that are not shown, a few faint lines on bare paper inside a dashed outline.
 *
 * Lines this fine shimmer as the camera moves, so they dissolve into an even
 * tone well before they reach the size of a pixel.
 */
export function createCap(shared: RoomUniforms, quiet = false) {
  return new THREE.ShaderMaterial({
    uniforms: shared,
    defines: quiet ? { QUIET: '' } : {},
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
      uniform vec3 uInk;
      uniform vec3 uHatch;
      uniform vec3 uPaper;
      uniform vec3 uLine;
      uniform vec4 uPrivate[2];
      uniform float uWash;
      uniform float uWashSpread;
      uniform float uGrain;

      float lines(float spacing, float halfWidth, float fadeFrom, float fadeTo) {
        float d = (vRoom.x + vRoom.z) / spacing;
        float width = max(fwidth(d), 1e-4);
        float line = 1.0 - smoothstep(halfWidth, halfWidth + width, abs(fract(d) - 0.5));
        return line * (1.0 - smoothstep(fadeFrom, fadeTo, width * uGrain));
      }
      #ifdef QUIET
        /** Distance into a rectangle, negative inside. */
        float edge(vec4 r) {
          vec2 d = max(r.xy - vRoom.xz, vRoom.xz - r.zw);
          return max(d.x, d.y);
        }
      #endif

      void main() {
        #ifdef QUIET
          float inset = -min(edge(uPrivate[0]), edge(uPrivate[1]));
          float px = max(fwidth(inset), 1e-4);
          float outline = 1.0 - smoothstep(px * 0.6, px * 1.6, abs(inset - 0.09));
          float dash = step(0.4, fract((vRoom.x - vRoom.z) / 0.32));
          float hatch = lines(0.34, 0.012, 0.3, 0.6) * step(0.09, inset);
          vec3 color = mix(uPaper, uLine, max(hatch * 0.15, outline * dash * 0.34) * uWash);
        #else
          vec3 color = mix(uInk, uHatch, lines(0.085, 0.11, 0.12, 0.3));
          // On arrival at night the walls rise before there is any light on
          // them, so their tops bring the pale of the drawn lines along.
          color = mix(color, uLine, 0.32 * (1.0 - uWashSpread) * (1.0 - smoothstep(0.1, 0.75, uWash)));
        #endif
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
    toneMapped: false,
    side: THREE.DoubleSide,
    // The private floors lie level with the real ones where they meet.
    polygonOffset: quiet,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  })
}

/**
 * Plain version of every surface for the reflection cube: colour times light.
 * One program for the whole room, so taking the picture is cheap.
 */
export function createCaptureMaterial(shared: RoomUniforms, lightMap: THREE.Texture, packed: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uMap: { value: null },
      uHasMap: { value: 0 },
      uColor: { value: new THREE.Color(1, 1, 1) },
      uLight: { value: lightMap },
      uBaked: { value: 1 },
      uGlow: { value: new THREE.Color(0, 0, 0) },
    },
    vertexShader: /* glsl */ `
      attribute vec2 uv1;
      varying vec2 vUv;
      varying vec2 vLight;
      varying vec3 vTint;
      void main() {
        vUv = uv;
        vLight = uv1;
        vTint = vec3(1.0);
        #ifdef USE_COLOR
          vTint = color.rgb;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec2 vLight;
      varying vec3 vTint;
      uniform sampler2D uMap;
      uniform sampler2D uLight;
      uniform float uHasMap;
      uniform float uBaked;
      uniform vec3 uColor;
      uniform vec3 uGlow;
      uniform vec3 uFlat;
      void main() {
        vec3 color = uColor * vTint;
        if (uHasMap > 0.5) color *= texture2D(uMap, vUv).rgb;
        vec3 light = texture2D(uLight, vLight).rgb;
        ${packed ? `light = light * light * light * ${PACKED_RANGE.toFixed(1)};` : ''}
        light = mix(uFlat, light, uBaked);
        // A texel beside a bulb would sparkle in every rough reflection.
        gl_FragColor = vec4(min(color * light + uGlow, vec3(6.0)), 1.0);
      }
    `,
    toneMapped: false,
  })
}
