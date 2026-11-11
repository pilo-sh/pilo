export type RailLevel = 'none' | 'subtle' | 'expressive'
export type RailMode = 'row' | 'rack' | 'flow'
export type RailFace = { front: boolean; side: 'before' | 'after' | null }
export type RailElements = { stage: HTMLElement; track: HTMLElement | null | undefined; slots: HTMLElement[]; tags: HTMLElement[] }
export interface RailHooks {
  front(i: number | null): void
  centre(i: number): void
  mode(m: RailMode): void
  faces(f: RailFace[]): void; tight(t: boolean): void
}
export interface Rail {
  go(i: number): void
  stop(): void
}

export const SIDE = -64
export const WIDEST = 248
const GAP = 14
const COS = Math.cos((Math.abs(SIDE) * Math.PI) / 180)

type Spring = { x: number; vx: number; ry: number; vry: number; sw: number; vsw: number; tg: number; vtg: number; tx: number; tr: number }

export function rackPlaces(width: number, n: number, front: number | null) {
  const card = Math.max(96, Math.min(WIDEST, n === 1 ? width : (width - (n + 1) * GAP) / (COS * (n - 1) + 1)))
  const free = width - (n - 1) * card * COS - card
  const gap = Math.max(GAP, Math.min(card * 0.5, free / (n + 1)))
  const side = card * COS + gap
  const sizes = Array.from({ length: n }, (_, i) => (i === front ? card + 2 * gap : side))
  const total = sizes.reduce((a, b) => a + b, 0)
  let at = (width - total) / 2
  const places = sizes.map((w, i) => {
    const x = at + w / 2 - card / 2
    at += w
    return { x, ry: i === front ? 0 : SIDE }
  })
  return { card, pitch: side, places }
}

