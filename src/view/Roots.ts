import { Container, Graphics, GraphicsContext } from 'pixi.js'
import type { Hazard } from '../game/Course'
import { rand } from '../game/World'
import { PX, SURFACE, sx, view } from './Layout'

/** The painted roots' flat orange. */
const ROOT = 0xb65a34
/** At most one root every CELL metres (some cells have none); DESIGNS drawn, each placed flipped and scaled. */
const CELL = 2.4
const DESIGNS = 32

type P = [number, number]
/** Seeded random numbers from a few integers. */
const rng = (...n: number[]) => ({ s: n.reduce((h, v) => Math.imul(h ^ v, 0x9e3779b1) >>> 0, 0x2545f491) })

/** A point on the quadratic curve a → b bending towards c. */
function at(a: P, c: P, b: P, t: number): P {
  const u = 1 - t
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]
}

/** A limb tapering from w0 at a to w1 at b along that curve, with a round joint for whatever grows on from b. */
function limb(g: GraphicsContext, a: P, c: P, b: P, w0: number, w1: number) {
  const l: number[] = []
  const r: number[] = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const [x, y] = at(a, c, b, t)
    const dx = 2 * (1 - t) * (c[0] - a[0]) + 2 * t * (b[0] - c[0])
    const dy = 2 * (1 - t) * (c[1] - a[1]) + 2 * t * (b[1] - c[1])
    const k = (w0 + (w1 - w0) * t) / 2 / (Math.hypot(dx, dy) || 1)
    l.push(x - dy * k, y + dx * k)
    r.unshift(x + dy * k, y - dx * k)
  }
  g.poly([...l, ...r]).fill(ROOT)
  if (w1 > 1.5) g.circle(b[0], b[1], w1 / 2).fill(ROOT)
}

/** A root growing from p at `angle` (0 is straight down): it wanders on down, forking off thinner shoots as it goes. */
function grow(g: GraphicsContext, r: { s: number }, p: P, angle: number, len: number, w: number, depth: number) {
  angle = Math.max(-1.3, Math.min(1.3, angle)) // roots go down, or sideways, never back up
  const b: P = [p[0] + Math.sin(angle) * len, p[1] + Math.cos(angle) * len]
  const bend = (rand(r) - 0.5) * 0.7 * len
  const c: P = [(p[0] + b[0]) / 2 + Math.cos(angle) * bend, (p[1] + b[1]) / 2 - Math.sin(angle) * bend]
  const tip = depth > 0 ? w * 0.62 : 0.7
  limb(g, p, c, b, w, tip)
  if (depth <= 0) return
  const shoots = rand(r) < 0.5 ? 1 : 2
  for (let i = 0; i < shoots; i++) {
    const t = 0.3 + rand(r) * 0.55
    const side = rand(r) < 0.5 ? -1 : 1
    grow(g, r, at(p, c, b, t), angle + side * (0.55 + rand(r) * 0.6), len * (0.4 + rand(r) * 0.35), (w + (tip - w) * t) * 0.6, depth - (rand(r) < 0.4 ? 2 : 1))
  }
  grow(g, r, b, angle * 0.5 + (rand(r) - 0.5) * 0.8, len * (0.6 + rand(r) * 0.25), tip, depth - 1)
}

/** One root system hanging from (0, 0): a short trunk splitting into one to three spreading roots. */
function design(i: number) {
  const g = new GraphicsContext()
  const r = rng(i, 7)
  const w = 7 + rand(r) * 5
  const b: P = [(rand(r) - 0.5) * 8, 14 + rand(r) * 22]
  limb(g, [0, -4], [(rand(r) - 0.5) * 10, b[1] / 2], b, w, w * 0.8)
  const n = 1 + Math.floor(rand(r) * 3)
  const fan = 0.5 + rand(r) * 0.6
  for (let j = 0; j < n; j++) {
    const angle = n === 1 ? (rand(r) - 0.5) * 0.4 : -fan + (2 * fan * j) / (n - 1) + (rand(r) - 0.5) * 0.3
    grow(g, r, b, angle, 24 + rand(r) * 26, w * (n === 1 ? 0.8 : 0.62), n === 1 ? 3 : 2)
  }
  return g
}

/** A root arching out of a tunnel floor and back in (w wide, h high, feet at y = 0), with rootlets hanging off it. */
export function drawArch(g: GraphicsContext, seed: number, w: number, h: number) {
  const r = rng(seed, 11)
  const lean = (rand(r) - 0.5) * w * 0.35
  const flip = rand(r) < 0.5 ? -1 : 1
  const a: P = [(-w / 2) * flip, 8]
  const b: P = [(w / 2) * flip, 8]
  // the curve's midpoint is (a + 2c + b) / 4: put it at the arch's top
  const c: P = [2 * lean, 2 * -h - 8]
  limb(g, a, c, b, 12 + rand(r) * 4, 6 + rand(r) * 3)
  for (let i = 0, n = 2 + Math.floor(rand(r) * 3); i < n; i++) {
    const t = 0.15 + rand(r) * 0.7
    grow(g, r, at(a, c, b, t), (rand(r) - 0.5) * 1.2, 10 + rand(r) * 14, 4.5, rand(r) < 0.5 ? 1 : 0)
  }
}

/** Roots hanging from the grass line into the soil band, every one its own shape; they scroll with the ground. */
export class Roots {
  c = new Container()
  private designs = Array.from({ length: DESIGNS }, (_, i) => design(i))
  /** Cell -> its root and where it is (m), or null for a gap. */
  private shown = new Map<number, { g: Graphics; x: number } | null>()

  update(cam: number, hazards: Hazard[]) {
    const from = Math.floor((cam - view.dashX / PX - 1) / CELL)
    const to = Math.ceil((cam + (view.W - view.dashX) / PX + 1) / CELL)
    for (const [i, root] of this.shown) {
      if (i >= from && i <= to) continue
      root?.g.destroy() // the design's context is shared and stays
      this.shown.delete(i)
    }
    for (let i = from; i <= to; i++) {
      if (!this.shown.has(i)) this.shown.set(i, this.place(i, hazards))
      const root = this.shown.get(i)
      if (root) root.g.x = sx(root.x, cam)
    }
  }

  private place(i: number, hazards: Hazard[]) {
    const r = rng(i, 3)
    if (rand(r) < 0.3) return null // a gap
    const x = (i + rand(r) * 0.8) * CELL
    // nothing hangs under a stream's water
    if (hazards.some((h) => (h.kind === 'stream' || h.kind === 'ice') && x > h.x - 1 && x < h.x + h.w + 1)) return null
    const k = 0.75 + rand(r) * 0.6
    const g = new Graphics(this.designs[Math.floor(rand(r) * DESIGNS)])
    g.scale.set(rand(r) < 0.5 ? -k : k, k)
    g.y = SURFACE + 10
    this.c.addChild(g)
    return { g, x }
  }
}
