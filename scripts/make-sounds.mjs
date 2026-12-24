/**
 * Synthesises every sound the flat makes, from scratch: the boombox loop, the
 * lamp switches, the small object sounds and two room tones. No samples, so
 * there is nothing to license and every sound can be tuned here.
 *
 *   node scripts/make-sounds.mjs                     all of them
 *   node scripts/make-sounds.mjs boombox-loop medal  just these
 *   node scripts/make-sounds.check.mjs               measure the results
 *
 * Writes public/sounds/*.mp3 (needs ffmpeg). Everything random is seeded, so
 * a re-run gives the same audio. Nobody can hear a diff: run the check after
 * changing anything here.
 *
 * MP3 because it is the one compressed format every browser's
 * decodeAudioData takes. Its encoder pads the start by an amount that some
 * decoders remove and others do not, which normally clicks at the loop point.
 * Loops therefore carry LOOP_PAD seconds of themselves on either side: the
 * player loops [LOOP_PAD, LOOP_PAD + length], and since the audio is periodic
 * across that whole stretch, any constant shift still joins perfectly.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const OUT = join(dirname(fileURLToPath(import.meta.url)), '../public/sounds')
export const SR = 44100
/** Must match LOOP_PAD in src/utils/roomAudio.ts. */
export const LOOP_PAD = 0.2

const TAU = Math.PI * 2
const db = (x) => 10 ** (x / 20)
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12)
const secs = (s) => Math.round(s * SR)
const silence = (s) => new Float64Array(secs(s))
const smooth = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t) }

/** Seeded, so the output is reproducible. */
function rng(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Object.assign(next, {
    bi: () => next() * 2 - 1,
    range: (lo, hi) => lo + (hi - lo) * next(),
  })
}

// ---------------------------------------------------------------- filters

/** RBJ cookbook biquad, applied in place. */
function biquad(x, type, f, q = Math.SQRT1_2, gain = 0) {
  const w = (TAU * Math.min(f, SR * 0.49)) / SR
  const c = Math.cos(w)
  const al = Math.sin(w) / (2 * q)
  const A = 10 ** (gain / 40)
  const s = 2 * Math.sqrt(A) * al
  const [b0, b1, b2, a0, a1, a2] = {
    lp: [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al],
    hp: [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + al, -2 * c, 1 - al],
    bp: [al, 0, -al, 1 + al, -2 * c, 1 - al],
    peak: [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A],
    low: [
      A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s),
      A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s,
    ],
    high: [
      A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s),
      A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s,
    ],
  }[type]
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = x[i]
    const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
    x2 = x1; x1 = v; y2 = y1; y1 = y
    x[i] = y
  }
  return x
}
const lp = (x, f, q) => biquad(x, 'lp', f, q)
const hp = (x, f, q) => biquad(x, 'hp', f, q)
const bp = (x, f, q) => biquad(x, 'bp', f, q)

/** Band-pass whose centre moves: f is a function of time in seconds. */
function sweepBp(x, f, q) {
  let a = 0, b = 0
  const k = 1 / q
  for (let i = 0; i < x.length; i++) {
    const g = Math.tan((Math.PI * Math.min(f(i / SR), SR * 0.45)) / SR)
    const v1 = (a + g * (x[i] - b)) / (1 + g * (g + k))
    const v2 = b + g * v1
    a = 2 * v1 - a
    b = 2 * v2 - b
    x[i] = v1 * k
  }
  return x
}

const noise = (n, r) => Float64Array.from({ length: n }, () => r.bi())
const scale = (x, g) => { for (let i = 0; i < x.length; i++) x[i] *= g; return x }
const shape = (x, f) => { for (let i = 0; i < x.length; i++) x[i] *= f(i / SR); return x }

/** Mix sig into dst at a time in seconds. wrap: the tail comes round again. */
function add(dst, sig, at = 0, gain = 1, wrap = false) {
  const n = dst.length
  let j = Math.round(at * SR)
  if (wrap) j = ((j % n) + n) % n
  for (let i = 0; i < sig.length; i++, j++) {
    if (j >= n) { if (!wrap) return; j -= n }
    if (j >= 0) dst[j] += sig[i] * gain
  }
}

/**
 * Runs a stateful effect over a loop played twice and keeps the second pass,
 * so its memory (reverb tail, filter history) at bar 1 is what it would be
 * after the last bar. That is what makes the loop point disappear.
 */
function settled(channels, effect) {
  const n = channels[0].length
  const twice = channels.map((c) => {
    const d = new Float64Array(n * 2)
    d.set(c); d.set(c, n)
    return d
  })
  return (effect(...twice) ?? twice).map((c) => c.slice(n))
}

/** Eight-line feedback delay network: a small plate, mono in, stereo out. */
function reverb(x, { t60 = 1.2, damp = 4500, pre = 0.012, size = 1 } = {}) {
  const lens = [1031, 1163, 1327, 1481, 1627, 1789, 1951, 2129].map((l) => Math.round(l * size))
  const lines = lens.map((l) => new Float64Array(l))
  const fb = lens.map((l) => 10 ** ((-3 * l) / SR / t60))
  const a = Math.exp((-TAU * damp) / SR)
  const mem = new Float64Array(8)
  const out = new Float64Array(8)
  const L = new Float64Array(x.length), R = new Float64Array(x.length)
  // Two allpasses smear the attack; without them drums come back as a flutter.
  const input = Float64Array.from(x)
  for (const [len, g] of [[211, 0.6], [347, 0.55], [89, 0.6]]) {
    const d = new Float64Array(len)
    for (let i = 0, p = 0; i < input.length; i++, p = p + 1 === len ? 0 : p + 1) {
      const y = d[p] - g * input[i]
      d[p] = input[i] + g * y
      input[i] = y
    }
  }
  const p0 = secs(pre)
  for (let i = 0; i < x.length; i++) {
    let sum = 0
    for (let k = 0; k < 8; k++) {
      const v = lines[k][i % lens[k]]
      mem[k] = v + (mem[k] - v) * a
      out[k] = mem[k] * fb[k]
      sum += out[k]
    }
    const v = i >= p0 ? input[i - p0] : 0
    for (let k = 0; k < 8; k++) lines[k][i % lens[k]] = v + out[k] - sum / 4
    L[i] = (out[0] - out[2] + out[4] - out[6]) * 0.35
    R[i] = (out[1] - out[3] + out[5] - out[7]) * 0.35
  }
  return [L, R]
}

// ---------------------------------------------------------------- loudness

/** ITU-R BS.1770 K-weighting (shelf plus high-pass). */
const kWeight = (x) => hp(biquad(Float64Array.from(x), 'high', 1681.97, 0.7072, 4), 38.135, 0.5003)

/** Integrated loudness, both gates applied. Agrees with ffmpeg's ebur128. */
export function lufs(channels) {
  const k = channels.map(kWeight)
  const win = secs(0.4), hop = secs(0.1)
  const blocks = []
  for (let s = 0; s + win <= k[0].length; s += hop) {
    let e = 0
    for (const c of k) for (let i = s; i < s + win; i++) e += c[i] * c[i]
    blocks.push(e / win)
  }
  const mean = (b) => b.reduce((p, v) => p + v, 0) / (b.length || 1)
  const level = (e) => -0.691 + 10 * Math.log10(e + 1e-20)
  const loud = blocks.filter((e) => level(e) > -70)
  const gate = level(mean(loud)) - 10
  return level(mean(loud.filter((e) => level(e) > gate)))
}

/** Loudest 50 ms, K-weighted: how loud a short sound seems, where LUFS cannot say. */
export function punch(x) {
  const k = kWeight(x)
  const win = secs(0.05)
  let e = 0, best = 0
  for (let i = 0; i < k.length; i++) {
    e += k[i] * k[i]
    if (i >= win) e -= k[i - win] * k[i - win]
    best = Math.max(best, e)
  }
  return 10 * Math.log10(best / win + 1e-20)
}

const peakOf = (channels) => channels.reduce((p, c) => c.reduce((q, v) => Math.max(q, Math.abs(v)), p), 0)

/** Brings a one-shot to a common loudness, then rounds off any peak over the ceiling. */
function finish(x, { loud = -20, ceiling = -3, fade = 0.03 } = {}) {
  hp(x, 40)
  const n = secs(fade)
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n
  const top = db(ceiling)
  for (let pass = 0; pass < 3; pass++) {
    scale(x, db(loud - punch(x)))
    for (let i = 0; i < x.length; i++) {
      const v = Math.abs(x[i]) / top
      if (v > 0.7) x[i] = Math.sign(x[i]) * top * (0.7 + 0.3 * Math.tanh((v - 0.7) / 0.3))
    }
  }
  return [x]
}

// ================================================================ the music
//
// Sixteen bars at 80 bpm (48 s exactly), in B flat, form A A' B A''. The A
// section is a ii-V-I that turns back through G7 altered; the bridge walks
// down chromatically, E flat - A flat 13 - D minor - D flat - and lands on the
// C minor it started from, so the end of the loop pulls into its beginning.

export const BPM = 80
export const BARS = 16
const STEP = 60 / BPM / 4
export const BAR = STEP * 16
export const LOOP = BARS * BAR
const SWING = 0.585

/** Seconds from the top for a bar (0-15) and sixteenth (0-15), swung. */
export const at = (bar, step) => {
  const whole = Math.floor(step)
  const late = whole % 2 ? (SWING - 0.5) * 2 : 0
  return bar * BAR + (step + late) * STEP
}

