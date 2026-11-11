export function railEnds(el: HTMLElement): { atStart: boolean; atEnd: boolean } {
  const first = el.firstElementChild as HTMLElement | null
  let start = 0
  if (first) {
    const pad = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0
    const left = first.getBoundingClientRect().left - el.getBoundingClientRect().left - el.clientLeft + el.scrollLeft
    start = Math.max(0, left - pad)
  }
  return {
    atStart: el.scrollLeft <= start + 8,
    atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8,
  }
}
