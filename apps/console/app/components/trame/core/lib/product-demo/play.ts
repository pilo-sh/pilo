export type Keys = Map<string, HTMLElement>

export const MARKS = {
  lift: 'relative! z-10! scale-104! shadow-popover!',
  on: 'outline-2! outline-offset-3! outline-brand/65! [li&]:rounded-control!',
  press: 'scale-97!',
  hidden: 'opacity-0! scale-94!',
  cursorOn: 'opacity-100!',
  cursorPress: '[&_svg]:scale-86 [&>span]:animate-burst',
}

export const SWITCH = {
  fill: { off: 'opacity-0', on: '' },
  thumb: { off: '', on: 'translate-x-4 rtl:-translate-x-4' },
}

const MOVES = 'translate 860ms cubic-bezier(0.45, 0.05, 0.2, 1), scale 160ms ease, opacity 320ms ease'

const tokens = (c: string) => c.split(' ').filter(Boolean)

export interface Step {
  act: 'point' | 'press' | 'drag' | 'toggle'
  target: string
  from?: string
  reveals?: string
}

export const T = { enter: 240, move: 640, press: 170, drag: 860, dwell: 420, leave: 300 }
export const BUDGET = 4800

export const stepTime = (s: Step) => T.move + T.press + (s.act === 'drag' ? T.drag + T.press : 0) + T.dwell

type Point = { x: number; y: number }

export function play(root: HTMLElement, cursor: HTMLElement, keys: Keys, script: Step[], done?: () => void): () => void {
  const find = (key?: string) => (key ? (keys.get(key) ?? null) : null)
  const steps: Step[] = []
  let total = T.enter + T.leave
  for (const s of script) {
    if (!find(s.target) || (s.act === 'drag' && !find(s.from))) continue
    if (total + stepTime(s) > BUDGET) break
    total += stepTime(s)
    steps.push(s)
  }
  if (!steps.length) {
    done?.()
    return () => {}
  }
  const timers: ReturnType<typeof setTimeout>[] = []
  const touched = new Set<HTMLElement>()
  const flipped = new Set<HTMLElement>()
  let playing = false
  const aim = (el: HTMLElement): Point => {
    const box = root.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    const fx = r.width > 120 ? 0.72 : 0.5
    return { x: r.left - box.left + r.width * fx, y: r.top - box.top + r.height * 0.58 }
  }
  const touch = (el: HTMLElement) => {
    touched.add(el)
    if (playing) el.style.transition = MOVES
  }
  const mark = (el: HTMLElement | null, state: keyof typeof MARKS, on = true) => {
    if (!el) return
    touch(el)
    el.classList[on ? 'add' : 'remove'](...tokens(MARKS[state]))
  }
  const swap = (el: Element | undefined, look: { off: string; on: string }, on: boolean) => {
    if (!(el instanceof HTMLElement)) return
    touch(el)
    el.classList.remove(...tokens(on ? look.off : look.on))
    el.classList.add(...tokens(on ? look.on : look.off))
  }
  const flip = (el: HTMLElement) => {
    const [fill, thumb] = el.children
    const on = !fill?.classList.contains(SWITCH.fill.off)
    swap(fill, SWITCH.fill, !on)
    swap(thumb, SWITCH.thumb, !on)
    if (flipped.has(el)) flipped.delete(el)
    else flipped.add(el)
  }
  const cue = (state: 'cursorOn' | 'cursorPress', on: boolean) => cursor.classList[on ? 'add' : 'remove'](...tokens(MARKS[state]))
  const go = (p: Point, ms: number) => {
    cursor.style.transitionDuration = `${ms}ms, ${T.enter}ms`
    cursor.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`
  }
  const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms))
  const reset = () => {
    playing = false
    for (const el of flipped) flip(el)
    const all = Object.values(MARKS).flatMap(tokens)
    for (const el of touched) {
      el.classList.remove(...all)
      el.style.removeProperty('translate')
      el.style.removeProperty('transition')
      el.style.removeProperty('transition-duration')
    }
    touched.clear()
  }

  const offsets = new Map<Step, Point>()
  for (const s of steps) {
    const el = find(s.target)!
    if (s.act === 'drag') {
      const from = find(s.from)!
      const a = el.getBoundingClientRect()
      const b = from.getBoundingClientRect()
      const column = [...keys].find(([k, c]) => k.startsWith('column-') && c.contains(el))?.[1]
      const d = /^column-/.test(s.from!) ? { x: b.left - (column?.getBoundingClientRect().left ?? a.left), y: 0 } : { x: b.left - a.left, y: b.top - a.top }
      offsets.set(s, d)
      touch(el)
      el.style.translate = `${Math.round(d.x)}px ${Math.round(d.y)}px`
    }
    if (s.act === 'toggle') flip(el)
    mark(find(s.reveals), 'hidden')
  }
  const box = root.getBoundingClientRect()
  const start = aim(find(steps[0]!.target)!)
  go({ x: Math.min(box.width - 24, start.x + 90), y: Math.min(box.height - 24, start.y + 120) }, 0)
  void root.offsetWidth
  playing = true
  for (const el of touched) el.style.transition = MOVES
  at(16, () => cue('cursorOn', true))

  let t = T.enter
  let last: HTMLElement | null = null
  for (const s of steps) {
    const el = find(s.target)!
    const d = offsets.get(s)
    const press = (when: number) => {
      at(when, () => { cue('cursorPress', true); mark(el, 'press') })
      at(when + T.press, () => { cue('cursorPress', false); mark(el, 'press', false) })
    }
    at(t, () => {
      mark(last, 'on', false)
      go(aim(el), T.move)
    })
    t += T.move
    if (s.act === 'point') {
      at(t, () => mark(el, 'on'))
      t += T.press
    } else if (s.act === 'drag') {
      at(t, () => { cue('cursorPress', true); mark(el, 'lift') })
      t += T.press
      at(t, () => {
        const p = aim(el)
        el.style.transitionDuration = `${T.drag}ms`
        el.style.translate = '0px 0px'
        go({ x: p.x - d!.x, y: p.y - d!.y }, T.drag)
      })
      t += T.drag
      at(t, () => { cue('cursorPress', false); mark(el, 'lift', false); mark(find(s.reveals), 'hidden', false) })
      t += T.press
    } else {
      press(t)
      at(t + T.press, () => { if (flipped.has(el)) flip(el); mark(find(s.reveals), 'hidden', false) })
      t += T.press
    }
    t += T.dwell
    last = el
  }
  at(t, () => { mark(last, 'on', false); cue('cursorOn', false) })
  at(t + T.leave, () => { reset(); done?.() })

  return () => {
    timers.forEach(clearTimeout)
    timers.length = 0
    reset()
  }
}
