import { Color, Container, Sprite, TilingSprite } from 'pixi.js'
import type { Time, World } from '../game/World'
import { isLoaded, layer, LAYERS, unloadLayer } from './Art'
import { PX, view } from './Layout'

interface Depth {
  key: 'far' | 'mid' | 'near' | 'ground'
  /** Scroll factor. */
  f: number
  /** Band top and height in design units: each painted strip is scaled to its band. */
  top: number
  h: number
}
export const DEPTHS: Depth[] = [
  { key: 'far', f: 0.1, top: 200, h: 500 },
  { key: 'mid', f: 0.3, top: 80, h: 620 },
  { key: 'near', f: 0.6, top: 0, h: 720 },
  { key: 'ground', f: 1, top: 640, h: 440 },
]
const INSET = 4
/** Seconds a new biome or season takes to cross-fade in. */
const FADE = 3
/** How far ahead (m) upcoming layer sets are fetched, and kept. */
const AHEAD = 320
const KEEP = (n: string) => n.startsWith('meadow-spring-') || n.startsWith('sky-') || n === 'tunnel'

/** Colour grade of the painted land by time of day. */
const GRADE: Record<Time, Color> = {
  dawn: new Color(0xf7d4c6),
  day: new Color(0xffffff),
  dusk: new Color(0xf2b48e),
  night: new Color(0x5c6c9c),
}
const mix = (a: Color, b: Color, t: number) =>
  new Color([a.red + (b.red - a.red) * t, a.green + (b.green - a.green) * t, a.blue + (b.blue - a.blue) * t])

/** Layer names for a depth at a place, best first: missing or still-loading art falls back to meadow and to spring. */
export function names(world: World, x: number, depth: string) {
  const b = world.biome(x), s = world.season(x)
  return [`${b}-${s}-${depth}`, `meadow-${s}-${depth}`, `${b}-spring-${depth}`, `meadow-spring-${depth}`].filter((n) => LAYERS[n])
}

/** One depth: a seamless painted strip tiled across the screen, and the next one fading in over it when the place changes. */
class Strip {
  c = new Container()
  name = ''
  private next = ''
  private a = new TilingSprite()
  private b = new TilingSprite()
  readonly d: Depth

  constructor(d: Depth) {
    this.d = d
    for (const s of [this.a, this.b]) {
      // start a few units into the (transparent) top of the strip: tiling wraps vertically too, and the first row would
      // otherwise blend with the opaque bottom row into a hairline
      const inset = d.top > 0 ? INSET : 0 // the near canopy runs off the top of the screen anyway
      s.y = d.top + inset
      s.height = d.h - inset
      s.tilePosition.y = -inset
      s.visible = false
    }
    this.c.addChild(this.a, this.b)
  }

  clear() {
    this.name = this.next = ''
    this.a.visible = this.b.visible = false
  }

  private show(s: TilingSprite, name: string) {
    const tex = layer(name)!
    s.texture = tex
    s.tileScale.set(this.d.h / tex.height)
    s.visible = true
  }

  update(cam: number, world: World, dt: number) {
    // what should be here: the place at the right edge of the screen
    const list = names(world, cam + (view.W - view.dashX) / PX, this.d.key)
    layer(list[0])
    const want = list.find(isLoaded)
    if (want && !this.name) {
      this.name = want
      this.show(this.a, want)
      this.a.alpha = 1
    } else if (want && want !== this.name && !this.next) {
      this.next = want
      this.show(this.b, want)
      this.b.alpha = 0
    }
    if (this.next) {
      this.b.alpha = Math.min(1, this.b.alpha + dt / FADE)
      if (this.b.alpha >= 1) {
        // the new strip is in: it becomes the base
        ;[this.a, this.b] = [this.b, this.a]
        this.c.swapChildren(this.a, this.b)
        this.name = this.next
        this.next = ''
        this.b.visible = false
      }
    }
    for (const s of [this.a, this.b]) {
      s.width = view.W
      s.tilePosition.x = -cam * PX * this.d.f
    }
  }

  /** Names this strip is showing (so they are not unloaded). */
  get using() {
    return [this.name, this.next].filter(Boolean)
  }
}

/** The sky, crossfaded by time of day, and the painted land: far hills, tree line, near foliage and the ground with its soil band. */
export class Parallax {
  sky = new Container()
  private skyA = new Sprite()
  private skyB = new Sprite()
  strips = DEPTHS.map((d) => new Strip(d))
  /** Tint for the land and actors by time of day (Stage applies it). */
  grade = new Color(0xffffff)
  private tidy = 0

  constructor() {
    this.sky.addChild(this.skyA, this.skyB)
  }

  reset() {
    for (const s of this.strips) s.clear()
  }

  update(cam: number, world: World, dt: number) {
    const { a, b, t } = world.sky(cam)
    this.fitSky(this.skyA, `sky-${a}`, 1)
    this.fitSky(this.skyB, `sky-${b}`, t)
    this.grade = mix(GRADE[a], GRADE[b], t)
    for (const s of this.strips) s.update(cam, world, dt)

    if ((this.tidy -= dt) > 0) return
    this.tidy = 2
    const wanted = new Set<string>()
    for (let x = cam; x <= cam + AHEAD; x += 40) for (const d of DEPTHS) wanted.add(names(world, x, d.key)[0])
    for (const s of this.strips) for (const n of s.using) wanted.add(n)
    for (const n of wanted) layer(n)
    for (const n of Object.keys(LAYERS)) if (!wanted.has(n) && !KEEP(n) && isLoaded(n)) unloadLayer(n)
  }

  private fitSky(s: Sprite, name: string, alpha: number) {
    const tex = layer(name) ?? layer('sky-day')
    s.visible = !!tex && alpha > 0.01
    if (!tex || !s.visible) return
    s.texture = tex
    s.alpha = alpha
    const k = Math.max(view.W / tex.width, 740 / tex.height)
    s.scale.set(k)
    s.x = (view.W - tex.width * k) / 2
  }
}
