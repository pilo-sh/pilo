import { CopyButton } from '@pilo/ui/components/copy-button';
import { useI18n } from '@/i18n/i18n';

// One identifier of a settings page: its label, a hint, and its value, copied with a click.
export function Identifier({
  label,
  hint,
  value,
  copy = false,
}: {
  label: string;
  hint?: string;
  value: string;
  copy?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <dt className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {hint && <span className="text-xs text-foreground-secondary">{hint}</span>}
      </dt>
      <dd className="flex min-w-0 items-center gap-1 rounded-md border border-border py-1 pr-1 pl-3 sm:w-72">
        <span
          className={
            copy ? 'min-w-0 flex-1 truncate font-mono text-xs' : 'min-w-0 flex-1 truncate text-sm'
          }
          title={value}
        >
          {value}
        </span>
        {copy && (
          <CopyButton
            value={value}
            label={t('patterns.copy')}
            copiedLabel={t('patterns.copied')}
            variant="ghost"
            size="xs"
            className="shrink-0"
          />
        )}
      </dd>
    </div>
  );
}
