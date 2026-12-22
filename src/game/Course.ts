import { PATTERNS, type Pattern } from './Patterns'
import { MIN_SPEED, baseSpeed, rand, type World } from './World'

export type Lane = 'surface' | 'tunnel'
export type HazardKind =
  | 'fence' | 'wall' | 'stream' | 'ice' | 'mud' | 'bramble' | 'hay' | 'sheep' | 'puddle' | 'tallwall' | 'burrow' | 'exit' | 'gate'
export type ItemKind = 'apple' | 'berries' | 'feather' | 'dandelion'

export interface Hazard {
  id: number
  kind: HazardKind
  lane: Lane
  /** Left edge and width in metres; height of its top above the lane floor. */
  x: number
  w: number
  h: number
  /** Sheep wander along the lane (m/s). */
  vx: number
  /** The dog stops here (walls, streams and burrows of a chase-ending stretch). */
  stopper: boolean
  /** A burrow's tunnel exit. */
  to: number
  hit: boolean
  done: boolean
}

export interface Item {
  id: number
  kind: ItemKind
  lane: Lane
  x: number
  /** Height above the lane floor. */
  y: number
  taken: boolean
}

export interface Span {
  x0: number
  x1: number
}

export interface Vignette {
  id: number
  kind: string
  x: number
}

/** Metres of course kept generated ahead of Dash: enough for the widest screen and the farmhouse on the mid layer. */
export const LOOKAHEAD = 70
/** The first farm (and its sheepdog) comes this far in (m), early in the first farmland; each next one FARM_GAP m after the last. */
export const FARM_FIRST = 300
export const FARM_GAP = [1200, 1500] as const
const FARM = PATTERNS.find((p) => p.ground.includes('G'))!

export const VIGNETTES = [
  'badgers', 'dinosaur', 'warren', 'roots', 'mole', 'ammonite', 'chest', 'mushrooms', 'hedgehog', 'acorns', 'horseshoe', 'snail',
]
/** Small finds, which may lie in a scatter of up to three different ones a few metres apart. */
const FINDS = ['acorns', 'mushrooms', 'ammonite', 'horseshoe']

const SOLID: Record<string, [HazardKind, number, number]> = {
  F: ['fence', 0.3, 0.7],
  W: ['wall', 0.7, 1.2],
  S: ['sheep', 0.9, 0.7],
  T: ['tallwall', 0.9, 2.6], // too tall for any jump but a feather leap; open at the bottom for a ducking Dash
}
const RUNS: Record<string, [HazardKind, number]> = {
  '~': ['stream', 0],
  M: ['mud', 0],
  P: ['puddle', 0],
  B: ['bramble', 0.5],
  H: ['hay', 1],
}
const AIR: Record<string, [ItemKind, number]> = {
  a: ['apple', 0.45],
  A: ['apple', 1.3],
  b: ['berries', 0.4],
  f: ['feather', 0.6],
  d: ['dandelion', 0.35],
}

export interface CourseOptions {
  /** Lay out exactly these patterns, then open ground (tests). */
  script?: Pattern[]
  /** A fixed speed for spacing instead of the ramp (tests). */
  speed?: number
}

/** The seeded spawner: picks patterns for the biome underfoot and lays them out ahead of Dash. */
export class Course {
  hazards: Hazard[] = []
  items: Item[] = []
  tunnels: Span[] = []
  /** Tall grass. */
  covers: Span[] = []
  vignettes: Vignette[] = []
  end: number
  /** Where a chase must be ended by the next stretch (after a farm gate). */
  chaseEndAt = Infinity
  /** Where the next farm goes. */
  nextFarm: number
  private rng: { s: number }
  private nextVignette: number
  private ids = 0
  private scripted = 0

  world: World
  private opts: CourseOptions

  constructor(world: World, start: number, opts: CourseOptions = {}) {
    this.world = world
    this.opts = opts
    this.rng = { s: Math.imul(world.seed, 7919) + 1 }
    this.end = start + (opts.script ? 6 : 25) // a clear run-up
    this.nextVignette = start + 6
    this.nextFarm = Math.max(FARM_FIRST, start + 25)
  }

  ensure(x: number) {
    while (this.end < x + LOOKAHEAD) {
      if (this.opts.script) {
        const p = this.opts.script[this.scripted++]
        if (p) this.place(p)
        else this.end = Infinity
      } else this.place(this.pick())
    }
  }

  /** Forget what Dash left well behind. */
  prune(x: number) {
    const behind = x - 30
    this.hazards = this.hazards.filter((h) => h.x + h.w > behind)
    this.items = this.items.filter((i) => i.x > behind)
    this.tunnels = this.tunnels.filter((t) => t.x1 > behind)
    this.covers = this.covers.filter((t) => t.x1 > behind)
    this.vignettes = this.vignettes.filter((v) => v.x > behind - 10)
  }

