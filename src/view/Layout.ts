/** Design units: everything is laid out for a 1080-unit-tall screen and scaled to fit, so wider screens see further ahead. */
export const H = 1080
/** Design units per metre of the game. */
export const PX = 140
/** The meadow's surface line and the tunnel lane's floor. */
export const SURFACE = 680
export const TUNNEL_FLOOR = 1000

/**
 * Screens this tall (CSS px) and up see the whole 1080; a shorter one (a phone on its side) sees less sky, down to
 * MIN_VISIBLE, so Dash and the course read bigger there.
 */
const FULL_FROM = 720
const MIN_VISIBLE = 800

/** The visible width in design units, where Dash runs, the scale to CSS px and the top of the view: set on resize. */
export const view = { W: 1920, dashX: 480, scale: 1, top: 0 }

export function resize(width: number, height: number) {
  const visible = Math.max(MIN_VISIBLE, Math.min(H, (H * height) / FULL_FROM))
  view.scale = height / visible
  view.top = Math.round((H - visible) * 0.85) // mostly sky off the top, a little deep soil off the bottom
  view.W = width / view.scale
  view.dashX = Math.round(Math.min(view.W * 0.27, 620))
}

/** Screen x of a course position in metres, with Dash at `cam`. */
export const sx = (x: number, cam: number) => view.dashX + (x - cam) * PX
