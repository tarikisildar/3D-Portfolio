import type { Chapter } from './types'
import nurembergAbout from './nuremberg.about'
import plan from './nuremberg.plan'

export const NUREMBERG: Chapter = {
  id: 'nuremberg',
  label: 'Nuremberg',
  country: 'DE',
  city: 'Nuremberg',
  coords: [49.4521, 11.0767],
  period: ['2025', null],
  model: '/models/rooms/apartment.glb',
  baked: {
    light: '/models/rooms/apartment/',
    // In the order they come on as it gets dark.
    lamps: {
      arc: { label: 'Arc lamp', evening: true, sound: 'foot' },
      paper: { label: 'Paper lamp', evening: true, sound: 'cord' },
      lantern: { label: 'Lantern', evening: true, sound: 'chain' },
      sage: { label: 'Desk lamp', evening: true, sound: 'rocker' },
      // The lights at the ceiling have their switches where they really are;
      // the places are those of `light_switch` in models-src/apartment/shell.py.
      kitchen: {
        label: 'Kitchen',
        evening: true,
        sound: 'rocker',
        switch: { at: [0.752, 1.08, -2.27], facing: [-1, 0, 0] },
      },
      hall: { label: 'Hallway', sound: 'rocker', switch: { at: [0.228, 1.08, -0.988], facing: [0, 0, -1] } },
      spots: { label: 'Ceiling light', sound: 'rocker', switch: { at: [-1.309, 1.08, -0.62], facing: [-1, 0, 0] } },
    },
    overview: {
      passing: true,
      // The living room fills the frame: the wall in front of it runs out at
      // the bottom, and the far end of the kitchen at the side.
      areas: [
        [-5.5, -3.36, -1.16, 2.1],
        [-1.16, -3.36, 2.6, -0.9],
      ],
      // The tops of the marker labels: `hotspot_*` in the model, plus 0.62 m.
      reach: [
        [-4.86, 2.24, -2.88],
        [-4.84, 1.94, 2.15],
        [-3.68, 1.48, -1.17],
        [-4.72, 1.64, -0.45],
        [-1.55, 1.98, -2.95],
      ],
      // Low and close, with a lens as wide as one's own eyes.
      wide: { turn: -9, tilt: 30, fov: 42 },
      tall: { turn: -12, tilt: 42, fov: 34, areas: [[-5.4, -3.36, -1.16, 2.6]] },
    },
    looks: {
      desk: 'Desk',
      tapes: 'Cassettes',
      shelf: 'Shelf',
      window: 'Window',
      sofa: 'Sofa',
      hall: 'Hallway',
      kitchen: 'Kitchen',
      coffee: 'Coffee corner',
    },
    marked: { desk: 'Music' },
    things: [
      { does: 'about', label: 'About me', box: [-5.25, 1.02, -3.08, -4.5, 1.8, -2.75] },
      { does: 'projects', label: 'See the projects', box: [-4.92, 0.62, 1.72, -4.8, 1.23, 2.64] },
      { does: 'cv', label: 'Read the CV', box: [-3.8, 0.74, -1.34, -3.54, 0.77, -0.99] },
      { does: 'blog', label: 'Read the blog', box: [-5.05, 0.4, -0.38, -4.5, 0.9, 0.18] },
      { does: 'procrastinate', label: 'Procrastinate', box: [-1.85, 0.96, -2.98, -1.25, 1.3, -2.94] },
      { does: 'brew', label: 'Brew a coffee', box: [2.47, 0.9, -1.53, 2.87, 1.24, -1.3] },
    ],
    // Just in from the hallway, with the whole living room ahead.
    walk: { x: -1.25, z: -1.05, heading: 236 },
    greets: { hall: 'hall' },
    weather: true,
    boombox: true,
    tapes: ['mixtape', 'joel', 'supertramp', 'chapman', 'sting'],
    deck: {
      at: [-2.01, 0.75, -2.995],
      turn: 5,
      light: [-2.0, 0.75, -2.45],
      cases: { joel: -9, supertramp: -3, chapman: -8, sting: -6 },
    },
    plan,
  },
  // The apartment is ~10.9m x 6.5m against Munich's ~3m square, and the model
  // already sits centred on its own origin. Scale matches Munich so a metre
  // means the same thing in both chapters — the new place should read as
  // genuinely bigger, not as the same room drawn larger.
  transform: {
    position: [0, -2, 0],
    scale: 1.5,
    rotation: [0, Math.PI / 4, 0],
  },
  sections: ['home', 'about', 'projects', 'cv', 'blog'],

  videos: [
    '/videos/ai_bubble.mp4',
    '/videos/dj.mp4',
    '/videos/doom.mp4',
    '/videos/inception.mp4',
    '/videos/shorts_nrm.mp4',
  ],
  // No `screen` here on purpose: model a plane over the TV face named
  // `screen_tv` and the placement is read straight out of the GLB. Until then
  // the Procrastinate button stays hidden for this chapter rather than playing
  // a video in mid-air.

  content: {
    home: {
      greeting: "Hey, it's Tarik",
      // TODO: your words. This is the one line that most obviously belongs to
      roomBlurb:
        'Welcome to my virtual apartment in Nuremberg. This is a replica of the place I lived during the Nuremberg leg of my adventure. Enjoy your stay!',
      aboutPreview: [
        "I'm a Software Engineer with an M.Sc. from the Technical University of Munich. I've worked on Games, Autonomous Driving, and even Shoes throughout my career.",
        "I like running, hiking, photography and nerding about coffee",
        "I initially made this website as a portfolio to help me find a job. But nowadays I'm keeping just for fun, so don't expect much structure.",

      ],
      photo: '/images/tarik/me_nrm.jpg',
    },
    about: nurembergAbout,
  },

  // No fallbackShots on purpose. The six `shot_*` cameras are authored in
  // rooms.blend and travel with the GLB when Cameras is enabled on export.
}
