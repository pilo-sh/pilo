import {
  LOCKUP_SYMBOL_SCALE,
  LOCKUP_WORDMARK_X,
  PRODUCT_NAME,
  SYMBOL_PATH,
  SYMBOL_SMALL_PATH,
  WORDMARK_P,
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

// The primary lockup, as the brand book draws it: the symbol, then « Pilo » on its cap height.
export function PiloLockup({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 125.6 34.4" className={className} role="img" aria-label={PRODUCT_NAME}>
      <g transform={`scale(${LOCKUP_SYMBOL_SCALE})`}>
        <path d={SYMBOL_PATH} fill="currentColor" />
      </g>
      <g transform={`translate(${LOCKUP_WORDMARK_X} 0)`}>
        <path
          d={WORDMARK_P}
          fill="none"
          stroke="currentColor"
          strokeWidth={5.6}
          strokeLinejoin="miter"
        />
        <g fill="none" stroke="currentColor" strokeWidth={5.6} strokeLinejoin="round">
          {WORDMARK_STROKES.map((d) => (
            <path key={d} d={d} />
          ))}
          <rect x={59.6} y={12.4} width={19.2} height={19.2} rx={8} />
        </g>
        <rect x={31.2} y={0} width={5.6} height={5.6} rx={1.6} fill="currentColor" />
      </g>
    </svg>
  );
}