/** root = pitch class for the bass; notes = left-out-the-root voicing, top to C. */
export const CHORDS = {
  Cm9: { root: 0, tones: [0, 3, 7, 10, 2], scale: [0, 2, 3, 5, 7, 9, 10], notes: [51, 58, 62, 67] },
  F13sus: { root: 5, tones: [5, 10, 0, 3, 7, 2], scale: [5, 7, 10, 0, 2, 3], notes: [51, 58, 62, 67] },
  F13: { root: 5, tones: [5, 9, 0, 3, 7, 2], scale: [5, 7, 9, 10, 0, 2, 3], notes: [51, 57, 62, 67] },
  Bbmaj9: { root: 10, tones: [10, 2, 5, 9, 0], scale: [10, 0, 2, 3, 5, 7, 9], notes: [50, 57, 60, 65] },
  G7alt: { root: 7, tones: [7, 11, 2, 5, 8, 3], scale: [7, 8, 11, 0, 2, 3, 5], notes: [53, 59, 63, 68] },
  Dm9: { root: 2, tones: [2, 5, 9, 0, 4], scale: [2, 4, 5, 7, 9, 10, 0], notes: [53, 60, 64, 69] },
  Ebmaj9: { root: 3, tones: [3, 7, 10, 2, 5], scale: [3, 5, 7, 9, 10, 0, 2], notes: [55, 62, 65, 70] },
  Ab13: { root: 8, tones: [8, 0, 3, 6, 10, 5, 2], scale: [8, 10, 0, 2, 3, 5, 6], notes: [54, 60, 65, 70] },
  Dbmaj9: { root: 1, tones: [1, 5, 8, 0, 3], scale: [1, 3, 5, 7, 8, 10, 0], notes: [53, 60, 63, 68] },
}

/** Per bar: [chord, from step]. */
export const CHANGES = [
  [['Cm9', 0]], [['F13', 0]], [['Bbmaj9', 0]], [['G7alt', 0]],
  [['Cm9', 0]], [['F13sus', 0], ['F13', 8]], [['Dm9', 0]], [['G7alt', 0]],
  [['Ebmaj9', 0]], [['Ab13', 0]], [['Dm9', 0]], [['Dbmaj9', 0]],
  [['Cm9', 0]], [['F13sus', 0], ['F13', 8]], [['Bbmaj9', 0]], [['Bbmaj9', 0], ['G7alt', 8]],
]
export const chordAt = (bar, step) =>
  CHORDS[CHANGES[bar].findLast(([, from]) => step >= from)[0]]

/** Bass line: bar -> [step, midi, length in steps, velocity]. */
export const BASS = [
  [[0, 36, 5, 1], [7, 36, 1.5, 0.6], [10, 43, 3, 0.8], [14, 40, 1.6, 0.7]],
  [[0, 41, 5, 1], [7, 41, 1.5, 0.55], [10, 36, 3, 0.8], [14, 33, 1.6, 0.75]],
  [[0, 34, 6, 1], [7, 34, 1.5, 0.55], [10, 41, 2, 0.8], [12, 38, 2, 0.7], [15, 32, 0.9, 0.6]],
  [[0, 31, 5, 1], [7, 31, 1.5, 0.6], [10, 38, 3, 0.8], [14, 35, 1.7, 0.75]],

  [[0, 36, 5, 1], [6, 43, 1.5, 0.6], [8, 46, 1.6, 0.7], [10, 43, 2.5, 0.8], [14, 40, 1.6, 0.7]],
  [[0, 41, 5, 1], [7, 41, 1.5, 0.55], [8, 41, 2, 0.8], [11, 45, 1.5, 0.6], [14, 39, 1.7, 0.7]],
  [[0, 38, 6, 1], [7, 38, 1.5, 0.55], [10, 45, 3, 0.8], [14, 33, 1.7, 0.7]],
  [[0, 31, 5, 1], [7, 31, 1.5, 0.6], [10, 35, 2, 0.8], [12, 38, 1.6, 0.75], [14, 41, 1.7, 0.75]],

  [[0, 39, 9, 1], [10, 46, 3, 0.75], [14, 43, 1.6, 0.6]],
  [[0, 44, 9, 0.95], [10, 39, 3, 0.75], [14, 40, 1.6, 0.6]],
  [[0, 38, 9, 1], [10, 45, 3, 0.75], [14, 36, 1.6, 0.6]],
  [[0, 37, 7, 1], [8, 44, 3, 0.7], [12, 41, 1.8, 0.7], [14, 37, 1.8, 0.65]],

  [[0, 36, 5, 1], [7, 36, 1.5, 0.6], [10, 43, 3, 0.8], [14, 40, 1.6, 0.7]],
  [[0, 41, 5, 1], [7, 41, 1.5, 0.55], [8, 41, 2, 0.8], [10, 48, 1.4, 0.6], [12, 45, 1.6, 0.7], [14, 33, 1.7, 0.7]],
  [[0, 34, 6, 1], [7, 34, 1.5, 0.55], [10, 41, 3, 0.8], [14, 38, 1.6, 0.6]],
  [[0, 34, 6, 0.9], [8, 31, 4.5, 0.9], [14, 35, 1.7, 0.7]],
]

/**
 * The tune, on vibes. One figure that leans on the off-beat and falls (bar 1),
 * a shorter reply (2), the same figure climbing (3), and a slip out over the
 * altered chord (4). The second time it runs on where it had paused.
 */
export const VIBES = [
  [[2, 75, 1, 0.7], [3, 74, 3, 0.95], [6, 72, 2, 0.75], [8, 70, 3, 0.85], [11, 67, 5, 0.8]],
  [[4, 72, 2, 0.8], [6, 69, 1, 0.65], [7, 67, 7, 0.85]],
  [[2, 70, 1, 0.6], [3, 72, 3, 0.85], [6, 74, 2, 0.8], [8, 77, 3, 0.95], [11, 74, 5, 0.8]],
  [[3, 75, 3, 0.85], [6, 74, 2, 0.7], [8, 71, 2, 0.8], [10, 68, 5, 0.75]],

  [[2, 75, 1, 0.7], [3, 74, 3, 0.95], [6, 72, 2, 0.75], [8, 70, 3, 0.85], [11, 67, 2, 0.75], [13, 70, 1, 0.6], [14, 72, 2, 0.75]],
  [[0, 74, 3, 0.9], [3, 72, 3, 0.8], [6, 70, 2, 0.7], [8, 69, 3, 0.85], [11, 72, 5, 0.8]],
  [[2, 77, 1, 0.7], [3, 76, 3, 0.9], [6, 77, 2, 0.8], [8, 81, 5, 1], [13, 77, 1, 0.65], [14, 76, 2, 0.75]],
  [[2, 75, 1, 0.65], [3, 74, 3, 0.85], [6, 71, 2, 0.75], [8, 68, 5, 0.8]],

  [], [[11, 74, 1, 0.45], [12, 77, 4, 0.5]], [], [[11, 72, 1, 0.45], [12, 75, 4, 0.5]],

  [[2, 75, 1, 0.7], [3, 74, 3, 0.95], [6, 72, 2, 0.75], [8, 70, 3, 0.85], [11, 67, 5, 0.8]],
  [[2, 74, 1, 0.6], [3, 72, 3, 0.85], [6, 70, 2, 0.7], [8, 69, 3, 0.85], [11, 67, 5, 0.7]],
  [[2, 70, 1, 0.6], [3, 72, 3, 0.85], [6, 70, 2, 0.7], [8, 74, 8, 0.95]],
  [[11, 68, 2, 0.5], [13, 71, 1, 0.55], [14, 72, 2, 0.6]],
]

/** The bridge, on a breathy tape flute, which also shadows the last A a sixth or third below. */
export const FLUTE = [
  [], [], [], [], [], [], [], [],
  [[0, 79, 5.5, 0.9], [6, 77, 2, 0.8], [8, 74, 4, 0.85], [12, 70, 3.5, 0.75]],
  [[0, 72, 5.5, 0.85], [6, 74, 2, 0.8], [8, 77, 7, 0.95]],
  [[0, 76, 5.5, 0.9], [6, 77, 2, 0.8], [8, 72, 4, 0.85], [12, 69, 3.5, 0.75]],
  [[0, 75, 5.5, 0.9], [6, 77, 2, 0.85], [8, 80, 4, 0.95], [12, 72, 3.5, 0.8]],
  [[0, 70, 7, 0.55], [8, 67, 7, 0.55]],
  [[0, 70, 7, 0.55], [8, 69, 7, 0.55]],
  [[0, 65, 7, 0.5], [8, 69, 7.5, 0.55]],
  [],
]

/** Where the electric piano plays each bar: [step, length, velocity]. */
const COMP = [
  [[0, 6, 0.9], [7, 6, 0.6]],
  [[0, 6, 0.85], [7, 3, 0.6], [11, 4, 0.5]],
  [[0, 6, 0.9], [7, 7, 0.6]],
  [[0, 5, 0.85], [6, 3, 0.55], [10, 5, 0.65]],
  [[0, 6, 0.9], [7, 6, 0.6], [14, 1.5, 0.4]],
  [[0, 6, 0.85], [8, 6, 0.75]],
  [[0, 6, 0.9], [7, 3, 0.6], [11, 4, 0.5]],
  [[0, 5, 0.85], [6, 3, 0.55], [10, 5, 0.65]],
  [[0, 13, 0.85]], [[0, 9, 0.8], [10, 5, 0.5]], [[0, 13, 0.85]], [[0, 7, 0.8], [8, 7, 0.6]],
  [[0, 6, 0.9], [7, 6, 0.6]],
  [[0, 6, 0.85], [8, 6, 0.75]],
  [[0, 14, 0.9]],
  [[0, 7, 0.7], [8, 7, 0.7]],
]

/**
 * Drums, one character per sixteenth. X accent, x normal, o soft, . rest.
 * Two-bar boom-bap; the bridge thins to a rim click; bar 16 opens up so the
 * downbeat of the repeat has something to land in.
 */
