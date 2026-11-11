export const RADIUS = 37
export const TURN = 2 * Math.PI * RADIUS
const LETTERS = 40

export interface Ring { line: string; size: number; length: number }

export function ring(text: string): Ring {
  const unit = `${text.trim()} · `
  const times = Math.max(1, Math.round(LETTERS / unit.length))
  const line = unit.repeat(times)
  const size = Math.min(11, Math.max(6.5, TURN / (line.length * 0.72)))
  return { line, size: Math.round(size * 10) / 10, length: Math.round(TURN * 10) / 10 }
}

export const PATH = `M ${50 - RADIUS},50 a ${RADIUS},${RADIUS} 0 1,1 ${RADIUS * 2},0 a ${RADIUS},${RADIUS} 0 1,1 -${RADIUS * 2},0`
