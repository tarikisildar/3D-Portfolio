/**
 * Pixel sizes of the pictures under /images, so a project's page can show
 * each one in its own shape, never enlarged past what it has, and without the
 * text jumping as it loads.
 *
 * A picture that is missing here still works: it gets a 16:9 frame.
 */
const SIZES: Record<string, [number, number]> = {
  '/images/doom.png': [609, 784],
  '/images/exerciser.png': [1458, 941],
  '/images/gearshift.png': [1440, 1144],
  '/images/hyper-casuals.png': [548, 371],
  '/images/imdb.png': [1014, 591],
  '/images/judgement.png': [349, 331],
  '/images/llamazing.png': [1014, 591],
  '/images/nvassistant-flow.png': [2400, 1350],
  '/images/nvassistant.png': [1186, 1188],
  '/images/police.jpg': [1280, 684],
  '/images/simulation.png': [804, 316],
  '/images/thesis.png': [869, 559],
  '/images/thesis-view.jpg': [704, 396],
  '/images/thesis_1.png': [1635, 627],
  '/images/tod_visual.png': [1207, 656],
  '/images/tod-viewport.png': [560, 315],
  '/images/trivia-editor.png': [1267, 745],
  '/images/trivia-race.png': [1028, 640],
  '/videos/loops/doom.jpg': [790, 720],
  '/videos/loops/gearshift.jpg': [720, 540],
}

/** Width and height, and whether they are the real ones. */
export function imageSize(src: string) {
  const known = SIZES[src]
  return { width: known?.[0] ?? 1600, height: known?.[1] ?? 900, known: Boolean(known) }
}

/**
 * Whether a cover has a share card in /images/og: the cover set on the sheet
 * at 1200x630, small enough for every messenger to preview. A project without
 * one is shared with the cover itself.
 */
export const hasShareCard = (cover: string) => CARDS.has(cover)
const CARDS = new Set([
  '/images/doom.png',
  '/images/exerciser.png',
  '/images/gearshift.png',
  '/images/hyper-casuals.png',
  '/images/judgement.png',
  '/images/llamazing.png',
  '/images/nvassistant.png',
  '/images/police.jpg',
  '/images/simulation.png',
  '/images/thesis-view.jpg',
  '/images/tod-viewport.png',
  '/images/trivia-race.png',
])
