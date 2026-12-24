import type { AboutData } from '@/data/about'
import type { PageType } from '@/components/three/shots'

/**
 * The parts of the site that are specific to a time and place.
 *
 * Projects, the blog and the CV are deliberately *not* here: they are shared
 * across every chapter (the CV lives in src/data/cv.ts and is itself organised
 * by chapter). Only the writing that dates — how you introduce yourself, your
 * bio — is versioned, so moving through the timeline is a look back at who you
 * were then.
 */
export type ChapterContent = {
  home: {
    /** Headline on the landing page. */
    greeting: string
    /** Body of the "My Virtual Room" card — describes *this* place. */
    roomBlurb: string
    /** Paragraphs in the "About Me" teaser near the foot of the landing page. */
    aboutPreview: string[]
    /** Portrait shown beside that teaser. */
    photo: string
  }
  /** Omit if this chapter has no About section. */
  about?: AboutData
}

/**
 * A chapter is a place, at a time in my life.
 *
 * Place is the primary axis and the section is secondary, so a chapter declares
 * which sections it offers — requiring every chapter to answer every section
 * would mean authoring shots and writing content for sections that do not apply
 * to that period.
 */
/** Two corners on the floor, in metres of the room model: [x0, z0, x1, z1]. */
export type Rect = [number, number, number, number]

/** x to the right, y up, z towards the viewer of the plan. */
export type Metres = [x: number, y: number, z: number]

/** The middle of a switch in the model, and the way it looks into the room. */
export type WallSwitchPlace = { at: Metres; facing: Metres }

/**
 * Direction to look down on a room from, in degrees. `turn` 0 stands on the
 * model's +z side, positive walks round towards -x; `tilt` 90 is a floor plan.
 */
export type OverviewAngle = {
  turn: number
  tilt: number
  fov: number
  /** What to fill the frame with from here, if not `areas` of the overview. */
  areas?: Rect[]
}

/** The tapes the boombox has; see TAPES in src/components/three/apartment/flatObjects.ts. */
export type TapeId = 'mixtape' | 'joel' | 'supertramp' | 'chapman' | 'sting'

export type FloorPlan = {
  extent: Rect
  /** Solid parts of the walls. */
  walls: Rect[]
  /** Glass, as lines from one end to the other. */
  windows: Rect[]
  /** Hinge, free end when shut, free end when open. */
  doors: [number, number, number, number, number, number][]
  /** Rooms that are only hatched. */
  closed: Rect[]
  /** Rooms the camera can be in, and the doorways it walks through. */
  rooms: Rect[]
  doorways: {
    joins: [number, number]
    at: [number, number]
    /** How far to keep straight on either side of it, in the order of `joins`. */
    run: [number, number]
  }[]
  /** Where each lamp is drawn: near enough to find it, clear of its neighbours. */
  lamps: Record<string, [number, number]>
  /** Outlines of what stands in the rooms, as x, z, x, z and so on. */
  furniture?: number[][]
  /** Dimension lines: from, to, and what is written on them. */
  dimensions?: { line: Rect; label: string }[]
}

/** A camera placed by hand: where it stands, what it looks at, its lens. */
export type LookAt = { position: Metres; target: Metres; fov: number }