const A1 = { kick: 'X......x..x.....', snare: '....X.......X...', hat: 'x.o.x.o.x.o.x.oo' }
const A2 = { kick: 'X.x.......x..o..', snare: '....X..o....X..o', hat: 'x.o.x.o.x.o.x...', open: '..............x.' }
const B1 = { kick: 'X...............', rim: '....x.......x...', hat: 'x.o.o.o.x.o.o.o.' }
const B2 = { kick: 'X......o..x.....', rim: '....x.......x..o', hat: 'x.o.o.oox.o.o.o.' }
export const DRUMS = [
  A1, A2, A1, { ...A2, kick: 'X.x.......x.....', snare: '....X..o....X.o.' },
  { ...A1, hat: 'x.oox.o.x.oox.o.' }, A2, { ...A1, hat: 'x.oox.o.x.o.x.oo' },
  { kick: 'X.x.......x.....', snare: '....X..o....X.xo', hat: 'x.o.x.o.x.o.....' },
  B1, B2, B1, { kick: 'X.........x.....', rim: '....x...........', snare: '............o.xX', hat: 'x.o.o.o.x.......' },
  A1, A2, { ...A1, hat: 'x.oox.o.x.oox.oo' },
  { kick: 'X.........o.....', snare: '....X..........o', hat: 'x.o.x...........', open: '......x.........' },
]
const VEL = { X: 1, x: 0.72, o: 0.32 }

// ---------------------------------------------------------------- voices

/** Two-operator FM electric piano: a warm body and a bell-like tine on the attack. */
function epiano(midi, dur, vel, r) {
  const f = hz(midi) * (1 + r.bi() * 0.0008)
  const release = 0.09
  const x = silence(dur + release * 5)
  const tau = 2.6 * 2 ** ((55 - midi) / 24)
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    const p = TAU * f * t
    const body = Math.sin(p + (0.32 + 1.5 * vel * Math.exp(-t / 0.35)) * Math.sin(p))
    const chorus = Math.sin(p * 1.0018 + 0.35 * Math.sin(p * 1.0018))
    const tine = Math.sin(p * 7.01) * Math.exp(-t / 0.13) * 0.22 * vel
    const env = Math.min(1, t / 0.003) * Math.exp(-t / tau) * (t > dur ? Math.exp(-(t - dur) / release) : 1)
    // The tanh's offset gives the even harmonics of a pickup sitting off-centre.
    const y = body * 0.75 + chorus * 0.3 + tine
    x[i] = (Math.tanh(y * 0.9 * vel + 0.18) - 0.178) * env
  }
  return x
}

function bassNote(midi, dur, vel, from) {
  const x = silence(dur + 0.12)
  let ph = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    // Fingers slide in from the last note when it is close by.
    const glide = from ? (from - midi) * Math.exp(-t / 0.018) : 0
    ph += (TAU * hz(midi + glide)) / SR
    const env = Math.min(1, t / 0.006) * (0.55 + 0.45 * Math.exp(-t / 0.22)) * Math.exp(-t / 1.6) *
      (t > dur ? Math.exp(-(t - dur) / 0.025) : 1)
    // Harmonics on purpose: a laptop speaker plays nothing below 150 Hz, and
    // the ear rebuilds the fundamental from what is above it.
    const y = Math.sin(ph) + 0.42 * Math.sin(2 * ph + 0.4) + 0.3 * Math.exp(-t / 0.25) * Math.sin(3 * ph)
    x[i] = Math.tanh(y * 1.5 * (0.5 + 0.5 * vel)) * env * vel
  }
  return lp(x, 900, 0.6)
}

function vibe(midi, dur, vel) {
  const f = hz(midi)
  const x = silence(Math.max(1.6, dur + 0.8))
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    const p = TAU * f * t
    const damp = t > dur + 0.25 ? Math.exp(-(t - dur - 0.25) / 0.16) : 1
    const trem = 1 - 0.22 * (0.5 - 0.5 * Math.cos(TAU * 5.2 * t))
    const mallet = Math.min(1, t / 0.0025)
    x[i] = mallet * damp * vel * (
      Math.sin(p) * Math.exp(-t / 0.95) * trem +
      0.34 * vel * Math.sin(3.98 * p) * Math.exp(-t / 0.2) +
      0.12 * vel * Math.sin(9.1 * p) * Math.exp(-t / 0.035)
    )
  }
  return x
}

/** One continuous line, so notes slur into each other instead of restarting. */
function flute(line, r) {
  const x = silence(LOOP)
  const notes = line.flatMap((bar, b) => bar.map(([s, m, len, v]) => ({ t: at(b, s) + 0.012, end: at(b, s) + len * STEP, m, v })))
  if (!notes.length) return x
  const air = bp(noise(x.length, r), 2600, 0.8)
  let ph = 0, k = 0, pitch = notes[0].m, amp = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    while (k + 1 < notes.length && t >= notes[k + 1].t) k++
    const n = notes[k]
    const on = t >= n.t && t < n.end
    pitch += (n.m - pitch) * (amp < 0.02 ? 1 : 1 - Math.exp(-1 / SR / 0.016))
    amp += ((on ? n.v : 0) - amp) * (1 - Math.exp(-1 / SR / (on ? 0.045 : 0.09)))
    const since = t - n.t
    const vib = 0.16 * smooth((since - 0.25) / 0.5) * Math.sin(TAU * 4.9 * t)
    ph += (TAU * hz(pitch + vib)) / SR
    const y = Math.sin(ph) + 0.3 * amp * Math.sin(2 * ph) + 0.13 * amp * Math.sin(3 * ph) + 0.04 * Math.sin(4 * ph)
    x[i] = amp * (y * (1 + 0.06 * Math.sin(TAU * 4.9 * t + 1)) + air[i] * (0.07 + 0.35 * Math.exp(-Math.max(0, since) / 0.05)))
  }
  return x
}

/** Soft detuned saws under the second A and the bridge; felt more than heard. */
function pad(midi, dur, r) {
  const x = silence(dur + 0.9)
  for (const cents of [-7, 0, 6]) {
    const inc = hz(midi + cents / 100) / SR
    let ph = r()
    for (let i = 0; i < x.length; i++) {
      ph += inc
      if (ph >= 1) ph -= 1
      x[i] += (2 * ph - 1) / 3
    }
  }
  lp(lp(x, 650, 0.6), 1100, 0.6)
  return shape(x, (t) => smooth(t / 0.35) * (t > dur ? smooth(1 - (t - dur) / 0.9) : 1))
}

function kick(vel, r) {
  const x = silence(0.34)
  let ph = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    ph += (TAU * (55 + 110 * Math.exp(-t / 0.02) + 22 * Math.exp(-t / 0.09))) / SR
    x[i] = Math.tanh(Math.sin(ph) * 2.1) * Math.exp(-t / 0.08) * Math.min(1, t / 0.0008)
  }
  const click = shape(lp(noise(secs(0.02), r), 3200), (t) => Math.exp(-t / 0.003))
  add(x, click, 0, 0.5 * vel)
  return scale(x, vel)
}

function snare(vel, r) {
  const x = silence(0.3)
  const wires = hp(lp(noise(x.length, r), 7200), 900)
  biquad(wires, 'peak', 2100, 0.9, 5)
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    const drum = Math.sin(TAU * (182 * t + 1.1 * (1 - Math.exp(-t / 0.012)))) * Math.exp(-t / 0.05) +
      0.5 * Math.sin(TAU * 331 * t) * Math.exp(-t / 0.028)
    const rattle = wires[i] * (0.75 * Math.exp(-t / 0.055) + 0.25 * Math.exp(-t / 0.012))
    x[i] = Math.tanh((drum * 0.8 + rattle * (0.6 + 0.5 * vel)) * 1.4) * vel * Math.min(1, t / 0.0006)
  }
  return x
}

/** Cross-stick: wood on a rim. */
function rim(vel, r) {
  const x = silence(0.12)
  const tap = shape(noise(x.length, r), (t) => Math.exp(-t / 0.0015))
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    x[i] = vel * (0.7 * Math.sin(TAU * 1720 * t) * Math.exp(-t / 0.011) + 0.6 * Math.sin(TAU * 465 * t) * Math.exp(-t / 0.016) + 0.4 * tap[i])
  }
  return x
}

/** Six clashing squares, the way drum machines faked a cymbal, with some air mixed in. */
function hat(vel, tau, r) {
  const x = silence(Math.min(0.5, tau * 6))
  const freqs = [317, 465, 532, 687, 821, 1130].map((f) => f * 5.1 * (1 + r.bi() * 0.004))
  const phases = freqs.map(() => r())
  for (let i = 0; i < x.length; i++) {
    let s = 0
    for (let k = 0; k < 6; k++) s += Math.sin(TAU * (phases[k] + (freqs[k] * i) / SR)) > 0 ? 1 : -1
    x[i] = s / 6 + r.bi() * 0.8
  }
  hp(hp(x, 5200), 4200)
  return shape(x, (t) => vel * Math.min(1, t / 0.001) * Math.exp(-t / tau))
}

const shaker = (vel, r) =>
  shape(bp(noise(secs(0.12), r), 6200, 0.9), (t) => vel * smooth(t / 0.022) * Math.exp(-t / 0.03))

/** Dust and scratches; periodic, so the same specks return each time round, like a record. */
function crackle(r) {
  const x = silence(LOOP)
  for (let k = 0; k < LOOP * 9; k++) {
    const big = r() < 0.06
    const pop = silence(big ? 0.012 : 0.004)
    const f = r.range(big ? 900 : 1800, big ? 2200 : 6000)
    const tau = big ? 0.0016 : 0.0005
    for (let i = 0; i < pop.length; i++) pop[i] = Math.sin((TAU * f * i) / SR) * Math.exp(-i / SR / tau)
    add(x, pop, r() * LOOP, (big ? 0.5 : 0.22) * r.range(0.25, 1) * Math.sign(r.bi()), true)
  }
  return x
}

// ---------------------------------------------------------------- mix

