import { Application, Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { NO_INPUT, STEP } from '../game/Dash'
import { Controls } from '../game/Input'
import { Run, type RunEvent, type RunOptions } from '../game/Run'
import { baseSpeed, World } from '../game/World'
import { Actors } from './Actors'
import { load } from './Art'
import { Atmosphere } from './Atmosphere'
import { H, SURFACE, TUNNEL_FLOOR, feetY, resize, view } from './Layout'
import { DEPTHS, names, Parallax } from './Parallax'
import { Roots } from './Roots'

/** Design px of jump height before the cropped view starts to lift (a tap stays put, a held jump lifts it). */
const LIFT_FROM = 84

export type Mode = 'title' | 'play' | 'paused' | 'over'

/** The Pixi app and the run it shows: fixed-step simulation, then one render of the scene. */
export class Stage {
  app = new Application()
  mode: Mode = 'title'
  run!: Run
  controls!: Controls
  parallax!: Parallax
  actors!: Actors
  roots = new Roots()
  atmos!: Atmosphere
  /** Run options from the URL (?seed, ?at, ?biome, ?god…). */
  opts: RunOptions = {}
  onEvent?: (e: RunEvent) => void
  onFrame?: (dt: number) => void
  onFootfall?: () => void
  /** Where the title's logo sits on the page (CSS pixels), while the title is up. */
  logoRect?: () => DOMRect | null
  private land = new Container()
  /** The title: a veil over the live scene, with the scenery showing through the FOXTROT letters. */
  private veil = new Container()
  private veilRect = new Graphics()
  private logo = new Sprite()
  private hasLogo = false
  private acc = 0
  /** The top of the view (design units): a short screen's crop, lifted to keep a high-flying Dash in sight, sunk underground. */
  private camY = 0
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches

  async init(el: HTMLElement, progress: (p: number) => void) {
    await this.app.init({
      resizeTo: el,
      background: 0x1e4a4a,
      antialias: true,
      resolution: Math.min(devicePixelRatio, 2),
      autoDensity: true,
      preference: 'webgl',
    })
    el.append(this.app.canvas)
    new ResizeObserver(() => this.app.queueResize()).observe(el)

    // the first screen's layers, then everything else streams in as the run reaches it
    const world = new World(1, this.opts.overrides)
    const at = this.opts.at ?? 0
    const first = DEPTHS.flatMap((d) => names(world, at, d.key).concat(`meadow-spring-${d.key}`))
    await load([...first, 'sky-day', 'sky-dawn', 'sky-dusk', 'sky-night', 'tunnel'], progress)

    this.parallax = new Parallax()
    this.actors = new Actors()
    this.atmos = new Atmosphere()
    this.controls = new Controls(el)
    const [far, mid, near, ground] = this.parallax.strips.map((s) => s.c)
    this.land.addChild(far, mid, this.atmos.haze, near, this.actors.back, ground, this.roots.c, this.actors.under, this.actors.lane, this.actors.fx, this.actors.fore)
    this.app.stage.addChild(this.parallax.sky, this.land, this.atmos.over, this.actors.glow, this.actors.hud, this.veil)
    try {
      this.logo.texture = await Assets.load<Texture>(`${import.meta.env.BASE_URL}assets/ui/logo-mask.png`)
      this.veil.addChild(this.veilRect, this.logo)
      this.veil.setMask({ mask: this.logo, inverse: true, channel: 'alpha' })
      this.hasLogo = true
    } catch {
      this.veil.visible = false // no lettering yet: the page's own logo image stands in
    }

    const fit = (w: number, h: number) => {
      resize(w, h)
      this.app.stage.scale.set(view.scale)
      this.camY = view.top
      this.veilRect.clear().rect(0, 0, view.W, H).fill({ color: 0x163b3b, alpha: 0.84 })
    }
    this.app.renderer.on('resize', fit)
    fit(this.app.screen.width, this.app.screen.height)

    this.title()
    this.app.ticker.add((t) => this.frame(Math.min(t.deltaMS / 1000, 0.1)))
  }

  get hasLiveLogo() {
    return this.hasLogo
  }

  /** The veil fades in on the title and out for a run; the letters follow the page's logo box, and are parked out of
   *  sight while Meet Dash or How to play covers the title, so the scene stays dark behind them. */
  private title_(dt: number) {
    if (!this.hasLogo) return
    const on = this.mode === 'title'
    this.veil.alpha = Math.max(0, Math.min(1, this.veil.alpha + (on ? dt : -dt) / 0.4))
    this.veil.visible = this.veil.alpha > 0
    const r = on ? this.logoRect?.() : null
    if (!r) {
      if (on) this.logo.position.set(-1e4, 0)
      return
    }
    const k = view.scale
    this.logo.position.set(r.left / k, r.top / k + this.camY)
    this.logo.setSize(r.width / k, r.height / k)
  }

  /** A fresh run: the title's steady run over open meadow at the opening pace, or the real thing. */
  private begin(opts: RunOptions) {
    this.run = new Run(opts)
    this.acc = 0
    this.parallax.reset()
    this.actors.reset()
  }

  title() {
    this.mode = 'title'
    this.controls.enabled = false
    this.begin({ ...this.opts, script: [], speed: baseSpeed(0), god: true })
  }

  play() {
    this.begin({ seed: (Math.random() * 2 ** 31) | 0, ...this.opts })
    this.mode = 'play'
    this.controls.clear()
    this.controls.enabled = true
  }

  pause(on: boolean) {
    if (this.mode !== 'play' && this.mode !== 'paused') return
    this.mode = on ? 'paused' : 'play'
    this.controls.enabled = !on
    this.controls.clear()
  }

  private frame(dt: number) {
    const r = this.run
    if (this.mode === 'paused') return
    if (this.mode !== 'over' && !(this.mode === 'title' && this.still)) {
      this.acc += dt * r.timeScale
      while (this.acc >= STEP) {
        r.step(this.mode === 'play' ? this.controls : NO_INPUT)
        this.controls.consume()
        this.acc -= STEP
      }
    }
    const scaled = dt * r.timeScale
    for (const e of r.events) {
      this.actors.event(e, r)
      this.onEvent?.(e)
      if (r.over) this.mode = 'over'
    }
    r.events.length = 0

    const cam = r.dash.x
    // a cropped (phone) view rises with any big jump, more than enough to keep his head in, then settles back; it
    // sinks with him into a tunnel
    const up = SURFACE - feetY(r)
    const down = Math.min(1, Math.max(0, -up) / (TUNNEL_FLOOR - SURFACE))
    const target = up < 0 ? view.top + (view.low - view.top) * down : Math.min(view.top, view.top - (up - LIFT_FROM), SURFACE - up - 200)
    this.camY += (Math.max(0, target) - this.camY) * Math.min(1, dt * 8)
    this.app.stage.y = -this.camY * view.scale
    this.parallax.update(cam, r.world, scaled)
    this.roots.update(cam, r.course.hazards)
    this.land.tint = this.parallax.grade
    const before = Math.floor(this.actors.stride)
    this.actors.update(r, cam, scaled, (x) => r.world.season(x) === 'winter')
    if (Math.floor(this.actors.stride) !== before && r.dash.grounded && !r.over) this.onFootfall?.()
    this.atmos.update(r, scaled)
    this.title_(dt)
    this.onFrame?.(dt)
  }
}
