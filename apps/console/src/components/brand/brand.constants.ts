// The Pilo mark and wordmark (Figma Make « Pilo Brand Identity », src/brand/Logo.tsx), drawn once
// from the book's geometry: two 32 × 22 modules on a 48-unit square, joined by one step. The small
// cut has larger fillets so the neck survives at 16 to 24 pixels.
export const PRODUCT_NAME = 'Pilo';

export const SYMBOL_PATH =
  'M16 7C16 2.8 18.8 0 23 0L41 0C45.2 0 48 2.8 48 7L48 15C48 19.2 45.2 22 41 22L41 22C35.6 22 32 25.6 32 31L32 41C32 45.2 29.2 48 25 48L7 48C2.8 48 0 45.2 0 41L0 33C0 28.8 2.8 26 7 26L7 26C12.4 26 16 22.4 16 17Z';
export const SYMBOL_SMALL_PATH =
  'M16 6C16 2.4 18.4 0 22 0L42 0C45.6 0 48 2.4 48 6L48 16C48 19.6 45.6 22 42 22L42 22C36 22 32 26 32 32L32 42C32 45.6 29.6 48 26 48L6 48C2.4 48 0 45.6 0 42L0 32C0 28.4 2.4 26 6 26L6 26C12 26 16 22 16 16Z';

// The lowercase wordmark « pilo », in its own units: stroke 5.6, drawn in currentColor.
export const WORDMARK_STROKES = [
  'M2.8 10V44',
  'M32.8 10V34',
  'M43.6 0V24.6C43.6 29 46.2 31.2 50.6 31.2H51.2',
] as const;
export const WORDMARK_BOWLS = [2.8, 58.2] as const;

// The step field beside the sign-in form, as the brand book's Authentication screen sets it: 20
// stepped lines rising once, the ninth in the signal colour with a pulse travelling along it.
export const AUTH_FIELD = {
  width: 700,
  height: 900,
  lines: 20,
  gap: 16,
  y: 820,
  steps: [{ at: 60, len: 360, dy: -380 }],
  drift: 10,
  highlight: 8,
} as const;
export const SIGNAL_COLOR = '#ff5f1f';