/** Each part on its own, dry. Exported so the check can measure them apart. */
export function stems() {
  const r = rng(1990)
  const s = Object.fromEntries(
    ['keysL', 'keysR', 'bass', 'vibes', 'flute', 'padL', 'padR', 'kick', 'snare', 'hats', 'shaker'].map((k) => [k, silence(LOOP)])
  )
  const put = (name, sig, t, g = 1) => add(s[name], sig, t, g, true)

  COMP.forEach((bar, b) => bar.forEach(([step, len, v]) => {
    // Rolled bottom to top, a little differently every time.
    chordAt(b, step).notes.forEach((m, i) => {
      const sig = epiano(m, len * STEP, v * r.range(0.85, 1), r)
      const t = at(b, step) + i * r.range(0.007, 0.014) + r.range(0, 0.006)
      const pan = -0.45 + i * 0.3
      put('keysL', sig, t, Math.sqrt(0.5 - pan / 2))
      put('keysR', sig, t, Math.sqrt(0.5 + pan / 2))
    })
  }))

  let last = 35
  BASS.forEach((bar, b) => bar.forEach(([step, m, len, v]) => {
    put('bass', bassNote(m, len * STEP * 0.94, v, Math.abs(last - m) <= 2 ? last : 0), at(b, step) + 0.004)
    last = m
  }))

  // Just behind the beat: the lead is relaxed, the drums are not.
  VIBES.forEach((bar, b) => bar.forEach(([step, m, len, v]) =>
    put('vibes', vibe(m, len * STEP, v * r.range(0.92, 1)), at(b, step) + 0.014 + r.range(0, 0.008))))
  s.flute = flute(FLUTE, r)

  for (let b = 4; b < 12; b++) {
    CHANGES[b].forEach(([name, from], i) => {
      const to = CHANGES[b][i + 1]?.[1] ?? 16
      CHORDS[name].notes.forEach((m, k) => {
        const sig = pad(m, (to - from) * STEP - 0.15, r)
        put(k % 2 ? 'padL' : 'padR', sig, at(b, from), 1)
        put(k % 2 ? 'padR' : 'padL', sig, at(b, from), 0.45)
      })
    })
  }

  DRUMS.forEach((bar, b) => {
    for (let step = 0; step < 16; step++) {
      const v = (part) => VEL[bar[part]?.[step]] ?? 0
      const t = at(b, step)
      if (v('kick')) put('kick', kick(v('kick'), r), t - 0.003)
      if (v('snare')) put('snare', snare(v('snare') * r.range(0.94, 1), r), t + 0.011)
      if (v('rim')) put('snare', rim(v('rim'), r), t + 0.008, 0.8)
      if (v('hat')) put('hats', hat(v('hat') * r.range(0.8, 1), r.range(0.02, 0.028), r), t + r.range(-0.003, 0.005))
      if (v('open')) put('hats', hat(v('open') * 0.8, 0.11, r), t)
      if (b >= 4 && b < 12 && step % 2 === 0) put('shaker', shaker(step % 4 ? 0.9 : 0.5, r), t + 0.004)
    }
  })
  return s
}

export const LEVELS = {
  keys: 0.24, bass: 0.31, vibes: 0.155, flute: 0.105, pad: 0.12, kick: 0.56, snare: 0.44, hats: 0.27, shaker: 0.26,
}

function boombox() {
  const s = stems()
  const n = s.kick.length
  const r = rng(7)

  // The keys drift side to side, as a suitcase piano does. Whole cycles per loop.
  for (let i = 0; i < n; i++) {
    const w = 0.2 * Math.sin((TAU * 96 * i) / n)
    s.keysL[i] *= 1 + w
    s.keysR[i] *= 1 - w
  }
  for (const k of ['keysL', 'keysR']) [s[k]] = settled([s[k]], (x) => { hp(x, 130); biquad(x, 'peak', 320, 0.8, -3); biquad(x, 'high', 1300, 0.7, 4) })

  // A stereo chorus on the keys: each side gets the other's copy, delayed and drifting.
  const drift = (x, phase) => x.map((v, i) => {
    const pos = i - (0.013 + 0.0022 * Math.sin((TAU * 31 * i) / n + phase)) * SR
    const j = Math.floor(pos), f = pos - j
    return x[(j + n) % n] * (1 - f) + x[(j + 1 + n) % n] * f
  })
  const [chL, chR] = [drift(s.keysR, 0), drift(s.keysL, Math.PI)]
  for (let i = 0; i < n; i++) {
    s.keysL[i] = 0.85 * s.keysL[i] + 0.42 * chL[i]
    s.keysR[i] = 0.85 * s.keysR[i] - 0.42 * chR[i]
  }

  // Everything tonal dips a touch under the kick, so the low end takes turns.
  const duck = new Float64Array(n).fill(1)
  DRUMS.forEach((bar, b) => [...bar.kick].forEach((c, step) => {
    if (!VEL[c]) return
    const depth = 0.3 * VEL[c]
    const start = secs(at(b, step))
    for (let i = 0; i < secs(0.3); i++) {
      const g = 1 - depth * Math.min(1, i / SR / 0.004) * Math.exp(-i / SR / 0.085)
      const j = (start + i) % n
      duck[j] = Math.min(duck[j], g)
    }
  }))

  const L = new Float64Array(n), R = new Float64Array(n), send = new Float64Array(n), echo = new Float64Array(n)
  const G = LEVELS
  for (let i = 0; i < n; i++) {
    const tone = duck[i]
    const mid = (s.bass[i] * G.bass) * tone + s.kick[i] * G.kick + s.snare[i] * G.snare
    const vib = s.vibes[i] * G.vibes, flu = s.flute[i] * G.flute
    L[i] = mid + (s.keysL[i] * G.keys + s.padL[i] * G.pad) * tone + vib * 0.92 + flu * 1.06 + s.hats[i] * G.hats * 0.65 + s.shaker[i] * G.shaker * 1.2
    R[i] = mid + (s.keysR[i] * G.keys + s.padR[i] * G.pad) * tone + vib * 1.06 + flu * 0.92 + s.hats[i] * G.hats * 1.15 + s.shaker[i] * G.shaker * 0.5
    send[i] = (s.keysL[i] + s.keysR[i]) * G.keys * 0.16 + vib * 0.42 + flu * 0.5 + s.snare[i] * G.snare * 0.3 + s.hats[i] * G.hats * 0.15
    echo[i] = vib * 0.34 + flu * 0.22
  }

  // Dotted-eighth echo on the lead, crossing sides, duller with each repeat.
  const [eL, eR] = settled([echo], (x) => {
    const d = secs(STEP * 3)
    const a = Float64Array.from(x), b = new Float64Array(x.length)
    let m1 = 0, m2 = 0
    for (let i = d; i < x.length; i++) {
      m1 += (a[i - d] - m1) * 0.28
      b[i] = m1 * 0.62
      m2 += (b[i - d] - m2) * 0.28
      a[i] += m2 * 0.62
    }
    for (let i = 0; i < x.length; i++) a[i] -= x[i]
    return [b, a]
  })
  const [vL, vR] = settled([send], (x) => reverb(hp(x, 220), { t60: 1.3, damp: 3800 }))
  for (let i = 0; i < n; i++) {
    L[i] += eL[i] + vL[i] * 0.7
    R[i] += eR[i] + vR[i] * 0.7
  }

  // Tape: slow wow, a little flutter. Whole cycles per loop, read circularly.
  const wobble = (x) => {
    const y = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const p = (TAU * i) / n
      const d = 0.0011 * Math.sin(p * 27) + 0.0005 * Math.sin(p * 41 + 1) + 0.00003 * Math.sin(p * 283) + 0.000018 * Math.sin(p * 431 + 2)
      const pos = i - (0.002 + d) * SR
      const j = Math.floor(pos), f = pos - j
      const g = (k) => x[(((j + k) % n) + n) % n]
      const a = g(-1), b = g(0), c = g(1), e = g(2)
      y[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - e + f * (3 * (b - c) + e - a)))
    }
    return y
  }
  const dust = crackle(r)
  let out = [L, R].map(wobble)
  out = settled(out, (a, b) => {
    for (const x of [a, b]) {
      for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.5 + 0.03) / 1.5 - 0.02
      hp(x, 38)
      biquad(x, 'peak', 2400, 0.6, 2.5)
    }
  })
  // Hiss and dust sit under the tape's treble roll-off with everything else.
  const hiss = [0, 1].map(() => noise(n, r))
  out = settled(out.map((x, c) => x.map((v, i) => v + dust[i] * 0.045 + hiss[c][i] * 0.0022)), (a, b) => {
    for (const x of [a, b]) { lp(x, 10500, 0.62); lp(x, 13000, 0.6) }
  })
  return master(out, -16, -2)
}

/** To a loudness target through a look-ahead limiter that also runs round the loop. */
function master(channels, target, ceiling) {
  const n = channels[0].length
  let out = channels
  for (let pass = 0; pass < 3; pass++) {
    const g = db(target - lufs(out))
    out = out.map((x) => x.map((v) => v * g))
    const top = db(ceiling)
    const look = secs(0.004)
    const want = new Float64Array(n * 2)
    for (let i = 0; i < n * 2; i++) {
      const v = Math.max(...out.map((x) => Math.abs(x[i % n])))
      want[i] = v > top ? top / v : 1
    }
    const gain = new Float64Array(n * 2)
    let env = 1
    const rel = 1 - Math.exp(-1 / SR / 0.08)
    for (let i = n * 2 - 1, hold = 1; i >= 0; i--) {
      hold = Math.min(want[i], hold + 1 / look)
      gain[i] = hold
    }
    for (let i = 0; i < n * 2; i++) { env = Math.min(gain[i], env + (1 - env) * rel); gain[i] = env }
    out = out.map((x) => x.map((v, i) => v * gain[i + n]))
  }
  return out
}

// ================================================================ objects
//
// Hard things are modelled as what they are: a bank of ringing modes struck by
// very short contacts. A switch is two or three contacts in a plastic box that
// sits on furniture, so it has a bright snap, a body, and a bounce.

