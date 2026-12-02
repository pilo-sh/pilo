import { cn } from '@shadcnstack/react/lib/utils';
import { useI18n } from '@/i18n/i18n';
import { attemptOutcome } from './webhooks.rules';
import type { WebhookAttemptResult } from './webhooks.types';

// What an attempt got: the endpoint's HTTP status in mono, green for a 2xx and red otherwise, or
// why no answer came. A dash before the first attempt.
export function WebhookAttemptPill({ result }: { result: WebhookAttemptResult | null }) {
  const { t } = useI18n();
  const outcome = attemptOutcome(result);
  if (!outcome) return <span className="text-foreground-secondary">—</span>;
  const ok = outcome.kind === 'http' && outcome.ok;
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1.5 rounded-md border px-1.5 text-xs whitespace-nowrap',
        ok
          ? 'border-success-border bg-success-soft text-success-foreground'
          : 'border-destructive-border bg-destructive-soft text-destructive',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 rounded-full', ok ? 'bg-success' : 'bg-destructive')}
      />
      {outcome.kind === 'http' ? (
        <span className="font-mono tabular-nums">
          <span className="sr-only">{t('webhooks.deliveries.http')} </span>
          {outcome.status}
        </span>
      ) : (
        t(`webhooks.deliveries.errors.${outcome.error}`)
      )}
    </span>
  );
}
