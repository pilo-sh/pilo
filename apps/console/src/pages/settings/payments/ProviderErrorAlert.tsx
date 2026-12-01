import { Alert, AlertTitle } from '@shadcnstack/react/components/alert';
import { CircleAlert } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import { errorKey } from '@/lib/errors';

// A failed call whose message names the payment provider (« Stripe could not be reached »).
export function ProviderErrorAlert({ error, provider }: { error: unknown; provider: string }) {
  const { t } = useI18n();
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>
        {t(errorKey(error), { provider: provider || t('payments.settings.theProvider') })}
      </AlertTitle>
    </Alert>
  );
}