/** contacts: [time, force, hardness 0-1]. modes: [Hz, seconds to die away, level]. */
function strike(dur, contacts, modes, r, grit = 0.3) {
  const hit = silence(dur)
  for (const [t, force, hard] of contacts) {
    const w = 0.0012 * 0.07 ** hard
    const pulse = silence(w)
    for (let i = 0; i < pulse.length; i++) pulse[i] = Math.sin((Math.PI * i) / pulse.length)
    // Same push however long it lasts; a soft touch must not become a thump.
    add(hit, pulse, t, force * Math.min(1, 0.0003 / w))
    add(hit, shape(noise(secs(0.012), r), (s) => Math.exp(-s / 0.0016)), t, force * grit * hard)
  }
  const out = scale(Float64Array.from(hit), 0.25)
  for (const [f, tau, level] of modes) {
    const rad = Math.exp(-1 / SR / tau)
    const c = 2 * rad * Math.cos((TAU * f) / SR), g = Math.sin((TAU * f) / SR) * level
    let y1 = 0, y2 = 0
    for (let i = 0; i < out.length; i++) {
      const y = hit[i] * g + c * y1 - rad * rad * y2
      y2 = y1; y1 = y
      out[i] += y
    }
  }
  return out
}

/** A touch of the flat around a sound, so it does not seem to be inside your head. */
function inRoom(x, wet = 0.16, opts = {}) {
  const [a, b] = reverb(x, { t60: 0.32, damp: 3600, pre: 0.004, size: 0.42, ...opts })
  for (let i = 0; i < x.length; i++) x[i] += (a[i] + b[i]) * wet
  return x
}

/** Ball chain: beads ticking over each other, busiest where env peaks. No two alike. */
function beads(dur, count, env, r) {
  const x = silence(dur + 0.08)
  for (let k = 0; k < count;) {
    const t = r() * dur
    if (r() > env(t / dur)) continue
    const size = r.range(0.8, 1.35)
    add(x, strike(0.05, [[0, r.range(0.2, 0.6) * env(t / dur), r.range(0.85, 1)]], [[4350, 0.004, 0.4], [6120, 0.005, 0.5], [7870, 0.003, 0.35]].map(([f, tau, a]) => [f * size, tau, a]), r, 0.8), t)
    k++
  }
  return x
}

// Levels fall with pitch: a mode that rings at 300 Hz carries far more energy
// than its share, and turns a click into a knock.
const BRASS = [[1240, 0.007, 0.35], [2310, 0.01, 0.5], [3680, 0.009, 0.5], [5420, 0.006, 0.4], [410, 0.012, 0.16]]
const ROCKER = [[980, 0.005, 0.35], [1870, 0.0045, 0.55], [3150, 0.004, 0.6], [4900, 0.003, 0.45], [305, 0.012, 0.18]]
const FOOT = [[185, 0.022, 0.22], [420, 0.014, 0.28], [1150, 0.006, 0.5], [2240, 0.005, 0.5], [3600, 0.004, 0.4]]
const CORD = [[1420, 0.004, 0.35], [2650, 0.004, 0.6], [4300, 0.0035, 0.6], [620, 0.007, 0.15]]
const tuned = (modes, k) => modes.map(([f, t, a]) => [f * k, t, a])

function pullChain(on) {
  const r = rng(on ? 11 : 12)
  const x = silence(0.55)
  // The beads tighten first, but only just: the lamp has to answer the click.
  const click = on ? 0.05 : 0.045
  add(x, beads(0.05, 6, (t) => 0.3 + 0.7 * t, r), 0, 0.7)
  add(x, strike(0.3, on ? [[0, 0.45, 0.6], [0.022, 1, 0.9]] : [[0, 0.9, 0.8], [0.024, 0.5, 0.55]], tuned(BRASS, on ? 1 : 0.84), r, 0.9), click)
  // Let go: the spring takes the chain back up and it swings to rest.
  add(x, strike(0.2, [[0, 0.35, 0.5]], tuned(BRASS, 0.75), r, 0.6), click + 0.125)
  add(x, beads(0.28, 15, (t) => (1 - t) ** 2, r), click + 0.12, 0.6)
  return finish(inRoom(x), { loud: -21 })
}
function rocker(on) {
  const x = strike(0.3, on
    ? [[0.004, 0.18, 0.2], [0.018, 1, 0.95], [0.0245, 0.35, 0.7]]
    : [[0.004, 0.18, 0.2], [0.015, 0.85, 0.8], [0.024, 0.45, 0.6]],
  tuned(ROCKER, on ? 1.08 : 0.86), rng(on ? 21 : 22), 0.9)
  return finish(inRoom(x), { loud: -21 })
}
function footSwitch(on) {
  // Down, then up as the foot lifts: two sounds, unlike the others.
  const r = rng(on ? 31 : 32)
  const x = silence(0.46)
  add(x, strike(0.3, [[0.002, 0.4, 0.1], [0.02, 1, 0.7]], tuned(FOOT, on ? 1 : 0.88), r, 0.9))
  add(x, strike(0.3, [[0, 0.5, 0.75], [0.012, 0.15, 0.3]], tuned(FOOT, on ? 1.25 : 1.1), r, 0.9), on ? 0.15 : 0.12, 0.7)
  return finish(inRoom(x, 0.2), { loud: -21 })
}
function cordSwitch(on) {
  const x = strike(0.26, on
    ? [[0.002, 0.2, 0.7], [0.011, 0.3, 0.8], [0.021, 1, 1]]
    : [[0.002, 0.9, 0.9], [0.013, 0.35, 0.7]],
  tuned(CORD, on ? 1.1 : 0.9), rng(on ? 41 : 42), 0.9)
  return finish(inRoom(x, 0.12), { loud: -22 })
}

const DECK = [[142, 0.03, 0.3], [265, 0.022, 0.28], [590, 0.012, 0.45], [1180, 0.008, 0.5], [2150, 0.007, 0.5], [3900, 0.005, 0.4]]

function tapePlay() {
  const r = rng(51)
  const x = silence(0.85)
  // Key goes down, the head swings in, the latch catches, the motor takes up slack.
  add(x, strike(0.5, [[0.004, 0.45, 0.2], [0.055, 1, 0.65], [0.063, 0.4, 0.8], [0.118, 0.35, 0.9]], DECK, r, 0.7))
  const motor = lp(hp(noise(x.length, r), 300), 1800)
  for (let i = 0; i < x.length; i++) {
    const t = i / SR - 0.1
    if (t < 0) continue
    const up = smooth(t / 0.25)
    const env = up * smooth((0.72 - t) / 0.4)
    x[i] += env * 0.012 * (Math.sin(TAU * (60 * t + 90 * t * up)) + 0.5 * Math.sin(TAU * (190 * t + 200 * t * up)) + motor[i] * 0.8)
  }
  return finish(inRoom(x, 0.12), { loud: -19, fade: 0.12 })
}
function tapeStop() {
  const r = rng(52)
  const x = silence(0.55)
  add(x, strike(0.5, [[0.004, 0.35, 0.3], [0.03, 1, 0.6], [0.041, 0.5, 0.9], [0.095, 0.55, 0.45], [0.16, 0.16, 0.4]], tuned(DECK, 0.9), r, 0.7))
  return finish(inRoom(x, 0.14), { loud: -19 })
}

/** One cassette out and another in: the lid springs up, plastic in plastic, the lid goes down. */
function tapeSwap() {
  const r = rng(53)
  const x = silence(1)
  const shell = [[820, 0.006, 0.35], [1540, 0.006, 0.5], [2700, 0.005, 0.55], [4400, 0.004, 0.4]]
  add(x, strike(0.4, [[0.004, 0.5, 0.7], [0.05, 0.7, 0.45], [0.075, 0.25, 0.4]], tuned(DECK, 1.15), r, 0.6), 0, 0.8)
  // The reels are loose in there, so a cassette rattles whenever it is moved.
  const rattle = (t, count, g) => { for (let k = 0; k < count; k++) add(x, strike(0.08, [[0, r.range(0.2, 0.6), r.range(0.6, 0.95)]], tuned(shell, r.range(0.85, 1.2)), r, 0.7), t + (k + r()) * 0.022, g) }
  rattle(0.19, 5, 0.5)
  rattle(0.46, 4, 0.55)
  const slide = shape(bp(noise(secs(0.16), r), 2100, 0.9), (t) => smooth(t / 0.05) * smooth((0.16 - t) / 0.05))
  add(x, slide, 0.2, 0.05)
  add(x, slide, 0.52, 0.07)
  add(x, strike(0.2, [[0, 0.7, 0.7], [0.012, 0.35, 0.6]], tuned(shell, 0.8), r, 0.7), 0.67)
  add(x, strike(0.25, [[0, 0.35, 0.3], [0.02, 1, 0.65], [0.031, 0.3, 0.7]], DECK, r, 0.7), 0.74)
  return finish(inRoom(x, 0.13), { loud: -20 })
}

/** The same in two halves, for a hand one can see: the lid springs up and the reels rattle. */
function tapeOpen() {
  const r = rng(54)
  const x = silence(0.5)
  const shell = [[820, 0.006, 0.35], [1540, 0.006, 0.5], [2700, 0.005, 0.55], [4400, 0.004, 0.4]]
  add(x, strike(0.4, [[0.004, 0.5, 0.7], [0.05, 0.7, 0.45], [0.075, 0.25, 0.4]], tuned(DECK, 1.15), r, 0.6), 0, 0.8)
  for (let k = 0; k < 4; k++) add(x, strike(0.08, [[0, r.range(0.2, 0.6), r.range(0.6, 0.95)]], tuned(shell, r.range(0.85, 1.2)), r, 0.7), 0.24 + (k + r()) * 0.022, 0.4)
  return finish(inRoom(x, 0.13), { loud: -21 })
}
/** The tape touches down, and the lid goes to. */
function tapeShut() {
  const r = rng(55)
  const x = silence(0.55)
  const shell = [[820, 0.006, 0.35], [1540, 0.006, 0.5], [2700, 0.005, 0.55], [4400, 0.004, 0.4]]
  add(x, strike(0.2, [[0, 0.7, 0.7], [0.012, 0.35, 0.6]], tuned(shell, 0.8), r, 0.7), 0.004)
  add(x, strike(0.3, [[0, 0.35, 0.3], [0.02, 1, 0.65], [0.031, 0.3, 0.7]], DECK, r, 0.7), 0.2)
  return finish(inRoom(x, 0.13), { loud: -20 })
}

