import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { CircleAlert } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import { failureReason } from '@/platform/platform';
import { PlatformFailureAlert } from './PlatformFailureAlert';

// A provider's sign-in or link that could not start. `not_found` there means the provider was
// turned off since the page read the list: said as such, not as an application not found.
export function ProviderFailureAlert({ error }: { error: unknown }) {
  const { t } = useI18n();
  if (!error || failureReason(error) !== 'not_found') return <PlatformFailureAlert error={error} />;
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle className="line-clamp-none">{t('cloud.oauth.unavailable.title')}</AlertTitle>
      <AlertDescription>{t('cloud.oauth.unavailable.hint')}</AlertDescription>
    </Alert>
  );
}
