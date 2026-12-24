/**
 * Sound for the 3D flat: lamp clicks, the boombox, a little room tone. Plain
 * Web Audio with no framework in it, so a click handler can just call play().
 *
 *   play('lamp-rocker-on', { pan: -0.3 });
 *   play('tape-play'); startLoop('boombox-loop');
 *   play('tape-stop'); stopLoop('boombox-loop');
 *
 * Nothing makes a sound, or is even downloaded, until the visitor has done
 * something, and loops only start in answer to a click (see startLoop). Every
 * call is safe on the server, without Web Audio and with the sound off: it
 * simply does nothing.
 *
 * The files are made by scripts/make-sounds.mjs.
 */

/** Shared with the travel cue (TravelSound.tsx), so there is one mute, not two. */
const STORAGE_KEY = 'travel-sound-muted';

/**
 * Loop files carry this much of themselves before and after the loop, because
 * browsers disagree about removing MP3 encoder padding. Must match LOOP_PAD in
 * scripts/make-sounds.mjs.
 */
const LOOP_PAD = 0.2;

/** Loops: length in seconds and level. `tape` runs up to speed and down again. */
const LOOPS = {
  'boombox-loop': { length: 48, gain: 0.5, fade: 0.35, tape: true },
  'room-evening': { length: 20, gain: 0.6, fade: 2.5, tape: false },
  'room-day': { length: 22, gain: 0.6, fade: 2.5, tape: false },
  'brew-grind': { length: 2, gain: 0.8, fade: 0.15, tape: false },
  'brew-water': { length: 3, gain: 0.6, fade: 0.2, tape: false },
  'brew-boil': { length: 3, gain: 0.5, fade: 0.4, tape: false },
};

/** One-shots and their level. The files are already matched to each other. */
const SHOTS = {
  'lamp-chain-on': 0.8,
  'lamp-chain-off': 0.8,
  'lamp-rocker-on': 0.8,
  'lamp-rocker-off': 0.8,
  'lamp-foot-on': 0.8,
  'lamp-foot-off': 0.8,
  'lamp-cord-on': 0.8,
  'lamp-cord-off': 0.8,
  'tape-play': 0.8,
  'tape-stop': 0.8,
  'tape-swap': 0.8,
  'tape-open': 0.8,
  'tape-shut': 0.8,
  medal: 0.7,
  pour: 0.8,
  'tv-on': 0.6,
  'tv-off': 0.6,
  curtain: 0.8,
  plush: 0.6,
  moka: 0.8,
  grinder: 0.7,
  washer: 0.8,
  oven: 0.8,
  'brew-bean': 0.5,
  'brew-drip': 0.5,
  'brew-set': 0.7,
  'brew-paper': 0.7,
};

export type LoopName = keyof typeof LOOPS;
export type ShotName = keyof typeof SHOTS;
export type SoundName = LoopName | ShotName;

/** A click this late no longer belongs to the lamp that was switched. */
const TOO_LATE_MS = 400;
/** How long after a click a loop may still be started because of it. */
const GESTURE_MS = 5000;

type Graph = { ctx: AudioContext; master: GainNode; music: AnalyserNode };
type Playing = { source: AudioBufferSourceNode; gain: GainNode; startedAt: number; offset: number };

let graph: Graph | null = null;
let unavailable = false;
let watching = false;
let muted = false;
/** The choice itself, for browsers that refuse localStorage. */
let chosen = false;
let storageWorks = true;
let restTimer = 0;
let lastGesture = -Infinity;

const bytes = new Map<SoundName, Promise<ArrayBuffer>>();
const buffers = new Map<SoundName, Promise<AudioBuffer | null>>();
/** Loops that should be on, with their gain. Kept while muted. */
const wanted = new Map<LoopName, number>();
const playing = new Map<LoopName, Playing>();
/** Where each loop was stopped: a tape carries on from there. */
const resumeAt = new Map<LoopName, number>();
const muteListeners = new Set<() => void>();

const inBrowser = typeof window !== 'undefined';

// Older Safari and Firefox have no navigator.userActivation, so keep count here.
if (inBrowser) {
  for (const type of ['pointerup', 'touchend', 'keydown']) {
    window.addEventListener(type, () => { lastGesture = performance.now(); }, { capture: true, passive: true });
  }
}

function hasInteracted() {
  return lastGesture > -Infinity || Boolean(navigator.userActivation?.hasBeenActive);
}

function justInteracted() {
  return performance.now() - lastGesture < GESTURE_MS || Boolean(navigator.userActivation?.isActive);
}

// ---------------------------------------------------------------- mute

function readMuted() {
  if (storageWorks) {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      storageWorks = false;
    }
  }
  return chosen;
}

