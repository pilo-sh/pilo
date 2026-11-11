const PIECES = '[data-word], .whitespace-nowrap'

export function longestWord(text: string): number {
  return Math.max(1, ...text.split(/\s+|(?<=[-‐–—/])/).map((w) => w.length))
}

function fitOne(t: HTMLElement, floor: number) {
  const box = t.clientWidth
  if (!box) return
  t.style.fontSize = 'var(--fit-cap)'
  const cap = parseFloat(getComputedStyle(t).fontSize)
  const pieces = [...t.querySelectorAll<HTMLElement>(PIECES)]
  const widest = pieces.length ? Math.max(...pieces.map((p) => p.getBoundingClientRect().width)) : t.scrollWidth
  if (!cap || !widest) return void (t.style.fontSize = '')
  t.style.fontSize = widest <= box ? 'var(--fit-cap)' : `${Math.max(floor, (cap * box * 0.98) / widest).toFixed(2)}px`
}

export function watchFit(box: HTMLElement, floor = 16): () => void {
  let live = true
  const run = () => {
    if (!live) return
    for (const t of box.children) if (t instanceof HTMLElement) fitOne(t, floor)
  }
  let width = -1
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
    if (box.clientWidth === width) return
    width = box.clientWidth
    run()
  })
  ro?.observe(box)
  run()
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined
  fonts?.ready.then(run)
  fonts?.addEventListener?.('loadingdone', run)
  return () => {
    live = false
    ro?.disconnect()
    fonts?.removeEventListener?.('loadingdone', run)
  }
}
