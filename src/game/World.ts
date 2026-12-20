/** Everything that changes with distance alone: biome, season, time of day, weather and the speed ramp. */

export const BIOMES = ['meadow', 'farmland', 'woodland', 'riverside'] as const
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export const TIMES = ['dawn', 'day', 'dusk', 'night'] as const
export const WEATHERS = ['clear', 'rain', 'wind', 'fog', 'snow'] as const
export type Biome = (typeof BIOMES)[number]
export type Season = (typeof SEASONS)[number]
export type Time = (typeof TIMES)[number]
export type Weather = (typeof WEATHERS)[number]

/** Metres per biome, per season (each season passes all four biomes) and per day (out of step with the seasons). */
export const BIOME_LENGTH = 250
export const SEASON_LENGTH = 1000
export const DAY_LENGTH = 1200
/** Weather comes in spells of this many metres. */
export const SPELL_LENGTH = 150

/** The ramp: about 8 m/s at the start, easing towards 16 m/s (15 m/s by 5 km). */
export const MIN_SPEED = 8
export const MAX_SPEED = 16
export const baseSpeed = (d: number) => MIN_SPEED + (MAX_SPEED - MIN_SPEED) * (1 - Math.exp(-Math.max(0, d) / 2200))

const mod = (a: number, n: number) => ((a % n) + n) % n

/** Sky keys over one day (phase 0–1): the run starts in the morning; night falls about 700 m in. */
const SKY: [number, Time][] = [
  [0, 'day'], [0.42, 'day'], [0.5, 'dusk'], [0.58, 'night'], [0.84, 'night'], [0.92, 'dawn'], [1, 'day'],
]
const DARK: Record<Time, number> = { day: 0, dawn: 0.35, dusk: 0.35, night: 1 }

/** Deterministic 0–1 from a seed and an integer: weather spells don't depend on what else drew random numbers. */
export function hash(seed: number, n: number) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n + 0x632be5ab, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Seeded random numbers (mulberry32); the state is a plain number, so a Run can be copied. */
export function rand(state: { s: number }) {
  let t = (state.s = (state.s + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export interface Overrides {
  biome?: Biome
  season?: Season
  time?: Time
  weather?: Weather
}

export class World {
  seed: number
  o: Overrides

  constructor(seed = 1, o: Overrides = {}) {
    this.seed = seed
    this.o = o
  }

  biome(d: number): Biome {
    return this.o.biome ?? BIOMES[Math.floor(mod(d, BIOME_LENGTH * BIOMES.length) / BIOME_LENGTH)]
  }

  season(d: number): Season {
    return this.o.season ?? SEASONS[Math.floor(mod(d, SEASON_LENGTH * SEASONS.length) / SEASON_LENGTH)]
  }

  /** The two skies to blend and how far from a to b. */
  sky(d: number): { a: Time; b: Time; t: number } {
    if (this.o.time) return { a: this.o.time, b: this.o.time, t: 0 }
    const p = mod(d, DAY_LENGTH) / DAY_LENGTH
    for (let i = 1; i < SKY.length; i++)
      if (p <= SKY[i][0]) {
        const [p0, a] = SKY[i - 1], [p1, b] = SKY[i]
        return { a, b, t: (p - p0) / (p1 - p0) }
      }
    return { a: 'day', b: 'day', t: 0 }
  }

  /** 0 by day, about a third at dawn and dusk, 1 at night. */
  darkness(d: number) {
    const { a, b, t } = this.sky(d)
    return DARK[a] + (DARK[b] - DARK[a]) * t
  }

  weather(d: number): Weather {
    if (this.o.weather) return this.o.weather
    const spell = Math.floor(d / SPELL_LENGTH)
    if (spell < 1) return 'clear' // the first stretch is always fair
    const at = spell * SPELL_LENGTH
    const season = this.season(at), biome = this.biome(at)
    const wet = season === 'spring' || season === 'autumn'
    const dawn = this.sky(at).a === 'dawn' || this.sky(at).b === 'dawn'
    const w: Record<Weather, number> = {
      clear: 5,
      rain: season === 'winter' ? 0 : wet ? 2 : 0.8,
      wind: 1.2,
      fog: (dawn ? 2 : 0.4) + (biome === 'riverside' ? 1.2 : 0),
      snow: season === 'winter' ? 3 : 0,
    }
    let r = hash(this.seed, spell) * Object.values(w).reduce((a, b) => a + b)
    for (const k of WEATHERS) if ((r -= w[k]) < 0) return k
    return 'clear'
  }
}