  private pick(): Pattern {
    const x = this.end
    const ending = x >= this.chaseEndAt
    if (ending) this.chaseEndAt = Infinity
    else if (x >= this.nextFarm && this.chaseEndAt === Infinity) {
      this.nextFarm = x + FARM_GAP[0] + rand(this.rng) * (FARM_GAP[1] - FARM_GAP[0])
      return FARM
    }
    const biome = this.world.biome(x)
    const options = PATTERNS.filter((p) =>
      ending
        ? p.end
        : !p.end && p !== FARM && p.from <= x && (p.biomes === 'all' || p.biomes.includes(biome)),
    )
    let r = rand(this.rng) * options.reduce((a, p) => a + p.weight, 0)
    for (const p of options) if ((r -= p.weight) < 0) return p
    return options[0]
  }

  private place(p: Pattern) {
    const x0 = this.end
    const k = (this.opts.speed ?? baseSpeed(x0)) / MIN_SPEED
    const winter = this.world.season(x0) === 'winter'
    const rain = this.world.weather(x0) === 'rain'
    const g = p.ground, n = g.length
    const air = p.air.padEnd(n), tunnel = (p.tunnel ?? '').padEnd(n)
    const xs: number[] = []
    let x = x0
    for (let i = 0; i <= n; i++) {
      xs.push(x)
      x += g[i] === '.' || (g[i] === 'P' && !rain) ? k : 1
    }
    const id = () => ++this.ids
    const add = (h: Omit<Hazard, 'id' | 'vx' | 'stopper' | 'to' | 'hit' | 'done'> & Partial<Hazard>) =>
      this.hazards.push({ id: id(), vx: 0, stopper: false, to: 0, hit: false, done: false, ...h })
    let burrow: Hazard | null = null

    for (let i = 0; i < n; i++) {
      const c = g[i]
      if (SOLID[c]) {
        const [kind, w, h] = SOLID[c]
        add({
          kind, lane: 'surface', x: xs[i] + (1 - w) / 2, w, h,
          vx: kind === 'sheep' ? -0.7 + rand(this.rng) * 1.0 : 0,
          stopper: !!p.end && kind === 'wall',
        })
      } else if (RUNS[c] && g[i - 1] !== c && !(c === 'P' && !rain)) {
        let j = i
        while (g[j + 1] === c) j++
        let [kind, h] = RUNS[c]
        if (kind === 'stream' && winter) kind = 'ice'
        const inset = kind === 'bramble' || kind === 'hay' ? 0.08 : 0
        add({ kind, lane: 'surface', x: xs[i] + inset, w: xs[j + 1] - xs[i] - inset * 2, h, stopper: !!p.end && (kind === 'stream' || kind === 'ice') })
      } else if (c === 'O') {
        burrow = { id: id(), kind: 'burrow', lane: 'surface', x: xs[i] + 0.1, w: 0.8, h: 0, vx: 0, stopper: !!p.end, to: 0, hit: false, done: false }
        this.hazards.push(burrow)
      } else if (c === 'o') {
        add({ kind: 'exit', lane: 'surface', x: xs[i] + 0.1, w: 0.8, h: 0 })
        if (burrow) {
          burrow.to = xs[i] + 0.5
          this.tunnels.push({ x0: burrow.x + 0.4, x1: burrow.to })
        }
      } else if (c === 'G') {
        add({ kind: 'gate', lane: 'surface', x: xs[i] + 0.5, w: 0, h: 0 })
        this.chaseEndAt = xs[i] + 300 + rand(this.rng) * 200
      }

      const a = AIR[air[i]]
      if (a) this.items.push({ id: id(), kind: a[0], lane: 'surface', x: xs[i] + (xs[i + 1] - xs[i]) / 2, y: a[1], taken: false })
      if (air[i] === 't' && air[i - 1] !== 't') {
        let j = i
        while (air[j + 1] === 't') j++
        this.covers.push({ x0: xs[i], x1: xs[j + 1] })
      }
      const t = tunnel[i], mid = xs[i] + (xs[i + 1] - xs[i]) / 2
      if (t === 'a') this.items.push({ id: id(), kind: 'apple', lane: 'tunnel', x: mid, y: 0.35, taken: false })
    }

    this.end = xs[n] + (6 + rand(this.rng) * 7) * k
    // Underground scenery between the stretches, never inside a tunnel.
    while (this.nextVignette < this.end) {
      let v = this.nextVignette
      const kind = VIGNETTES[Math.floor(rand(this.rng) * VIGNETTES.length)]
      const finds = [kind]
      if (FINDS.includes(kind)) {
        const rest = FINDS.filter((f) => f !== kind)
        for (let n = Math.floor(rand(this.rng) * 3); n > 0; n--) finds.push(...rest.splice(Math.floor(rand(this.rng) * rest.length), 1))
      }
      for (const kind of finds) {
        if (v >= this.end) break
        if (!this.tunnels.some((t) => v > t.x0 - 4 && v < t.x1 + 4)) this.vignettes.push({ id: id(), kind, x: v })
        v += 3 + rand(this.rng) * 3
      }
      this.nextVignette = v + 15 + rand(this.rng) * 26
    }
  }
}
