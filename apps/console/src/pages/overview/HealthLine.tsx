import { cn } from '@shadcnstack/react/lib/utils';
import { useI18n } from '@/i18n/i18n';
import { CHECK_DOTS, CHECK_TEXT } from './overview.constants';
import type { InstanceHealth } from './overview.types';

// The instance's components and their state, as its API reports them: one compact line, each
// component with a coloured dot and its state in words (the dot is never alone).
export function HealthLine({ health }: { health: InstanceHealth }) {
  const { t } = useI18n();
  const checks = [
    { id: 'api', state: health.api },
    { id: 'database', state: health.database },
  ] as const;
  return (
    <section
      aria-labelledby="health-title"
      className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-card border border-border px-4 py-3"
    >
      <h2 id="health-title" className="text-sm font-semibold">
        {t('status.title')}
      </h2>
      <ul className="flex flex-wrap items-center gap-x-8 gap-y-2">
        {checks.map((check) => (
          <li
            key={check.id}
            className="flex items-center gap-2 text-sm"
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
    </section>
  );
}
