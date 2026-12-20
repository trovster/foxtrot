import type { Input } from './Dash'

const JUMP = new Set(['Space', 'ArrowUp', 'KeyW'])

/**
 * Pointer and keyboard → jump and hold. `press` is an edge: it stays set until a game step consumes it (`consume()`), so
 * a tap between two 120 Hz steps is never lost. Burrows need no control: Dash dives into them on his own.
 */
export class Controls implements Input {
  press = false
  private keys = new Set<string>()
  private pointers = new Set<number>()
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
      this.pointers.add(e.pointerId)
      this.press = true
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