export type Chapter = {
  /** Stable id; also the model filename under public/models/rooms/. */
  id: string
  /** Shown in the timeline UI. */
  label: string
  /** City, for the map transition between chapters. */
  city: string
  /**
   * ISO country code. Journeys within one country are drawn as a train ride,
   * journeys across a border as a flight.
   */
  country: string
  /** [latitude, longitude] — drives the flight path on the map. */
  coords: [number, number]
  /** Inclusive start, and end (null while it is the current chapter). */
  period: [string, string | null]
  /**
   * URL of the optimized room model. Omit while the room is still being built:
   * the scene shows a "under construction" panel instead, and the transition
   * treats the chapter as ready immediately rather than waiting for a load that
   * will never arrive.
   */
  model?: string
  /**
   * Set for rooms whose light was baked in Blender, one map per light source
   * (see models-src/apartment/README.md). They are drawn by
   * src/components/three/apartment/ instead of with real-time lights, follow
   * the time of day, and their lamps can be switched.
   */
  baked?: {
    /** Folder with light.json and the maps, with a trailing slash. */
    light: string
    /**
     * Lamps by group name. A group light.json has but this does not still
     * works, under its own name; one listed here but not baked is ignored.
     */
    lamps: Record<
      string,
      {
        label: string
        /** Comes on by itself after dark. */
        evening?: boolean
        /** Which switch it has, for the click. */
        sound?: 'chain' | 'rocker' | 'foot' | 'cord'
        /** For a light out of reach: it is switched here and not at the bulb. */
        switch?: WallSwitchPlace
      }
    >
    /**
     * How the overview is framed. The camera is placed for the visitor's
     * screen so that `areas` fills it, seen from `wide` or, on an upright
     * screen, from `tall`.
     */
    overview?: {
      /**
       * Only seen on arrival, when the drawn plan becomes the flat. The home
       * page then goes inside, to `shot_home`, or `shot_home_tall` on an
       * upright screen.
       */
      passing?: boolean
      /** Floor areas that must be in frame. */
      areas: Rect[]
      /** Tall things the frame must clear as well, such as marker labels. */
      reach?: Metres[]
      wide: OverviewAngle
      tall: OverviewAngle
    }
    /** Places to look from, authored as `look_<id>` cameras, with their names. */
    looks?: Record<string, string>
    /**
     * What a visitor on foot can use besides the lamps and the `object_*`: ways
     * into the pages, the videos and the coffee game. The box round it is in
     * metres of the room, from its lowest corner to its highest.
     */
    things?: {
      does: 'about' | 'projects' | 'cv' | 'blog' | 'procrastinate' | 'brew'
      label: string
      box: [number, number, number, number, number, number]
    }[]
    /** Those that have a marker in the room as well, `hotspot_<id>`, and what it says. */
    marked?: Record<string, string>
    /** Where a walk round the flat starts, in metres and degrees; otherwise at the first look. */
    walk?: { x: number; z: number; heading: number }
    /** A lamp that is lit while somebody stands there after dark, by place. */
    greets?: Record<string, string>
    /** Its windows show the weather in Nuremberg, which is what /api/weather knows. */
    weather?: boolean
    /** Leave the keep and the spires out of the town seen through the windows. */
    plainView?: boolean
    /** Metres at which the walls are cut in the overview. */
    cut?: number
    /** There is an `object_boombox` that plays music. */
    boombox?: boolean
    /** The cassettes there are for it, each but the mixtape an `object_tape_<id>`. Without them it plays the mixtape. */
    tapes?: TapeId[]
    /**
     * Where that boombox stands, so that its door can open: the middle of its
     * foot, the degrees it is turned by, a free spot on the table in front of it
     * that tells the light, and the degrees each cassette's case is turned by.
     */
    deck?: {
      at: [number, number, number]
      turn: number
      light: [number, number, number]
      cases: Partial<Record<TapeId, number>>
    }
    /** The drawing visitors find their way around with. */
    plan?: FloorPlan
  }
  /**
   * Where the room sits in the scene. Shots authored inside the GLB are read
   * in world space, so they inherit this automatically — which is why a room
   * can be built anywhere in the .blend, at any size, and still frame right.
   */
  transform: {
    position: [number, number, number]
    scale: number
    rotation: [number, number, number]
  }
  /** Sections this chapter offers. Order is the order they appear in nav. */
  sections: PageType[]
  /**
   * Clips that play on the screen in procrastinate mode — what I was wasting
   * time on in this era. Omit (or leave empty) and the feature is switched off
   * for this chapter.
   */
  videos?: string[]
  /**
   * Where the video plays, for rooms with no `screen_*` anchor modelled in
   * Blender. Prefer the anchor: lay a plane over the screen face and name it
   * `screen_tv`, and the placement is read from the model. This exists for
   * Munich, which predates that.
   *
   * Rotation is in radians; size is the width and height of the screen face in
   * model units, before the chapter transform scales it.
   */
  screen?: {
    position: [number, number, number]
    rotation: [number, number, number]
    size: [number, number]
  }
  /** The writing for this era. */
  content: ChapterContent
  /**
   * Shots for rooms that do not yet have `shot_*` cameras authored in Blender.
   * New chapters should author cameras in the .blend instead of adding entries
   * here; this exists so Munich keeps working untouched. In world space.
   */
  fallbackShots?: Partial<Record<PageType, LookAt>>
}
