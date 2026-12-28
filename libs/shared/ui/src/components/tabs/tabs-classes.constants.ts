// Tailwind classes for TabsTrigger (formerly .tr-* rules in motion-components.css), picked by the props.
// Merged with cn(), so a host class wins.
export const TABS_TRIGGER = {
  vars: '[--tabs-fg:var(--foreground)] [--tabs-active-bg:var(--background)] [--tabs-active-fg:var(--foreground)] [--tabs-active-border:transparent] dark:[--tabs-fg:var(--muted-foreground)] dark:[--tabs-active-bg:color-mix(in_oklab,var(--input)_30%,transparent)] dark:[--tabs-active-fg:var(--foreground)] dark:[--tabs-active-border:var(--input)]',
} as const;
