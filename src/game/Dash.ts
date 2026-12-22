import type { Lane } from './Course'

/** Fixed physics step: the same inputs always give the same run. */
export const STEP = 1 / 120

// The jump. A press jumps at once; holding keeps the lighter rising gravity, so a hold reaches about 1.6 m and a
// tap about 0.85 m. Falling is heavier than rising, so the arc is snappy rather than floaty.
export const JUMP_V = 8.4
export const G_UP = 22
export const G_DOWN = 38
/** Letting go while rising caps the upward speed (after a minimum hold, so a tap still clears a fence). */
export const V_CUT = 4.5
export const MIN_HOLD = 0.08
/** Jump just after running off an edge, or press just before landing. */
export const COYOTE = 0.08
export const BUFFER = 0.12
/** A feather jump: lighter gravity both ways. */
export const FEATHER = 0.45
/** Slippery ground: 15% further, and letting go no longer cuts the jump short. */
export const SLIP_BOOST = 1.15
export const SLIP_TIME = 1.5

/** Ducking: a swipe or a tap of the key keeps him down at least this long (s), and in the air it drops him at this speed (m/s). */
export const DUCK_TIME = 0.45
export const DUCK_FALL = 16

/** Dash's body for collisions, in metres from his chest (x) and up from his feet (y). The tail doesn't count. */
export const BACK = -0.5
export const FRONT = 0.45
/** The tunnel's roof caps a jump underground. */
export const TUNNEL_CEIL = 0.95

export interface Input {
  /** A press started this step. */
  press: boolean
  /** Still holding. */
  held: boolean
  /** Swiped down and still holding, or the duck key is down. */
  duck?: boolean
}

export const NO_INPUT: Input = { press: false, held: false }

export class Dash {
  x = 0
  y = 0
  vy = 0
  grounded = true
  lane: Lane = 'surface'
  airTime = 0
  coyote = 0
  buffer = 0
  cutDone = false
  cutAllowed = true
  airBoost = 1
  /** The next jump is a feather jump; this one is. */
  feather = false
  featherJump = false
  /** Under a tall wall: no room to stand up or jump. */
  low = false
  // Timers in seconds.
  duck = 0
  slip = 0
  stagger = 0
  staggerMult = 1
  boost = 0
  invincible = 0
  dive = 0
  emerge = 0
  /** The run's highest point this jump (for tests and the camera). */
  apex = 0

  get ducking() {
    return this.grounded && (this.duck > 0 || this.low)
  }

  /** One step of vertical motion against `floor` (the ground height under x for a fox coming from height y, or null
   *  over water). */
  move(dt: number, input: Input, floor: (x: number, y: number) => number | null): 'jump' | 'land' | null {
    let event: 'jump' | 'land' | null = null
    if (input.press) this.buffer = BUFFER
    else this.buffer -= dt
    this.coyote = this.grounded ? COYOTE : this.coyote - dt
    this.duck = input.duck ? DUCK_TIME : Math.max(0, this.duck - dt)

    if (this.buffer > 0 && this.coyote > 0 && this.dive <= 0 && !this.low) {
      this.duck = 0
      this.vy = JUMP_V
      this.grounded = false
      this.coyote = this.buffer = this.airTime = 0
      this.cutDone = false
      this.cutAllowed = this.slip <= 0
      this.airBoost = this.slip > 0 ? SLIP_BOOST : 1
      this.featherJump = this.feather
      this.feather = false
      this.apex = this.y
      event = 'jump'
    }

    if (!this.grounded) {
      this.airTime += dt
      const rising = this.vy > 0
      const holding = input.held || this.airTime < MIN_HOLD || !this.cutAllowed
      if (rising && !holding && !this.cutDone) {
        this.vy = Math.min(this.vy, V_CUT)
        this.cutDone = true
      }
      const g = (rising && holding ? G_UP : G_DOWN) * (this.featherJump ? FEATHER : 1)
      this.vy -= g * dt
      if (input.duck) this.vy = Math.min(this.vy, -DUCK_FALL)
      const from = this.y
      this.y += this.vy * dt
      if (this.lane === 'tunnel' && this.y > TUNNEL_CEIL) {
        this.y = TUNNEL_CEIL
        this.vy = Math.min(this.vy, 0)
      }
      this.apex = Math.max(this.apex, this.y)
      const f = floor(this.x, from)
      if (f !== null && this.vy <= 0 && this.y <= f) {
        this.y = f
        this.vy = 0
        this.grounded = true
        this.airBoost = 1
        this.featherJump = false
        if (event !== 'jump') event = 'land'
      }
    } else {
      const f = floor(this.x, this.y)
      if (f === null || f < this.y - 0.05) {
        // Ran off an edge: fall (coyote time still allows a jump).
        this.grounded = false
        this.airTime = 1
        this.vy = 0
      }
    }
    return event
  }
}
