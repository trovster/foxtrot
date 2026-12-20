import type { Input } from './Dash'

const JUMP = new Set(['Space', 'ArrowUp', 'KeyW'])
const DIVE = new Set(['ArrowDown', 'KeyS'])
/** A swipe down this far (px) within SWIPE_MS of the press is a dive. */
const SWIPE_PX = 30
const SWIPE_MS = 200

/**
 * Pointer and keyboard → jump, hold and dive. `press` and `dive` are edges: they stay set until a game step consumes them
 * (`consume()`), so a tap between two 120 Hz steps is never lost.
 */
export class Controls implements Input {
  press = false
  dive = false
  private keys = new Set<string>()
  private pointers = new Map<number, { y: number; t: number }>()
  /** Pause (P, Escape) and mute (M) keys. */
  onPause?: () => void
  onMute?: () => void
  /** False while a menu is up: presses then belong to the UI. */
  enabled = false

  get held() {
    return this.keys.size > 0 || this.pointers.size > 0
  }

  constructor(target: HTMLElement) {
    target.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return
      target.setPointerCapture?.(e.pointerId)
      this.pointers.set(e.pointerId, { y: e.clientY, t: e.timeStamp })
      this.press = true
    })
    target.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId)
      if (!p || e.timeStamp - p.t > SWIPE_MS || e.clientY - p.y < SWIPE_PX) return
      // a swipe is a dive, not a hold: let go so the hop it began with stays small
      this.pointers.delete(e.pointerId)
      this.dive = true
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
      } else if (DIVE.has(e.code)) {
        e.preventDefault()
        // the dive pounces: a small hop first, as a swipe does
        if (!e.repeat) this.press = this.dive = true
      }
    })
    addEventListener('keyup', (e) => {
      if (JUMP.has(e.code)) e.preventDefault() // no Space "click" on a focused button mid-run
      this.keys.delete(e.code)
    })
    addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => this.clear())
  }

  /** A game step has seen the edges. */
  consume() {
    this.press = this.dive = false
  }

  clear() {
    this.keys.clear()
    this.pointers.clear()
    this.consume()
  }
}
