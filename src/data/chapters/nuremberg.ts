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
      kitchen: { label: 'Kitchen', evening: true, sound: 'rocker' },
      hall: { label: 'Hallway', sound: 'rocker' },
      spots: { label: 'Ceiling light', sound: 'rocker' },
    },
    overview: {
      // The living room, and the hallway with the kitchen. The hatched rooms
      // may run out of the frame.
      areas: [
        [-5.6, -3.36, -1.16, 3.36],
        [-1.16, -3.36, 4.42, -0.9],
      ],
      // The tops of the marker labels: `hotspot_*` in the model, plus 0.62 m.
      reach: [
        [-4.86, 2.24, -2.88],
        [-4.84, 1.94, 2.15],
        [-3.68, 1.48, -1.17],
        [-4.72, 1.64, -0.45],
        [-1.55, 1.98, -2.95],
      ],
      wide: { turn: -16, tilt: 38, fov: 28 },
      tall: { turn: 25, tilt: 50, fov: 30 },
    },
    looks: {
      desk: 'Desk',
      shelf: 'Shelf',
      window: 'Window',
      sofa: 'Sofa',
      hall: 'Hallway',
      kitchen: 'Kitchen',
      coffee: 'Coffee corner',
    },
    walk: 'window',
    greets: { hall: 'hall' },
    weather: true,
    boombox: true,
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
