import type { OverviewProductRecord } from './shapes.ts'

export interface PagePicture {
  src: string
  alt: string
}

export function picturesOf(p: Pick<OverviewProductRecord, 'images' | 'image' | 'alt' | 'name'>): PagePicture[] {
  const list = p.images?.length ? p.images : p.image ? [p.image] : []
  const base = p.alt ?? p.name
  return list.map((pic, i) => {
    const own = typeof pic === 'string' ? undefined : pic.alt
    return {
      src: typeof pic === 'string' ? pic : pic.src,
      alt: own ?? (list.length > 1 ? `${base} (${i + 1}/${list.length})` : base),
    }
  })
}
