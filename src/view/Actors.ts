import { Container, Graphics, Sprite, Text, TilingSprite, type Texture } from 'pixi.js'
import type { Hazard, Item, Span } from '../game/Course'
import { JUMP_V } from '../game/Dash'
import type { Run, RunEvent } from '../game/Run'
import { anims, frames, layer } from './Art'
import { canvas } from './Atmosphere'
import { H, PX, SURFACE, TUNNEL_FLOOR, sx, view } from './Layout'

/** Sprite scales: the fox reads a little larger than his hitbox, which feels fair. */
const DASH_SCALE = 0.48
const EXTRA_SCALE = 0.56
const DOG_SCALE = 0.5
const DOG_EXTRA_SCALE = 0.42
const SHEEP_SCALE = 0.4
const PICKUP_SCALE = 0.42

/** Run frames for a leap: hind legs pushing off into full stretch on the way up, front paws reaching down on the way down; the cycle resumes with the front feet planted. */
const RISE = [21, 22, 23, 0]
const FALL = [0, 1, 2]
const LAND = 3
const TILT = 0.26
/** Extra poses, nudged (display px at the feet) so the head stays where the running fox's head was. */
const REG: Record<string, number> = { stumble: -52, glance: -37, sit: 0, emerge: 11, dive: -31, 'dive-deep': -8 }
/** Seconds: knocked into a stumble, pouncing into a burrow then dropping into its tunnel, leaping up the exit shaft, the hop out. */
const STUMBLE = 0.38
const DIVE_SINK = 0.2
const DIVE_END = 0.42
const EXIT_LEAP = 0.18
const HOP = 0.24
/** How far a knock sends Dash back (px). */
const KNOCK = 36

/** Underground scenes drawn large, filling most of the soil's depth as in the landscapes: scale and centre height. The
 *  dinosaur is about 6 m long; the badgers' den sits low. The rest are small, at varied depths. */
const BIG: Record<string, [number, number]> = { dinosaur: [1.15, 878], badgers: [0.95, 902] }
/** The small ones' scales: the finds a touch smaller, the chest and the hedgehog and mole a little bigger. */
const SIZE: Record<string, number> = {
  warren: 0.42 * 1.05, roots: 0.42, chest: 0.36 * 1.1, mole: 0.36 * 1.1, hedgehog: 0.36 * 1.1,
  acorns: 0.36 * 0.95, mushrooms: 0.36 * 0.95, ammonite: 0.36 * 0.95, horseshoe: 0.36 * 0.95, snail: 0.36,
}

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const ease = (k: number) => k * k * (3 - 2 * k)
type Clip = '' | 'above' | 'tunnel'

/** A tunnel's outline, from its mouth at x = 0. */
const burrowShape = (t: Span) => new Graphics().roundRect(-30, TUNNEL_FLOOR - 160, (t.x1 - t.x0) * PX + 60, 190, 90)
/** Px between a tunnel's fireflies: close enough for their glows to meet. */
const FLY_GAP = 170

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
  /** Peak opacity. */
  a: number
}

/** A sprite that blends into each new pose: the old pose fades out on top of the new one, so a change of state never pops. */
class Puppet extends Container {
  readonly body = new Sprite()
  private ghost = new Sprite()
  private key = ''
  private fade = 0
  private fadeMax = 1

  constructor() {
    super()
    this.ghost.visible = false
    this.addChild(this.body, this.ghost)
  }

  /** Show a frame anchored at the feet, `dx` px along; a new pose key cross-fades over `blend` s. */
  pose(key: string, tex: Texture, scale: number, dx: number, blend: number) {
    const b = this.body
    if (key !== this.key) {
      if (this.key && blend > 0) {
        const g = this.ghost
        g.texture = b.texture
        g.anchor.copyFrom(b.anchor)
        g.scale.copyFrom(b.scale)
        g.position.copyFrom(b.position)
        this.fade = this.fadeMax = blend
      }
      this.key = key
    }
    b.texture = tex
    b.anchor.copyFrom(tex.defaultAnchor ?? { x: 0.5, y: 1 })
    b.scale.set(scale)
    b.x = dx
  }

  tick(dt: number) {
    this.fade = Math.max(0, this.fade - dt)
    this.ghost.visible = this.fade > 0
    this.ghost.alpha = ease(this.fade / this.fadeMax)
  }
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
  /** Over the night, not graded: the fireflies that light the tunnels after dark. */
  glow = new Container()
  /** Not graded by the time of day: the dog indicator. */
  hud = new Container()

