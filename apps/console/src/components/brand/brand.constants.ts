// The Pilo mark and wordmark (Figma Make « Pilo Brand Identity », src/brand/Logo.tsx), drawn once
// from the book's generator (roundedPath(stairPoints(2))): two 32 × 22 modules on a 48-unit square, joined by one step. The small
// cut has larger fillets so the neck survives at 16 to 24 pixels.
export const PRODUCT_NAME = 'Pilo';

export const SYMBOL_PATH =
  'M16 7C16 2.8 18.8 0 23 0L41 0C45.2 0 48 2.8 48 7L48 15C48 19.2 45.2 22 41 22L41 22C35.6 22 32 25.6 32 31L32 41C32 45.2 29.2 48 25 48L7 48C2.8 48 0 45.2 0 41L0 33C0 28.8 2.8 26 7 26L7 26C12.4 26 16 22.4 16 17Z';
export const SYMBOL_SMALL_PATH =
  'M16 6C16 2.4 18.4 0 22 0L42 0C45.6 0 48 2.4 48 6L48 16C48 19.6 45.6 22 42 22L42 22C36 22 32 26 32 32L32 42C32 45.6 29.6 48 26 48L6 48C2.4 48 0 45.6 0 42L0 32C0 28.4 2.4 26 6 26L6 26C12 26 16 22 16 16Z';

// The wordmark « Pilo », in its own units (81.6 × 34.4): a capital P with a mitred shoulder, then
// i, l and o in strokes of 5.6, and the i's square dot. Cap height 34, no descenders.
export const WORDMARK_P =
  'M2.8 34V2.8H16.2C20.88 2.8 24 5.92 24 10.6C24 15.28 20.88 18.4 16.2 18.4H2.8';
export const WORDMARK_STROKES = [
  'M34 10V34',
  'M44.8 0V24.6C44.8 29 47.4 31.2 51.8 31.2H52.4',
] as const;

// The primary lockup: the symbol at the P's cap height (34 of 48), a 10-unit gap, the wordmark.
export const LOCKUP_SYMBOL_SCALE = 0.708333;
export const LOCKUP_WORDMARK_X = 44;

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
