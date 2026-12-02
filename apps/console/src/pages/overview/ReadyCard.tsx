import { Button } from '@shadcnstack/react/components/button';
import { cn } from '@shadcnstack/react/lib/utils';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { BrandMark } from '@/components/patterns/BrandMark';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { actionHref } from './overview.rules';
import type { ReadyStep } from './overview.types';

// A new instance's checklist: done steps are checked, the first one left is selected (brand tint,
// its number in the accent, the primary button). A write step's button shows only when the
// admin's role may use it.
export function ReadyCard({
  steps,
  provider,
}: {
  steps: ReadyStep[];
  // The payment provider the API names, shown with its logo on the payments step.
  provider?: string | null | undefined;
}) {
  const { t, te } = useI18n();
  const providerName = (id: string) => (te(`providers.${id}`) ? t(`providers.${id}`) : id);
  const canWrite = useCan('write');
  const current = steps.find((step) => !step.done)?.id;
  const done = steps.filter((step) => step.done).length;
  return (
    <section
      aria-labelledby="ready-title"
      className="overflow-hidden rounded-card border border-border"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="ready-title" className="text-base font-semibold">
            {t('ready.title')}
          </h2>
          <p className="max-w-xl text-sm text-pretty text-foreground-secondary">
            {t('ready.lead')}
          </p>
        </div>
        <p className="text-[13px] font-medium text-foreground-secondary tabular-nums">
          {t('checklist.progress', { done, total: steps.length })}
        </p>
      </header>
      <ol className="divide-y divide-border">
        {steps.map((step, index) => {
          const isCurrent = step.id === current;
          const href = actionHref(step.action, canWrite);
          return (
            <li
              key={step.id}
              className={cn(
                'relative flex items-center gap-4 px-5 py-4',
                isCurrent && 'bg-brand-soft/60',
              )}
              aria-current={isCurrent ? 'step' : undefined}
            >
              {isCurrent && (
                <span className="absolute inset-y-0 start-0 w-0.5 bg-brand" aria-hidden="true" />
              )}
              <span
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums',
                  step.done && 'bg-success text-background',
                  isCurrent && 'bg-brand text-brand-foreground',
                  !step.done &&
                    !isCurrent &&
                    'border border-border-strong text-foreground-secondary',
                )}
              >
                {step.done ? (
                  <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                ) : (
                  index + 1
                )}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p
                  className={cn(
                    'flex items-center gap-2 text-sm font-medium',
                    step.done ? 'text-foreground-secondary' : 'text-foreground',
                  )}
                >
                  {t(`ready.steps.${step.id}.title`)}
                  {step.id === 'payments' && provider && (
                    <BrandMark id={provider} name={providerName(provider)} size="sm" />
                  )}
                </p>
                <p className="text-[13px] text-pretty text-foreground-secondary">
                  {t(`ready.steps.${step.id}.description`)}
                </p>
              </div>
              {step.done ? (
                <StatusBadge tone="success">{t('ready.done')}</StatusBadge>
              ) : (
                href && (
                  <Button
                    asChild
                    size="sm"
                    variant={isCurrent ? 'default' : 'outline'}
                    className="shrink-0"
                  >
                    <Link to={href}>{t(`ready.steps.${step.id}.action`)}</Link>
                  </Button>
                )
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
