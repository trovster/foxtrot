import type { Span } from '../game/Course'
import type { Run } from '../game/Run'

/** Design units: everything is laid out for a 1080-unit-tall screen and scaled to fit, so wider screens see further ahead. */
export const H = 1080
/** Design units per metre of the game. */
export const PX = 140
/** The meadow's surface line and the tunnel lane's floor. */
export const SURFACE = 680
export const TUNNEL_FLOOR = 1000
/** A tunnel slopes down from its mouth, and back up to its exit, over this many metres. */
export const RAMP = 4

/**
 * Screens this tall (CSS px) and up see the whole 1080; a shorter one (a phone on its side) sees less sky, down to
 * MIN_VISIBLE, so Dash and the course read bigger there.
 */
const FULL_FROM = 720
const MIN_VISIBLE = 800

/** The visible width in design units, where Dash runs, the scale to CSS px, and the top of the view above ground and down in a
 *  tunnel (a cropped view sinks to the foot of the soil): set on resize. */
export const view = { W: 1920, dashX: 480, scale: 1, top: 0, low: 0 }

export function resize(width: number, height: number) {
  const visible = Math.max(MIN_VISIBLE, Math.min(H, (H * height) / FULL_FROM))
  view.scale = height / visible
  view.low = H - visible
  view.top = Math.round(view.low * 0.75) // mostly sky off the top, a little deep soil off the bottom
  view.W = width / view.scale
  view.dashX = Math.round(Math.min(view.W * 0.27, 620))
}

/** Screen x of a course position in metres, with Dash at `cam`. */
export const sx = (x: number, cam: number) => view.dashX + (x - cam) * PX

/** The y of a tunnel's floor at x (m): steep at its mouth, levelling out at the bottom, and the same again up to its exit. */
export function tunnelFloor(t: Span, x: number) {
  const u = Math.max(0, Math.min(1, Math.min(x - t.x0, t.x1 - x) / RAMP))
  return SURFACE + (TUNNEL_FLOOR - SURFACE) * (1 - (1 - u) ** 2)
}

/** The y of Dash's feet, on the surface or down in his tunnel. */
export const feetY = ({ dash, tunnel }: Run) =>
  (dash.lane === 'tunnel' && tunnel ? tunnelFloor(tunnel, dash.x) : SURFACE) - dash.y * PX
