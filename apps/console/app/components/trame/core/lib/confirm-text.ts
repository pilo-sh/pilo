export function typedMatches(typed: string | null | undefined, expected: string | null | undefined): boolean {
  const want = (expected ?? '').trim()
  return want.length > 0 && (typed ?? '').trim() === want
}

export function typedPattern(expected: string): string {
  return `\\s*${expected.trim().replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}\\s*`
}
