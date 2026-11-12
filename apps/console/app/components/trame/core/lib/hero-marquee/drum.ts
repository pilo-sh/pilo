export const RATIO = { portrait: 0.8, square: 1, landscape: 1.5 } as const
export const GAP = 0.09
export const RADIUS = 4.2
export const EXIT = 3.6
export const SEEN = 2.8
export const SLICES = 8
export const PACE = 3.4

export interface Panel<T> { image: T; repeat: boolean; ratio: number; slices: number; at: number; eager: boolean }
export interface Drum<T> { panels: Panel<T>[]; seconds: number; sweep: number; ease: string }

const round = (n: number) => Math.round(n * 1000) / 1000

export function drum<T extends { shape?: keyof typeof RATIO }>(images: T[]): Drum<T> {
  const ratios = images.map((i) => RATIO[i.shape ?? 'landscape'])
  const pass = ratios.reduce((s, r) => s + r + GAP, 0)
  const passes = Math.ceil((2 * EXIT + GAP) / pass)
  const loop = passes * pass
  const panels: Panel<T>[] = []
  let x = -ratios[0]! / 2
  for (let p = 0; p < passes; p++)
    images.forEach((image, i) => {
      const ratio = ratios[i]!
      const mid = x + ratio / 2
      const shown = ((mid + loop / 2) % loop + loop) % loop - loop / 2
      const progress = (((EXIT - mid) / loop) % 1 + 1) % 1
      panels.push({ image, repeat: p > 0, ratio, slices: Math.max(4, Math.round(ratio * SLICES)), at: round(-progress * loop * PACE), eager: Math.abs(shown) - ratio / 2 < SEEN })
      x += ratio + GAP
    })
  const sweep = round(((2 * EXIT) / loop) * 100)
  return { panels, seconds: round(loop * PACE), sweep, ease: `linear(0, 1 ${sweep}%, 1)` }
}

export function centre(target: EventTarget | null) {
  const link = target instanceof Element ? target.closest('.tr-hm-link') : null
  const tile = link?.closest('.tr-hm-turn')
  if (!link?.matches(':focus-visible') || !tile?.parentElement || typeof tile.getAnimations !== 'function') return
  const own = tile.getAnimations()[0]
  const timing = own?.effect?.getComputedTiming()
  if (!own || !timing?.duration || typeof timing.progress !== 'number') return
  const loop = Number(timing.duration)
  const sweep = Number(tile.parentElement.style.getPropertyValue('--hm-sweep')) / 100
  const shift = ((((sweep / 2 - timing.progress) % 1) + 1) % 1) * loop
  for (const li of tile.parentElement.children) for (const a of li.getAnimations()) a.currentTime = Number(a.currentTime ?? 0) + shift
}
