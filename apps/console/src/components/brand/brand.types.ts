// One step of a Pilo step curve (brand book, src/brand/Graphics.tsx): where the rise starts, how
// long it takes, and how far it goes (negative is up).
export interface Step {
  at: number;
  len: number;
  dy: number;
}
