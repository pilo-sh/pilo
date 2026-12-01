import { Button } from '@shadcnstack/react/components/button';
import { cn } from '@shadcnstack/react/lib/utils';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { ATTENTION_BADGES, ATTENTION_TILES } from './overview.constants';
import { actionHref, shownCount } from './overview.rules';
import type { AttentionItem } from './overview.types';

// What a running instance should look at: red when something fails, amber when it is to
// configure. The icon is never alone: the title says it.
export function AttentionCard({ items }: { items: AttentionItem[] }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const worst = items.some((item) => item.tone === 'danger') ? 'danger' : 'warning';
  return (
    <section
      aria-labelledby="attention-title"
      className="overflow-hidden rounded-card border border-border"
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 id="attention-title" className="text-sm font-semibold">
          {t('attention.title')}
        </h2>
        <StatusBadge tone={ATTENTION_BADGES[worst]}>
          <span className="tabular-nums">{items.length}</span>
        </StatusBadge>
      </header>
      <ul className="divide-y divide-border">
        {items.map((item) => {
          const href = actionHref(item.action, canWrite);
          const Icon = item.tone === 'danger' ? CircleAlert : TriangleAlert;
          return (
            <li key={item.id} className="flex items-center gap-3.5 px-4 py-3.5">
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg',
                  ATTENTION_TILES[item.tone],
                )}
                aria-hidden="true"
              >
                <Icon className="size-4" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm font-medium">
                  {t(`attention.${item.id}.title`, item.count ?? 1, { count: shownCount(item) })}
                </p>
                <p className="text-[13px] text-pretty text-foreground-secondary">
                  {t(`attention.${item.id}.description`)}
                </p>
              </div>
              {href && (
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link to={href}>{t(`attention.${item.id}.action`)}</Link>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
