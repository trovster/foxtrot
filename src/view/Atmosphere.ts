import { Container, Particle, ParticleContainer, Rectangle, Sprite, Texture } from 'pixi.js'
import type { Run } from '../game/Run'
import type { Weather } from '../game/World'
import { H, PX, SURFACE, TUNNEL_FLOOR, view } from './Layout'

/** A texture drawn once on a canvas. */
export function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  return Texture.from(c)
}
const dot = (r: number, soft: number) =>
  canvas(r * 2, r * 2, (g) => {
    const grad = g.createRadialGradient(r, r, 0, r, r, r)
    grad.addColorStop(0, '#fff')
    grad.addColorStop(soft, 'rgba(255,255,255,0.8)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, r * 2, r * 2)
  })

interface Drop {
  p: Particle
  vx: number
  vy: number
  seed: number
}

/** One kind of weather: a fixed pool of particles that fades in and out with `amount`. */
class Field {
  pc: ParticleContainer<Particle>
  drops: Drop[] = []
  amount = 0
  private move: (d: Drop, dt: number, t: number) => void
  private spawn: (d: Drop, fresh: boolean) => void

  constructor(
    texture: Texture,
    n: number,
    spawn: (d: Drop, fresh: boolean) => void,
    move: (d: Drop, dt: number, t: number) => void,
    blendMode: 'normal' | 'add' = 'normal',
  ) {
    this.spawn = spawn
    this.move = move
    this.pc = new ParticleContainer<Particle>({
      texture,
      boundsArea: new Rectangle(0, 0, 4000, H),
      dynamicProperties: { position: true, rotation: true, color: true, vertex: true },
    })
    this.pc.blendMode = blendMode
    for (let i = 0; i < n; i++) {
      const d: Drop = { p: new Particle({ texture, anchorX: 0.5, anchorY: 0.5 }), vx: 0, vy: 0, seed: Math.random() }
      spawn(d, true)
      this.drops.push(d)
      this.pc.addParticle(d.p)
    }
  }

  update(dt: number, t: number, target: number) {
    this.amount += Math.sign(target - this.amount) * Math.min(Math.abs(target - this.amount), dt * 0.5)
    this.pc.visible = this.amount > 0.01
    if (!this.pc.visible) return
    const shown = Math.floor(this.drops.length * this.amount)
    this.drops.forEach((d, i) => {
      this.move(d, dt, t)
      if (d.p.x < -60 || d.p.x > view.W + 200 || d.p.y > SURFACE + 24 || d.p.y < -200) this.spawn(d, false) // weather stays above ground
      d.p.alpha = i < shown ? 1 : 0
    })
  }
}

/** Weather, fireflies, fog and the night: everything between the land and the screen. */
export class Atmosphere {
  /** Between the mid and near depths: fog hanging over the far fields. */
  haze = new Sprite(canvas(4, 256, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 256)
    grad.addColorStop(0, 'rgba(235,240,242,0)')
    grad.addColorStop(0.6, 'rgba(235,240,242,0.85)')
    grad.addColorStop(1, 'rgba(235,240,242,0.95)')
    g.fillStyle = grad
    g.fillRect(0, 0, 4, 256)
  }))
  /** Over the lane: the night's pool of light, the fog bank ahead, rain, snow, petals and fireflies. */
  over = new Container()
  private night = new Sprite(canvas(512, 512, (g) => {
    const grad = g.createRadialGradient(256, 256, 0, 256, 256, 256)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.16, '#ffffff')
    grad.addColorStop(0.42, '#7b86b4')
    grad.addColorStop(1, '#27304f')
    g.fillStyle = grad
    g.fillRect(0, 0, 512, 512)
  }))
  private bank = new Sprite(canvas(256, 4, (g) => {
    const grad = g.createLinearGradient(0, 0, 256, 0)
    grad.addColorStop(0, 'rgba(232,238,240,0)')
    grad.addColorStop(1, 'rgba(232,238,240,0.9)')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 4)
  }))
  private fog = 0
  private t = 0
  private speed = 0
  private wind = 0
  private rain: Field
  private snow: Field
  private petals: Field
  private flies: Field
  /** Wind gusts: long faint streaks. */
  private streaks: Field
  /** 0..1 of the current weather, for sound beds. */
  weather: Record<Weather, number> = { clear: 1, rain: 0, wind: 0, fog: 0, snow: 0 }

  constructor() {
    this.haze.y = 240
    this.night.anchor.set(0.5)
    this.night.blendMode = 'multiply'
    this.bank.y = 0

    const streak = canvas(6, 64, (g) => {
      const grad = g.createLinearGradient(0, 0, 0, 64)
      grad.addColorStop(0, 'rgba(220,232,255,0)')
      grad.addColorStop(1, 'rgba(220,232,255,0.75)')
      g.fillStyle = grad
      g.fillRect(2, 0, 2, 64)
    })
    const petal = canvas(24, 14, (g) => {
      g.fillStyle = '#fff'
      g.beginPath()
      g.ellipse(12, 7, 11, 6, 0, 0, Math.PI * 2)
      g.fill()
    })
    /**
     * Somewhere on screen to start with; then in across the top or the right edge, in proportion to how much of the fall
     * crosses each (it drifts `vx` px/s left as it falls `vy`), backed up along its path to just off screen, so the
     * leading edge never runs dry.
     */
    const anywhere = (d: Drop, fresh: boolean, vx: number, vy: number) => {
      if (fresh) {
        d.p.x = Math.random() * (view.W + 200)
        d.p.y = Math.random() * SURFACE
        return
      }
      vx = Math.max(0, vx)
      const across = Math.random() * (vy * view.W + vx * SURFACE) < vy * view.W
      const k = 60 / Math.hypot(vx, vy)
      d.p.x = (across ? Math.random() * view.W : view.W) + vx * k
      d.p.y = (across ? 0 : Math.random() * SURFACE) - vy * k
    }
    /** Rain's sideways drift (px/s, leftwards): the run's scroll, a slant, the wind. */
    const rainVx = () => this.speed * PX * 0.5 + 220 + this.wind * 300
    this.rain = new Field(streak, 260, (d, fresh) => {
      d.seed = Math.random()
      d.vy = 1500 + d.seed * 500
      anywhere(d, fresh, rainVx(), d.vy)
      d.p.scaleY = 0.7 + d.seed * 0.6
    }, (d, dt) => {
      d.vx = -rainVx()
      d.p.x += d.vx * dt
      d.p.y += d.vy * dt
      d.p.rotation = Math.atan2(-d.vx, d.vy)
    })
    this.snow = new Field(dot(8, 0.5), 200, (d, fresh) => {
      d.seed = Math.random()
      d.vy = 50 + d.seed * 80
      anywhere(d, fresh, this.speed * PX * (0.15 + d.seed * 0.35) + this.wind * 120, d.vy)
      d.p.scaleX = d.p.scaleY = 0.4 + d.seed * 0.9
    }, (d, dt, t) => {
      d.p.x += (-this.speed * PX * (0.15 + d.seed * 0.35) - this.wind * 120 + Math.sin(t * 1.3 + d.seed * 9) * 30) * dt
      d.p.y += d.vy * dt
    })
    this.streaks = new Field(streak, 28, (d, fresh) => {
      d.p.x = fresh ? Math.random() * view.W : this.wind < 0 ? -40 : view.W + 40
      d.p.y = 120 + Math.random() * (SURFACE - 80)
      d.vx = (900 + d.seed * 600) * (this.wind < 0 ? 1 : -1)
      d.p.rotation = Math.PI / 2
      d.p.scaleX = 0.6
      d.p.scaleY = 2 + d.seed * 3
    }, (d, dt) => {
      d.p.x += (d.vx - this.speed * PX * 0.6) * dt
      if (d.p.x < -300 || d.p.x > view.W + 300) d.p.x = -1000 // respawn
    })
    this.petals = new Field(petal, 36, (d, fresh) => {
      d.seed = Math.random()
      d.vy = 40 + d.seed * 50
      anywhere(d, fresh, this.speed * PX * (0.3 + d.seed * 0.4) + 60 + this.wind * 200, d.vy)
      d.p.scaleX = d.p.scaleY = 0.5 + d.seed * 0.6
      d.p.tint = this.petalTint
    }, (d, dt, t) => {
      d.p.x += (-this.speed * PX * (0.3 + d.seed * 0.4) - 60 - this.wind * 200) * dt
      d.p.y += (d.vy + Math.sin(t * 2 + d.seed * 9) * 40) * dt
      d.p.rotation += dt * (1 + d.seed * 3)
    })
    this.flies = new Field(dot(10, 0.25), 26, (d, fresh) => {
      d.p.x = Math.random() * view.W
      d.p.y = 260 + Math.random() * (SURFACE - 280)
      if (!fresh) d.p.x = view.W + 20
      d.p.scaleX = d.p.scaleY = 0.5 + d.seed * 0.5
      d.p.tint = 0xfff3a0
    }, (d, dt, t) => {
      d.p.x += (-this.speed * PX * 0.25 + Math.sin(t * 0.9 + d.seed * 20) * 30) * dt
      d.p.y += Math.cos(t * 1.1 + d.seed * 30) * 20 * dt
      d.p.scaleX = d.p.scaleY = 0.4 + Math.max(0, Math.sin(t * 3 + d.seed * 40)) * 0.6
    }, 'add')

    this.over.addChild(this.bank, this.night, this.flies.pc, this.streaks.pc, this.petals.pc, this.snow.pc, this.rain.pc)
  }

  /** Petals in spring, leaves in autumn. */
  private petalTint = 0xffd6e6

  update(run: Run, dt: number) {
    this.t += dt
    const x = run.dash.x
    const w = run.world
    const now = w.weather(x)
    const season = w.season(x)
    const dark = w.darkness(x)
    this.speed = run.speed
    this.wind = run.gust > 0 ? -run.gustDir : now === 'wind' ? 0.4 : 0
    for (const k of Object.keys(this.weather) as Weather[])
      this.weather[k] += Math.sign((k === now ? 1 : 0) - this.weather[k]) * Math.min(Math.abs((k === now ? 1 : 0) - this.weather[k]), dt * 0.5)

    this.petalTint = season === 'autumn' ? 0xe0782c : season === 'summer' ? 0xfff6d0 : 0xffd6e6
    const blowing = season !== 'winter' && (now === 'wind' || season === 'spring' || season === 'autumn')
    this.rain.update(dt, this.t, now === 'rain' ? 1 : 0)
    this.snow.update(dt, this.t, now === 'snow' ? 1 : 0)
    this.petals.update(dt, this.t, blowing ? (now === 'wind' ? 1 : 0.35) : 0)
    this.streaks.update(dt, this.t, run.gust > 0 ? 0.8 : 0)
    this.flies.update(dt, this.t, dark > 0.6 && season !== 'winter' && now !== 'rain' ? 1 : 0)

    // fog: a haze over the far fields and a bank that swallows the right third of the lane
    this.fog = this.weather.fog
    this.haze.alpha = this.fog * 0.75
    this.haze.width = view.W
    this.haze.height = SURFACE - 240
    this.haze.visible = this.fog > 0.01
    this.bank.visible = this.haze.visible
    this.bank.x = view.W * 0.55
    this.bank.width = view.W * 0.45 + 2
    this.bank.height = SURFACE + 30 // fog lies on the land, not in the soil
    this.bank.alpha = this.fog * 0.95

    // night: the world multiplied dark, except a soft pool of light around Dash, reaching ahead
    this.night.visible = dark > 0.01
    this.night.alpha = dark * 0.9
    this.night.position.set(view.dashX + 140, run.dash.lane === 'tunnel' ? TUNNEL_FLOOR - 60 : SURFACE - 60 - run.dash.y * PX)
    this.night.scale.set(Math.max(view.W, H) * 2.4 / 512, Math.max(view.W, H) * 1.8 / 512)
  }
}
