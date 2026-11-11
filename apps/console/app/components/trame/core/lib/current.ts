export function pathOf(address: string | null | undefined): string | null {
  if (!address) return null
  const bare = address.replace(/[?#].*$/, '')
  if (!bare) return null
  return bare.length > 1 ? bare.replace(/\/+$/, '') || '/' : bare
}

const ABSOLUTE = /^([a-z][a-z0-9+.-]*:)?\/\//i

export function matchesPath(href: string | null | undefined, currentPath: string | null | undefined, options: { section?: boolean } = {}): boolean {
  const a = pathOf(href)
  const b = pathOf(currentPath)
  if (a === null || b === null) return false
  if (ABSOLUTE.test(a) !== ABSOLUTE.test(b)) return false
  if (a === b) return true
  return !!options.section && a !== '/' && b.startsWith(`${a}/`)
}

export function currentOf(
  current: boolean | undefined | null,
  href: string | null | undefined,
  currentPath: string | null | undefined,
  options?: { section?: boolean },
): boolean | undefined {
  if (typeof current === 'boolean') return current
  if (currentPath == null) return undefined
  return matchesPath(href, currentPath, options)
}
