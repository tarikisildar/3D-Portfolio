import type { Chapter, FloorPlan } from './types'
import munichAbout from './munich.about'

/**
 * The room as a drawing, in metres: x to the right, z down the sheet, the same
 * axes as the room model. Taken from models-src/munich/room.py; change the two
 * together. The corner without walls is the side the model is seen from.
 */
const plan: FloorPlan = {
  extent: [-3.33, -3.33, 3.33, 3.33],
  walls: [
    [-3.33, -3.33, -0.99, -3.11],
    [-3.33, 3.11, 3.33, 3.33],
    [3.11, 1.13, 3.33, 3.33],
    // The window wall, in the pieces between the windows.
    [-3.33, -3.33, -3.11, -0.47],
    [-3.33, 0.34, -3.11, 1.67],
    [-3.33, 2.49, -3.11, 3.33],
  ],
  windows: [
    [-3.22, -0.47, -3.22, 0.34],
    [-3.22, 1.67, -3.22, 2.49],
  ],
  doors: [],
  closed: [],
  rooms: [[-3.11, -3.11, 3.11, 3.11]],
  doorways: [],
  lamps: {
    ceiling: [0.35, 0.2],
    screens: [-2.05, -0.1],
    pc: [-2.1, -1.55],
  },
  furniture: [
    // Desk and office chair.
    [-3, -1.61, -1.77, -1.61, -1.77, 1.18, -3, 1.18],
    [-1.95, -0.93, -1.28, -0.93, -1.28, -0.22, -1.95, -0.22],
    // Low table, radiator.
    [-2.97, -2.73, -2.13, -2.73, -2.13, -1.89, -2.97, -1.89],
    [-2.08, -3.1, -0.85, -3.1, -0.85, -2.89, -2.08, -2.89],
    // Fridge, armchair, shelf.
    [-2.75, 2.66, -2.09, 2.66, -2.09, 3.11, -2.75, 3.11],
    [-1.61, 2.4, -0.07, 2.4, -0.07, 3.11, -1.61, 3.11],
    [0.22, 2.63, 0.91, 2.63, 0.91, 3.06, 0.22, 3.06],
    // Tray table.
    [-0.65, 1.82, -0.69, 1.97, -0.8, 2.08, -0.95, 2.12, -1.1, 2.08, -1.21, 1.97, -1.25, 1.82, -1.21, 1.67, -1.1, 1.56, -0.95, 1.52, -0.8, 1.56, -0.69, 1.67],
    // Rug, bed.
    [-0.93, -0.88, 2.37, -0.88, 2.37, 1.06, -0.93, 1.06],
    [0.71, -3.04, 3.07, -3.04, 3.07, -1.85, 0.71, -1.85],
  ],
}

/** The room as it is now: light baked in Blender, see models-src/munich/. */
const baked: Pick<Chapter, 'model' | 'baked'> = {
  model: '/models/rooms/munich-baked.glb',
  baked: {
    light: '/models/rooms/munich/',
    lamps: {
      screens: { label: 'Monitors', evening: true, sound: 'rocker' },
      pc: { label: 'PC', evening: true, sound: 'rocker' },
      // Off until somebody wants it: at night the screens are the light.
      ceiling: { label: 'Ceiling light', sound: 'rocker' },
    },
    overview: {
      // No floor to show for its own sake: the frame is drawn tight around the
      // posters, the shelf, the desk chair and the low table. An upright screen
      // looks from higher up, where the floor fills its height.
      areas: [],
      reach: [
        [1.24, 2.28, 3.1],
        [0.95, 0.1, 2.6],
        [-2.45, 0.46, -2.73],
        [-1.3, 0, -0.85],
      ],
      wide: { turn: -122, tilt: 17, fov: 38 },
      tall: { turn: -130, tilt: 30, fov: 38 },
    },
    // Just above the board and the window frames.
    cut: 2.35,
    boombox: true,
    plainView: true,
    plan,
  },
}

/**
 * The room as it was before, with real-time lights. To go back to it, spread
 * this instead of `baked` in the chapter below.
 */
export const realtime: Pick<Chapter, 'model' | 'screen' | 'fallbackShots'> = {
  model: '/models/rooms/munich.glb',
  // Hand-placed over the monitor before screen anchors existed. These are the
  // numbers that used to be hardcoded in RoomScene; they are already in world
  // space, so the chapter transform is not applied on top.
  screen: {
    position: [-1.243, -1.155, -0.86],
    rotation: [0, Math.PI * 0.699, 0],
    size: [0.61, 0.365],
  },
  // Hand-tuned through the old on-screen debug panel, before shots moved into
  // the model. Kept verbatim so this room's framing is unchanged.
  fallbackShots: {
    home: { position: [0.51, 0.18, -5.19], target: [-0.29, -2.48, 4.41], fov: 35 },
    about: { position: [0.79, -0.7, -1.68], target: [8.02, -0.87, 5.63], fov: 40 },
    projects: { position: [-1.39, -0.77, -1.27], target: [-5.23, -4.1, 7.34], fov: 35 },
    cv: { position: [-0.53, -1, -0.39], target: [-0.54, -2, -0.38], fov: 40 },
    blog: { position: [1.55, -1.37, 0.09], target: [-8.07, -2.33, -2.47], fov: 50 },
    notFound: { position: [0, 8, 12], target: [0, 0, 0], fov: 70 },
    procrastinate: { position: [-0.43, -1.06, -1.06], target: [-8.33, -2.71, 4.15], fov: 70 },
  },
}

export const MUNICH: Chapter = {
  id: 'munich',
  label: 'Munich',
  country: 'DE',
  city: 'Munich',
  coords: [48.1351, 11.582],
  period: ['2021', '2025'],
  ...baked,
  transform: {
    position: [0, -2, 0],
    scale: 1.5,
    rotation: [0, Math.PI / 4, 0],
  },
  sections: ['home', 'about', 'projects', 'cv', 'blog'],

  videos: [
    '/videos/hoffman.mp4',
    '/videos/office.mp4',
    '/videos/shorts.mp4',
    '/videos/radiohead.mp4',
  ],

  content: {
    home: {
      greeting: "Hi, I'm Tarik",
      roomBlurb:
        "Welcome to my virtual room! It's an exact replica of the mancave I lived in for 2 years in Munich.",
      aboutPreview: [
        "I'm a Computer Graphics and Robotics specialist with an M.Sc. from the Technical University of Munich, where I've focused on real-time rendering, autonomous systems, and AI-powered solutions.",
        "Over the years, I've worked on exciting projects ranging from autonomous vehicle systems to real-time visualization tools, blending technical expertise with creativity to solve complex challenges.",
      ],
      photo: '/images/tarik/me.jpg',
    },
    about: munichAbout,
  },
}
