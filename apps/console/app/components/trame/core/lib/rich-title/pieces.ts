import type { RichTitleValue, TitleSegmentValue } from './shapes.ts'

export const STICKS = /^[.,…;:!?)\]»’”]/

export const segmentsOf = (title: RichTitleValue): TitleSegmentValue[] => (typeof title === 'string' ? [{ text: title }] : title)

export const wordsOf = (s: TitleSegmentValue): string | null =>
  'text' in s ? s.text : 'em' in s ? s.em : 'pill' in s ? s.pill : 'mark' in s ? s.mark : null

export const titleText = (title: RichTitleValue): string =>
  segmentsOf(title)
    .map(wordsOf)
    .filter((w): w is string => !!w && !!w.trim())
    .reduce((out, w) => (out && !STICKS.test(w.trim()) ? `${out} ${w.trim()}` : out + w.trim()), '')

export type Word = { w: string; i: number }
export type Piece =
  | { kind: 'text' | 'em' | 'mark'; words: Word[]; gap: boolean; i: number }
  | { kind: 'pill'; text: string; gap: boolean; i: number }
  | { kind: 'picture'; src: string; alt: string; gap: boolean; i: number }

export function piecesOf(title: RichTitleValue): Piece[] {
  let n = 0
  const out: Piece[] = []
  for (const s of segmentsOf(title)) {
    const words = wordsOf(s)?.trim()
    const gap = out.length > 0 && !(words && STICKS.test(words))
    if ('picture' in s) out.push({ kind: 'picture', src: s.picture.src, alt: s.picture.alt, gap, i: n++ })
    else if (!words) continue
    else if ('pill' in s) out.push({ kind: 'pill', text: words, gap, i: n++ })
    else {
      const kind = 'em' in s ? 'em' : 'mark' in s ? 'mark' : 'text'
      const start = n
      out.push({ kind, words: words.split(/\s+/).map((w) => ({ w, i: n++ })), gap, i: start })
    }
  }
  return out
}
