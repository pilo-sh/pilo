export interface FloatOptions {
  reveal: boolean
  decoration: boolean
  below: boolean
  fine: boolean
  amp: number
  sway: number
}

const SETTLE_MS = 1000
const RUN_MS = 160

const ENTER = ['hf-wait', 'hf-rise', 'hf-settle']
function enter(list: HTMLElement, state: 'wait' | 'rise' | 'settle' | null) {
  list.classList.remove(...ENTER)
  if (state) list.classList.add(`hf-${state}`)
}

export function startFloat(list: HTMLElement, o: FloatOptions): () => void {
  const pieces = [...list.querySelectorAll<HTMLElement>('.tr-hf-in')]
  const stops: (() => void)[] = []
  if (!pieces.length) return () => {}

  if (o.reveal && typeof IntersectionObserver !== 'undefined') {
    if (o.below) enter(list, 'wait')
    let left = pieces.length
    const done = (e: AnimationEvent) => {
      if (!pieces.includes(e.target as HTMLElement) || --left > 0) return
      enter(list, null)
      list.removeEventListener('animationend', done)
    }
    list.addEventListener('animationend', done)
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      io.disconnect()
      enter(list, o.below ? 'rise' : 'settle')
    }, { rootMargin: '0px 0px -8% 0px' })
    io.observe(list)
    stops.push(() => {
      io.disconnect()
      list.removeEventListener('animationend', done)
      enter(list, null)
    })
  }

  if (o.decoration && typeof IntersectionObserver !== 'undefined') {
    const section = (list.closest('section') as HTMLElement | null) ?? list
    const depth = pieces.map((p) => Math.min(1, Math.max(0, parseFloat(p.style.getPropertyValue('--hf-z')) || 0)))
    let visible = false
    let raf = 0
    let input = 0
    let before = 0
    let clock = 0
    let energy = 0
    const rest = () => {
      for (const p of pieces) {
        p.style.translate = ''
        p.style.rotate = ''
      }
    }
    const tick = () => {
      raf = 0
      const now = performance.now()
      const dt = Math.min(64, Math.max(0, now - before))
      before = now
      clock += dt
      const awake = now - input < RUN_MS
      energy += ((awake ? 1 : 0) - energy) * (1 - Math.exp(-dt / (awake ? 180 : SETTLE_MS / 4.6)))
      if (!awake && energy < 0.01) {
        energy = 0
        rest()
        return
      }
      pieces.forEach((p, i) => {
        const z = depth[i]!
        const w = (2 * Math.PI) / (1500 + ((i * 370) % 900))
        const phase = i * 2.1
        const y = o.amp * (0.45 + 0.55 * z) * energy * Math.sin(clock * w + phase)
        const r = o.sway * (0.5 + 0.5 * z) * energy * Math.sin(clock * w * 0.83 + phase + 1.3)
        p.style.translate = `0 ${y.toFixed(2)}px`
        p.style.rotate = `${r.toFixed(2)}deg`
      })
      raf = requestAnimationFrame(tick)
    }
    const poke = () => {
      if (!visible) return
      input = performance.now()
      if (raf) return
      before = input
      raf = requestAnimationFrame(tick)
    }
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting)
    })
    io.observe(list)
    window.addEventListener('scroll', poke, { passive: true })
    if (o.fine) section.addEventListener('pointermove', poke)
    stops.push(() => {
      io.disconnect()
      window.removeEventListener('scroll', poke)
      section.removeEventListener('pointermove', poke)
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      rest()
    })
  }

  return () => stops.forEach((s) => s())
}
