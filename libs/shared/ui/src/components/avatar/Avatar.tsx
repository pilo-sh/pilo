'use client';
// The picture with its initials fallback — the design system's Avatar family. Not Radix here: Radix
// renders no <img> before it loads, so the picture's alt would miss the server HTML. Like reka, the <img> is in the
// markup from the server, hidden until it loads (rule: every word a visitor reads is in the server HTML).
import * as React from 'react';
import { cn } from '../../lib/utils';

type Status = 'loading' | 'loaded' | 'error';
const AvatarContext = React.createContext<{
  status: Status;
  setStatus: (s: Status) => void;
} | null>(null);

// `shape="square"` takes the theme's tag radius (a logo, a team, a product), the fallback follows the frame.
export function Avatar({
  className,
  shape,
  ...props
}: React.ComponentProps<'span'> & { shape?: 'circle' | 'square' }) {
  const [status, setStatus] = React.useState<Status>('loading');
  const ctx = React.useMemo(() => ({ status, setStatus }), [status]);
  return (
    <AvatarContext.Provider value={ctx}>
      <span
        data-slot="avatar"
        data-shape={shape === 'square' ? 'square' : undefined}
        className={cn(
          'relative flex size-8 shrink-0 overflow-hidden',
          shape === 'square' ? 'rounded-tag' : 'rounded-full',
          className,
        )}
        {...props}
      />
    </AvatarContext.Provider>
  );
}

export function AvatarImage({
  className,
  style,
  onLoad,
  onError,
  ...props
}: React.ComponentProps<'img'>) {
  const ctx = React.useContext(AvatarContext);
  const status = ctx?.status ?? 'loading';
  const ref = React.useRef<HTMLImageElement | null>(null);
  // The browser may finish loading before hydration: onLoad never fires then, so read the
  // element's own verdict at mount — what reka's and Radix's image-loading-status both do.
  React.useEffect(() => {
    const img = ref.current;
    if (!img || !img.complete) return;
    ctx?.setStatus(img.naturalWidth > 0 ? 'loaded' : 'error');
    // the mount-time check only; later changes come through onLoad/onError
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    // eslint-disable-next-line jsx-a11y/alt-text -- alt comes from the caller's props
    <img
      ref={ref}
      data-slot="avatar-image"
      role="img"
      className={cn('aspect-square size-full', className)}
      style={status === 'loaded' ? style : { ...style, display: 'none' }}
      onLoad={(e) => {
        ctx?.setStatus('loaded');
        onLoad?.(e);
      }}
      onError={(e) => {
        ctx?.setStatus('error');
        onError?.(e);
      }}
      {...props}
    />
  );
}

export function AvatarFallback({ className, ...props }: React.ComponentProps<'span'>) {
  const ctx = React.useContext(AvatarContext);
  if (ctx?.status === 'loaded') return null;
  return (
    <span
      data-slot="avatar-fallback"
      className={cn(
        'bg-muted flex size-full items-center justify-center rounded-[inherit]',
        className,
      )}
      {...props}
    />
  );
}