  private dash = new Puppet()
  private dog = new Puppet()
  /** Clips Dash as he sinks into a burrow or climbs out of one. */
  private clip = new Graphics()
  private clipKey = ''
  private hazards = new Map<number, Container>()
  private items = new Map<number, Sprite>()
  private tunnels = new Map<number, Container>()
  private glows = new Map<number, Container>()
  /** A firefly: a bright speck in a wide, warm halo. */
  private fly = canvas(256, 256, (g) => {
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
    grad.addColorStop(0, 'rgba(255,252,214,1)')
    grad.addColorStop(0.03, 'rgba(255,244,160,1)')
    grad.addColorStop(0.07, 'rgba(255,214,96,0.5)')
    grad.addColorStop(0.35, 'rgba(255,186,70,0.25)')
    grad.addColorStop(1, 'rgba(255,170,50,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 256)
  })
  private vignettes = new Map<number, Sprite>()
  private covers = new Map<number, Container>()
  private farm = new Sprite(frames['farmstead/farmstead'])
  private paw = new Sprite(frames['pickups/paw'])
  private effects: Fx[] = []
  private phase = 0
  private tilt = 0
  private squash = 0
  private glance = 0
  /** This leap's highest point (m) and fastest fall (m/s), for the landing frames and squash. */
  private apex = 0
  private fall = 0
  /** Seconds since a knock, a dive and an exit. */
  private hitT = 9
  private diveT = 9
  private exitT = 9
  private holeX = 0
  /** How high (m) Dash was when he pounced. */
  private diveFrom = 0
  private trail = 0
  /** Hazards shaken by a knock: id -> seconds since. */
  private wobble = new Map<number, number>()
  private dogX = 0
  private dogPhase = 0
  private dogStop = 0
  private gateX = -Infinity
  private gateT = 0
  private t = 0

  constructor() {
    this.dog.visible = false
    this.farm.anchor.set(1, 1)
    this.farm.scale.set(1.7)
    this.farm.visible = false
    this.back.addChild(this.farm)
    this.lane.addChild(this.clip, this.dog, this.dash)
    this.dash.mask = this.clip
    this.paw.anchor.set(0.5)
    this.paw.visible = false
    this.hud.addChild(this.paw)
  }

  /** Footfalls so far: two to a run cycle. */
  get stride() {
    return this.phase / 12
  }

  reset() {
    for (const m of [this.hazards, this.items, this.tunnels, this.glows, this.vignettes, this.covers]) {
      for (const c of m.values()) c.destroy({ children: true })
      m.clear()
    }
    for (const f of this.effects) f.s.destroy()
    this.effects = []
    this.dog.visible = false
    this.gateX = -Infinity
    this.glance = this.squash = this.tilt = this.phase = this.apex = this.fall = 0
    this.hitT = this.diveT = this.exitT = 9
    this.wobble.clear()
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
        // the harder the fall, the deeper the squash
        this.squash = -clamp(-this.fall / 9, 0.6, 1.4)
        this.fall = 0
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
        this.hitT = 0
        if (e.id !== undefined) this.wobble.set(e.id, 0)
        break
      case 'dive': {
        const b = run.course.hazards.find((h) => h.id === e.id)
        this.holeX = b ? b.x + b.w / 2 : d.x
        this.diveFrom = e.value ?? 0
        this.diveT = 0
        this.puff('pickups/dust', view.dashX, SURFACE, 0.45, 0x8a5a36)
        break
      }
      case 'emerge':
        this.exitT = 0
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
    for (const [id, w] of this.wobble) if (w > 0.6) this.wobble.delete(id); else this.wobble.set(id, w + dt)
    this.course(run, cam, winter)
    this.updateDash(run, cam, dt)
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
      // knocked: the top shudders while the base stays planted; a bale squashes
      const w = this.wobble.get(h.id)
      const k = w === undefined ? 0 : 1 - w / 0.6
      g.skew.x = Math.sin((w ?? 0) * 34) * 0.1 * k
      g.scale.y = h.kind === 'hay' ? 1 - Math.abs(Math.sin((w ?? 0) * 18)) * 0.08 * k : 1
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

    const tunnels = c.tunnels.filter((t) => visible(t.x0, t.x1))
    sync(this.tunnels, tunnels, (t) => t.x0, (t: Span) => {
      const w = (t.x1 - t.x0) * PX
      const g = new Container()
      g.addChild(burrowShape(t).fill({ color: 0x2c1a10, alpha: 0.92 }))
      // the painted tunnel interior, when there is one (docs/artwork.md), clipped to the burrow's shape
      const tex = layer('tunnel')
      if (tex) {
        const inside = new TilingSprite({ texture: tex, x: -30, y: TUNNEL_FLOOR - 160, width: w + 60, height: 190 })
        inside.tileScale.set(190 / tex.height)
        const mask = burrowShape(t).fill(0xffffff)
        g.addChild(inside, mask)
        inside.mask = mask
      } else g.addChild(new Graphics().roundRect(-10, TUNNEL_FLOOR - 4, w + 20, 16, 8).fill(0x4a2e1a))
      this.under.addChild(g)
      return g
    }, (g, t) => (g.x = sx(t.x0, cam)))

    this.glow.alpha = clamp((run.world.darkness(cam) - 0.35) / 0.4) // none at dusk, all out well before full night
    this.glow.visible = this.glow.alpha > 0
    sync(this.glows, tunnels, (t) => t.x0, (t) => {
      const g = new Container()
      for (let x = FLY_GAP / 2; x < (t.x1 - t.x0) * PX; x += FLY_GAP) {
        const s = new Sprite(this.fly)
        s.anchor.set(0.5)
        s.blendMode = 'add'
        g.addChild(s)
      }
      // their light stays in the tunnel, off the soil around it
      g.mask = g.addChild(burrowShape(t).fill(0xffffff))
      this.glow.addChild(g)
      return g
    }, (g, t) => {
      g.x = sx(t.x0, cam)
      g.children.forEach((s, i) => {
        if (s === g.mask) return
        // each wanders about its own spot, brightening and dimming in its own time
        s.x = FLY_GAP * (i + 0.5) + Math.sin(this.t * 0.7 + i * 2.4) * 60
        s.y = TUNNEL_FLOOR - 78 + Math.sin(this.t * 0.9 + i * 4.1) * 48
        s.scale.set(1.8 + Math.sin(i * 7.3) * 0.3)
        s.alpha = 0.75 + Math.sin(this.t * 2.2 + i * 5.7) * 0.25
      })
    })

    sync(this.vignettes, c.vignettes.filter((v) => visible(v.x - 4, v.x + 4)), (v) => v.id, (v) => {
      const tex = frames[`under-wide/${v.kind}`] ?? frames[`under-small/${v.kind}`]
      const s = new Sprite(tex)
      s.anchor.set(0.5)
      const big = BIG[v.kind]
      s.scale.set(big ? big[0] : SIZE[v.kind])
      s.y = big ? big[1] : 880 + (v.id % 3) * 45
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
    this.farm.visible = !!gate && visible(gate.x - this.farm.width / PX, gate.x)
    if (gate) this.farm.position.set(sx(gate.x - 0.3, cam), SURFACE + 22)
  }

  private updateDash(run: Run, cam: number, dt: number) {
    const d = run.dash
    const p = this.dash
    // swept away: he's gone under, leaving the splash and the game over panel
    p.visible = run.over !== 'swept'
    if (!p.visible) return
    const run24 = anims['dash/run']
    const t = this.t
    this.glance = Math.max(0, this.glance - dt)
    this.hitT += dt
    this.exitT += dt
    const diving = this.diveT < DIVE_END
    this.diveT += dt
    if (diving && this.diveT >= DIVE_END && d.grounded) {
      // touched down in the tunnel
      this.squash = -1
      this.phase = LAND
      this.puff('pickups/dust', view.dashX, TUNNEL_FLOOR, 0.35, 0x8a5a36)
    }
    if (d.grounded) this.apex = 0
    else {
      this.fall = Math.min(this.fall, d.vy)
      if (d.vy > 0) this.apex = d.y
    }

    let key = 'run'
    let tex: Texture = run24[Math.floor(this.phase) % run24.length]
    let scale = DASH_SCALE
    let blend = 0.08
    let x = view.dashX
    let y = floorY(d.lane) - d.y * PX
    let tilt = 0
    let crouch = 1
    let clip: Clip = ''
    const extra = (name: string, b: number) => {
      key = name
      tex = frames[`dash-extra/${name}`]
      scale = EXTRA_SCALE
      blend = b
    }
    const leap = (i: number) => {
      key = `leap${i}`
      tex = run24[i]
      blend = 0.05
    }
    const toExit = d.lane === 'tunnel' && run.tunnel ? (run.tunnel.x1 - d.x) / Math.max(1, run.speed) : 9

    if (run.over) extra('sit', 0.2) // caught, or out of apples
    else if (this.diveT < DIVE_END && (this.diveT < DIVE_SINK || d.grounded)) {
      // pounce onto the hole and sink into it, then drop from the tunnel roof
      const hole = sx(this.holeX, cam) - view.dashX
      if (this.diveT < DIVE_SINK) {
        const k = this.diveT / DIVE_SINK
        extra(k < 0.5 ? 'dive' : 'dive-deep', 0.06)
        x += hole * ease(Math.min(1, k * 1.5))
        // from the height he was at, down onto the hole
        y = SURFACE - this.diveFrom * PX * (1 - ease(Math.min(1, k * 2))) - Math.sin(Math.min(1, k * 1.5) * Math.PI) * 34 + clamp((k - 0.45) / 0.55) * 170
        clip = 'above'
      } else {
        const k = (this.diveT - DIVE_SINK) / (DIVE_END - DIVE_SINK)
        extra('dive-deep', 0)
        x += hole * (1 - ease(k))
        y = TUNNEL_FLOOR - 140 + k * k * 140
        clip = 'tunnel'
      }
    } else if (d.emerge > 0) {
      // out of the exit hole
      const k = 1 - d.emerge / 0.3
      extra('emerge', 0.05)
      y = SURFACE + (1 - k) * (1 - k) * 110
      clip = 'above'
    } else if (toExit < EXIT_LEAP && d.grounded) {
      // up the exit shaft, nose first
      const k = 1 - toExit / EXIT_LEAP
      leap(k < 0.5 ? 22 : 23)
      y -= k * k * 220
      tilt = -0.45 * k
      clip = 'tunnel'
    } else if (this.exitT > 0.3 && this.exitT < 0.3 + HOP && d.grounded) {
      // a little hop clear of the hole
      const k = (this.exitT - 0.3) / HOP
      leap(k < 0.5 ? 23 : 1)
      y -= Math.sin(k * Math.PI) * 26
      this.phase = LAND
    } else if (!d.grounded) {
      if (d.vy > 0) leap(RISE[Math.min(RISE.length - 1, Math.floor(clamp(1 - d.vy / JUMP_V) * RISE.length))])
      else leap(FALL[Math.min(FALL.length - 1, Math.floor(clamp(1 - d.y / Math.max(0.3, this.apex)) * FALL.length))])
      tilt = clamp((-d.vy / Math.max(8, run.speed)) * 0.6, -TILT, TILT)
      if (d.featherJump) tilt += Math.sin(t * 5) * 0.05
    } else if (d.stagger > 0 && this.hitT < STUMBLE) {
      // knocked: pitch forward, a jolt up, paws scrabbling, then back into the stride
      const k = this.hitT / STUMBLE
      extra('stumble', 0.05)
      tilt = 0.14 * (1 - k)
      y -= Math.sin(Math.min(1, k * 2.5) * Math.PI) * 16 + Math.abs(Math.sin(this.hitT * 36)) * 3 * (1 - k)
    } else if (this.glance > 0 && this.glance < 0.9) extra('glance', 0.12)
    else {
      // the stride's cadence follows the ground speed so the paws don't slide
      let cadence = Math.min(52, Math.max(run.speed * 3.2, Math.min(14, run.speed * 5)))
      const mud = run.inMud && d.invincible <= 0
      if (mud) {
        cadence *= 0.8 // heavy, sinking steps
        y += 7
        crouch = 0.95
      }
      if (d.slip > 0) {
        cadence *= 1.3 // scrabbling on the slick
        tilt -= 0.04 + Math.sin(t * 11) * 0.03
      }
      if (d.lane === 'tunnel') crouch *= 0.92
      if (run.gust > 0) tilt += run.gustDir < 0 ? 0.07 : -0.03 // into a headwind
      const step = Math.floor(this.phase / 12)
      this.phase += dt * cadence
      if (mud && Math.floor(this.phase / 12) !== step) this.puff('pickups/dust', x - 40, y, 0.28, 0x6b3f1f, { vx: -160, vy: -60 })
    }

    // knocked back, then easing up to his place
    if (this.hitT < 3) x -= KNOCK * (this.hitT < 0.06 ? this.hitT / 0.06 : Math.exp(-(this.hitT - 0.06) / 0.3))

    p.pose(key, tex, scale, scale === EXTRA_SCALE ? (REG[key] ?? 0) : 0, blend)
    p.tick(dt)
    // squash and stretch on take-off (+) and landing (-)
    const q = this.squash
    this.squash -= Math.sign(q) * Math.min(Math.abs(q), dt / 0.14)
    p.scale.set(1 + Math.abs(q) * 0.08, (1 + q * 0.06 - (q < 0 ? -q * 0.1 : 0)) * crouch)
    this.tilt += (tilt - this.tilt) * Math.min(1, dt * 14)
    p.rotation = this.tilt
    p.position.set(x, y)
    p.tint = d.invincible > 0 ? (Math.sin(t * 18) > 0 ? 0xffd2f4 : 0xffffff) : 0xffffff
    this.clipTo(clip)

    // trails: afterimages under an apple's boost, sparkles off a feather, dandelion seeds in the slow time
    this.trail -= dt
    if (this.trail <= 0 && !run.over) {
      if (d.boost > 0 && d.stagger <= 0 && !clip) {
        this.afterimage(run)
        this.trail = 0.035
      } else if (d.featherJump && !d.grounded) {
        this.puff('pickups/sparkle', x - 70, y - 50, 0.16, 0xffffff, { vx: -90, vy: 20, life: 0.6 })
        this.trail = 0.07
      } else if (run.slowmo > 0) {
        this.puff('pickups/sparkle', x + 40, y - 70, 0.12, 0xfff6d8, { vx: -50, vy: -45, life: 1.4 })
        this.trail = 0.16
      }
    }
  }

  /** The mask's shape: everything, only above the ground (into or out of a hole), or only inside the tunnel. */
  private clipTo(mode: Clip) {
    const key = `${mode}:${view.W}`
    if (key === this.clipKey) return
    this.clipKey = key
    const [top, bottom] = mode === 'above' ? [-H, SURFACE + 10] : mode === 'tunnel' ? [TUNNEL_FLOOR - 150, 2 * H] : [-H, 2 * H]
    this.clip.clear().rect(-600, top, view.W + 1200, bottom - top).fill(0xffffff)
  }

  /** A fading copy of Dash left behind in the world. */
  private afterimage(run: Run) {
    const p = this.dash
    const b = p.body
    const s = new Sprite(b.texture)
    s.anchor.copyFrom(b.anchor)
    s.scale.set(b.scale.x * p.scale.x, b.scale.y * p.scale.y)
    s.rotation = p.rotation
    s.position.set(p.x + b.x, p.y)
    s.tint = 0xffa24a
    this.lane.addChildAt(s, this.lane.getChildIndex(p))
    this.effects.push({ s, life: 0.16, max: 0.16, vx: -run.speed * PX, vy: 0, grow: 0, a: 0.25 })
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
    let key = 'run'
    if (run.over === 'caught') {
      this.dogX = run.dash.x - 1.1
      tex = frames['dog-extra/sit']
      key = 'sit'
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
        key = this.dogStop < 0.4 ? 'skid' : ch.how === 'burrow' ? 'sit' : Math.floor(this.dogStop * 4) % 2 ? 'bark' : 'bark-2'
        tex = frames[`dog-extra/${key}`]
        scale = DOG_EXTRA_SCALE
      }
    }
    // barks snap; everything else blends
    g.pose(key, tex, scale, 0, key.startsWith('bark') ? 0.03 : 0.1)
    g.tick(dt)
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

  private puff(name: string, x: number, y: number, scale: number, tint = 0xffffff, o: { vx?: number; vy?: number; life?: number } = {}) {
    const s = new Sprite(frames[name])
    s.anchor.set(0.5)
    s.position.set(x, y)
    s.scale.set(scale * 0.6)
    s.tint = tint
    this.fx.addChild(s)
    const life = o.life ?? 0.5
    this.effects.push({ s, life, max: life, vx: o.vx ?? -120, vy: o.vy ?? -30, grow: scale, a: 1 })
  }

  private pop(text: string, x: number, y: number, color: number) {
    const s = new Text({
      text,
      style: { fontFamily: 'ui-rounded, system-ui, sans-serif', fontWeight: '900', fontSize: 38, fill: color, stroke: { color: 0x3b1d0e, width: 7 } },
    })
    s.anchor.set(0.5)
    s.position.set(x, y)
    this.fx.addChild(s)
    this.effects.push({ s, life: 0.9, max: 0.9, vx: 0, vy: -70, grow: 0, a: 1 })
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
      f.s.alpha = f.a * Math.min(1, (1 - p) * 2)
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
