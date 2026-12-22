import type { Sound } from '../audio/Sound'
import { BERRY_TIME, BOOST_TIME, LIVES, SLOWMO_TIME, type Over, type RunEvent } from '../game/Run'
import { css } from '../view/Art'
import type { Stage } from '../view/Stage'

const BASE = import.meta.env.BASE_URL
const BEST_KEY = 'foxtrot:best'
const MUTE_KEY = 'foxtrot:muted'
const CARDS = ['dash', 'run', 'leap', 'burrow']
/** Meet Dash's views (scripts/artwork.py): the cards, then, online only (they aren't cached for offline play), the
 *  paintings, Dash's run as an animation and sprite sheets, and the prototype video. */
const VIEWS = { meet: 'Cards', art: 'Artwork', anim: 'Animation', video: 'Video' }
type View = keyof typeof VIEWS
const ONLINE: View[] = ['art', 'anim', 'video']
const ARTWORK = [
  ['artwork/dash.webp', 'Dash and the orchard leap'],
  ['artwork/leap.webp', 'Over the woodland brook'],
  ['artwork/underground.webp', 'Down the hollow way'],
]
const ANIMATION = [
  ['dash/run.gif', 'Dash at full gallop'],
  ['dash/sprites.webp', 'The run cycle: 24 frames'],
  ['dash/sprites-12.webp', 'The run cycle: 12 frames'],
]
/** ms the game over panel ignores input for, as it comes up at once: one last mashed jump doesn't press Run again. */
const ARM = 500
const ENDS: Record<Over, string> = { caught: 'Caught!', swept: 'Swept away!', hungry: 'Out of apples!' }
const icon = (style: string) => `<i class="ico" style="${style}"></i>`

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const SPEAKER = '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor"/>'
const LINES = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>`
const ICONS = {
  on: svg(SPEAKER + LINES('M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12')),
  off: svg(SPEAKER + LINES('M15 9l6 6m0-6l-6 6')),
  pause: svg('<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>'),
  play: svg('<path d="M8 5v14l11-7z" fill="currentColor"/>'),
  back: svg(LINES('M15 5l-7 7 7 7')),
  next: svg(LINES('M9 5l7 7-7 7')),
}
/** Storage can be blocked (private modes, sandboxed frames): the game still runs, it just forgets. */
const load = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const save = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // not saved
  }
}
const metres = (n: number) => `${Math.floor(n).toLocaleString('en-GB')} m`

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = '', parent?: HTMLElement) {
  const e = document.createElement(tag)
  e.className = cls
  e.innerHTML = html
  parent?.append(e)
  return e
}

function btn(html: string, cls: string, fn: () => void, parent: HTMLElement, label?: string) {
  const b = el('button', cls, html, parent)
  b.type = 'button'
  b.onclick = fn
  if (label) b.setAttribute('aria-label', label)
  return b
}

/** Title, HUD, pause, game over, Meet Dash and the rotate prompt: plain DOM over the canvas. */
export class UI {
  private root = el('div', 'ui', '', document.body)
  private best = Number(load(BEST_KEY)) || 0
  private muted = load(MUTE_KEY) === '1'
  private screens: Record<'title' | 'hud' | 'pause' | 'over' | 'how' | View, HTMLElement>
  private video: HTMLVideoElement
  /** Paused by its button: a hidden tab coming back leaves it paused. */
  private held = false
  private dist: HTMLElement
  private lives: HTMLElement
  private shownLives = -1
  private bestHud: HTMLElement
  private combo: HTMLElement
  private powers: Record<'apple' | 'berries' | 'feather' | 'dandelion', HTMLElement>
  private bestTitle: HTMLElement
  private result: HTMLElement
  private sounds: HTMLButtonElement[] = []
  private lastCombo = 1

  private stage: Stage
  private sound: () => Sound | null

  constructor(stage: Stage, sound: () => Sound | null) {
    this.stage = stage
    this.sound = sound
    const r = this.root
    // the stage draws the logo live (the scene through the letters) into this box; the image stands in until it does
    const title = el('section', 'title', `<h1 class="logo"><img src="${BASE}assets/ui/logo.webp" alt="Foxtrot"></h1><p class="tag">Meet Dash, run wild.</p>`, r)
    const logo = title.querySelector<HTMLElement>('.logo')!
    stage.logoRect = () => (title.classList.contains('on') ? logo.getBoundingClientRect() : null)
    if (stage.hasLiveLogo) logo.classList.add('live')
    const row = el('div', 'row', '', title)
    btn('Run', 'btn big', () => this.play(), row)
    const more = el('div', 'row', '', title)
    btn('Meet Dash', 'btn alt', () => this.show('meet'), more)
    btn('How to play', 'btn alt', () => this.show('how'), more)
    this.sounds.push(btn('', 'btn alt ib corner', () => this.toggleSound(), title, 'Sound'))
    this.bestTitle = el('p', 'best', '', title)

    const hud = el('section', 'hud', '', r)
    const score = el('div', 'score', '', hud)
    const line = el('div', 'line', '', score)
    this.dist = el('b', '', '0 m', line)
    this.lives = el('div', 'lives', icon(css('pickups/apple', 30)).repeat(LIVES), line)
    this.lives.setAttribute('role', 'img')
    this.bestHud = el('small', '', '', score)
    this.combo = el('div', 'combo', '', hud)
    const pw = el('div', 'powers', '', hud)
    this.powers = {
      apple: el('i', 'pw apple', '', pw),
      berries: el('i', 'pw berries', '', pw),
      feather: el('i', 'pw feather', '', pw),
      dandelion: el('i', 'pw dandelion', '', pw),
    }
    btn(ICONS.pause, 'btn alt ib pause', () => this.pauseNow(), hud, 'Pause')

    const pause = el('section', 'panel paused', '<h2>Paused</h2>', r)
    btn('Resume', 'btn', () => this.resume(), pause)
    btn('Restart', 'btn alt', () => this.play(), pause)
    this.sounds.push(btn('', 'btn alt', () => this.toggleSound(), pause))
    btn('Quit', 'btn alt', () => this.toTitle(), pause)

    const over = el('section', 'panel over', '', r)
    this.result = el('div', 'result', '', over)
    btn('Run again', 'btn', () => this.play(), over)
    btn('Menu', 'btn alt', () => this.toTitle(), over)

    // Meet Dash: the cards, the artwork, the animation and the video, with a button for each along the bottom
    const view = (cls: string) => el('section', `meet ${cls}`.trim(), '', r)
    const tabs = (s: HTMLElement, current: View) => {
      const row = el('div', 'row tabs', '', s)
      for (const [v, label] of Object.entries(VIEWS) as [View, string][]) {
        const b = btn(label, `btn alt${v === current ? ' on' : ''}`, () => this.show(v), row)
        if (v === current) b.setAttribute('aria-current', 'page')
      }
      btn(ICONS.back + ' Back', 'btn alt back', () => this.show('title'), s)
    }
    const strip = (s: HTMLElement, html: string) => {
      const c = el('div', 'cards', html, s)
      this.carousel(s, c)
    }
    const img = ([src, alt]: string[], cls = 'shot') => `<img class="${cls}" src="${BASE}assets/img/${src}" alt="${alt}" loading="lazy" draggable="false">`
    const meet = view('')
    strip(meet, CARDS.map((c) => img([`cards/dash-${c}.webp`, `Dash: ${c}`], 'card')).join(''))
    tabs(meet, 'meet')
    const art = view('wide')
    strip(art, ARTWORK.map((a) => img(a)).join(''))
    tabs(art, 'art')
    const anim = view('wide anim')
    strip(anim, ANIMATION.map((a) => img(a)).join(''))
    tabs(anim, 'anim')
    const video = view('wide')
    // muted and inline, so it may play by itself; it loads when its view first opens
    const player = el('div', 'player', '', video)
    this.video = el('video', 'shot', '', player)
    Object.assign(this.video, { muted: true, loop: true, playsInline: true, preload: 'none' })
    this.video.setAttribute('aria-label', 'Dash running: the prototype video')
    const toggle = () => {
      this.held = !this.video.paused
      if (this.held) this.video.pause()
      else void this.video.play().catch(() => {})
    }
    const pp = btn(ICONS.pause, 'btn alt ib', toggle, player, 'Pause')
    this.video.onclick = toggle
    this.video.onplay = this.video.onpause = this.video.onemptied = () => {
      pp.innerHTML = this.video.paused ? ICONS.play : ICONS.pause
      pp.setAttribute('aria-label', this.video.paused ? 'Play' : 'Pause')
    }
    tabs(video, 'video')

    // how to play: a line for each rule, beside its sprite from the game
    const ico = (name: string, h: number) => icon(css(name, h))
    const item = (art: string, title: string, text: string) => `<li><span class="art">${art}</span><p><b>${title}</b> ${text}</p></li>`
    const how = el('section', 'how', `<h2>How to play</h2><div class="sheet"><div class="cols"><ul>${[
      item(ico('dash/run-00', 34), 'Jump', 'Tap, click or press Space; hold for a higher leap. At a burrow Dash dives in by himself.'),
      item(ico('dash-duck/duck-0', 18), 'Duck', 'Swipe down, or press Down, to scurry under a tall wall. Hold to stay low.'),
      item(`<span class="five">${ico('pickups/apple', 22).repeat(LIVES)}</span>`, 'Five apples', 'Every knock (a fence, wall, bramble, hay bale or sheep) costs one. Eat apples to win them back. Run out and the run is over.'),
      item(ico('props/stream', 24), 'Streams', 'Leap them: fall in and Dash is swept away.'),
      item(ico('dog-run/run-03', 28), 'The sheepdog', 'Pass a farm and its dog gives chase. Each stumble lets it gain; clean running pulls away. Shake it off over a stream or a stone wall, or down a burrow.'),
    ].join('')}</ul><ul><li class="head"><h3>Power-ups</h3></li>${[
      item(ico('pickups/apple', 36), 'Apple', 'A burst of speed that pushes the dog back, and an apple back in hand.'),
      item(ico('pickups/berries', 36), 'Blackberries', 'Four glowing seconds: brambles and mud can’t slow Dash, and knocks cost no apples.'),
      item(ico('pickups/feather', 36), 'Feather', 'The next jump is a huge, floaty leap.'),
      item(ico('pickups/dandelion', 36), 'Dandelion', 'Time slows down for a few seconds.'),
    ].join('')}</ul></div></div>`, r)
    btn(ICONS.back + ' Back', 'btn alt back', () => this.show('title'), how)

    el('div', 'rotate', `<div class="logo"><img src="${BASE}assets/ui/logo.webp" alt="Foxtrot"></div><p>Turn your device sideways to run.</p>`, r)

    this.screens = { title, hud, pause, over, how, meet, art, anim, video }
    // the artwork, animation and video are only there online
    const online = () => {
      this.root.classList.toggle('offline', !navigator.onLine)
      if (!navigator.onLine && ONLINE.some((v) => this.screens[v].classList.contains('on'))) this.show('meet')
    }
    addEventListener('online', online)
    addEventListener('offline', online)
    online()
    this.show('title')
    this.paintSound()

    stage.controls.onPause = () => {
      if (stage.mode === 'play') this.pauseNow()
      else if (stage.mode === 'paused') this.resume()
    }
    stage.controls.onMute = () => this.toggleSound()
    stage.onEvent = (e) => this.event(e)
    stage.onFrame = (dt) => this.frame(dt)
    stage.onFootfall = () => {
      if (stage.mode === 'play') this.sound()?.patter(stage.run.dash.lane === 'tunnel')
    }
    // losing focus or turning to portrait pauses a run
    const away = () => {
      if (stage.mode === 'play') this.pauseNow()
    }
    addEventListener('blur', away)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) away()
      this.sound()?.setPaused(document.hidden || stage.mode === 'paused')
      if (document.hidden) this.video.pause()
      else if (this.screens.video.classList.contains('on') && !this.held) void this.video.play().catch(() => {})
    })
    matchMedia('(orientation: portrait)').addEventListener('change', (m) => m.matches && away())
    // Enter or Space starts a run from the title and game over screens (a focused button keeps its own key; a held key
    // auto-repeating, or one last jump, as the game over panel appears doesn't skip it)
    addEventListener('keydown', (e) => {
      if (e.repeat) return
      const aside = (['how', ...Object.keys(VIEWS)] as (keyof UI['screens'])[]).some((k) => this.screens[k].classList.contains('on'))
      if (e.code === 'Escape' && aside) return this.show('title')
      if (e.target instanceof HTMLButtonElement) return
      if ((e.code === 'Enter' || e.code === 'Space') && (stage.mode === 'title' || stage.mode === 'over') && !aside) {
        e.preventDefault()
        if (stage.mode === 'title' || !this.screens.over.inert) this.play()
      }
    })
  }

  /** Touch swipes the cards natively; arrows, a mouse drag, the wheel and the arrow keys move them too. */
  private carousel(meet: HTMLElement, cards: HTMLElement) {
    const go = (dir: number) => cards.scrollBy({ left: dir * ((cards.firstElementChild as HTMLElement).offsetWidth + 24), behavior: 'smooth' })
    const prev = btn(ICONS.back, 'btn alt ib prev', () => go(-1), meet, 'Previous')
    const next = btn(ICONS.next, 'btn alt ib next', () => go(1), meet, 'Next')
    const ends = () => {
      prev.disabled = cards.scrollLeft < 8
      next.disabled = cards.scrollLeft > cards.scrollWidth - cards.clientWidth - 8
    }
    cards.addEventListener('scroll', ends, { passive: true })
    new ResizeObserver(ends).observe(cards)
    let drag: { x: number; left: number } | null = null
    cards.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return
      drag = { x: e.clientX, left: cards.scrollLeft }
      cards.setPointerCapture(e.pointerId)
      cards.classList.add('drag')
    })
    cards.addEventListener('pointermove', (e) => {
      if (drag) cards.scrollLeft = drag.left - (e.clientX - drag.x)
    })
    const drop = () => {
      drag = null
      cards.classList.remove('drag')
    }
    cards.addEventListener('pointerup', drop)
    cards.addEventListener('pointercancel', drop)
    cards.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      e.preventDefault()
      cards.scrollLeft += e.deltaY
    }, { passive: false })
    addEventListener('keydown', (e) => {
      if (!meet.classList.contains('on')) return
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') go(e.code === 'ArrowLeft' ? -1 : 1)
    })
  }

  private show(name: keyof UI['screens'] | null) {
    for (const [k, s] of Object.entries(this.screens)) s.classList.toggle('on', k === name || (k === 'hud' && name === 'pause'))
    this.root.dataset.screen = name ?? ''
    if (name === 'title') this.bestTitle.textContent = this.best ? `Best ${metres(this.best)}` : ''
    if (name === 'video') {
      this.held = false
      this.video.src = `${BASE}assets/video/dash.mp4`
      void this.video.play().catch(() => {}) // a browser may still refuse: then it shows the first frame
    } else if (this.video.getAttribute('src')) {
      // away from its view the video lets go of what it has loaded
      this.video.pause()
      this.video.removeAttribute('src')
      this.video.load()
    }
    this.sound()?.click()
  }

  private play() {
    this.sound()?.setPaused(false)
    this.stage.play()
    this.lastCombo = 1
    this.bestHud.textContent = this.best ? `best ${metres(this.best)}` : ''
    this.show('hud')
  }

  private pauseNow() {
    if (this.stage.mode !== 'play') return
    this.stage.pause(true)
    this.show('pause')
    this.sound()?.setPaused(true)
  }

  private resume() {
    this.stage.pause(false)
    this.sound()?.setPaused(false)
    this.show('hud')
  }

  private toTitle() {
    this.sound()?.setPaused(false)
    this.stage.title()
    this.show('title')
  }

  private toggleSound() {
    this.muted = !this.muted
    save(MUTE_KEY, this.muted ? '1' : '0')
    this.sound()?.setMuted(this.muted)
    this.paintSound()
  }

  private paintSound() {
    for (const b of this.sounds) b.innerHTML = b.classList.contains('ib') ? ICONS[this.muted ? 'off' : 'on'] : `Sound: ${this.muted ? 'off' : 'on'}`
  }

  get isMuted() {
    return this.muted
  }

  private event(e: RunEvent) {
    const s = this.sound()
    if (this.stage.mode === 'title') return
    if (e.type === 'caught' || e.type === 'swept' || e.type === 'hungry') {
      if (e.type === 'swept') s?.splash()
      if (e.type === 'caught') s?.woof()
      s?.over()
      return this.gameOver()
    }
    if (!s) return
    switch (e.type) {
      case 'jump': return s.jump()
      case 'land': return s.land()
      case 'duck': return s.duck()
      case 'clear': return s.clear(e.value ?? 1)
      case 'near': return s.near()
      case 'pickup': return s.pickup(e.kind ?? '')
      case 'hit': return s.hit(e.kind ?? '')
      case 'mud': return s.mud()
      case 'splash': return e.kind === 'puddle' && s.patter()
      case 'dive': return s.dive()
      case 'chase': return s.woof()
      case 'escape': return s.woof()
    }
  }

  private gameOver() {
    const r = this.stage.run
    const score = r.score
    const fresh = score > this.best
    if (fresh) {
      this.best = score
      save(BEST_KEY, String(score))
    }
    this.result.innerHTML =
      `<h2>${ENDS[r.over ?? 'caught']}</h2>` +
      `<dl><dt>Distance</dt><dd>${metres(r.distance)}</dd>` +
      `<dt>Bonus</dt><dd>+${metres(r.bonus)}${r.apples ? ` <small>(${r.apples} apple${r.apples === 1 ? '' : 's'})</small>` : ''}</dd>` +
      `<dt>Score</dt><dd><b>${metres(score)}</b></dd>` +
      `<dt>Best</dt><dd>${fresh ? '<em>New best!</em>' : metres(this.best)}</dd></dl>`
    const panel = this.screens.over
    panel.inert = true
    setTimeout(() => (panel.inert = false), ARM)
    this.show('over')
  }

  private frame(dt: number) {
    const st = this.stage
    const r = st.run
    if (st.mode !== 'play' && st.mode !== 'paused') {
      if (st.mode === 'title') this.ambient(dt, 0)
      return
    }
    this.dist.textContent = metres(r.score)
    if (r.lives !== this.shownLives) {
      this.shownLives = r.lives
      this.lives.querySelectorAll('i').forEach((a, i) => a.classList.toggle('gone', i >= r.lives))
      this.lives.setAttribute('aria-label', `${r.lives} of ${LIVES} apples`)
    }
    const m = r.multiplier
    this.combo.textContent = m > 1 ? `×${m}` : ''
    this.combo.classList.toggle('on', m > 1)
    if (m > this.lastCombo) {
      this.combo.classList.remove('bump')
      void this.combo.offsetWidth
      this.combo.classList.add('bump')
    }
    this.lastCombo = m
    const d = r.dash
    const set = (k: keyof UI['powers'], p: number) => {
      this.powers[k].classList.toggle('on', p > 0)
      this.powers[k].style.setProperty('--p', String(Math.max(0, Math.min(1, p))))
    }
    set('apple', d.boost / BOOST_TIME)
    set('berries', d.invincible / BERRY_TIME)
    set('feather', d.feather || d.featherJump ? 1 : 0)
    set('dandelion', r.slowmo / SLOWMO_TIME)
    if (this.sound()) this.sound()!.rate = r.slowmo > 0 ? 0.8 : 1
    this.ambient(dt, r.gust > 0 ? 1 : 0)
  }

  /** Feed the weather and the time of day to the sound beds (no rain on the title screen). */
  private ambient(dt: number, gust: number) {
    const s = this.sound()
    if (!s) return
    const r = this.stage.run
    const w = this.stage.atmos.weather
    const sky = r.world.sky(r.dash.x)
    const dawn = (sky.a === 'dawn' ? 1 - sky.t : 0) + (sky.b === 'dawn' ? sky.t : 0)
    const rain = this.stage.mode === 'title' ? 0 : w.rain
    s.update(dt, { wind: w.wind, rain, dark: r.world.darkness(r.dash.x), dawn, gust })
  }
}
