export type DragSay = 'board.lifted' | 'board.toward' | 'board.cancelled'
export interface DragState {
  card: string | null
  target: string | null
  lane: string
}
export const IDLE: DragState = Object.freeze({ card: null, target: null, lane: '' }) as DragState
export type Box = { left: number; top: number; right: number; bottom: number }
export type KeyIntent = 'lift' | 'drop' | 'cancel' | -1 | 1 | null

export const MOUSE_SLOP = 4
export const TOUCH_HOLD = 300
export const TOUCH_SLOP = 8
export const EDGE = 40
export const STEP = 16

export function columnAt(x: number, y: number, boxes: { id: string; box: Box }[]): string | null {
  for (const { id, box } of boxes) if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return id
  return null
}

export function keyIntent(key: string, lifted: boolean, stacked = false, rtl = false): KeyIntent {
  if (key === ' ' || key === 'Enter') return lifted ? 'drop' : 'lift'
  if (!lifted) return null
  if (key === 'Escape') return 'cancel'
  if (key === 'ArrowLeft') return rtl ? 1 : -1
  if (key === 'ArrowRight') return rtl ? -1 : 1
  if (stacked && key === 'ArrowUp') return -1
  if (stacked && key === 'ArrowDown') return 1
  return null
}

export function stepTarget(ids: string[], current: string | null, dir: -1 | 1): string | null {
  if (!ids.length) return null
  const i = current == null ? -1 : ids.indexOf(current)
  if (i < 0) return ids[dir > 0 ? 0 : ids.length - 1]!
  return ids[Math.max(0, Math.min(ids.length - 1, i + dir))]!
}

export function dragStarts(dx: number, dy: number, touch: boolean): boolean {
  return !touch && Math.hypot(dx, dy) >= MOUSE_SLOP
}

export function edgeStep(at: number, start: number, end: number): number {
  if (end - start < EDGE * 3) return 0
  if (at < start + EDGE) return -STEP
  if (at > end - EDGE) return STEP
  return 0
}

type Card = Record<string, unknown>
export interface BoardBinding<Col extends { id: string; label: string }> {
  live(): boolean
  cards(): readonly Card[]
  columns(): readonly Col[]
  columnOf(card: Card): string
  lane?(card: Card): string
  moveTo(card: Card, to: Col): void
  state(s: DragState): void
  say(text: string): void
  t(key: string, params?: Record<string, string | number>): string
}

export interface BoardDrag {
  bind<Col extends { id: string; label: string }>(b: BoardBinding<Col>): void
  card(id: string, el: unknown): void
  column(id: string, el: unknown, lane?: string): void
  start(): void
  stop(): void
}

type Held = {
  id: string
  from: string
  lane: string
  el: HTMLElement
  keys: boolean
  target: string | null
  pointer: number
  touch: boolean
  started: boolean
  x0: number
  y0: number
  scroller: HTMLElement | null
  sx0: number
  sy0: number
  wy0: number
}

const isEl = (el: unknown): el is HTMLElement => !!el && (el as Node).nodeType === 1
const INTERACTIVE = 'a,button,input,select,textarea,[role="menuitem"]'

function scrollerOf(el: HTMLElement): HTMLElement | null {
  const win = el.ownerDocument.defaultView
  for (let p = el.parentElement; p && p !== el.ownerDocument.body; p = p.parentElement) {
    const s = win?.getComputedStyle(p)
    if (s && /auto|scroll/.test(s.overflowX + s.overflowY) && (p.scrollWidth > p.clientWidth || p.scrollHeight > p.clientHeight)) return p
  }
  return null
}

