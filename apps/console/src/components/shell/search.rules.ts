// The palette's matching: every word typed starts a word of the page's name or section,
// ignoring case and accents (« rem » finds « Remises », not « Organisations »).
function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export function searchScore(value: string, search: string): number {
  const typed = words(search);
  if (typed.length === 0) return 1;
  const name = words(value);
  return typed.every((part) => name.some((word) => word.startsWith(part))) ? 1 : 0;
}
