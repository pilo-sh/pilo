export const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export function normalHex(value: string | null | undefined): string | null {
  if (!value || !HEX.test(value.trim())) return null
  const v = value.trim().toLowerCase()
  return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v
}

const channel = (c: number) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}
export const channels = (hex: string): RGB => {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
export type RGB = readonly [number, number, number]
export function luminance(colour: string | RGB): number {
  const [r, g, b] = typeof colour === 'string' ? channels(colour) : colour
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}
export function contrast(a: string | RGB, b: string | RGB): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number]
  return (x + 0.05) / (y + 0.05)
}

export const REFERENCES: Record<'onBrand' | 'light' | 'dark', RGB> = {
  onBrand: [255, 255, 255],
  light: [255, 255, 255],
  dark: [23, 24, 26],
}

export type CheckKey = 'onBrand' | 'light' | 'dark'
export interface ContrastCheck {
  key: CheckKey
  ratio: number
  min: number
  ok: boolean
}
export const AA = 4.5
export const AA_UI = 3

export function brandChecks(color: string | null | undefined): ContrastCheck[] | null {
  const hex = normalHex(color)
  if (!hex) return null
  return (['onBrand', 'light', 'dark'] as const).map((key) => {
    const ratio = contrast(hex, REFERENCES[key])
    const min = key === 'dark' ? AA_UI : AA
    return { key, ratio, min, ok: ratio >= min }
  })
}

export const ratioText = (ratio: number) => (Math.floor(ratio * 100) / 100).toFixed(2)

export function previewVars(color: string | null | undefined): Record<string, string> {
  const hex = normalHex(color)
  if (!hex) return {}
  return {
    '--brand': hex,
    '--brand-text': hex,
    '--brand-soft': `color-mix(in srgb, ${hex} 14%, var(--background))`,
    '--brand-tint': `color-mix(in srgb, ${hex} 24%, var(--background))`,
    '--brand-border': `color-mix(in srgb, ${hex} 45%, var(--background))`,
  }
}

export function contrastAdvice(checks: ContrastCheck[] | null | undefined): { key: 'ap.contrast.darker' | 'ap.contrast.lighter'; ratio: number } | null {
  if (!checks) return null
  const light = checks.filter((c) => c.key !== 'dark' && !c.ok).sort((a, b) => a.ratio - b.ratio)[0]
  if (light) return { key: 'ap.contrast.darker', ratio: light.ratio }
  const dark = checks.find((c) => c.key === 'dark' && !c.ok)
  return dark ? { key: 'ap.contrast.lighter', ratio: dark.ratio } : null
}

export const CONTRAST_LABELS: Record<string, [string, string]> = {
  'ap.check.onBrand': ['Texte blanc sur cette couleur', 'White text on this color'],
  'ap.check.light': ['En texte sur fond clair', 'As text on a light page'],
  'ap.check.dark': ['Boutons sur fond sombre', 'Buttons on a dark page'],
  'ap.check.ok': ['lisible', 'readable'],
  'ap.check.low': ['trop faible', 'too low'],
  'ap.contrast.ok': ['Lisible en clair comme en sombre.', 'Readable in light and dark mode.'],
  'ap.contrast.darker': [
    'Certains textes seront difficiles à lire ({ratio}:1 ; il faut 4,5:1). Choisissez une teinte plus foncée. Vous pouvez tout de même l’enregistrer.',
    'Some words will be hard to read ({ratio}:1; text needs 4.5:1). Use a darker shade. You can still save it.',
  ],
  'ap.contrast.lighter': [
    'Les boutons et l’élément sélectionné se fondront dans les pages sombres ({ratio}:1 ; il faut 3:1). Choisissez une teinte plus claire, ou gardez-la pour le mode clair.',
    'Buttons and the selected item will fade into dark pages ({ratio}:1; they need 3:1). Use a lighter shade, or keep this color for light mode.',
  ],
}
