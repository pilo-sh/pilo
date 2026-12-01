import { cn } from '@shadcnstack/react/lib/utils';
import { KeyRound, TriangleAlert } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import { usedAgo } from './usage.rules';
import type { SourceKey } from './usage.types';

// A key a source reports with: its name, prefix and last use; marked once it no longer works
// (revoked, expired or gone), with when it was last used.
export function SourceKeyChip({ item }: { item: SourceKey }) {
  const { t, locale } = useI18n();
  const broken = item.state !== 'active';
  const used = item.key?.lastUsedAt ? usedAgo(item.key.lastUsedAt, locale) : undefined;
  let status: string;
  if (item.state === 'active') {
    status = used ? t('sources.keys.used', { when: used }) : t('sources.keys.neverUsed');
  } else {
    const state = t(`sources.keys.states.${item.state}`);
    status = used ? t('sources.keys.lastUsed', { state, when: used }) : state;
  }
  const Icon = broken ? TriangleAlert : KeyRound;
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs',
        broken ? 'border-destructive-border text-destructive' : 'border-border',
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate font-medium">{item.key?.name ?? t('sources.keys.unknown')}</span>
      {item.key && <span className="font-mono opacity-70">{item.key.prefix}…</span>}
      <span className="whitespace-nowrap opacity-80">· {status}</span>
    </span>
  );
}
