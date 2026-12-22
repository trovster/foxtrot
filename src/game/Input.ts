import type { Input } from './Dash'

const JUMP = new Set(['Space', 'ArrowUp', 'KeyW'])
const DUCK = new Set(['ArrowDown', 'KeyS'])
/** A press that moves down this far (CSS px) within SWIPE_MS is a swipe: a duck, for as long as the finger stays down. */
const SWIPE_PX = 24
const SWIPE_MS = 250

/**
 * Pointer and keyboard → jump, hold and duck. `press` is an edge: it stays set until a game step consumes it (`consume()`),
 * so a tap between two 120 Hz steps is never lost. A press jumps at once, so a swipe down starts as a hop, and the duck
 * drops Dash straight out of it. Burrows need no control: he dives into them on his own.
 */
export class Controls implements Input {
  press = false
  private keys = new Set<string>()
  /** Fingers down: where and when each came down, and whether it has swiped down. */
  private pointers = new Map<number, { y: number; t: number; swiped: boolean }>()
  /** Pause (P, Escape) and mute (M) keys. */
  onPause?: () => void
  onMute?: () => void
  /** False while a menu is up: presses then belong to the UI. */
  enabled = false

  get held() {
    return this.some(JUMP) || [...this.pointers.values()].some((p) => !p.swiped)
  }
  get duck() {
    return this.some(DUCK) || [...this.pointers.values()].some((p) => p.swiped)
  }
  private some(set: Set<string>) {
    return [...this.keys].some((k) => set.has(k))
  }

  constructor(target: HTMLElement) {
    target.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return
      target.setPointerCapture?.(e.pointerId)
      this.pointers.set(e.pointerId, { y: e.clientY, t: e.timeStamp, swiped: false })
      this.press = true
    })
    target.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId)
      if (p && e.timeStamp - p.t < SWIPE_MS && e.clientY - p.y > SWIPE_PX) p.swiped = true
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      target.addEventListener(type, (e) => this.pointers.delete((e as PointerEvent).pointerId))

    addEventListener('keydown', (e) => {
      if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) return this.onPause?.()
      if (e.code === 'KeyM' && !e.repeat) return this.onMute?.()
      if (!this.enabled) return
      if (JUMP.has(e.code)) {
        e.preventDefault()
        if (!e.repeat) this.press = true
        this.keys.add(e.code)
      } else if (DUCK.has(e.code)) {
        e.preventDefault()
        this.keys.add(e.code)
      }
    })
    addEventListener('keyup', (e) => {
      if (JUMP.has(e.code)) e.preventDefault() // no Space "click" on a focused button mid-run
      this.keys.delete(e.code)
    })
    addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => this.clear())
  }

  /** A game step has seen the press. */
  consume() {
    this.press = false
  }

  clear() {
    this.keys.clear()
    this.pointers.clear()
    this.consume()
  }
}
