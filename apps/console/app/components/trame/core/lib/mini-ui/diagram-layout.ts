import type { BentoViewValue, MiniDiagramValue } from './diagrams.ts'

export const DIAGRAM_KINDS = ['hub', 'orbit', 'branch', 'wordmark', 'prompt', 'progress', 'wave'] as const

export const isDiagram = (v: BentoViewValue): v is MiniDiagramValue => (DIAGRAM_KINDS as readonly string[]).includes(v.kind)

export function diagramNames(v: MiniDiagramValue): string[] {
  switch (v.kind) {
    case 'hub': return [v.centre.name, ...v.satellites.map((m) => m.name)]
    case 'orbit': return [v.centre.name, ...v.rings.flat().map((m) => m.name)]
    case 'branch': return [v.root.name, ...v.children.map((m) => m.name)]
    default: return []
  }
}

export interface Spot { x: number; y: number }
const round = (n: number) => Math.round(n * 10) / 10

export function hubLayout(n: number): { spots: Spot[]; wires: string[] } {
  const sides = [[], []] as number[][]
  for (let i = 0; i < n; i++) sides[i % 2]!.push(i)
  const spots: Spot[] = []
  sides.forEach((ids, s) => {
    const k = ids.length
    const step = k > 1 ? Math.min(64, 148 / (k - 1)) : 0
    ids.forEach((id, j) => {
      const y = 100 + (j - (k - 1) / 2) * step
      const inset = 34 + 34 * (Math.abs(y - 100) / 74)
      spots[id] = { x: round(s === 0 ? inset : 320 - inset), y: round(y) }
    })
  })
  const wires = spots.map(({ x, y }) => `M160 100 C${round(160 + (x < 160 ? -56 : 56))} 100 ${round(x + (x < 160 ? 56 : -56))} ${y} ${x} ${y}`)
  return { spots, wires }
}

export function orbitLayout(rings: number[]): { radii: number[]; arcs: string[]; spots: Spot[][] } {
  const radii = rings.length === 2 ? [104, 174] : [84, 132, 180]
  const arcs = radii.map((r) => `M${200 - r} 196 A${r} ${r} 0 0 1 ${200 + r} 196`)
  const spots = rings.map((k, i) => {
    const r = radii[i]!
    return Array.from({ length: k }, (_, j) => {
      const deg = 160 - (j + 1) * (140 / (k + 1)) + (i % 2 ? 9 : -9)
      const a = (deg * Math.PI) / 180
      return { x: round(200 + r * Math.cos(a)), y: round(196 - r * Math.sin(a)) }
    })
  })
  return { radii, arcs, spots }
}

export function branchLayout(n: number): { root: Spot; spots: Spot[]; wires: string[] } {
  const xs = n === 2 ? [76, 244] : [56, 160, 264]
  const root = { x: 160, y: 30 }
  const spots = xs.map((x) => ({ x, y: 112 }))
  const wires = ['M160 52 V76', `M${xs[0]} 92 V84 Q${xs[0]} 76 ${xs[0]! + 8} 76 H${xs.at(-1)! - 8} Q${xs.at(-1)} 76 ${xs.at(-1)} 84 V92`, ...(n === 3 ? ['M160 76 V92'] : [])]
  return { root, spots, wires }
}

export function waveLevels(levels: number[] | undefined, count = 40): number[] {
  if (levels?.length) return levels
  return Array.from({ length: count }, (_, i) => round(0.25 + 0.55 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37))))
}