function medal() {
  const r = rng(61)
  const x = silence(1.3)
  // Two discs with the odd mode ratios of a round plate, touching softly.
  const disc = (f) => [[1, 0.13, 0.5], [1.73, 0.15, 0.55], [2.33, 0.12, 0.55], [3.02, 0.08, 0.45], [3.91, 0.05, 0.3]]
    // No disc is quite round, so each mode is a pair that beats slowly.
    .flatMap(([k, t, a]) => [[f * k, t, a], [f * k * 1.0035, t * 0.85, a * 0.6]])
  add(x, strike(1.25, [[0.03, 0.6, 0.85], [0.125, 0.42, 0.8], [0.205, 0.2, 0.75], [0.262, 0.1, 0.7]], disc(2140), r, 0.1))
  add(x, strike(1.25, [[0.031, 0.5, 0.85], [0.127, 0.4, 0.8], [0.31, 0.12, 0.7]], disc(2690), r, 0.1), 0, 0.8)
  const ribbon = shape(bp(noise(x.length, r), 2400, 0.7), (t) => smooth(t / 0.03) * Math.exp(-t / 0.09))
  add(x, ribbon, 0, 0.12 * peakOf([x]))
  lp(x, 9500)
  return finish(inRoom(x, 0.14), { loud: -24, fade: 0.25 })
}

/**
 * Water: hundreds of bubbles, each a short sine that rises as the bubble nears
 * the surface, over a hiss. The cup's own resonance climbs as it fills, which
 * is the part that says "pouring" rather than "rain".
 */
function pour() {
  const r = rng(71)
  const len = 2.9
  const x = silence(len)
  const fill = (t) => 400 * 2.9 ** ((clamp(t, 0, 2.4) / 2.4) ** 1.2)
  const flow = (t) => smooth(t / 0.18) * smooth((2.35 - t) / 0.35)
  for (let k = 0; k < 900; k++) {
    const t = r() * 2.4
    if (r() > flow(t)) continue
    const f = fill(t) * 2 ** (r() ** 1.6 * 2.4) * r.range(0.8, 1.2)
    const tau = clamp(5.5 / f, 0.0016, 0.013)
    const b = silence(tau * 6)
    let ph = 0
    for (let i = 0; i < b.length; i++) {
      const s = i / SR
      ph += (TAU * f * (1 + 0.09 * (s / tau))) / SR
      b[i] = Math.sin(ph) * Math.exp(-s / tau) * Math.min(1, s / 0.0006)
    }
    add(x, b, t, r.range(0.1, 1) ** 2 * (700 / f) ** 0.4 * 0.45)
  }
  // The stream shivers; a steady hiss sounds like a gas leak.
  const shiver = lp(noise(x.length, r), 14)
  const jet = shape(noise(x.length, r), (t) => flow(t) * (0.75 + 14 * shiver[Math.min(x.length - 1, secs(t))]))
  add(x, sweepBp(Float64Array.from(jet), fill, 7), 0, 2)
  add(x, sweepBp(Float64Array.from(jet), (t) => fill(t) * 2.9, 6), 0, 0.7)
  add(x, hp(lp(jet, 6500), 2500), 0, 0.1)
  for (const [t, f, g] of [[2.46, 1050, 0.55], [2.66, 1290, 0.3]]) {
    const drip = silence(0.09)
    for (let i = 0; i < drip.length; i++) {
      const s = i / SR
      drip[i] = Math.sin(TAU * (f * s + f * 2.2 * s * s)) * Math.exp(-s / 0.018) * Math.min(1, s / 0.001)
    }
    add(x, drip, t, g)
  }
  lp(x, 8500)
  return finish(inRoom(x, 0.1), { loud: -23, fade: 0.15 })
}

function tv(on) {
  const r = rng(on ? 81 : 82)
  const x = silence(on ? 0.75 : 0.5)
  add(x, strike(0.2, [[0.002, 0.5, 0.6], [0.012, 0.25, 0.5]], tuned(ROCKER, 0.8), r), 0, 0.35)
  // A set's soft chime: a fifth up for on, the same fifth down for off.
  const tones = on ? [[0.07, 587.33], [0.17, 880]] : [[0.03, 880], [0.12, 587.33]]
  for (const [t0, f] of tones) {
    const tone = silence(0.42)
    for (let i = 0; i < tone.length; i++) {
      const t = i / SR
      tone[i] = (Math.sin(TAU * f * t) + 0.16 * Math.sin(TAU * 2 * f * t) + 0.05 * Math.sin(TAU * 3 * f * t)) * smooth(t / 0.012) * Math.exp(-t / 0.085)
    }
    add(x, tone, t0, 0.32)
  }
  return finish(inRoom(x, 0.12), { loud: -22, ceiling: -4, fade: 0.1 })
}

function curtain() {
  const r = rng(91)
  const x = silence(1.25)
  const pull = (t) => smooth(t / 0.28) * smooth((1.02 - t) / 0.5)
  // Cloth is noise that keeps catching: its loudness flickers, brighter when faster.
  const flick = lp(noise(x.length, r), 45)
  const cloth = shape(noise(x.length, r), (t) => pull(t) * (0.25 + Math.min(2.2, Math.abs(flick[Math.min(x.length - 1, secs(t))]) * 26)))
  add(x, sweepBp(Float64Array.from(cloth), (t) => 900 + 1500 * pull(t), 0.8), 0, 0.6)
  add(x, hp(lp(cloth, 7500), 3000), 0, 0.12)
  // Gliders bunching up along the rail.
  const ticks = Array.from({ length: 13 }, (_, i) => [0.1 + 0.78 * (i / 12) ** 0.8 + r.range(-0.012, 0.012), r.range(0.25, 0.6), 0.8])
  add(x, strike(1.2, ticks, [[1650, 0.007, 0.6], [2900, 0.006, 0.6], [4700, 0.005, 0.4]], r), 0, 0.22)
  return finish(inRoom(x, 0.14), { loud: -24, fade: 0.12 })
}

function plush() {
  const r = rng(101)
  const x = silence(0.62)
  // The squeaker is a reed: it speaks on the squeeze and again, lower, on release.
  const reed = (dur, pitch) => {
    const y = silence(dur)
    const breath = bp(noise(y.length, r), 2300, 1)
    let ph = 0
    for (let i = 0; i < y.length; i++) {
      const u = i / y.length
      ph += (TAU * (pitch(u) + 14 * r.bi())) / SR
      const buzz = Math.sin(ph) + 0.55 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph) + 0.16 * Math.sin(4 * ph) + 0.1 * Math.sin(5 * ph)
      y[i] = (buzz + breath[i] * 0.9) * smooth(u / 0.12) * smooth((1 - u) / 0.35)
    }
    return y
  }
  add(x, reed(0.17, (u) => 1020 + 560 * Math.sin(Math.PI * Math.min(1, u * 0.75)) ), 0.035, 0.5)
  add(x, reed(0.14, (u) => 1120 - 300 * u), 0.265, 0.26)
  biquad(x, 'peak', 2600, 1.2, 4)
  lp(x, 6500, 0.7)
  const fur = shape(bp(noise(x.length, r), 700, 0.6), (t) => 0.22 * (smooth(t / 0.04) * Math.exp(-t / 0.08) + 0.6 * smooth((t - 0.24) / 0.04) * Math.exp(-Math.max(0, t - 0.24) / 0.09)))
  add(x, fur, 0)
  return finish(inRoom(x, 0.1), { loud: -22, fade: 0.06 })
}

/** One bubble: a sine that rises as it nears the surface. */
function bubble(f, tau, rise = 0.09) {
  const b = silence(tau * 6)
  let ph = 0
  for (let i = 0; i < b.length; i++) {
    const t = i / SR
    ph += (TAU * f * (1 + rise * (t / tau))) / SR
    b[i] = Math.sin(ph) * Math.exp(-t / tau) * Math.min(1, t / 0.001)
  }
  return b
}

/** A teapot coming to the simmer: a few fat bubbles, then many, and the lid starting to tick. */
function moka() {
  const r = rng(131)
  const len = 3
  const x = silence(len)
  const heat = (t) => (0.3 + 0.7 * smooth(t / 1.7)) * smooth(t / 0.08) * smooth((2.85 - t) / 0.8)
  // Bubbles come in little runs, not as rain.
  const runs = lp(noise(x.length, r), 5)
  const top = peakOf([runs])
  for (let k = 0; k < 420; k++) {
    const t = r() * 2.8
    if (r() > heat(t) * (0.35 + 0.65 * Math.abs(runs[secs(t)]) / top)) continue
    const f = 260 * 2 ** (r() ** 1.3 * 2.3)
    add(x, bubble(f, clamp(9 / f, 0.006, 0.026), 0.14), t, r.range(0.2, 1) ** 2 * (400 / f) ** 0.3 * 0.6)
  }
  // The first bubble answers the click.
  add(x, bubble(430, 0.02, 0.16), 0.02, 0.5)
  const water = shape(noise(x.length, r), heat)
  add(x, bp(Float64Array.from(water), 620, 1.6), 0, 0.16)
  // Steam, only once it is properly going.
  add(x, shape(lp(hp(water, 2200), 5200), (t) => smooth((t - 0.7) / 1.3)), 0, 0.05)
  const lid = Array.from({ length: 9 }, () => [r.range(1.1, 2.4), r.range(0.15, 0.5), 0.6]).sort((a, b) => a[0] - b[0])
  add(x, strike(len, lid, [[1870, 0.02, 0.4], [2950, 0.016, 0.4], [4300, 0.01, 0.25]], r, 0.2), 0, 0.12)
  lp(x, 6500)
  return finish(inRoom(x, 0.12), { loud: -25, fade: 0.2 })
}

