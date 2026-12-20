/** The farmer's sheepdog: a gap in metres that every slowdown closes and clean running reopens. */

export const GAP_START = 8
export const GAP_MAX = 14
/** The dog runs at this share of the ramp speed, so a clean-running Dash pulls ahead by 6%. */
export const DOG_PACE = 0.94
export const APPLE_PUSH = 3
/** Leaping a hazard with the dog this close is a near miss. */
export const NEAR = 2

export class Chase {
  state: 'off' | 'on' | 'stopped' = 'off'
  gap = 0
  /** Where the dog gave up. */
  stopX = 0
  /** How it ended: 'wall', 'stream', 'ice' or 'burrow'. */
  how = ''

  start() {
    this.state = 'on'
    this.gap = GAP_START
  }

  /** One step; true when the dog has caught Dash. */
  step(dt: number, speed: number, base: number) {
    if (this.state !== 'on') return false
    this.gap = Math.min(GAP_MAX, this.gap + (speed - base * DOG_PACE) * dt)
    return this.gap <= 0
  }

  push(m: number) {
    if (this.state === 'on') this.gap = Math.min(GAP_MAX, this.gap + m)
  }

  stop(x: number, how: string) {
    if (this.state !== 'on') return false
    this.state = 'stopped'
    this.stopX = x
    this.how = how
    return true
  }
}
