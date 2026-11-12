export const PLAYS = 2
export const AT_ONCE = 3
const SHOWN = '[&>video]:opacity-100!'

type Clip = { slot: HTMLElement; tile: HTMLElement; video?: HTMLVideoElement; plays: number; seen: boolean; running: boolean; failed: boolean }

const clipOf = (slot: HTMLElement) => {
  const m = /--reel-clip:\s*("(?:[^"\\]|\\.)*")/.exec(slot.getAttribute('style') ?? '')
  return m ? (JSON.parse(m[1]!) as string) : ''
}

export function startReel(root: HTMLElement, allowed: boolean, plays = PLAYS): () => void {
  const doc = root.ownerDocument
  const win = doc.defaultView
  const slots = [...root.querySelectorAll<HTMLElement>('[style*="--reel-clip"]')]
  if (!allowed || !slots.length || !win || typeof win.IntersectionObserver === 'undefined') return () => {}
  const fine = win.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false
  const clips: Clip[] = slots.map((slot) => ({ slot, tile: slot.closest<HTMLElement>('li') ?? slot, plays: 0, seen: false, running: false, failed: false }))
  const off: (() => void)[] = []
  const on = (el: EventTarget, type: string, fn: () => void) => {
    el.addEventListener(type, fn)
    off.push(() => el.removeEventListener(type, fn))
  }
  const busy = () => clips.filter((c) => c.running).length

  const mount = (c: Clip) => {
    if (c.video) return c.video
    const v = doc.createElement('video')
    v.muted = true
    v.defaultMuted = true
    v.playsInline = true
    v.preload = 'none'
    v.setAttribute('muted', '')
    v.setAttribute('playsinline', '')
    v.setAttribute('aria-hidden', 'true')
    v.tabIndex = -1
    v.src = clipOf(c.slot)
    on(v, 'playing', () => c.slot.classList.add(SHOWN))
    on(v, 'ended', () => {
      c.running = false
      if (c.plays < plays) c.plays++
      if (c.plays < plays && c.seen && !doc.hidden) start(c)
      fill()
    })
    on(v, 'error', () => {
      c.running = false
      c.failed = true
      fill()
    })
    c.slot.appendChild(v)
    c.video = v
    return v
  }
  function start(c: Clip) {
    const v = mount(c)
    if (v.ended) v.currentTime = 0
    c.running = true
    const p = v.play() as Promise<void> | undefined
    p?.catch?.(() => { c.running = false })
  }
  const stop = (c: Clip) => {
    if (!c.running) return
    c.video?.pause()
    c.running = false
  }
  function fill() {
    if (doc.hidden) return
    for (const c of clips) {
      if (busy() >= AT_ONCE) break
      if (!c.running && !c.failed && c.seen && c.plays < plays) start(c)
    }
  }
  const again = (c: Clip) => () => {
    if (c.running || c.failed || c.plays < plays || doc.hidden) return
    start(c)
  }

  const io = new win.IntersectionObserver((entries) => {
    for (const e of entries) {
      const c = clips.find((x) => x.tile === e.target)
      if (!c) continue
      c.seen = e.isIntersecting
      if (!c.seen) stop(c)
    }
    fill()
  }, { threshold: 0.4 })
  for (const c of clips) {
    io.observe(c.tile)
    if (fine) on(c.tile, 'pointerenter', again(c))
    on(c.tile, 'focusin', again(c))
  }
  on(doc, 'visibilitychange', () => (doc.hidden ? clips.forEach(stop) : fill()))

  return () => {
    io.disconnect()
    off.splice(0).forEach((f) => f())
    for (const c of clips) {
      c.video?.pause()
      c.video?.remove()
      c.slot.classList.remove(SHOWN)
      c.running = false
    }
  }
}
