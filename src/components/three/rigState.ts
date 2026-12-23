/**
 * What the camera is doing, for code that runs in the same frame and must not
 * wait for a React render to hear about it.
 */
export const rigState = {
  /** 0 while parked over the plan, 1 once down in the shot. */
  arrival: 1,
  /**
   * Visible height of the stage in CSS pixels. The canvas is always as tall as
   * the tallest stage; pages with less show its top part.
   */
  stage: 0,
  /** Where a drag asks the view to turn, in radians. */
  look: { yaw: 0, pitch: 0 },
}
