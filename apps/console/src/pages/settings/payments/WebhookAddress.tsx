import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { useI18n } from '@/i18n/i18n';

// A connection's webhook address (#459): the full address registered at the provider, with a copy
// button; or, when the API does not know it (an endpoint made by hand, an older connection), the
// path alone, which the provider receives under the base given when connecting.
export function WebhookAddress({
  url,
  path,
  provider,
}: {
  url: string | null;
  path: string;
  provider: string;
}) {
  const { t } = useI18n();
  if (!url) {
    return (
      <span className="flex flex-col gap-0.5">
        <span className="font-mono text-xs break-all">{path}</span>
        <span className="text-xs text-foreground-secondary">
          {t('payments.webhookPathNote', { provider })}
        </span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span className="min-w-0 flex-1 font-mono text-xs break-all">{url}</span>
      <CopyButton
        value={url}
        label={t('payments.copy')}
        copiedLabel={t('payments.copied')}
        variant="ghost"
        size="sm"
      />
    </span>
  );
}
