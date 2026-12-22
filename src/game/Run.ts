import { Chase, APPLE_PUSH, GAP_START, NEAR } from './Chase'
import { Course, type Hazard, type HazardKind, type Item, type Span } from './Course'
import { BACK, DUCK_FALL, Dash, FRONT, SLIP_TIME, STEP, type Input } from './Dash'
import type { Pattern } from './Patterns'
import { World, baseSpeed, rand, type Overrides } from './World'

export type Over = 'caught' | 'swept' | 'hungry'

export interface RunEvent {
  type:
    | 'jump' | 'land' | 'hit' | 'clear' | 'near' | 'pickup' | 'mud' | 'splash' | 'dive' | 'emerge'
    | 'duck' | 'chase' | 'escape' | 'gust' | 'caught' | 'swept' | 'hungry'
  kind?: string
  x?: number
  id?: number
  value?: number
}

export interface RunOptions {
  seed?: number
  /** Start this many metres in (dev: ?at=). */
  at?: number
  overrides?: Overrides
  /** No game over (dev: ?god). */
  god?: boolean
  /** Tests: lay out exactly these patterns at a fixed speed. */
  script?: Pattern[]
  speed?: number
}

/** Seconds and speed multiplier of a stumble, by what Dash clipped. */
const STAGGER: Partial<Record<HazardKind, [number, number]>> = {
  fence: [0.6, 0.5],
  wall: [0.8, 0.4],
  bramble: [0.5, 0.5],
  hay: [0.8, 0.4],
  sheep: [0.8, 0.4],
  tallwall: [0.8, 0.4],
}
/** Hazards that count towards a combo when cleared without a stumble. */
const CLEARABLE = new Set<HazardKind>(['fence', 'wall', 'stream', 'mud', 'bramble', 'hay', 'sheep', 'puddle', 'tallwall'])
export const MUD = 0.55
export const BOOST = 1.2
export const BOOST_TIME = 1.5
export const BERRY_TIME = 4
/** Dandelion: game time runs at this rate for SLOWMO_TIME game seconds (3 real seconds). */
export const SLOWMO = 0.6
export const SLOWMO_TIME = 1.8
export const GUST = 0.15
/** Up the exit shaft and out of the hole the scroll slows to this, from EXIT_LEAD seconds before the exit, so the
 *  surface doesn't rush past while he climbs. */
export const EMERGE_SLOW = 0.4
const EXIT_LEAD = 0.3
/** And into a burrow, so the dive down its shaft can be seen. */
export const DIVE_SLOW = 0.65
/** Dash pounces into a burrow on his own from this far (m) before its mouth, or just past it, coming down from a hop. */
export const DIVE_REACH = 0.6
/** He pounces from any jump, but sails over from high in a feather leap. */
const DIVE_HEIGHT = 2
const EDGE = 0.15
/** Apples in hand at the start: each knock costs one, each apple eaten gives one back, none left ends the run. */
export const LIVES = 5

/** One run: the fox, the course, the dog, the score. Pure and deterministic, stepped at a fixed 120 Hz. */
export class Run {
  world: World
  course: Course
  chase = new Chase()
  dash = new Dash()
  start: number
  t = 0
  bonus = 0
  streak = 0
  /** Apples eaten (the bonus breakdown). */
  apples = 0
  /** Apples in hand, out of LIVES. */
  lives = LIVES
  best = 0
  over: Over | null = null
  events: RunEvent[] = []
  speed = 0
  base = 0
  /** Eased speed multiplier: hits and mud bite quickly, recovery is gradual, so the scroll never jolts. */
  mult = 1
  slowmo = 0
  gust = 0
  gustDir = 0
  private nextGust = 4
  private gustRng: { s: number }
  inMud = false
  tunnel: Span | null = null

  opts: RunOptions

  constructor(opts: RunOptions = {}) {
    this.opts = opts
    this.world = new World(opts.seed ?? 1, opts.overrides)
    this.start = opts.at ?? 0
    this.dash.x = this.start
    this.course = new Course(this.world, this.start, { script: opts.script, speed: opts.speed })
    this.course.ensure(this.start)
    this.gustRng = { s: (opts.seed ?? 1) ^ 0x5bd1e995 }
  }

  get distance() {
    return this.dash.x - this.start
  }
  get score() {
    return Math.floor(this.distance + this.bonus)
  }
  get multiplier() {
    return Math.min(5, 1 + Math.floor(this.streak / 3))
  }
  /** Game time runs slower under a dandelion. */
  get timeScale() {
    return this.slowmo > 0 ? SLOWMO : 1
  }

