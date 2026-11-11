export type Aspect = 'square' | 'portrait' | 'landscape' | undefined
export type Cell<T> = { tile?: T; i: number; cls: string; shape: string }
export type Block<T> = { ul: string; cells: Cell<T>[] }

export function gridPlan(n: number, aspect: Aspect): { ul: string; cell: (i: number) => string; shape: (i: number) => string } {
  const wanted = n % 4 === 0 ? 4 : 3
  const cols = n <= 3 ? n : n % wanted !== 1 ? wanted : [4, 3, 2].find((c) => n % c === 0 || n % c >= 2) ?? wanted
  const pairEnd = cols === 3 && n % 3 === 2
  const phone2 = n >= 4
  const ul = pairEnd
    ? 'grid-cols-2 lg:grid-cols-6'
    : (({ 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 lg:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }) as Record<number, string>)[cols] ?? 'grid-cols-2 lg:grid-cols-3'
  const lastWide = n % 2 === 1 && n > 1
  const wideAt = (i: number) => lastWide && i === n - 1 && cols !== 2
  const cell = (i: number) => {
    const tablet = wideAt(i) ? (phone2 ? 'col-span-2' : 'sm:col-span-2') : ''
    if (!pairEnd) return tablet && `${tablet} lg:col-span-1`
    return [tablet, i >= n - 2 ? 'lg:col-span-3' : 'lg:col-span-2'].filter(Boolean).join(' ')
  }
  const lgOf = { portrait: 'lg:aspect-4/5', square: 'lg:aspect-square', landscape: 'lg:aspect-4/3' }[aspect ?? 'portrait']
  const normal = (() => {
    if (!aspect && n <= 2) return 'aspect-4/3 sm:aspect-16/10'
    if (!aspect && n <= 3) return 'aspect-4/3 sm:aspect-4/5'
    return { portrait: 'aspect-4/5', square: 'aspect-square', landscape: 'aspect-4/3' }[aspect ?? 'portrait']
  })()
  const shape = (i: number) => {
    if (wideAt(i)) return phone2 ? `aspect-16/10 ${lgOf}` : `aspect-4/3 sm:aspect-16/10 ${lgOf}`
    if (pairEnd && i >= n - 2) return 'aspect-4/5 lg:aspect-6/5'
    return normal
  }
  return { ul: ['grid gap-3 sm:gap-4', ul].join(' '), cell, shape }
}

export function plainPlan<T>(ts: T[], aspect: Aspect): Block<T>[] {
  if (!ts.length) return []
  const g = gridPlan(ts.length, aspect)
  return [{ ul: g.ul, cells: ts.map((tile, i) => ({ tile, i, cls: g.cell(i), shape: g.shape(i) })) }]
}

export function leadPlan<T>(ts: T[], aspect: Aspect): Block<T>[] {
  const n = ts.length
  if (!n) return []
  const head = ts.slice(0, 3)
  const tail = ts.slice(3)
  const first: Block<T> = {
    ul: `grid grid-cols-2 gap-3 sm:gap-4 ${n === 1 ? '' : head.length === 3 ? 'lg:grid-cols-2 lg:grid-rows-2' : 'lg:grid-cols-2'}`,
    cells: head.map((tile, i) => ({
      tile,
      i,
      cls: head.length === 1 ? 'col-span-2' : i === 0 ? `col-span-2 lg:col-span-1 ${head.length === 3 ? 'lg:row-span-2' : ''}` : head.length === 2 ? 'col-span-2 lg:col-span-1' : '',
      shape: i === 0 ? (head.length === 1 ? 'aspect-4/3 sm:aspect-16/9' : `aspect-4/3 ${head.length === 3 ? 'lg:aspect-auto lg:h-full lg:min-h-[34rem]' : 'lg:aspect-4/5'}`) : head.length === 2 ? 'aspect-4/3 lg:aspect-4/5' : 'aspect-4/5 lg:aspect-auto lg:h-full',
    })),
  }
  if (!tail.length) return [first]
  const g = gridPlan(tail.length, aspect)
  return [first, { ul: g.ul, cells: tail.map((tile, i) => ({ tile, i: i + 3, cls: g.cell(i), shape: g.shape(i) })) }]
}

export function bannerPlan<T>(ts: T[], hasBanner: boolean, aspect: Aspect): Block<T>[] {
  if (!ts.length && !hasBanner) return []
  const shown = ts.slice(0, hasBanner ? 5 : 6)
  const m = shown.length + (hasBanner ? 1 : 0)
  const g = gridPlan(m, aspect)
  const cells: Cell<T>[] = shown.map((tile, i) => ({ tile, i, cls: g.cell(i), shape: g.shape(i) }))
  if (hasBanner) cells.splice(Math.min(2, cells.length), 0, { i: m - 1, cls: `${g.cell(m - 1)} sm:order-last`, shape: g.shape(m - 1) })
  return [{ ul: g.ul, cells }]
}

export function bentoPlan<T>(ts: T[]): Block<T>[] {
  const n = ts.length
  if (!n) return []
  const spec: { cols: 1 | 2 | 3; rows: 1 | 2; tablet?: boolean }[] = []
  if (n === 1) spec.push({ cols: 3, rows: 1 })
  else if (n === 2) spec.push({ cols: 2, rows: 2 }, { cols: 1, rows: 2, tablet: true })
  else {
    spec.push({ cols: 2, rows: 2 }, { cols: 1, rows: 1 }, { cols: 1, rows: 1 })
    const rest = n - 3
    const left = rest % 3
    for (let k = 0; k < rest; k++) {
      const inLast = k >= rest - left
      spec.push(!inLast ? { cols: 1, rows: 1 } : left === 1 ? { cols: 3, rows: 1 } : { cols: k === rest - 2 ? 2 : 1, rows: 1 })
    }
    const halves = spec.map((c, i) => (c.cols === 1 ? i : -1)).filter((i) => i >= 0)
    if (halves.length % 2 === 1) spec[halves.at(-1)!]!.tablet = true
  }
  const span = (c: (typeof spec)[number]) =>
    c.cols === 1 ? (c.tablet ? 'md:col-span-6 lg:col-span-4' : 'md:col-span-3 lg:col-span-4') : c.cols === 2 ? 'md:col-span-6 lg:col-span-8' : 'md:col-span-6 lg:col-span-12'
  return [{
    ul: 'grid grid-flow-row-dense grid-cols-1 gap-3 sm:gap-4 md:auto-rows-[minmax(15rem,auto)] md:grid-cols-6 lg:grid-cols-12',
    cells: ts.map((tile, i) => ({ tile, i, cls: `${span(spec[i]!)} ${spec[i]!.rows === 2 ? 'md:row-span-2' : ''}`, shape: i === 0 ? 'min-h-[22rem] md:min-h-[26rem] size-full' : 'min-h-[15rem] size-full' })),
  }]
}