/** Hand grinder: beans cracking between burrs, in time with the arm going round. */
function grinder() {
  const r = rng(141)
  const len = 2.5
  const x = silence(len)
  const turns = 2.1
  // Pulling is quicker than pushing, so every turn has a strong half.
  const effort = (t) => (0.12 + 0.88 * (0.5 - 0.5 * Math.cos(TAU * turns * t + 0.8)) ** 1.6) * smooth(t / 0.05) * smooth((2.4 - t) / 0.35)
  for (let k = 0; k < 1100; k++) {
    const t = r() * 2.4
    const push = effort(t)
    if (r() > push) continue
    const big = r() < 0.07
    const f = big ? r.range(420, 900) : 900 * 2 ** (r() * 1.7)
    const tau = big ? 0.007 : r.range(0.0012, 0.003)
    const crumb = bp(noise(secs(tau * 7), r), f, big ? 1.6 : 1.2)
    add(x, shape(crumb, (s) => Math.min(1, s / 0.0004) * Math.exp(-s / tau)), t, (big ? 1.5 : 0.75) * r.range(0.2, 1) ** 2 * (0.4 + 0.6 * push))
  }
  // The burrs rubbing, and the wooden box they sit in.
  const rub = shape(noise(x.length, r), effort)
  add(x, bp(Float64Array.from(rub), 330, 1.4), 0, 0.22)
  add(x, bp(rub, 1500, 0.9), 0, 0.05)
  lp(lp(x, 4800, 0.6), 7000, 0.6)
  return finish(inRoom(x, 0.12), { loud: -24, fade: 0.12 })
}

/** A drum turning for as long as it does in the room, washing lifted and dropped. */
function washer() {
  const r = rng(151)
  const len = 7
  const x = silence(len)
  const run = (t) => smooth(t / 0.75) * smooth((6.9 - t) / 1.6)
  // The motor climbs to speed and sinks again.
  let ph = 0
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    const g = run(t)
    ph += (TAU * (62 + 58 * g)) / SR
    x[i] = 0.013 * g * (Math.sin(ph) + 0.9 * Math.sin(2 * ph + 1) + 0.7 * Math.sin(4 * ph + 2) + 0.3 * Math.sin(7 * ph))
  }
  const turn = 0.92
  // Water carried round with the drum: a soft wash, once a turn.
  const wash = shape(noise(x.length, r), (t) => run(t) * (0.45 + 0.55 * Math.sin((TAU * t) / turn) ** 2))
  add(x, sweepBp(Float64Array.from(wash), (t) => 620 + 260 * Math.sin((TAU * t) / turn), 0.9), 0, 0.085)
  add(x, lp(hp(wash, 1500), 3200), 0, 0.018)
  for (let t = 0.55; t < 6.2; t += turn / 2) {
    // Wet cloth lands flat: no attack to speak of, a low body and a slap of fabric.
    const at = t + r.range(-0.06, 0.06)
    const v = run(at) * r.range(0.5, 1)
    const thud = silence(0.32)
    const slap = bp(noise(thud.length, r), r.range(480, 820), 0.8)
    const f = r.range(88, 116)
    for (let i = 0; i < thud.length; i++) {
      const s = i / SR
      thud[i] = smooth(s / 0.014) * (0.3 * Math.sin(TAU * f * s * (1 - 0.35 * s)) * Math.exp(-s / 0.06) + 2.4 * slap[i] * Math.exp(-s / 0.045))
    }
    add(x, thud, at, 0.34 * v)
  }
  lp(x, 4200)
  return finish(inRoom(x, 0.1), { loud: -25, fade: 0.3 })
}

/** The knob clicks round, the element and its fan come up warm and drift away. */
function oven() {
  const r = rng(161)
  const x = silence(2)
  add(x, strike(0.3, [[0.004, 0.3, 0.5], [0.024, 1, 0.8], [0.034, 0.3, 0.6]], tuned(ROCKER, 0.78), r, 0.8))
  const top = peakOf([x])
  const fan = bp(noise(x.length, r), 540, 0.7)
  for (let i = 0; i < x.length; i++) {
    const t = i / SR
    const g = smooth((t - 0.06) / 0.35) * smooth((1.95 - t) / 1.35)
    // 100 Hz and its multiples again: this is the same mains as the fridge.
    const p = TAU * 100 * t
    x[i] += top * g * (0.022 * Math.sin(p) + 0.03 * Math.sin(2 * p + 1) + 0.022 * Math.sin(3 * p + 2) + 0.018 * Math.sin(4 * p) + 0.012 * Math.sin(6 * p + 1) + 0.16 * fan[i])
  }
  return finish(inRoom(x, 0.12), { loud: -22.5, fade: 0.2 })
}

// ================================================================ room tone

/** Noise with the slope of distant traffic, as a loop. */
function hush(len, r, low, high) {
  const [x] = settled([noise(secs(len), r)], (y) => { hp(y, low); lp(y, high, 0.6); lp(y, high * 2.2, 0.6); biquad(y, 'low', 180, 0.7, 5) })
  return x
}

/** Slow swell made of whole cycles, so it closes on itself. */
const breathe = (len, terms) => (t) => terms.reduce((s, [cycles, depth, ph]) => s + depth * Math.sin((TAU * cycles * t) / len + ph), 1)

function roomEvening() {
  const len = 20
  const r = rng(111)
  const out = [0, 1].map((c) => {
    const x = shape(hush(len, r, 45, 420), breathe(len, [[2, 0.16, c], [5, 0.1, 2 + c], [9, 0.06, 4]]))
    // Air in the room itself, just enough that the hush is not muffled.
    add(x, hush(len, r, 500, 2600), 0, 0.09)
    return x
  })
  // Two cars, streets away, one each direction.
  for (const [t0, dir, g] of [[5.5, 1, 1], [14.2, -1, 0.65]]) {
    const n = secs(8)
    const car = bp(noise(n, r), 480, 0.7)
    for (let i = 0; i < n; i++) {
      const u = (i / n) * 2 - 1
      car[i] *= Math.exp(-u * u * 6) * smooth((1 - Math.abs(u)) / 0.2)
    }
    const side = (c) => (t) => 0.7 + 0.3 * dir * (c ? 1 : -1) * clamp((t - 4) / 3, -1, 1)
    out.forEach((x, c) => add(x, shape(Float64Array.from(car), side(c)), t0 - 4, g * 0.8, true))
  }
  // Mains, from the fridge in the next room: 100 Hz in Germany, 20 s is a whole number of cycles.
  for (const x of out) for (let i = 0; i < x.length; i++) {
    const p = (TAU * 100 * i) / SR
    x[i] += 0.0085 * Math.sin(p) + 0.005 * Math.sin(2 * p + 1) + 0.0022 * Math.sin(3 * p + 2)
  }
  return master(out, -34, -12)
}

/** One chirp: a gliding whistle. pts are [Hz at start, middle, end]. */
function chirp(dur, [a, b, c], rough = 0) {
  const x = silence(dur)
  let ph = 0
  for (let i = 0; i < x.length; i++) {
    const u = i / x.length
    const f = a * (1 - u) * (1 - 2 * u) + 4 * b * u * (1 - u) + c * u * (2 * u - 1)
    ph += (TAU * f * (1 + rough * Math.sin(TAU * 95 * (i / SR)))) / SR
    x[i] = (Math.sin(ph) + 0.06 * Math.sin(2 * ph)) * smooth(u / 0.18) * smooth((1 - u) / 0.4)
  }
  return x
}

function roomDay() {
  const len = 22
  const r = rng(121)
  const out = [0, 1].map((c) => {
    const x = shape(hush(len, r, 60, 700), breathe(len, [[2, 0.14, c * 1.3], [3, 0.12, 1], [7, 0.07, c]]))
    // Leaves: a lighter layer that comes and goes.
    add(x, shape(hush(len, r, 1400, 5200), breathe(len, [[3, 0.5, 2 + c * 0.6], [8, 0.25, c]])), 0, 0.1)
    return x
  })
  const birds = [0, 1].map(() => silence(len))
  const sing = (t, pan, g, notes) => {
    let u = t
    for (const [dur, pts, gap, rough] of notes) {
      const c = chirp(dur, pts.map((f) => f * r.range(0.985, 1.015)), rough)
      const v = g * r.range(0.8, 1)
      add(birds[0], c, u, v * Math.sqrt(0.5 - pan / 2), true)
      add(birds[1], c, u, v * Math.sqrt(0.5 + pan / 2), true)
      u += dur + gap
    }
  }
  // A great tit's see-saw, a sparrow under the eaves, a blackbird further off.
  const tit = (n) => Array.from({ length: n }, () => [[0.11, [4650, 4700, 4600], 0.045, 0], [0.13, [3550, 3600, 3500], 0.075, 0]]).flat()
  const sparrow = (n) => Array.from({ length: n }, () => [0.075, [3300, 4500, 2900], r.range(0.16, 0.42), 0.035])
  const blackbird = [[0.2, [2050, 2300, 2250], 0.05, 0], [0.16, [2700, 2450, 2500], 0.04, 0], [0.26, [1900, 2050, 1750], 0.07, 0.004], [0.09, [3900, 4600, 4100], 0.03, 0.02], [0.07, [4500, 5200, 4300], 0, 0.02]]
  sing(1.6, -0.55, 0.055, tit(3))
  sing(5.2, 0.6, 0.042, sparrow(4))
  sing(8.3, 0.25, 0.055, blackbird)
  sing(11.9, -0.5, 0.045, tit(4))
  sing(14.6, 0.65, 0.036, sparrow(3))
  sing(16.9, 0.2, 0.048, blackbird.slice(0, 3))
  sing(19.7, 0.6, 0.03, sparrow(5))
  const [wL, wR] = settled([birds[0].map((v, i) => v + birds[1][i])], (x) => reverb(x, { t60: 1.6, damp: 3200, pre: 0.03 }))
  out.forEach((x, c) => { for (let i = 0; i < x.length; i++) x[i] += birds[c][i] * 0.55 + (c ? wR : wL)[i] * 0.4 })
  return master(settled(out, (a, b) => { lp(a, 7000); lp(b, 7000) }), -34, -12)
}