/** Follow the stored preference, whoever changed it. */
function syncMuted() {
  const next = readMuted();
  if (next === muted) return;
  muted = next;
  applyRunning();
  if (!muted) wanted.forEach((_, name) => void begin(name));
  muteListeners.forEach((listener) => listener());
}

function watch() {
  if (watching || !inBrowser) return;
  watching = true;
  muted = readMuted();
  document.addEventListener('visibilitychange', applyRunning);
  // Another tab.
  window.addEventListener('storage', syncMuted);
  // The travel toggle on this page writes the same key without telling anyone,
  // so look again once a click has been dealt with.
  document.addEventListener('click', () => window.setTimeout(syncMuted, 0));
}

export function isMuted() {
  if (!inBrowser) return false;
  watch();
  return muted;
}

export function setMuted(next: boolean) {
  if (!inBrowser) return;
  watch();
  chosen = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    storageWorks = false;
  }
  syncMuted();
}

/** For useSyncExternalStore(onMutedChange, isMuted, () => false). */
export function onMutedChange(listener: () => void) {
  watch();
  muteListeners.add(listener);
  return () => {
    muteListeners.delete(listener);
  };
}

// ---------------------------------------------------------------- graph

/** Move a parameter from wherever it is now, so nothing clicks. */
function glide(param: AudioParam, to: number, seconds: number, now: number) {
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(to, now + seconds);
}

/** Silent when muted or in a background tab, and then using no CPU either. */
function applyRunning() {
  if (!graph) return;
  const { ctx, master } = graph;
  window.clearTimeout(restTimer);
  if (!muted && !document.hidden) {
    ctx.resume().catch(() => {});
    glide(master.gain, 1, 0.15, ctx.currentTime);
  } else {
    glide(master.gain, 0, 0.12, ctx.currentTime);
    restTimer = window.setTimeout(() => ctx.suspend().catch(() => {}), 160);
  }
}

/** The audio graph, built on first use after a gesture; null when it cannot be. */
function wake(): Graph | null {
  if (!inBrowser || unavailable || isMuted() || document.hidden || !hasInteracted()) return null;
  if (!graph) {
    try {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      const music = ctx.createAnalyser();
      // Short window, little smoothing: it has to follow a kick drum.
      music.fftSize = 1024;
      music.smoothingTimeConstant = 0.6;
      music.connect(master);
      master.connect(ctx.destination);
      graph = { ctx, master, music };
    } catch {
      unavailable = true;
      return null;
    }
  }
  // Also needed after a phone call or a locked screen, not just the first time.
  if (graph.ctx.state !== 'running') graph.ctx.resume().catch(() => {});
  return graph;
}

function download(name: SoundName) {
  let file = bytes.get(name);
  if (!file) {
    file = fetch(`/sounds/${name}.mp3`).then((res) => {
      if (!res.ok) throw new Error(`${name}: ${res.status}`);
      return res.arrayBuffer();
    });
    // Forget a failure, so the next click tries again.
    file.catch(() => bytes.delete(name));
    bytes.set(name, file);
  }
  return file;
}

function load(name: SoundName, ctx: AudioContext) {
  let buffer = buffers.get(name);
  if (!buffer) {
    buffer = download(name)
      .then((data) => ctx.decodeAudioData(data))
      .then((decoded) => {
        if (name in LOOPS) mendLoop(decoded, LOOPS[name as LoopName].length);
        return decoded;
      })
      .catch(() => {
        buffers.delete(name);
        return null;
      })
      // Decoding empties the ArrayBuffer, so it is no use to anyone now.
      .finally(() => bytes.delete(name));
    buffers.set(name, buffer);
  }
  return buffer;
}

/**
 * The two ends of a loop are the same audio, but each was compressed on its
 * own and they differ very slightly. Fade one into the other over 30 ms.
 */
function mendLoop(buffer: AudioBuffer, length: number) {
  const start = Math.round(LOOP_PAD * buffer.sampleRate);
  const end = start + Math.round(length * buffer.sampleRate);
  const n = Math.round(0.03 * buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 1; i <= n && end - i < data.length; i++) {
      data[end - i] += (data[start - i] - data[end - i]) * (1 - (i - 1) / n);
    }
  }
}

/** Seconds of silence the encoder left in front: a click should be immediate. */
function leadIn(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0);
  const first = data.findIndex((v) => Math.abs(v) > 0.001);
  return Math.max(0, first / buffer.sampleRate - 0.001);
}

// ---------------------------------------------------------------- one-shots

/** Fetch sounds that are about to be wanted, e.g. when a lamp is hovered. */
export function preload(...names: SoundName[]) {
  if (!inBrowser || isMuted()) return;
  for (const name of names) if (!buffers.has(name)) download(name).catch(() => {});
}

