# @pilo/ui

Pilo's design system: the React components, base styles and `console` theme the admin console is
built with. Components follow shadcn's model (Radix underneath, Tailwind classes, `cva` variants)
and read the theme's tokens only.

## Use

```css
@import 'tailwindcss';
@import 'tw-animate-css';
@import '@pilo/ui/themes/console/tokens.css';
@import '@pilo/ui/themes/console/theme-light.css';
@import '@pilo/ui/themes/console/theme-dark.css';
@import '@pilo/ui/themes/console/theme-moods.css';
@import '@pilo/ui/themes/console/type.css';
@import '@pilo/ui/themes/console/motion.css';
@import '@pilo/ui/styles/tailwind-theme.css';
@import '@pilo/ui/styles/utilities.css';
@import '@pilo/ui/styles/base.css';
@source '<path to>/libs/shared/ui/src';
```

```tsx
import { Button } from '@pilo/ui/components/button';
import { cn } from '@pilo/ui/lib/utils';
```

The package ships sources (TypeScript and CSS): the host's bundler (Vite) compiles them, and
Tailwind scans `src` for the classes the components use.

## Adding a component

Add it only when an app uses it, under `src/components/<name>/` with an `index.ts` that exports
it, and import the components it composes with relative paths (`../popover`).
