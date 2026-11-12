export const SIDE_MAX = 4

export function sidePlace(i: number, count: number) {
  if (i === 0) return 'col-span-6'
  const rest = Math.min(count, SIDE_MAX) - 1
  if (rest >= 3) return i === 3 ? 'col-span-2 max-md:hidden' : 'col-span-3 md:col-span-2'
  return rest === 2 ? 'col-span-3' : 'col-span-6'
}
