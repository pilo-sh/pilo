export const splitParagraphs = (text: string) => text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)

export function pictureRows<T>(pictures: T[] = []): T[][] {
  const rows: T[][] = []
  const pattern = [1, 2, 2]
  let k = 0
  let i = 0
  while (i < pictures.length) {
    const left = pictures.length - i
    let size = pattern[k % pattern.length]!
    if (left === 2) size = 2
    if (left === 1) size = 1
    rows.push(pictures.slice(i, i + size))
    i += size
    k++
  }
  return rows
}
