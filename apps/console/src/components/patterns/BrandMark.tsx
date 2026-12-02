import { cn } from '@shadcnstack/react/lib/utils';
import { BRAND_ICONS, INK_BRANDS, MARK_SIZES } from './patterns.constants';
import type { MarkSize } from './patterns.types';

// A provider's logo (Google, GitHub, Stripe…) on a white tile, in its brand colour; a provider
// without a known mark gets its initial. The name is the tile's accessible label.
export function BrandMark({
  id,
  name,
  size = 'md',
  className,
}: {
  id: string;
  name: string;
  size?: MarkSize;
  className?: string;
}) {
  const icon = BRAND_ICONS[id.toLowerCase()];
  const dims = MARK_SIZES[size];
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-card',
        className,
      )}
      style={{ width: dims.tile, height: dims.tile }}
    >
      {icon ? (
        <svg
          viewBox="0 0 24 24"
          width={dims.mark}
          height={dims.mark}
          aria-hidden="true"
          className={INK_BRANDS.has(id.toLowerCase()) ? 'fill-foreground' : undefined}
          style={INK_BRANDS.has(id.toLowerCase()) ? undefined : { fill: `#${icon.hex}` }}
        >
          <path d={icon.path} />
        </svg>
      ) : (
        <span
          className={cn('font-semibold text-foreground-secondary', dims.text)}
          aria-hidden="true"
        >
          {name.charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  );
}
