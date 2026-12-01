import { Card } from '@shadcnstack/react/components/card';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { CHECK_TONES } from './overview.constants';
import type { InstanceHealth } from './overview.types';

// The instance's components and their state, as its API reports them: one compact line.
export function HealthLine({ health }: { health: InstanceHealth }) {
  const { t } = useI18n();
  const checks = [
    { id: 'api', state: health.api },
    { id: 'database', state: health.database },
  ] as const;
  return (
    <Card asChild size="none">
      <section aria-labelledby="health-title">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <h2 id="health-title" className="text-sm font-semibold">
            {t('status.title')}
          </h2>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {checks.map((check) => (
              <li
                key={check.id}
                className="flex items-center gap-2 text-sm"
                title={t(`status.${check.id}.description`)}
              >
                <span className="text-muted-foreground">{t(`status.${check.id}.name`)}</span>
                <StatusBadge tone={CHECK_TONES[check.state]}>
                  {t(`status.state.${check.state}`)}
                </StatusBadge>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </Card>
  );
}