// ---------------------------------------------------- the coffee game's own
//
// Loaded only by those who play it. The three loops are steady on purpose: how
// loud each is follows the hand (src/components/three/brew/sounds.ts).

/** Hand grinder, with somebody at the crank: the cracks of grinder(), without its beginning and end. */
function brewGrind() {
  const r = rng(201)
  const len = 2
  const x = silence(len)
  // Three turns, each with a strong half; whole ones, so it goes round.
  const push = (t) => 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(TAU * 1.5 * t)) ** 1.4
  for (let k = 0; k < 1300; k++) {
    const t = r() * len
    if (r() > push(t)) continue
    const big = r() < 0.06
    const f = big ? r.range(420, 900) : 900 * 2 ** (r() * 1.7)
    const tau = big ? 0.007 : r.range(0.0012, 0.003)
    const crumb = bp(noise(secs(tau * 7), r), f, big ? 1.6 : 1.2)
    add(x, shape(crumb, (s) => Math.min(1, s / 0.0004) * Math.exp(-s / tau)), t, (big ? 1.3 : 0.75) * r.range(0.2, 1) ** 2, true)
  }
  const [out] = settled([x], (y) => {
    const rub = shape(noise(y.length, rng(202)), (t) => push(t % len))
    y.set(add2(y, bp(rub, 330, 1.4), 0.2))
    return [lp(lp(y, 4800, 0.6), 7000, 0.6)]
  })
  return master([out, out], -27, -6)
}

/** A thin stream into something half full: pour(), going on for ever. */
function brewWater() {
  const r = rng(211)
  const len = 3
  const x = silence(len)
  for (let k = 0; k < 1150; k++) {
    const f = 620 * 2 ** (r() ** 1.6 * 2.4) * r.range(0.8, 1.2)
    const tau = clamp(5.5 / f, 0.0016, 0.011)
    add(x, bubble(f, tau, 0.09), r() * len, r.range(0.1, 1) ** 2 * (700 / f) ** 0.4 * 0.45, true)
  }
  const [out] = settled([x], (y) => {
    const hiss = noise(y.length / 2, rng(212))
    const twice = new Float64Array(y.length)
    twice.set(hiss); twice.set(hiss, y.length / 2)
    y.set(add2(y, bp(Float64Array.from(twice), 760, 5), 0.5))
    y.set(add2(y, hp(lp(twice, 6500), 2500), 0.045))
    return [lp(y, 8000)]
  })
  return master([out, out], -29, -6)
}

/** The kettle: a rumble with bubbles in it. */
function brewBoil() {
  const r = rng(221)
  const len = 3
  const x = silence(len)
  for (let k = 0; k < 520; k++) {
    const f = 240 * 2 ** (r() ** 1.3 * 2.2)
    add(x, bubble(f, clamp(9 / f, 0.006, 0.024), 0.14), r() * len, r.range(0.2, 1) ** 2 * (400 / f) ** 0.3 * 0.5, true)
  }
  const [out] = settled([x], (y) => {
    const one = noise(y.length / 2, rng(222))
    const water = new Float64Array(y.length)
    water.set(one); water.set(one, y.length / 2)
    y.set(add2(y, bp(Float64Array.from(water), 520, 1.2), 0.2))
    y.set(add2(y, lp(hp(water, 2200), 5200), 0.03))
    return [lp(y, 6000)]
  })
  return master([out, out], -31, -8)
}
const add2 = (a, b, gain) => a.map((v, i) => v + b[i] * gain)

/** One bean on another. */
function brewBean() {
  const r = rng(231)
  const x = strike(0.12, [[0.002, 1, 1], [0.021, 0.35, 0.8]], [[2350, 0.006, 0.8], [3900, 0.004, 0.5], [1250, 0.007, 0.5]], r, 0.5)
  return finish(lp(x, 9000), { loud: -27, fade: 0.03 })
}

/** A drop of coffee into coffee. */
function brewDrip() {
  const x = silence(0.16)
  add(x, bubble(880, 0.02, 0.5), 0.002, 0.8)
  add(x, bubble(1420, 0.012, 0.4), 0.045, 0.25)
  return finish(inRoom(x, 0.1), { loud: -29, fade: 0.05 })
}

/** Something put down on the worktop: wood under it, and glass or metal on top. */
function brewSet() {
  const r = rng(241)
  const x = strike(0.3, [[0.003, 1, 1], [0.05, 0.3, 0.7]], [[310, 0.03, 0.8], [690, 0.02, 0.7], [1840, 0.018, 0.4], [3300, 0.012, 0.25]], r, 0.25)
  return finish(inRoom(x, 0.12), { loud: -24, fade: 0.08 })
}

/** Paper being opened, and pressed against the cone. */
function brewPaper() {
  const r = rng(251)
  const len = 0.7
  const x = silence(len)
  for (let k = 0; k < 170; k++) {
    const t = 0.01 + r() ** 1.3 * 0.5
    const crease = bp(noise(secs(0.012), r), r.range(1500, 6500), 1.3)
    add(x, shape(crease, (s) => Math.min(1, s / 0.0005) * Math.exp(-s / 0.0025)), t, r.range(0.1, 1) ** 2)
  }
  add(x, shape(bp(noise(x.length, r), 2600, 0.8), (t) => smooth(t / 0.02) * smooth((0.55 - t) / 0.4)), 0, 0.12)
  return finish(lp(x, 8000), { loud: -28, fade: 0.1 })
}

// ================================================================ files

/** kbps by what shows: a click smears when starved of bits, dull noise does not. */
export const SOUNDS = {
  'boombox-loop': { make: boombox, loop: true, rate: 32000, kbps: 80 },
  'room-evening': { make: roomEvening, loop: true, rate: 24000, kbps: 48 },
  'room-day': { make: roomDay, loop: true, rate: 24000, kbps: 48 },
  'lamp-chain-on': { make: () => pullChain(true), kbps: 128 },
  'lamp-chain-off': { make: () => pullChain(false), kbps: 128 },
  'lamp-rocker-on': { make: () => rocker(true), kbps: 128 },
  'lamp-rocker-off': { make: () => rocker(false), kbps: 128 },
  'lamp-foot-on': { make: () => footSwitch(true), kbps: 128 },
  'lamp-foot-off': { make: () => footSwitch(false), kbps: 128 },
  'lamp-cord-on': { make: () => cordSwitch(true), kbps: 128 },
  'lamp-cord-off': { make: () => cordSwitch(false), kbps: 128 },
  'tape-play': { make: tapePlay, kbps: 96 },
  'tape-stop': { make: tapeStop, kbps: 96 },
  'tape-swap': { make: tapeSwap, rate: 32000, kbps: 64 },
  'tape-open': { make: tapeOpen, rate: 32000, kbps: 64 },
  'tape-shut': { make: tapeShut, rate: 32000, kbps: 64 },
  medal: { make: medal, kbps: 80 },
  pour: { make: pour, kbps: 64 },
  'tv-on': { make: () => tv(true), kbps: 80 },
  'tv-off': { make: () => tv(false), kbps: 80 },
  curtain: { make: curtain, kbps: 64 },
  plush: { make: plush, kbps: 80 },
  moka: { make: moka, rate: 24000, kbps: 40 },
  grinder: { make: grinder, rate: 24000, kbps: 56 },
  washer: { make: washer, rate: 24000, kbps: 32 },
  oven: { make: oven, rate: 24000, kbps: 40 },
  'brew-grind': { make: brewGrind, loop: true, rate: 24000, kbps: 48 },
  'brew-water': { make: brewWater, loop: true, rate: 24000, kbps: 48 },
  'brew-boil': { make: brewBoil, loop: true, rate: 24000, kbps: 40 },
  'brew-bean': { make: brewBean, kbps: 80 },
  'brew-drip': { make: brewDrip, kbps: 64 },
  'brew-set': { make: brewSet, kbps: 80 },
  'brew-paper': { make: brewPaper, kbps: 64 },
}

function encode(name, channels, { loop, rate = SR, kbps }) {
  const n = channels[0].length
  const pad = loop ? secs(LOOP_PAD) : 0
  const pcm = new Float32Array((n + pad * 2) * channels.length)
  for (let i = 0; i < n + pad * 2; i++) channels.forEach((c, k) => { pcm[i * channels.length + k] = c[(i - pad + n) % n] })
  const file = join(OUT, `${name}.mp3`)
  const run = spawnSync('ffmpeg', [
    '-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', String(channels.length), '-i', '-',
    '-ar', String(rate), '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-compression_level', '0', '-joint_stereo', '1',
    '-map_metadata', '-1', '-id3v2_version', '0', '-fflags', '+bitexact', file,
  ], { input: Buffer.from(pcm.buffer) })
  if (run.status !== 0) throw new Error(`ffmpeg failed on ${name}: ${run.error ?? run.stderr}`)
  return statSync(file).size
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wanted = process.argv.slice(2)
  const unknown = wanted.filter((n) => !SOUNDS[n])
  if (unknown.length) throw new Error(`No such sound: ${unknown.join(', ')}. There is: ${Object.keys(SOUNDS).join(', ')}`)
  mkdirSync(OUT, { recursive: true })
  for (const [name, spec] of Object.entries(SOUNDS)) {
    if (wanted.length && !wanted.includes(name)) continue
    const channels = spec.make()
    const size = encode(name, channels, spec)
    console.log(`${name.padEnd(16)} ${(channels[0].length / SR).toFixed(2).padStart(6)} s ${(size / 1024).toFixed(1).padStart(7)} KB`)
  }
}
