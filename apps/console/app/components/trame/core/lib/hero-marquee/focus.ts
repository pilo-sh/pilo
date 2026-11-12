export function reveal(target: EventTarget | null) {
  const link = target instanceof Element ? target.closest('a') : null
  if (link?.matches(':focus-visible')) link.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

export function rest(list: EventTarget | null, next: EventTarget | null) {
  if (!(list instanceof Element) || (next instanceof Node && list.contains(next))) return
  const box = list.closest('.tr-marquee-viewport, .tr-hm-still')
  if (box) {
    box.scrollLeft = 0
    box.scrollTop = 0
  }
}
