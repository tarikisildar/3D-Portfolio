/** GLSL shared by everything drawn in the flat. */

/** Room-space position, for the section cut, reflections and lampshades. */
export const ROOM_VERTEX_PARS = /* glsl */ `
  uniform mat4 uRoomInverse;
  varying vec3 vRoom;
`

/**
 * Blender's AgX with its "Medium High Contrast" look, so the site matches the
 * renders the room was judged by. (three ships AgX without looks.) It is done
 * in the materials instead of through renderer.toneMapping, which is global
 * and would change the other rooms.
 */
export const TONE = /* glsl */ `
  uniform float uExposure;
  uniform vec3 uBalance;
  uniform float uContrast;

  vec3 look(vec3 color) {
    const mat3 toRec2020 = mat3(
      vec3(0.6274, 0.0691, 0.0164), vec3(0.3293, 0.9195, 0.0880), vec3(0.0433, 0.0113, 0.8956));
    const mat3 toSrgb = mat3(
      vec3(1.6605, -0.1246, -0.0182), vec3(-0.5876, 1.1329, -0.1006), vec3(-0.0728, -0.0083, 1.1187));
    const mat3 inset = mat3(
      vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
      vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
      vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
    const mat3 outset = mat3(
      vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
      vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
      vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));

    vec3 v = inset * (toRec2020 * color);
    v = log2(max(v, 1e-10));
    // The look: more contrast in log space, about middle grey. 1.2 is Blender's
    // "Medium High"; this goes a little further.
    v = (v + 2.47393) * uContrast - 2.47393;
    v = clamp((v + 12.47393) / 16.5, 0.0, 1.0);
    vec3 v2 = v * v;
    vec3 v4 = v2 * v2;
    v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232;
    v = pow(max(vec3(0.0), outset * v), vec3(2.2));
    return clamp(toSrgb * v, 0.0, 1.0);
  }

  /**
   * Light in the room to colour on the screen. Close to a lamp there is more
   * light than any screen has: beyond SHOULDER it is squeezed into what is
   * left, by brightness and not per channel, so that lit paper keeps its folds
   * and its colour instead of going flat white.
   */
  vec3 roomTone(vec3 light) {
    const float SHOULDER = 0.7;
    const float REST = 1.1;
    vec3 color = light * uExposure * uBalance;
    float level = max(max(color.r, color.g), color.b);
    if (level > SHOULDER) {
      float over = (level - SHOULDER) / REST;
      color *= (SHOULDER + REST * over / (1.0 + over)) / level;
    }
    return look(color);
  }
`

/**
 * On arrival the model is bare card in the colour of the sheet, and light
 * spreads over it: by day from the windows at both ends of the flat inwards.
 */
export const WASH = /* glsl */ `
  uniform float uWash;
  uniform float uWashSpread;
  uniform vec3 uPaper;

  float washed(vec3 p) {
    float inwards = clamp(min(p.x - uOuter.x, uOuter.z - p.x) * 2.0 / (uOuter.z - uOuter.x), 0.0, 1.0) * uWashSpread;
    return smoothstep(inwards * 0.6, inwards * 0.6 + 0.4 + 0.6 * (1.0 - uWashSpread), uWash);
  }
`

/**
 * Reflections from a cube map of the room itself.
 *
 * The rays are intersected with the living room's walls before the lookup, so
 * a window reflected in the floor lies where the real one would, instead of
 * sliding along with the camera. Farther hits are blurrier, as they are on
 * real varnish.
 */
export const REFLECTION = /* glsl */ `
  uniform samplerCube uRoomCube;
  uniform float uCubeSize;
  uniform vec3 uCubeAt;
  uniform vec3 uBoxMin;
  uniform vec3 uBoxMax;
  uniform mat3 uToRoom;
  uniform float uReflect;

  /** p and dir in room space. */
  vec3 roomReflection(vec3 p, vec3 dir, float rough) {
    vec3 inside = step(uBoxMin - 0.02, p) * step(p, uBoxMax + 0.02);
    vec3 invDir = 1.0 / (dir + vec3(1e-5));
    vec3 far = max((uBoxMin - p) * invDir, (uBoxMax - p) * invDir);
    float t = max(min(min(far.x, far.y), far.z), 0.0);
    vec3 hit = p + dir * t - uCubeAt;
    float isIn = inside.x * inside.y * inside.z;
    vec3 look = mix(dir, hit, isIn);
    float spread = mix(1.0, clamp(t / max(length(hit), 0.1), 0.15, 2.0), isIn);
    float lod = log2(max(uCubeSize * rough * rough * spread, 1.0));
    return textureLod(uRoomCube, look, lod).rgb * uReflect;
  }
`
