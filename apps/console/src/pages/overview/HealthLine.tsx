import { cn } from '@shadcnstack/react/lib/utils';
import { useI18n } from '@/i18n/i18n';
import { CHECK_DOTS, CHECK_TEXT } from './overview.constants';
import { useInstanceHealth } from './overview.queries';

// The instance's components and their state, as its API reports them: one quiet line under the
// page title, each component with a coloured dot and its state in words (the dot is never alone),
// then when it was asked. Shown to whoever runs the instance: self-hosted mode only.
export function HealthLine() {
  const { t, locale } = useI18n();
  const health = useInstanceHealth();
  const checked = health.checkedAt
    ? t('status.checked', {
        at: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(health.checkedAt),
      })
    : undefined;
  const checks = [
    { id: 'api', state: health.api },
    { id: 'database', state: health.database },
  ] as const;
  return (
    <section
      aria-labelledby="health-title"
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm"
    >
      <h2 id="health-title" className="sr-only">
        {t('status.title')}
      </h2>
      <ul className="flex flex-wrap items-center gap-2">
        {checks.map((check) => (
          <li
            key={check.id}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5"
            title={t(`status.${check.id}.description`)}
          >
            <span
              className={cn('size-2 shrink-0 rounded-full', CHECK_DOTS[check.state])}
              aria-hidden="true"
            />
            <span className="text-foreground-secondary">{t(`status.${check.id}.name`)}</span>
            <span className={cn('font-medium', CHECK_TEXT[check.state])}>
              {t(`status.state.${check.state}`)}
            </span>
          </li>
        ))}
      </ul>
      {checked && <p className="text-foreground-secondary tabular-nums">{checked}</p>}
    </section>
  );
}