  private emit(e: RunEvent) {
    this.events.push(e)
  }

  step(input: Input) {
    if (this.over) return
    const dt = STEP
    const d = this.dash
    this.t += dt
    for (const k of ['slip', 'stagger', 'boost', 'invincible', 'dive', 'emerge'] as const) d[k] = Math.max(0, d[k] - dt)
    this.slowmo = Math.max(0, this.slowmo - dt)

    this.base = this.opts.speed ?? baseSpeed(d.x)
    let m = 1
    if (d.stagger > 0) m *= d.staggerMult
    if (this.inMud && d.invincible <= 0) m *= MUD
    if (d.boost > 0) m *= BOOST
    if (this.gust > 0) m *= 1 + GUST * this.gustDir
    if (d.emerge > 0 || (d.lane === 'tunnel' && this.tunnel && this.tunnel.x1 - d.x < this.base * EXIT_LEAD)) m *= EMERGE_SLOW
    if (d.dive > 0) m *= DIVE_SLOW
    this.mult += (m - this.mult) * (1 - Math.exp(-dt / (m < this.mult ? 0.1 : 0.35)))
    this.speed = this.base * this.mult * (d.grounded ? 1 : d.airBoost)
    d.x += this.speed * dt
    this.course.ensure(d.x)
    for (const h of this.course.hazards) if (h.vx) h.x += h.vx * dt

    const ducking = d.ducking
    const moved = d.move(dt, input, (x, y) => this.floor(x, y))
    if (moved) this.emit({ type: moved, x: d.x })
    if (d.ducking && !ducking) this.emit({ type: 'duck', x: d.x })
    this.burrow()
    if (d.lane === 'tunnel' && this.tunnel && d.x >= this.tunnel.x1) {
      d.lane = 'surface'
      d.y = d.vy = 0
      d.grounded = true
      d.emerge = 0.3
      this.tunnel = null
      this.emit({ type: 'emerge', x: d.x })
    }

    this.collide()
    this.collect()

    if (d.y < -0.6) this.end('swept')
    if (this.chase.step(dt, this.speed, this.base)) this.end('caught')
    this.wind(dt)
    if (Math.round(this.t / dt) % 120 === 0) this.course.prune(d.x)
  }

  /** Ground height under x for a fox at height y: null over open water, a hay bale's top once above it. Below ground
   *  level he is already in a stream, with no bank to climb back onto. */
  floor(x: number, y: number): number | null {
    if (this.dash.lane === 'tunnel') return 0
    if (y < 0) return null
    let f = 0
    for (const h of this.course.hazards) {
      if (h.kind === 'stream' && x > h.x + EDGE && x < h.x + h.w - EDGE) return null
      if (h.kind === 'hay' && !h.hit && x > h.x - 0.1 && x < h.x + h.w + 0.1 && y >= h.h - 0.25) f = Math.max(f, h.h)
    }
    return f
  }

  private collide() {
    const d = this.dash
    const ducking = d.ducking
    d.low = false
    if (d.dive > 0 || d.emerge > 0) return
    const back = d.x + BACK, front = d.x + FRONT
    this.inMud = false
    for (const h of this.course.hazards) {
      if (h.lane !== d.lane) continue
      if (h.kind === 'gate') {
        if (!h.done && d.x > h.x) {
          h.done = true
          if (this.chase.state !== 'on') {
            this.chase.start()
            this.emit({ type: 'chase', x: h.x })
          }
        }
        continue
      }
      const over = front > h.x && back < h.x + h.w
      const inside = d.grounded && d.x > h.x && d.x < h.x + h.w
      const stagger = STAGGER[h.kind]
      const under = h.kind === 'tallwall' && over && d.y < h.h
      if (under) d.low = true
      if (stagger && over && !h.hit && d.y < h.h - (h.kind === 'hay' ? 0.25 : 0) && !(under && ducking)) {
        if (h.kind === 'bramble' && d.invincible > 0) continue
        h.hit = true
        this.streak = 0
        d.stagger = Math.max(d.stagger, stagger[0])
        d.staggerMult = stagger[1]
        if (h.kind === 'sheep') h.vx = 3 // bolts off ahead
        if (under) d.vy = Math.min(d.vy, -DUCK_FALL) // off the stones and down through the gap
        if (d.invincible <= 0) this.lives--
        this.emit({ type: 'hit', kind: h.kind, id: h.id, x: h.x, value: this.lives })
        if (this.lives <= 0) this.end('hungry')
      } else if (h.kind === 'mud' && inside) {
        this.inMud = true
        if (!h.hit && d.invincible <= 0) {
          h.hit = true
          this.streak = 0
          this.emit({ type: 'mud', id: h.id, x: d.x })
        }
      } else if ((h.kind === 'puddle' || h.kind === 'ice') && inside) {
        if (d.slip <= 0) this.emit({ type: 'splash', kind: h.kind, id: h.id, x: d.x })
        d.slip = SLIP_TIME
        if (h.kind === 'puddle') {
          h.hit = true
          this.streak = 0
        }
      }
      if (!h.done && back > h.x + h.w) {
        h.done = true
        if (CLEARABLE.has(h.kind) && !h.hit) this.clean(h)
        if (h.stopper && h.kind !== 'burrow' && this.chase.stop(h.x, h.kind)) this.emit({ type: 'escape', kind: h.kind, x: h.x })
      }
    }
  }