/** Play a sound once. gain 1 is its normal level; pan runs from -1 to 1. */
export function play(name: ShotName, { gain = 1, pan = 0 }: { gain?: number; pan?: number } = {}) {
  const g = wake();
  if (!g) return;
  const asked = performance.now();
  // resume() stays pending while the browser refuses to play, so waiting for it
  // drops the sound rather than saving it up for some later click.
  void Promise.all([load(name, g.ctx), g.ctx.resume()]).then(([buffer]) => {
    if (!buffer || muted || document.hidden || performance.now() - asked > TOO_LATE_MS) return;
    const source = g.ctx.createBufferSource();
    const level = g.ctx.createGain();
    const side = g.ctx.createStereoPanner();
    source.buffer = buffer;
    // No switch sounds exactly the same twice.
    source.playbackRate.value = 0.98 + Math.random() * 0.04;
    level.gain.value = SHOTS[name] * gain;
    side.pan.value = Math.max(-1, Math.min(1, pan));
    source.connect(level).connect(side).connect(g.master);
    source.start(0, leadIn(buffer));
  }).catch(() => {});
}

// ---------------------------------------------------------------- loops

/** False only when the file could not be had. */
async function begin(name: LoopName): Promise<boolean> {
  const g = wake();
  if (!g || playing.has(name)) return true;
  const buffer = await load(name, g.ctx);
  if (!buffer) return false;
  // Things may have changed while it was downloading.
  const level = wanted.get(name);
  if (level === undefined || playing.has(name) || muted) return true;

  const spec = LOOPS[name];
  const now = g.ctx.currentTime;
  const source = g.ctx.createBufferSource();
  const gain = g.ctx.createGain();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = LOOP_PAD;
  source.loopEnd = LOOP_PAD + spec.length;
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(spec.gain * level, now + spec.fade);
  if (spec.tape) {
    source.playbackRate.setValueAtTime(0.6, now);
    source.playbackRate.linearRampToValueAtTime(1, now + spec.fade);
  }
  source.connect(gain).connect(name === 'boombox-loop' ? g.music : g.master);
  const offset = resumeAt.get(name) ?? 0;
  source.start(now, LOOP_PAD + offset);
  playing.set(name, { source, gain, startedAt: now, offset });
  return true;
}

/**
 * Start a loop, or change the gain of one that is on. Call it from a click:
 * music and ambience never start by themselves, so without a recent gesture
 * this does nothing. The exception is while another loop is on, so evening can
 * fade into day. With the sound off, the loop starts once it is turned on.
 *
 * Resolves to false, and leaves the loop off, if it was not allowed to start
 * or could not be downloaded.
 */
export async function startLoop(name: LoopName, { gain = 1 }: { gain?: number } = {}): Promise<boolean> {
  if (!inBrowser || (!wanted.size && !justInteracted())) return false;
  wanted.set(name, gain);
  const current = playing.get(name);
  if (current && graph) {
    glide(current.gain.gain, LOOPS[name].gain * gain, 0.3, graph.ctx.currentTime);
    return true;
  }
  const ok = await begin(name).catch(() => false);
  if (!ok) wanted.delete(name);
  return ok;
}

/** Fade a loop out. The next startLoop carries on from the same place. */
export function stopLoop(name: LoopName) {
  wanted.delete(name);
  const current = playing.get(name);
  if (!current || !graph) return;
  playing.delete(name);
  const { length, fade, tape } = LOOPS[name];
  const now = graph.ctx.currentTime;
  resumeAt.set(name, (current.offset + now - current.startedAt) % length);
  glide(current.gain.gain, 0, fade, now);
  if (tape) glide(current.source.playbackRate, 0.4, fade, now);
  current.source.stop(now + fade + 0.05);
}

/** Whether a loop is switched on; also true while it is muted. */
export function isLoopOn(name: LoopName) {
  return wanted.has(name);
}

// ---------------------------------------------------------------- for visuals

/** The boombox's analyser (before the mute), or null until it has played. */
export function getAnalyser(): AnalyserNode | null {
  return graph?.music ?? null;
}

let spectrum: Uint8Array<ArrayBuffer> | null = null;

/** The boombox's low end right now, 0 to 1, for a speaker cone. Cheap per frame. */
export function getPulse() {
  if (!graph || muted || !playing.has('boombox-loop')) return 0;
  spectrum ??= new Uint8Array(graph.music.frequencyBinCount);
  graph.music.getByteFrequencyData(spectrum);
  // The first few bins, roughly 40 to 150 Hz: the kick and the bass.
  const low = (spectrum[1] + spectrum[2] + spectrum[3]) / 3 / 255;
  return Math.max(0, Math.min(1, (low - 0.74) / 0.2));
}
