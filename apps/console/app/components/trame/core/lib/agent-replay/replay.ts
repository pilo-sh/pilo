export const LABELS = {
  'agentReplay.example': ['Exemple de conversation', 'Example conversation'],
  'agentReplay.replay': ['Rejouer', 'Replay'],
  'agentReplay.did': ['Ce que l’assistant a fait', 'What the assistant did'],
  'agentReplay.customer': ['Client', 'Customer'],
  'agentReplay.from': ['{name} :', '{name}:'],
} as const

export type Step = { kind: 'typing' | 'message' | 'action'; index: number; wait: number }
type Message = { from: 'client' | 'agent'; text: string }

const BUDGET = 4300
const HOLD = 2600
const FADE = 400

export function script(messages: Message[], actions: string[] = []): Step[] {
  const steps: Step[] = []
  let wait = 300
  messages.forEach((m, index) => {
    if (m.from === 'agent') {
      steps.push({ kind: 'typing', index, wait })
      wait = 900
    }
    steps.push({ kind: 'message', index, wait })
    wait = 450 + Math.min(1200, m.text.length * 14)
  })
  actions.forEach((_, index) => {
    steps.push({ kind: 'action', index, wait })
    wait = 280
  })
  const total = steps.reduce((sum, s) => sum + s.wait, 0)
  const scale = Math.min(1, BUDGET / total)
  return steps.map((s) => ({ ...s, wait: Math.round(s.wait * scale) }))
}

export const shownAt = (steps: Step[], step: number, kind: Step['kind'], index: number) =>
  steps.findIndex((s) => s.kind === kind && s.index === index) < step
export const typingAt = (steps: Step[], step: number, index: number) => {
  const last = steps[step - 1]
  return !!last && last.kind === 'typing' && last.index === index
}

export interface ReplayState {
  step: number
  fading: boolean
  enabled: boolean
  looping: boolean
  paused: boolean
}

export interface Replay {
  replay: () => void
  toggle: () => void
  off: () => void
}

type Motion = { allowed: (level: 'reveal' | 'decoration') => boolean; belowFold: (el: HTMLElement) => boolean }

export function start(el: HTMLElement, steps: Step[], loop: boolean | undefined, motion: Motion, set: (s: Partial<ReplayState>) => void): Replay | null {
  if (!motion.allowed('reveal')) return null
  const v = { step: 0, fading: false, looping: !!loop && motion.allowed('decoration'), paused: false, visible: false }
  let timer: ReturnType<typeof setTimeout> | undefined
  const stepTo = (n: number) => { v.step = n; set({ step: n }) }
  const fade = (on: boolean) => { v.fading = on; set({ fading: on }) }
  const canRun = () => v.visible && !v.paused && document.visibilityState === 'visible'
  const later = (ms: number, fn: () => void) => {
    timer = setTimeout(() => {
      timer = undefined
      fn()
    }, ms)
  }
  const stop = () => {
    if (timer) clearTimeout(timer)
    timer = undefined
    if (v.fading) {
      fade(false)
      stepTo(steps.length)
    }
  }
  const next = () => {
    if (timer || !canRun()) return
    if (v.step < steps.length) return later(steps[v.step]!.wait, () => {
      stepTo(v.step + 1)
      next()
    })
    if (!v.looping) return
    later(HOLD, () => {
      fade(true)
      later(FADE, () => {
        fade(false)
        stepTo(0)
        next()
      })
    })
  }
  const onVisibility = () => (document.visibilityState === 'visible' ? next() : stop())

  set({ enabled: true, looping: v.looping })
  stepTo(motion.belowFold(el) ? 0 : steps.length)
  const io = new IntersectionObserver((entries) => {
    v.visible = entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.25)
    if (v.visible) next()
    else stop()
  }, { threshold: [0, 0.25] })
  io.observe(el)
  document.addEventListener('visibilitychange', onVisibility)

  return {
    replay() {
      stop()
      v.paused = false
      set({ paused: false })
      stepTo(0)
      next()
    },
    toggle() {
      v.paused = !v.paused
      set({ paused: v.paused })
      stop()
      if (v.paused) stepTo(steps.length)
      else next()
    },
    off() {
      stop()
      io.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
