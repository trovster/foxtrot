import { Application, Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js'
import { NO_INPUT, STEP } from '../game/Dash'
import { Controls } from '../game/Input'
import { Run, type RunEvent, type RunOptions } from '../game/Run'
import { World } from '../game/World'
import { Actors } from './Actors'
import { load } from './Art'
import { Atmosphere } from './Atmosphere'
import { H, resize, view } from './Layout'
import { DEPTHS, names, Parallax } from './Parallax'

export type Mode = 'title' | 'play' | 'paused' | 'over'
/** The title screen's gentle trot (m/s). */
const TROT = 4.5
/** The title's loop (s): trot, slow to a stop, sit a while (a flick of the tail), set off again. */
const IDLE = 15
const idleSpeed = (t: number) => {
  const e = (k: number) => k * k * (3 - 2 * k)
  return TROT * (t < 8 ? 1 : t < 9.5 ? 1 - e((t - 8) / 1.5) : t < 14 ? 0 : e(t - 14))
}

/** The Pixi app and the run it shows: fixed-step simulation, then one render of the scene. */
export class Stage {
  app = new Application()
  mode: Mode = 'title'
  private idle = 0
  run!: Run
  controls!: Controls
  parallax!: Parallax
  actors!: Actors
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
    this.land.addChild(far, mid, this.atmos.haze, near, this.actors.back, ground, this.actors.under, this.actors.lane, this.actors.fx, this.actors.fore)
    this.app.stage.addChild(this.parallax.sky, this.land, this.atmos.over, this.actors.hud, this.veil)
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
      this.app.stage.scale.set(h / H)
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

  /** The veil fades in on the title and out for a run; the letters follow the page's logo box. */
  private title_(dt: number) {
    if (!this.hasLogo) return
    const on = this.mode === 'title'
    this.veil.alpha = Math.max(0, Math.min(1, this.veil.alpha + (on ? dt : -dt) / 0.4))
    this.veil.visible = this.veil.alpha > 0
    const r = on ? this.logoRect?.() : null
    if (!r) return
    const k = this.app.screen.height / H
    this.logo.position.set(r.left / k, r.top / k)
    this.logo.setSize(r.width / k, r.height / k)
  }

  /** A fresh run: the title's trot over open meadow, or the real thing. */
  private begin(opts: RunOptions) {
    this.run = new Run(opts)
    this.acc = 0
    this.parallax.reset()
    this.actors.reset()
  }

  title() {
    this.idle = 0
    this.mode = 'title'
    this.controls.enabled = false
    this.begin({ ...this.opts, script: [], speed: TROT, god: true })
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
      if (this.mode === 'title') r.opts.speed = idleSpeed((this.idle = (this.idle + dt) % IDLE))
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
      if (e.type === 'caught' || e.type === 'swept') this.mode = 'over'
    }
    r.events.length = 0

    const cam = r.dash.x
    this.parallax.update(cam, r.world, scaled)
    this.land.tint = this.parallax.grade
    const before = Math.floor(this.actors.stride)
    this.actors.update(r, cam, scaled, (x) => r.world.season(x) === 'winter')
    if (Math.floor(this.actors.stride) !== before && r.dash.grounded && !r.over) this.onFootfall?.()
    this.atmos.update(r, scaled)
    this.title_(dt)
    this.onFrame?.(dt)
  }
}
