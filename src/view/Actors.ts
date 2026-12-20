import { Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import type { Hazard, Item, Span } from '../game/Course'
import type { Run, RunEvent } from '../game/Run'
import { anims, frames, layer } from './Art'
import { PX, SURFACE, TUNNEL_FLOOR, sx, view } from './Layout'

/** Sprite scales: the fox reads a little larger than his hitbox, which feels fair. */
const DASH_SCALE = 0.48
const EXTRA_SCALE = 0.56
const DOG_SCALE = 0.5
const DOG_EXTRA_SCALE = 0.42
const SHEEP_SCALE = 0.4
const PICKUP_SCALE = 0.42

/** Run frames: the most stretched (take-off), the reach forward (falling) and where the cycle resumes on landing. */
const STRETCH = 0
const REACH = 22
const LAND = 16
const TILT = 0.26

const floorY = (lane: string) => (lane === 'tunnel' ? TUNNEL_FLOOR : SURFACE)
const prop = (name: string, winter: boolean): Texture => (winter && frames[`props-winter/${name}`]) || frames[`props/${name}`]

function sprite(tex: Texture, x: number, y: number, sxScale: number, syScale = sxScale) {
  const s = new Sprite(tex)
  s.position.set(x, y)
  s.scale.set(sxScale, syScale)
  return s
}

/** A hazard drawn in its own container: x = 0 at its left edge, y = 0 on the lane floor. */
function hazard(h: Hazard, winter: boolean): Container {
  const c = new Container()
  const w = h.w * PX
  /** n copies of a prop spread across the hazard's width. */
  const row = (name: string, height: number, each: number) => {
    const t = prop(name, winter)
    const k = height / t.height
    const n = Math.max(1, Math.round(h.w / each))
    for (let i = 0; i < n; i++) c.addChild(sprite(t, (w * (i + 0.5)) / n, 8, k * (i % 2 ? -1 : 1), k))
  }
  /** One prop stretched to the hazard (a stream, a mud patch), keeping a little of its painted rim. */
  const flat = (name: string, extra: number, height: number, y: number) => {
    const t = prop(name, winter)
    c.addChild(sprite(t, w / 2, y, (w + extra * PX) / t.width, height / t.height))
  }
  /** A solid prop as tall as its top; a long one (a wall) is squeezed towards its hitbox, to no less than 60% of its shape. */
  const solid = (name: string, squeeze = true) => {
    const t = prop(name, winter)
    const ky = (h.h * PX * 1.15) / t.height
    c.addChild(sprite(t, w / 2, 8, squeeze ? Math.max((w + 0.35 * PX) / t.width, ky * 0.6) : ky, ky))
  }
  switch (h.kind) {
    case 'fence':
      solid(h.id % 2 ? 'fence-a' : 'fence-b', false)
      break
    case 'wall':
      solid('wall')
      break
    case 'hay':
      row('hay', h.h * PX * 1.1, 1.3)
      break
    case 'bramble':
      row('bramble', h.h * PX * 1.3, 1.1)
      break
    case 'stream':
    case 'ice':
      flat('stream', 0.7, 80, 68)
      break
    case 'mud':
      flat('mud', 0.4, 36, 14)
      break
    case 'puddle':
      flat('puddle', 0.4, 36, 14)
      break
    case 'burrow':
      c.addChild(sprite(prop('mound', winter), w / 2, 10, 0.42))
      break
    case 'exit':
      c.addChild(sprite(frames['props/exit'], w / 2, 8, 0.45))
      break
    case 'gate':
      c.addChild(sprite(frames['props/gate'], w / 2, 8, 0.62))
      break
    case 'root':
      c.addChild(sprite(frames['under-wide/roots'], w / 2, 6, 0.16))
      break
    case 'sheep': {
      const s = sprite(anims['sheep/walk'][0], w / 2, 6, SHEEP_SCALE)
      s.label = 'sheep'
      c.addChild(s)
      break
    }
  }
  return c
}

interface Fx {
  s: Container
  life: number
  max: number
  vx: number
  vy: number
  grow: number
}

/** Dash, the dog, sheep, hazards, pickups, tunnels and the little effects; all placed from the run each frame. */
export class Actors {
  /** Behind the ground strip: the farmstead. */
  back = new Container()
  /** On the soil band: underground vignettes and tunnel cut-aways. */
  under = new Container()
  lane = new Container()
  fx = new Container()
  /** In front of everything: tall grass. */
  fore = new Container()
  /** Not graded by the time of day: the dog indicator. */
  hud = new Container()

  private dash = new Sprite()
  private dog = new Sprite()
  private hazards = new Map<number, Container>()
  private items = new Map<number, Sprite>()
  private tunnels = new Map<number, Container>()
  private vignettes = new Map<number, Sprite>()
  private covers = new Map<number, Container>()
  private farm = new Sprite(frames['farmstead/farmstead'])
  private paw = new Sprite(frames['pickups/paw'])
  private effects: Fx[] = []
  private phase = 0
  private tilt = 0
  private squash = 0
  private glance = 0
  private dogX = 0
  private dogPhase = 0
  private dogStop = 0
  private gateX = -Infinity
  private gateT = 0
  private t = 0

  constructor() {
    this.dash.anchor.set(0.5, 1)
    this.dog.anchor.set(0.5, 1)
    this.dog.visible = false
    this.farm.anchor.set(1, 1)
    this.farm.scale.set(0.8)
    this.farm.visible = false
    this.back.addChild(this.farm)
    this.lane.addChild(this.dog, this.dash)
    this.paw.anchor.set(0.5)
    this.paw.visible = false
    this.hud.addChild(this.paw)
  }

  /** Footfalls so far: two to a run cycle. */
  get stride() {
    return this.phase / 12
  }

  reset() {
    for (const m of [this.hazards, this.items, this.tunnels, this.vignettes, this.covers]) {
      for (const c of m.values()) c.destroy({ children: true })
      m.clear()
    }
    for (const f of this.effects) f.s.destroy()
    this.effects = []
    this.dog.visible = false
    this.gateX = -Infinity
    this.glance = this.squash = this.tilt = 0
  }

  /** Visual reactions to what the run reported this frame. */
  event(e: RunEvent, run: Run) {
    const d = run.dash
    const feetY = floorY(d.lane) - d.y * PX
    switch (e.type) {
      case 'jump':
        this.squash = 1
        this.puff('pickups/dust', view.dashX - 20, feetY, 0.3)
        break
      case 'land':
        this.squash = -1
        this.phase = LAND
        this.puff('pickups/dust', view.dashX, feetY, 0.35)
        break
      case 'clear':
        this.pop(`+${e.value}`, view.dashX, feetY - 120, 0xffe9a8)
        break
      case 'near':
        this.pop('Close one! +10', view.dashX, feetY - 170, 0xffb15c)
        break
      case 'pickup': {
        const item = run.course.items.find((i) => i.id === e.id)
        const y = item ? floorY(item.lane) - item.y * PX - 20 : feetY - 60
        this.puff('pickups/sparkle', view.dashX + 30, y, 0.5)
        if (e.kind === 'apple') this.pop('+10', view.dashX + 30, y - 60, 0xff8a65)
        break
      }
      case 'mud':
        this.puff('pickups/dust', view.dashX, feetY, 0.4, 0x7a4a26)
        break
      case 'splash':
      case 'swept':
        this.puff('pickups/splash', view.dashX + 10, SURFACE + 10, 0.55)
        break
      case 'hit':
        this.puff('pickups/dust', view.dashX + 50, feetY - 30, 0.4)
        break
      case 'dive':
      case 'emerge':
        this.puff('pickups/dust', view.dashX, SURFACE, 0.45, 0x8a5a36)
        break
      case 'escape':
        this.glance = 1.1
        this.dogStop = 0
        this.pop(e.kind === 'burrow' ? 'Gone to ground!' : 'Escaped!', view.dashX, feetY - 150, 0xbff0a0)
        break
      case 'chase':
        this.gateX = e.x ?? d.x
        this.gateT = 0
        this.dogX = this.gateX
        this.dogStop = 0
        break
    }
  }

  update(run: Run, cam: number, dt: number, winter: (x: number) => boolean) {
    this.t += dt
    this.course(run, cam, winter)
    this.updateDash(run, dt)
    this.updateDog(run, cam, dt)
    this.updateFx(dt)
  }

  private course(run: Run, cam: number, winter: (x: number) => boolean) {
    const c = run.course
    const left = cam - (view.dashX + 200) / PX, right = cam + (view.W - view.dashX + 400) / PX
    const visible = (x0: number, x1: number) => x1 > left && x0 < right

    sync(this.hazards, c.hazards.filter((h) => visible(h.x, h.x + h.w)), (h) => h.id, (h) => {
      const g = hazard(h, winter(h.x))
      this.lane.addChildAt(g, 0)
      return g
    }, (g, h) => {
      g.position.set(sx(h.x, cam), floorY(h.lane))
      const sheep = g.getChildByLabel('sheep') as Sprite | null
      if (sheep) {
        const walk = anims['sheep/walk']
        sheep.texture = walk[Math.floor(this.t * (h.vx ? 10 : 4) + h.id) % walk.length]
      }
    })

    sync(this.items, c.items.filter((i) => !i.taken && visible(i.x, i.x)), (i) => i.id, (i) => {
      const s = new Sprite(frames[`pickups/${i.kind}`])
      s.anchor.set(0.5)
      s.scale.set(PICKUP_SCALE)
      this.lane.addChild(s)
      return s
    }, (s, i: Item) => {
      s.position.set(sx(i.x, cam), floorY(i.lane) - i.y * PX - 20 + Math.sin(this.t * 3 + i.id) * 5)
      s.rotation = Math.sin(this.t * 2 + i.id) * 0.12
    })

    sync(this.tunnels, c.tunnels.filter((t) => visible(t.x0, t.x1)), (t) => t.x0, (t: Span) => {
      const w = (t.x1 - t.x0) * PX
      const g = new Container()
      const shape = (c: Graphics) => c.roundRect(-30, TUNNEL_FLOOR - 160, w + 60, 190, 90)
      g.addChild(shape(new Graphics()).fill({ color: 0x2c1a10, alpha: 0.92 }))
      // the painted tunnel interior, when there is one (docs/artwork.md), clipped to the burrow's shape
      const tex = layer('tunnel')
      if (tex) {
        const inside = new TilingSprite({ texture: tex, x: -30, y: TUNNEL_FLOOR - 160, width: w + 60, height: 190 })
        inside.tileScale.set(190 / tex.height)
        const mask = shape(new Graphics()).fill(0xffffff)
        g.addChild(inside, mask)
        inside.mask = mask
      } else g.addChild(new Graphics().roundRect(-10, TUNNEL_FLOOR - 4, w + 20, 16, 8).fill(0x4a2e1a))
      this.under.addChild(g)
      return g
    }, (g, t) => (g.x = sx(t.x0, cam)))

    sync(this.vignettes, c.vignettes.filter((v) => visible(v.x - 4, v.x + 4)), (v) => v.id, (v) => {
      const tex = frames[`under-wide/${v.kind}`] ?? frames[`under-small/${v.kind}`]
      const s = new Sprite(tex)
      s.anchor.set(0.5)
      s.scale.set(frames[`under-wide/${v.kind}`] ? 0.42 : 0.36)
      s.y = 880 + (v.id % 3) * 45
      this.under.addChildAt(s, 0)
      return s
    }, (s, v) => (s.x = sx(v.x, cam)))

    sync(this.covers, c.covers.filter((t) => visible(t.x0, t.x1)), (t) => t.x0, (t: Span) => {
      const g = new Container()
      const tex = prop('tall-grass', winter(t.x0))
      for (let x = -0.2, i = 0; x <= t.x1 - t.x0 + 0.2; x += 0.28, i++) {
        const s = sprite(tex, x * PX, 14 + (i % 3) * 6, (0.5 + (i % 4) * 0.06) * (i % 2 ? -1 : 1), 0.5 + ((i * 7) % 5) * 0.05)
        g.addChild(s)
      }
      this.fore.addChild(g)
      return g
    }, (g, t) => {
      g.position.set(sx(t.x0, cam), SURFACE)
      g.children.forEach((s, i) => (s.skew.x = Math.sin(this.t * 2.2 + i * 0.7) * 0.08))
    })

    const gate = c.hazards.find((h) => h.kind === 'gate')
    this.farm.visible = !!gate && visible(gate.x - 12, gate.x)
    if (gate) this.farm.position.set(sx(gate.x - 0.3, cam), SURFACE + 14)
  }

  private updateDash(run: Run, dt: number) {
    const d = run.dash
    const s = this.dash
    const run24 = anims['dash/run']
    let tex = run24[Math.floor(this.phase) % run24.length]
    let extra = ''
    let y = floorY(d.lane) - d.y * PX
    let tilt = 0
    let alpha = 1
    this.glance = Math.max(0, this.glance - dt)

    if (run.over === 'swept') {
      extra = 'swept'
      y = SURFACE + 34 + Math.sin(this.t * 4) * 5
      tilt = Math.sin(this.t * 2) * 0.1
    } else if (run.over === 'caught') extra = 'sit'
    else if (d.dive > 0) {
      const p = 1 - d.dive / 0.35
      extra = p < 0.5 ? 'dive' : 'dive-deep'
      y = SURFACE + p * 50
      alpha = 1 - Math.max(0, p - 0.6) / 0.4
    } else if (d.emerge > 0) {
      extra = 'emerge'
      y = SURFACE + (d.emerge / 0.3) * 40
    } else if (d.stagger > 0 && d.grounded) extra = 'stumble'
    else if (!d.grounded) {
      tex = run24[d.vy > 1.5 ? STRETCH : d.vy > -2 ? STRETCH + 2 : REACH]
      tilt = Math.max(-TILT, Math.min(TILT, -d.vy / Math.max(8, run.speed) * 0.6))
    } else if (this.glance > 0 && this.glance < 0.9) extra = 'glance'
    else this.phase += dt * Math.max(14, Math.min(52, run.speed * 3.2))

    if (extra) {
      s.texture = frames[`dash-extra/${extra}`]
      s.anchor.set(0.5, 1)
      s.scale.set(EXTRA_SCALE)
    } else {
      s.texture = tex
      s.anchor.copyFrom(tex.defaultAnchor ?? { x: 0.5, y: 1 })
      s.scale.set(DASH_SCALE)
    }
    // squash and stretch on take-off (+) and landing (-)
    const q = this.squash
    this.squash -= Math.sign(q) * Math.min(Math.abs(q), dt / 0.14)
    s.scale.x *= 1 + Math.abs(q) * 0.08
    s.scale.y *= 1 + q * 0.06 - Math.abs(q) * 0.1 * (q < 0 ? 1 : 0)
    this.tilt += (tilt - this.tilt) * Math.min(1, dt * 14)
    s.rotation = this.tilt
    s.position.set(view.dashX, y)
    s.alpha = alpha
    s.tint = d.invincible > 0 ? (Math.sin(this.t * 18) > 0 ? 0xffd2f4 : 0xffffff) : 0xffffff
  }

  private updateDog(run: Run, cam: number, dt: number) {
    const ch = run.chase
    const g = this.dog
    if (ch.state === 'off') {
      g.visible = this.paw.visible = false
      return
    }
    const runFrames = anims['dog-run/run']
    let tex: Texture = runFrames[Math.floor(this.dogPhase) % runFrames.length]
    let scale = DOG_SCALE
    if (run.over === 'caught') {
      this.dogX = run.dash.x - 1.1
      tex = frames['dog-extra/sit']
      scale = DOG_EXTRA_SCALE
    } else if (ch.state === 'on') {
      // it bursts out of the gate on Dash's tail and gathers speed, dropping back to its real gap
      this.gateT += dt
      this.dogX = Math.max(this.gateX - 1.5 + this.gateT * run.base * 0.5, run.dash.x - ch.gap)
      this.dogPhase += dt * Math.max(14, run.base * 3)
    } else {
      // stopped: run up to the obstacle, skid, then sit and bark (or sniff at the burrow)
      const target = ch.stopX - (ch.how === 'burrow' ? 0.9 : 0.6)
      if (this.dogX < target - 0.05) {
        this.dogX = Math.min(target, this.dogX + run.base * dt)
        this.dogPhase += dt * Math.max(14, run.base * 3)
      } else {
        this.dogStop += dt
        tex = this.dogStop < 0.4 ? frames['dog-extra/skid'] : frames[`dog-extra/${Math.floor(this.dogStop * 4) % 2 ? 'bark' : 'bark-2'}`]
        if (ch.how === 'burrow' && this.dogStop >= 0.4) tex = frames['dog-extra/sit']
        scale = DOG_EXTRA_SCALE
      }
    }
    g.texture = tex
    g.scale.set(scale)
    g.position.set(sx(this.dogX, cam), SURFACE + 4)
    g.visible = g.x > -300
    // the dog's paw print at the left edge while it is off screen, brighter as it closes in
    this.paw.visible = ch.state === 'on' && !run.over && g.x < 40
    if (this.paw.visible) {
      const near = Math.max(0, Math.min(1, 1 - (ch.gap - view.dashX / PX) / 8))
      this.paw.position.set(48, SURFACE - 70)
      this.paw.alpha = 0.35 + near * 0.65
      this.paw.scale.set(0.3 * (1 + (near > 0.6 ? Math.sin(this.t * 14) * 0.12 : 0)))
    }
  }

  private puff(name: string, x: number, y: number, scale: number, tint = 0xffffff) {
    const s = new Sprite(frames[name])
    s.anchor.set(0.5)
    s.position.set(x, y)
    s.scale.set(scale * 0.6)
    s.tint = tint
    this.fx.addChild(s)
    this.effects.push({ s, life: 0.5, max: 0.5, vx: -120, vy: -30, grow: scale })
  }

  private pop(text: string, x: number, y: number, color: number) {
    const s = new Text({
      text,
      style: { fontFamily: 'ui-rounded, system-ui, sans-serif', fontWeight: '900', fontSize: 38, fill: color, stroke: { color: 0x3b1d0e, width: 7 } },
    })
    s.anchor.set(0.5)
    s.position.set(x, y)
    this.fx.addChild(s)
    this.effects.push({ s, life: 0.9, max: 0.9, vx: 0, vy: -70, grow: 0 })
  }

  private updateFx(dt: number) {
    this.effects = this.effects.filter((f) => {
      f.life -= dt
      if (f.life <= 0) {
        f.s.destroy()
        return false
      }
      const p = 1 - f.life / f.max
      f.s.x += f.vx * dt
      f.s.y += f.vy * dt
      f.s.alpha = Math.min(1, (1 - p) * 2)
      if (f.grow) f.s.scale.set(f.grow * (0.6 + p * 0.6))
      return true
    })
  }
}

/** Keep a map of display objects in step with a list: make the new, place the live, destroy the gone. */
function sync<T, D extends Container>(map: Map<number, D>, list: T[], key: (t: T) => number, make: (t: T) => D, place: (d: D, t: T) => void) {
  const live = new Set<number>()
  for (const t of list) {
    const k = key(t)
    live.add(k)
    let d = map.get(k)
    if (!d) map.set(k, (d = make(t)))
    place(d, t)
  }
  for (const [k, d] of map)
    if (!live.has(k)) {
      d.destroy({ children: true })
      map.delete(k)
    }
}
