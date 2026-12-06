import {
  PRODUCT_NAME,
  SYMBOL_PATH,
  SYMBOL_SMALL_PATH,
  WORDMARK_BOWLS,
  WORDMARK_STROKES,
} from './brand.constants';

// The symbol alone, in currentColor; the small cut under 24 pixels.
export function PiloMark({ className, small }: { className?: string; small?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label={PRODUCT_NAME}>
      <path d={small ? SYMBOL_SMALL_PATH : SYMBOL_PATH} fill="currentColor" />
    </svg>
  );
}

// The horizontal lockup: the symbol, then the wordmark on its baseline.
export function PiloLockup({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 119.4 44" className={className} role="img" aria-label={PRODUCT_NAME}>
      <g transform="translate(0 4.4) scale(0.625)">
        <path d={SYMBOL_SMALL_PATH} fill="currentColor" />
      </g>
      <g transform="translate(39 0)">
        <g fill="none" stroke="currentColor" strokeWidth={5.6} strokeLinejoin="round">
          {WORDMARK_STROKES.map((d) => (
            <path key={d} d={d} />
          ))}
          {WORDMARK_BOWLS.map((x) => (
            <rect key={x} x={x} y={12.4} width={19.2} height={19.2} rx={8} />
          ))}
        </g>
        <rect x={30} y={0} width={5.6} height={5.6} rx={1.6} fill="currentColor" />
      </g>
    </svg>
  );
}
