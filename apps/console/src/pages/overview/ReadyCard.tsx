import { Button } from '@shadcnstack/react/components/button';
import { Card } from '@shadcnstack/react/components/card';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { actionHref } from './overview.rules';
import type { ReadyStep } from './overview.types';

// A new instance's checklist: done steps are checked, the first one left is highlighted with its
// button in front. A write step's button shows only when the admin's role may use it.
export function ReadyCard({ steps }: { steps: ReadyStep[] }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const current = steps.find((step) => !step.done)?.id;
  return (
    <Card asChild size="none" className="overflow-hidden">
      <section aria-labelledby="ready-title">
        <header className="flex flex-col gap-1 px-5 pt-4 pb-3">
          <h2 id="ready-title" className="text-base font-semibold">
            {t('ready.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('ready.lead')}</p>
        </header>
        <ol>
          {steps.map((step, index) => {
            const isCurrent = step.id === current;
            const href = actionHref(step.action, canWrite);
            return (
              <li
                key={step.id}
                className={`flex items-center gap-3.5 border-t border-border px-5 py-3.5 ${isCurrent ? 'bg-muted' : ''}`}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums ${
                    step.done
                      ? 'bg-success text-background'
                      : isCurrent
                        ? 'bg-foreground text-background'
                        : 'border border-border text-muted-foreground'
                  }`}
                >
                  {step.done ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className={`text-sm font-medium ${step.done ? 'text-muted-foreground' : ''}`}>
                    {t(`ready.steps.${step.id}.title`)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t(`ready.steps.${step.id}.description`)}
                  </p>
                </div>
                {step.done ? (
                  <p className="shrink-0 text-xs text-success-foreground">{t('ready.done')}</p>
                ) : (
                  href && (
                    <Button asChild size="sm" variant={isCurrent ? 'default' : 'outline'}>
                      <Link to={href}>{t(`ready.steps.${step.id}.action`)}</Link>
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </Card>
  );
}