  private clean(h: Hazard) {
    this.streak++
    this.bonus += this.multiplier
    this.emit({ type: 'clear', kind: h.kind, id: h.id, value: this.multiplier })
    if (this.chase.state === 'on' && this.chase.gap < NEAR) {
      this.bonus += 10
      this.emit({ type: 'near', x: h.x, value: 10 })
    }
  }

  private collect() {
    const d = this.dash
    for (const i of this.course.items) {
      if (i.taken || i.lane !== d.lane || Math.abs(i.x - (d.x + 0.2)) > 0.55 || i.y < d.y - 0.2 || i.y > d.y + 0.9) continue
      i.taken = true
      this.take(i)
    }
  }

  private take(i: Item) {
    const d = this.dash
    if (i.kind === 'apple') {
      d.boost = BOOST_TIME
      this.chase.push(APPLE_PUSH)
      this.bonus += 10
      this.apples++
      this.lives = Math.min(LIVES, this.lives + 1)
    } else if (i.kind === 'berries') d.invincible = BERRY_TIME
    else if (i.kind === 'feather') d.feather = true
    else this.slowmo = SLOWMO_TIME
    this.emit({ type: 'pickup', kind: i.kind, id: i.id, x: i.x })
  }

  /** Into a burrow, whenever Dash reaches one. */
  private burrow() {
    const d = this.dash
    if (d.lane !== 'surface' || d.dive > 0 || d.y > DIVE_HEIGHT) return
    const b = this.course.hazards.find((h) => h.kind === 'burrow' && h.to && Math.abs(h.x + h.w / 2 - d.x) < DIVE_REACH)
    if (!b) return
    this.tunnel = this.course.tunnels.find((t) => t.x1 === b.to) ?? { x0: b.x, x1: b.to }
    const from = d.y
    d.lane = 'tunnel'
    d.y = d.vy = 0
    d.grounded = true
    d.dive = 0.35
    b.done = true
    this.emit({ type: 'dive', id: b.id, x: b.x, value: from })
    if (this.chase.stop(b.x, 'burrow')) this.emit({ type: 'escape', kind: 'burrow', x: b.x })
  }

  private wind(dt: number) {
    if (this.gust > 0) {
      this.gust = Math.max(0, this.gust - dt)
      return
    }
    if (this.world.weather(this.dash.x) !== 'wind' || (this.nextGust -= dt) > 0) return
    this.gust = 2 + rand(this.gustRng)
    this.gustDir = rand(this.gustRng) < 0.55 ? -1 : 1
    this.nextGust = 3 + rand(this.gustRng) * 4
    this.emit({ type: 'gust', value: this.gustDir })
  }

  private end(how: Over) {
    if (this.over) return // swept and caught in the same step: the first one counts
    const d = this.dash
    if (this.opts.god) {
      if (how === 'caught') this.chase.gap = GAP_START
      else if (how === 'hungry') this.lives = LIVES
      else {
        const s = this.course.hazards.find((h) => h.kind === 'stream' && d.x > h.x - 1 && d.x < h.x + h.w + 1)
        d.x = (s ? s.x + s.w : d.x) + 0.3
        d.y = d.vy = 0
        d.grounded = true
      }
      return
    }
    this.over = how
    this.emit({ type: how, x: d.x })
  }
}