export function boardDrag(stacked = false): BoardDrag {
  let b: BoardBinding<{ id: string; label: string }> | null = null
  const cards = new Map<string, HTMLElement>()
  const ids = new WeakMap<HTMLElement, string>()
  const columns = new Map<string, HTMLElement>()
  const wired = new Set<HTMLElement>()
  let on = false
  let held: Held | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let later: ReturnType<typeof setTimeout> | undefined
  const keyOf = (lane: string, id: string) => `${lane}\n${id}`

  const record = (id: string) => b?.cards().find((c) => String(c.id) === id)
  const laneOf = (card: Card) => b?.lane?.(card) ?? ''
  const label = (id: string | null) => b?.columns().find((c) => c.id === id)?.label ?? ''
  const say = (key: DragSay, id: string, column: string | null) => {
    if (b) b.say(b.t(key, { title: String(record(id)?.title ?? ''), column: label(column) }))
  }
  const draw = () => b?.state(held && held.started ? { card: held.id, target: held.target, lane: held.lane } : IDLE)

  const win = () => held?.el.ownerDocument.defaultView ?? null
  function listen(add: boolean) {
    const w = win()
    if (!w) return
    const f = add ? w.addEventListener.bind(w) : w.removeEventListener.bind(w)
    f('pointermove', onMove as EventListener)
    f('pointerup', onUp as EventListener)
    f('pointercancel', onCancel as EventListener)
    f('keydown', onEscape as EventListener, true)
  }
  function clear(silent = false) {
    if (timer) clearTimeout(timer)
    timer = undefined
    if (!held) return
    if (!held.keys) {
      held.el.style.transform = ''
      listen(false)
    }
    held = null
    if (!silent) draw()
  }
  function cancel() {
    const h = held
    if (!h) return
    clear()
    if (h.keys) say('board.cancelled', h.id, h.from)
  }
  function drop() {
    const h = held
    if (!h) return
    clear()
    const card = record(h.id)
    const to = b?.columns().find((c) => c.id === h.target)
    if (card && to && h.target !== h.from) {
      b!.moveTo(card, to)
      if (h.keys) later = setTimeout(() => focusAfter(h.id, h.lane, to.id))
    } else if (h.keys) say('board.cancelled', h.id, h.from)
  }
  function focusAfter(id: string, lane: string, to: string) {
    const el = cards.get(id)
    if (el?.isConnected) el.focus()
    else columns.get(keyOf(lane, to))?.querySelector<HTMLElement>('button')?.focus()
  }
  function boxes(h: Held) {
    const out: { id: string; box: Box }[] = []
    for (const c of b?.columns() ?? []) {
      const el = columns.get(keyOf(h.lane, c.id))
      if (el?.isConnected) out.push({ id: c.id, box: el.getBoundingClientRect() })
    }
    return out
  }

  function begin() {
    if (!held || held.started) return
    held.started = true
    held.scroller = scrollerOf(held.el)
    held.sx0 = held.scroller?.scrollLeft ?? 0
    held.sy0 = held.scroller?.scrollTop ?? 0
    held.wy0 = win()?.scrollY ?? 0
    draw()
  }
  function onDown(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement
    const id = ids.get(el)
    if (!b?.live() || held || id == null || !e.isPrimary || e.button !== 0) return
    const hit = (e.target as Element | null)?.closest?.(INTERACTIVE)
    if (hit && hit !== el && el.contains(hit)) return
    const card = record(id)
    if (!card) return
    const touch = e.pointerType === 'touch'
    held = { id, from: b.columnOf(card), lane: laneOf(card), el, keys: false, target: b.columnOf(card), pointer: e.pointerId, touch, started: false, x0: e.clientX, y0: e.clientY, scroller: null, sx0: 0, sy0: 0, wy0: 0 }
    listen(true)
    if (touch) timer = setTimeout(begin, TOUCH_HOLD)
  }
  function onMove(e: PointerEvent) {
    const h = held
    if (!h || h.keys || e.pointerId !== h.pointer) return
    const dx = e.clientX - h.x0
    const dy = e.clientY - h.y0
    if (!h.started) {
      if (h.touch && Math.hypot(dx, dy) > TOUCH_SLOP) return clear(true)
      if (!dragStarts(dx, dy, h.touch)) return
      begin()
    }
    e.preventDefault()
    const w = win()
    const s = h.scroller
    if (s) {
      const r = s.getBoundingClientRect()
      const x = edgeStep(e.clientX, r.left, r.right)
      if (x) s.scrollLeft += x
    }
    const y = w ? edgeStep(e.clientY, 0, w.innerHeight) : 0
    if (y) w!.scrollBy(0, y)
    const tx = dx + (s ? s.scrollLeft - h.sx0 : 0)
    const ty = dy + (s ? s.scrollTop - h.sy0 : 0) + ((w?.scrollY ?? 0) - h.wy0)
    h.el.style.transform = `translate(${tx}px, ${ty}px)`
    const target = columnAt(e.clientX, e.clientY, boxes(h))
    if (target !== h.target) {
      h.target = target
      draw()
    }
  }
  function onUp(e: PointerEvent) {
    const h = held
    if (!h || h.keys || e.pointerId !== h.pointer) return
    if (!h.started) return clear(true)
    const w = win()
    const swallow = (c: Event) => (c.preventDefault(), c.stopPropagation())
    w?.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => w?.removeEventListener('click', swallow, { capture: true }))
    drop()
  }
  function onCancel(e: PointerEvent) {
    if (held && !held.keys && e.pointerId === held.pointer) cancel()
  }
  function onEscape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !held || held.keys) return
    e.preventDefault()
    e.stopPropagation()
    cancel()
  }
  function onTouchMove(e: TouchEvent) {
    if (held?.touch && held.started && e.cancelable) e.preventDefault()
  }
  function onContextMenu(e: Event) {
    if (held?.touch) e.preventDefault()
  }

  function onKey(e: KeyboardEvent) {
    const el = e.currentTarget as HTMLElement
    const id = ids.get(el)
    if (!b?.live() || id == null || e.target !== el || e.altKey || e.ctrlKey || e.metaKey) return
    if (held && (!held.keys || held.id !== id)) return
    const rtl = el.ownerDocument.defaultView?.getComputedStyle(el).direction === 'rtl'
    const intent = keyIntent(e.key, !!held, stacked, rtl)
    if (intent == null) return
    e.preventDefault()
    if (intent === 'lift') {
      const card = record(id)
      if (!card) return
      const from = b.columnOf(card)
      held = { id, from, lane: laneOf(card), el, keys: true, target: from, pointer: -1, touch: false, started: true, x0: 0, y0: 0, scroller: null, sx0: 0, sy0: 0, wy0: 0 }
      draw()
      say('board.lifted', id, from)
    } else if (intent === 'drop') drop()
    else if (intent === 'cancel') cancel()
    else if (held) {
      const next = stepTarget(
        b.columns().map((c) => c.id),
        held.target,
        intent,
      )
      if (next == null || next === held.target) return
      held.target = next
      draw()
      columns.get(keyOf(held.lane, next))?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      say('board.toward', id, next)
    }
  }
  function onBlur(e: FocusEvent) {
    const el = e.currentTarget as HTMLElement
    if (held?.keys && held.el === el && !el.contains(e.relatedTarget as Node | null)) cancel()
  }

  function wire(el: HTMLElement, add: boolean) {
    const f = add ? el.addEventListener.bind(el) : el.removeEventListener.bind(el)
    f('pointerdown', onDown as EventListener)
    f('keydown', onKey as EventListener)
    f('focusout', onBlur as EventListener)
    f('touchmove', onTouchMove as EventListener, add ? { passive: false } : undefined)
    f('contextmenu', onContextMenu)
    if (add) wired.add(el)
    else wired.delete(el)
  }

  return {
    bind(next) {
      b = next as unknown as BoardBinding<{ id: string; label: string }>
    },
    card(id, el) {
      if (!isEl(el) || cards.get(id) === el) return
      const old = cards.get(id)
      if (old && wired.has(old)) wire(old, false)
      cards.set(id, el)
      ids.set(el, id)
      if (on) wire(el, true)
    },
    column(id, el, lane = '') {
      if (isEl(el)) columns.set(keyOf(lane, id), el)
    },
    start() {
      if (on) return
      on = true
      for (const el of cards.values()) if (!wired.has(el)) wire(el, true)
    },
    stop() {
      on = false
      if (later) clearTimeout(later)
      clear(true)
      for (const el of [...wired]) wire(el, false)
    },
  }
}
