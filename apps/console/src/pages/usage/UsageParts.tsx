import type { ReactNode } from 'react';

// A key or a unit as the API knows it: mono, in a hairline chip.
export function Code({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <code
      title={title}
      className="inline-flex w-fit max-w-full items-center rounded-md border border-border bg-muted px-1.5 py-px font-mono text-xs break-all text-foreground"
    >
      {children}
    </code>
  );
}
