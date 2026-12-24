/**
 * Measures what make-sounds.mjs wrote, because a diff of audio says nothing.
 *
 *   node scripts/make-sounds.check.mjs [--pictures <dir>]
 *
 * Everything is measured on the decoded MP3s, i.e. what a visitor gets: level,
 * clipping, DC, spectrum, loop joins, and whether the drums, bass and chords
 * that come out are the ones written in the score. The score itself is checked
 * against the harmony. --pictures also draws a spectrogram and a waveform of
 * each file. Exits non-zero if anything is out of bounds.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BAR, BARS, BASS, CHANGES, CHORDS, DRUMS, FLUTE, LEVELS, LOOP, LOOP_PAD, OUT, SOUNDS, VIBES,
  at, chordAt, lufs, punch, stems,
} from './make-sounds.mjs'

const SR = 44100
/** All of them; nobody loads more than what they touch, and brew-* only with the coffee game. */
const MAX_TOTAL_KB = 1030
/** Sounds that ease in on purpose, and by when they must be heard (seconds). */
const SWELLS = { curtain: 0.12, pour: 0.12, washer: 0.6 }
let failures = 0
const report = (ok, text) => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${text}`) }
const dB = (x) => 20 * Math.log10(x + 1e-12)
const fix = (x, d = 1) => x.toFixed(d)
const rms = (x, a = 0, b = x.length) => { let e = 0; for (let i = a; i < b; i++) e += x[i] * x[i]; return Math.sqrt(e / (b - a)) }
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
/** The dullest a sound may be: share of energy above 500 Hz, or laptops play nothing. */
const MIN_BRIGHT = 0.25
const pc = (m) => ((m % 12) + 12) % 12

const file = (name) => join(OUT, `${name}.mp3`)
function decode(name, rate = SR) {
  const ch = SOUNDS[name].loop ? 2 : 1
  const run = spawnSync('ffmpeg', ['-v', 'error', '-i', file(name), '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
  if (run.status !== 0) throw new Error(`cannot decode ${name}: ${run.stderr}`)
  const all = new Float32Array(run.stdout.buffer.slice(run.stdout.byteOffset, run.stdout.byteOffset + run.stdout.byteLength))
  return Array.from({ length: ch }, (_, c) => Float64Array.from({ length: all.length / ch }, (_, i) => all[i * ch + c]))
}
function ebur(name) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file(name), '-af', 'ebur128=peak=true', '-f', 'null', '-'])
  const s = String(stderr); const tail = s.slice(s.lastIndexOf('Summary'))
  const get = (re) => Number(tail.match(re)?.[1])
  return { i: get(/I:\s+(-?[\d.]+)/), lra: get(/LRA:\s+(-?[\d.]+)/), tp: get(/Peak:\s+(-?[\d.]+)/) }
}

function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    for (let k = 0; k < len / 2; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len)
      for (let i = k; i < n; i += len) {
        const j = i + len / 2
        const a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c
        re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b
      }
    }
  }
}
/**
 * What roomAudio.ts does after decoding. The two ends are the same audio, but
 * each was compressed separately, so fade one into the other over 30 ms.
 */
function mend(c, a, b) {
  const n = Math.round(0.03 * SR)
  for (let i = 1; i <= n; i++) c[b - i] += (c[a - i] - c[b - i]) * (1 - (i - 1) / n)
}
/** Mean power spectrum of x between two samples. */
function spectrum(x, from = 0, to = x.length, size = 8192) {
  const P = new Float64Array(size / 2)
  let frames = 0
  for (let s = from; s + size <= Math.max(to, from + size); s += size / 2, frames++) {
    const re = new Float64Array(size), im = new Float64Array(size)
    for (let i = 0; i < size; i++) re[i] = (x[s + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
    fft(re, im)
    for (let k = 0; k < size / 2; k++) P[k] += re[k] * re[k] + im[k] * im[k]
  }
  return P.map((v) => v / frames)
}
const BANDS = [[20, 60], [60, 120], [120, 250], [250, 500], [500, 1000], [1000, 2000], [2000, 4000], [4000, 8000], [8000, 16000]]
function balance(x) {
  const P = spectrum(x)
  const e = BANDS.map(([lo, hi]) => { let s = 0; for (let k = Math.ceil((lo * 8192) / SR); k < (hi * 8192) / SR; k++) s += P[k]; return s })
  const sum = e.reduce((a, b) => a + b, 0)
  return e.map((v) => 10 * Math.log10(v / sum + 1e-12))
}

// ------------------------------------------------------------------ the score
console.log('\nScore')
{
  const wrong = []
  const flat = BASS.flatMap((bar, b) => bar.map(([s, m, len]) => ({ b, s, m, len })))
  flat.forEach((n, i) => {
    const chord = chordAt(n.b, n.s)
    const changesHere = CHANGES[n.b].some(([, from]) => from === n.s)
    if (changesHere && pc(n.m) !== chord.root) wrong.push(`bar ${n.b + 1}: ${NAMES[pc(n.m)]} under a new chord`)
    if (chord.tones.includes(pc(n.m))) return
    // Anything outside the chord must be a passing note: step to the next one.
    const next = flat[(i + 1) % flat.length]
    const step = Math.min(pc(next.m - n.m), pc(n.m - next.m))
    if (step > 2 || step === 0) wrong.push(`bar ${n.b + 1} step ${n.s}: ${NAMES[pc(n.m)]} goes nowhere`)
  })
  report(!wrong.length, `bass: roots on every change, passing notes resolve by step ${wrong.join('; ')}`)
}
for (const [name, line] of [['vibes', VIBES], ['flute', FLUTE]]) {
  const wrong = []
  let notes = 0, inChord = 0
  line.forEach((bar, b) => bar.forEach(([s, m, len]) => {
    notes++
    const chord = chordAt(b, s)
    const ok = chord.tones.includes(pc(m))
    if (ok) inChord++
    if (!chord.scale.includes(pc(m)) && !ok) wrong.push(`bar ${b + 1} step ${s}: ${NAMES[pc(m)]} outside the scale`)
    if (len >= 3 && !ok) wrong.push(`bar ${b + 1} step ${s}: long ${NAMES[pc(m)]} is not a chord tone`)
    // A semitone above a sounding chord note grates; over the altered chord it is the point.
    if (len >= 3 && chord !== CHORDS.G7alt && chord.notes.some((c) => m - c > 0 && pc(m - c) === 1)) wrong.push(`bar ${b + 1} step ${s}: ${NAMES[pc(m)]} a semitone over the chord`)
  }))
  report(!wrong.length, `${name}: ${notes} notes, ${inChord} chord tones, long notes all consonant ${wrong.join('; ')}`)
}
{
  const seq = CHANGES.flat().map(([n]) => CHORDS[n].notes)
  const moves = seq.map((v, i) => v.reduce((s, m, k) => s + Math.abs(seq[(i + 1) % seq.length][k] - m), 0) / 4)
  report(Math.max(...moves) <= 3.5, `voice leading: ${fix(moves.reduce((a, b) => a + b) / moves.length)} semitones per voice per change, largest ${fix(Math.max(...moves))} (loop point ${fix(moves.at(-1))})`)
}

// ------------------------------------------------------------------ the stems
console.log('\nParts, as mixed (before reverb and tape)')
{
  const s = stems()
  const G = LEVELS
  const lv = (chans, g) => lufs(chans.map((c) => c.map((v) => v * g)))
  const rows = {
    keys: lv([s.keysL, s.keysR], G.keys), bass: lv([s.bass, s.bass], G.bass), vibes: lv([s.vibes, s.vibes], G.vibes),
    flute: lv([s.flute, s.flute], G.flute), pad: lv([s.padL, s.padR], G.pad), kick: lv([s.kick, s.kick], G.kick),
    snare: lv([s.snare, s.snare], G.snare), hats: lv([s.hats, s.hats], G.hats), shaker: lv([s.shaker, s.shaker], G.shaker),
  }
  for (const [k, v] of Object.entries(rows)) console.log(`        ${k.padEnd(8)} ${fix(v)} LUFS   ${fix(v - rows.vibes)} against the tune`)
}

// ------------------------------------------------------------------ each file
console.log('\nFiles\n        name              KB      s   LUFS  punch  true pk      DC   starts')
let total = 0
const decoded = {}
for (const name of Object.keys(SOUNDS)) {
  const kb = statSync(file(name)).size / 1024
  total += kb
  const x = (decoded[name] = decode(name))
  const e = ebur(name)
  const dc = Math.max(...x.map((c) => Math.abs(c.reduce((a, b) => a + b, 0) / c.length)))
  const p = Math.max(...x.map((c) => c.reduce((a, b) => Math.max(a, Math.abs(b)), 0)))
  const first = x[0].findIndex((v) => Math.abs(v) > p * 0.05) / SR
  const loop = SOUNDS[name].loop
  const ok = e.tp <= -1 && dc < 0.001 && (loop || first < (SWELLS[name] ?? 0.06))
  report(ok, `${name.padEnd(16)} ${fix(kb).padStart(6)} ${fix(x[0].length / SR, 2).padStart(6)} ${fix(e.i).padStart(6)} ${(loop ? '-' : fix(punch(x[0]))).padStart(6)} ${fix(e.tp).padStart(8)} ${dc.toFixed(5).padStart(8)} ${loop ? '' : `${fix(first * 1000, 0)} ms`.padStart(7)}`)
}
report(total <= MAX_TOTAL_KB, `total ${fix(total)} KB of ${MAX_TOTAL_KB}`)
report(statSync(file('boombox-loop')).size <= 500 * 1024, 'boombox loop under 500 KB')
console.log(`\nSpectrum, dB of total      ${BANDS.map(([lo]) => String(lo).padStart(6)).join('')} Hz up`)
for (const [name, x] of Object.entries(decoded)) console.log(`        ${name.padEnd(18)} ${balance(x[0]).map((v) => fix(Math.max(v, -99), 0).padStart(6)).join('')}`)

for (const [name, x] of Object.entries(decoded)) {
  const bright = balance(x[0]).slice(4).reduce((a, v) => a + 10 ** (v / 10), 0)
  if (!SOUNDS[name].loop && bright < MIN_BRIGHT) report(false, `${name}: only ${fix(100 * bright, 0)}% of it is above 500 Hz`)
}

// ------------------------------------------------------------------ the loops
console.log('\nLoop joins')
for (const [name, spec] of Object.entries(SOUNDS)) {
  if (!spec.loop) continue
  const len = Math.round(decoded[name][0].length / SR - LOOP_PAD * 2)
  // Decoders disagree about the encoder's padding; try none, and all of it.
  for (const shift of [0, 1105 / spec.rate]) {
    let jump = 0, typical = 0, twin = 0
    for (const c of decoded[name]) {
      const a = Math.round((LOOP_PAD - shift) * SR), b = a + len * SR, w = Math.round(0.04 * SR)
      mend(c, a, b)
      jump = Math.max(jump, Math.abs(c[a] - c[b - 1]))
      for (let i = b - 2000; i < b; i++) typical = Math.max(typical, Math.abs(c[i] - c[i - 1]))
      // The audio around the end should be the audio around the start.
      let e = 0, d = 0
      for (let i = -w; i < w; i++) { e += c[a + i] ** 2; d += (c[a + i] - c[b + i]) ** 2 }
      twin = Math.max(twin, Math.sqrt(d / e))
    }
    report(jump <= typical * 1.2 && twin < 0.45, `${name.padEnd(14)} padding ${fix(shift * 1000, 0).padStart(2)} ms: step at join ${jump.toFixed(5)}, largest nearby ${typical.toFixed(5)}; ends differ by ${fix(dB(twin))} dB`)
  }
  const c = decoded[name][0]
  const per = Array.from({ length: Math.floor(c.length / SR) }, (_, s) => dB(rms(c, s * SR, (s + 1) * SR)))
  console.log(`        ${name.padEnd(14)} level by second, spread ${fix(Math.max(...per) - Math.min(...per))} dB`)
}
const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../src/utils/roomAudio.ts'), 'utf8')
report(src.includes(`LOOP_PAD = ${LOOP_PAD}`), 'roomAudio.ts uses the same LOOP_PAD')
for (const name of Object.keys(SOUNDS)) if (!src.includes(`'${name}'`) && !new RegExp(`\\b${name}:`).test(src)) report(false, `roomAudio.ts does not know ${name}`)

// ------------------------------------------------------------------ does the recording play the score?
console.log('\nBoombox, heard back')
{
  const [l, r] = decoded['boombox-loop']
  const mono = l.map((v, i) => (v + r[i]) / 2)
  const t0 = LOOP_PAD
  // Onsets: sharpest rise of high-band (snare) and low-band (kick) energy near each written hit.
  const flux = (lo, hi) => {
    const size = 512, hop = 64, frames = Math.floor((mono.length - size) / hop)
    const env = new Float64Array(frames)
    for (let f = 0; f < frames; f++) {
      const re = new Float64Array(size), im = new Float64Array(size)
      for (let i = 0; i < size; i++) re[i] = mono[f * hop + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
      fft(re, im)
      for (let k = Math.ceil((lo * size) / SR); k < (hi * size) / SR; k++) env[f] += Math.hypot(re[k], im[k])
    }
    const rise = (f) => (env[f] ?? 0) - (env[f - 4] ?? 0)
    return (t) => {
      let best = -1, where = 0
      for (let f = Math.round(((t - 0.05) * SR) / hop); f < ((t + 0.06) * SR) / hop; f++) if (rise(f) > best) { best = rise(f); where = (f * hop + size / 2 - hop * 2) / SR }
      return where - t
    }
  }
  const measure = (label, part, seek, tol) => {
    const off = []
    DRUMS.forEach((bar, b) => [...(bar[part] ?? '')].forEach((c, s) => { if ('Xx'.includes(c)) off.push(seek(t0 + at(b, s)) * 1000) }))
    const mean = off.reduce((a, v) => a + v, 0) / off.length
    const sd = Math.sqrt(off.reduce((a, v) => a + (v - mean) ** 2, 0) / off.length)
    report(sd < tol, `${label}: ${off.length} written hits found, ${fix(mean)} ms from the grid on average, spread ${fix(sd)} ms`)
  }
  measure('kick', 'kick', flux(40, 180), 14)
  measure('snare', 'snare', flux(1500, 7000), 8)

  // Bass: is each held note at its written pitch? Its second harmonic is clear of the kick.
  const cents = []
  BASS.forEach((bar, b) => bar.forEach(([step, m, len]) => {
    if (len < 3) return
    const from = Math.round((t0 + at(b, step) + 0.1) * SR), n = Math.round((len * 0.18 - 0.12) * SR)
    const want = 2 * 440 * 2 ** ((m - 69) / 12)
    let best = 0, where = 0
    for (let c = -80; c <= 80; c += 4) {
      const w = (2 * Math.PI * want * 2 ** (c / 1200)) / SR
      let re = 0, im = 0
      for (let i = 0; i < n; i++) { const h = (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) * mono[from + i]; re += h * Math.cos(w * i); im += h * Math.sin(w * i) }
      const e = Math.hypot(re, im)
      if (e > best) { best = e; where = c }
    }
    cents.push(where)
  }))
  const off = cents.map(Math.abs).sort((a, b) => a - b)
  report(off[Math.floor(off.length / 2)] <= 12 && off.filter((c) => c > 40).length <= off.length * 0.15,
    `bass: ${off.length} held notes, median ${off[Math.floor(off.length / 2)]} cents from written, ${off.filter((c) => c > 40).length} over 40 (tape wobble is part of it)`)

  // Which chord is sounding? Fold the spectrum to pitch classes and compare with every chord in the tune.
  let right = 0, tries = 0
  const heard = []
  CHANGES.forEach((bar, b) => bar.forEach(([name, from], i) => {
    const to = bar[i + 1]?.[1] ?? 16
    const P = spectrum(mono, Math.round((t0 + at(b, from) + 0.05) * SR), Math.round((t0 + at(b, to)) * SR), 16384)
    const chroma = new Float64Array(12)
    for (let k = 1; k < 8192; k++) {
      const f = (k * SR) / 16384
      if (f < 130 || f > 900) continue
      const m = 69 + 12 * Math.log2(f / 440)
      if (Math.abs(m - Math.round(m)) < 0.35) chroma[pc(Math.round(m))] += Math.sqrt(P[k])
    }
    const norm = Math.hypot(...chroma)
    const score = (c) => c.tones.reduce((s, t, k) => s + chroma[t] * (k < 4 ? 1 : 0.8), 0) / norm / Math.sqrt(c.tones.reduce((s, _, k) => s + (k < 4 ? 1 : 0.64), 0))
    const rank = Object.entries(CHORDS).sort((p, q) => score(q[1]) - score(p[1])).map(([n]) => n)
    tries++
    if (rank.slice(0, 2).includes(name)) right++
    heard.push(`${name}${rank[0] === name ? '' : `(${rank[0]})`}`)
  }))
  report(right / tries >= 0.8, `chords: the written one is first or second guess for ${right} of ${tries}: ${heard.join(' ')}`)

  const bars = Array.from({ length: BARS }, (_, b) => dB(rms(mono, Math.round((t0 + b * BAR) * SR), Math.round((t0 + (b + 1) * BAR) * SR))))
  console.log(`        level by bar: ${bars.map((v) => fix(v)).join(' ')}`)
  const side = l.map((v, i) => (v - r[i]) / 2)
  console.log(`        stereo: side is ${fix(dB(rms(side) / rms(mono)))} dB against mid; crest factor ${fix(dB(mono.reduce((p, v) => Math.max(p, Math.abs(v)), 0) / rms(mono)))} dB`)
  // Laptop speakers: how much is left above 200 Hz?
  const e = balance(mono).map((v) => 10 ** (v / 10))
  console.log(`        above 250 Hz: ${fix(100 * e.slice(3).reduce((a, b) => a + b, 0), 0)}% of the energy; loop ${LOOP} s`)
}

const pics = process.argv.indexOf('--pictures')
if (pics > 0) {
  const dir = process.argv[pics + 1]
  mkdirSync(dir, { recursive: true })
  for (const name of Object.keys(SOUNDS)) {
    const top = SOUNDS[name].loop ? 13000 : 16000
    spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file(name), '-lavfi',
      `[0:a]aresample=44100,aformat=channel_layouts=mono,asplit[a][b];[a]showspectrumpic=s=1400x500:legend=1:scale=log:fscale=lin:stop=${top}:drange=100[s];[b]showwavespic=s=1682x200:colors=white[w];[s][w]vstack`, '-frames:v', '1', join(dir, `${name}.png`)])
  }
  console.log(`\nPictures in ${dir}`)
}
console.log(failures ? `\n${failures} problem(s)` : '\nAll good')
process.exit(failures ? 1 : 0)