export function startRail({ stage, track, slots, tags }: RailElements, level: RailLevel, hooks: RailHooks): Rail {
  const doc = stage.ownerDocument
  const win = doc.defaultView
  const off: (() => void)[] = []
  const on = (el: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) => {
    el.addEventListener(type, fn, opts)
    off.push(() => el.removeEventListener(type, fn, opts))
  }
  const n = slots.length
  let mode: RailMode = 'row'
  let front: number | null = n === 1 ? 0 : null
  let raf = 0
  let last = 0
  let ro: ResizeObserver | undefined
  let io: IntersectionObserver | undefined
  let revealed = level !== 'expressive'
  const springs: Spring[] = slots.map(() => ({ x: 0, vx: 0, ry: 0, vry: 0, sw: 0, vsw: 0, tg: 0, vtg: 0, tx: 0, tr: SIDE }))
  const noop: Rail = { go() {}, stop() {} }
  if (!track || !n || !win) return noop

  const faces: RailFace[] = slots.map(() => ({ front: false, side: null }))
  let told = JSON.stringify(faces), tight = false
  const tell = () => { if (JSON.stringify(faces) !== told) { told = JSON.stringify(faces); hooks.faces(faces.map((f) => ({ ...f }))) } }
  const setTight = (t: boolean) => { if (t !== tight) hooks.tight((tight = t)) }

  const write = (el: HTMLElement, s: Spring) => {
    el.style.setProperty('--x', `${s.x.toFixed(2)}px`)
    el.style.setProperty('--ry', `${s.ry.toFixed(2)}deg`)
    el.style.setProperty('--sw', `${s.sw.toFixed(2)}deg`)
    el.style.setProperty('--tsw', `${s.tg.toFixed(2)}deg`)
  }
  const clear = () => {
    for (const el of slots) for (const v of ['--x', '--ry', '--sw', '--tsw']) el.style.removeProperty(v)
    stage.style.removeProperty('--cw')
    setTight(false)
  }

  const frame = (t: number) => {
    raf = 0
    const dt = Math.min(1 / 30, last ? (t - last) / 1000 : 1 / 60)
    last = t
    let moving = false
    springs.forEach((s, i) => {
      const ax = 210 * (s.tx - s.x) - 2 * 0.86 * Math.sqrt(210) * s.vx
      s.vx += ax * dt
      s.x += s.vx * dt
      s.vry += (170 * (s.tr - s.ry) - 2 * 0.72 * Math.sqrt(170) * s.vry) * dt
      s.ry += s.vry * dt
      const asw = -120 * s.sw - 2 * 0.22 * Math.sqrt(120) * s.vsw - ax * 0.0035
      s.vsw += asw * dt
      s.sw = Math.max(-9, Math.min(9, s.sw + s.vsw * dt))
      s.vtg += (-70 * s.tg - 2 * 0.2 * Math.sqrt(70) * s.vtg - asw * 0.9 - ax * 0.002) * dt
      s.tg = Math.max(-16, Math.min(16, s.tg + s.vtg * dt))
      const still = Math.abs(s.tx - s.x) < 0.1 && Math.abs(s.vx) < 0.5 && Math.abs(s.tr - s.ry) < 0.1 && Math.abs(s.vry) < 0.5 && Math.abs(s.sw) < 0.05 && Math.abs(s.vsw) < 0.5 && Math.abs(s.tg) < 0.05 && Math.abs(s.vtg) < 0.5
      if (still) Object.assign(s, { x: s.tx, vx: 0, ry: s.tr, vry: 0, sw: 0, vsw: 0, tg: 0, vtg: 0 })
      else moving = true
      write(slots[i]!, s)
    })
    if (moving) raf = win.requestAnimationFrame(frame)
    else last = 0
  }
  const kick = () => {
    if (!raf) raf = win.requestAnimationFrame(frame)
  }

  const place = () => {
    if (mode !== 'rack') return
    const { card, pitch, places } = rackPlaces(track.clientWidth, n, front)
    const widest = tags.reduce((w, el) => Math.max(w, el.offsetWidth), 0)
    setTight(widest + 6 > pitch)
    stage.style.setProperty('--cw', `${card.toFixed(1)}px`)
    places.forEach((p, i) => {
      const s = springs[i]!
      s.tx = p.x
      s.tr = revealed ? p.ry : 0
      if (level !== 'expressive') Object.assign(s, { x: s.tx, ry: s.tr })
      faces[i]!.front = i === front
    })
    tell()
    if (level === 'expressive') kick()
    else slots.forEach((el, i) => write(el, springs[i]!))
  }
  const setFront = (i: number | null) => {
    const next = n === 1 ? 0 : i
    if (next === front) return
    front = next
    hooks.front(front)
    place()
  }

  let scrollQueued = 0
  const centre = () => {
    scrollQueued = 0
    const mid = track.scrollLeft + track.clientWidth / 2
    let best = 0
    let dist = Infinity
    slots.forEach((el, k) => {
      const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid)
      if (d < dist) { dist = d; best = k }
    })
    faces.forEach((f, k) => {
      f.front = k === best
      f.side = k === best ? null : k < best ? 'before' : 'after'
    })
    tell()
    hooks.centre(best)
    if (mode === 'flow' && best !== front) {
      front = best
      hooks.front(best)
    }
  }
  const onScroll = () => {
    if (mode !== 'rack' && !scrollQueued) scrollQueued = win.requestAnimationFrame(centre)
  }

  const wide = win.matchMedia?.('(min-width: 48rem)')
  let started = false
  const decide = () => {
    const next: RailMode = level === 'none' ? 'row' : wide?.matches ? 'rack' : 'flow'
    if (started && next === mode) return
    started = true
    mode = next
    hooks.mode(mode)
    if (raf) win.cancelAnimationFrame(raf)
    raf = 0
    clear()
    for (const f of faces) Object.assign(f, { front: false, side: null })
    if (mode === 'rack') {
      front = n === 1 ? 0 : null
      hooks.front(front)
      for (const s of springs) Object.assign(s, { vx: 0, vry: 0, sw: 0, vsw: 0, tg: 0, vtg: 0, ry: 0 })
      const { places } = rackPlaces(track.clientWidth, n, front)
      places.forEach((p, i) => { springs[i]!.x = p.x })
      place()
    } else {
      front = null
      hooks.front(null)
      centre()
    }
  }

  const reveal = () => {
    if (revealed) return
    revealed = true
    springs.forEach((s, i) => { s.vsw = (i % 2 ? -1 : 1) * (28 + (i % 3) * 9) })
    place()
  }
  if (!revealed) {
    if (typeof win.IntersectionObserver === 'undefined') revealed = true
    else {
      io = new win.IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io?.disconnect()
          reveal()
        }
      }, { rootMargin: '0px 0px -15% 0px' })
      io.observe(track)
    }
  }

  decide()
  if (wide && level !== 'none') on(wide, 'change', decide)
  if (typeof win.ResizeObserver !== 'undefined') {
    ro = new win.ResizeObserver(() => (mode === 'rack' ? place() : onScroll()))
    ro.observe(track)
  }
  on(track, 'scroll', onScroll, { passive: true })
  slots.forEach((el, i) => {
    on(el, 'pointerenter', (e) => { if (mode === 'rack' && (e as PointerEvent).pointerType !== 'touch') setFront(i) })
  })
  on(track, 'pointerleave', () => {
    if (mode === 'rack' && !track.contains(doc.activeElement)) setFront(null)
  })
  on(track, 'focusin', (e) => {
    const i = slots.findIndex((el) => el.contains(e.target as Node))
    if (mode === 'rack' && i >= 0) setFront(i)
  })
  on(track, 'focusout', (e) => {
    const to = (e as FocusEvent).relatedTarget as Node | null
    if (mode === 'rack' && !(to && track.contains(to)) && !track.matches(':hover')) setFront(null)
  })

  return {
    go(i: number) {
      const el = slots[Math.max(0, Math.min(n - 1, i))]
      if (!el || mode === 'rack') return
      track.scrollTo({ left: el.offsetLeft + el.offsetWidth / 2 - track.clientWidth / 2, behavior: level === 'none' ? 'auto' : 'smooth' })
    },
    stop() {
      if (raf) win.cancelAnimationFrame(raf)
      if (scrollQueued) win.cancelAnimationFrame(scrollQueued)
      raf = 0
      scrollQueued = 0
      io?.disconnect()
      ro?.disconnect()
      off.splice(0).forEach((f) => f())
      clear()
    },
  }
}
