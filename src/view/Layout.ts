/** Design units: everything is laid out for a 1080-unit-tall screen and scaled to fit, so wider screens see further ahead. */
export const H = 1080
/** Design units per metre of the game. */
export const PX = 140
/** The meadow's surface line and the tunnel lane's floor. */
export const SURFACE = 680
export const TUNNEL_FLOOR = 1000

/** The visible width in design units and where Dash runs: set on resize. */
export const view = { W: 1920, dashX: 480 }

export function resize(width: number, height: number) {
  view.W = (width / height) * H
  view.dashX = Math.round(Math.min(view.W * 0.27, 620))
}

/** Screen x of a course position in metres, with Dash at `cam`. */
export const sx = (x: number, cam: number) => view.dashX + (x - cam) * PX
