import { cn } from '@shadcnstack/react/lib/utils';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { PageWidth } from './patterns.types';

// Every page, centred: a header (an optional way back, the title, a sentence, the actions) over the
// content. One width and one rhythm for the whole console.
export function Page({
  title,
  description,
  actions,
  back,
  badges,
  meta,
  width = 'wide',
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  // Beside the title: its kind and status.
  badges?: ReactNode;
  // Under the title: badges, an id, a date.
  meta?: ReactNode;
  // wide: lists, dashboards, detail pages. narrow: settings and forms, one centred column.
  width?: PageWidth;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full flex-col gap-7 px-4 pt-6 pb-16 md:px-8 lg:pt-8',
        width === 'narrow' ? 'max-w-[840px]' : 'max-w-[1280px]',
      )}
    >
      <header className="flex flex-col gap-3">
        {back && (
          <Link
            to={back.to}
            className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand-text hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em] text-balance">
                {title}
              </h1>
              {badges}
            </div>
            {description && (
              <p className="max-w-2xl text-sm text-pretty text-foreground-secondary">
                {description}
              </p>
            )}
            {meta && <div className="mt-1 flex flex-wrap items-center gap-2">{meta}</div>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      </header>
      {children}
    </div>
  );
}

// A titled block inside a page, without a card: a list's heading, a group of cards.
export function Section({
  title,
  description,
  actions,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="text-base font-semibold">{title}</h2>
          {description && <p className="text-sm text-foreground-secondary">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
