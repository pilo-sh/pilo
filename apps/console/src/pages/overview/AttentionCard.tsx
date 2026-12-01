import { Button } from '@shadcnstack/react/components/button';
import { Card } from '@shadcnstack/react/components/card';
import { Link } from 'react-router';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { actionHref, shownCount } from './overview.rules';
import type { AttentionItem } from './overview.types';

// What a running instance should look at: red when something fails, amber when it is to
// configure. The dot is never alone: the title says it.
export function AttentionCard({ items }: { items: AttentionItem[] }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  return (
    <Card asChild size="none" className="overflow-hidden">
      <section aria-labelledby="attention-title">
        <header className="flex items-center gap-2 px-4 py-3">
          <h2 id="attention-title" className="text-sm font-semibold">
            {t('attention.title')}
          </h2>
          <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground tabular-nums">
            {items.length}
          </span>
        </header>
        <ul>
          {items.map((item) => {
            const href = actionHref(item.action, canWrite);
            return (
              <li
                key={item.id}
                className="flex items-center gap-3 border-t border-border px-4 py-3"
              >
                <span
                  className={`size-1.5 shrink-0 rounded-full ${item.tone === 'danger' ? 'bg-destructive' : 'bg-warning'}`}
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-sm font-medium">
                    {t(`attention.${item.id}.title`, item.count ?? 1, { count: shownCount(item) })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t(`attention.${item.id}.description`)}
                  </p>
                </div>
                {href && (
                  <Button asChild size="sm" variant="outline">
                    <Link to={href}>{t(`attention.${item.id}.action`)}</Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Card>
  );
}
