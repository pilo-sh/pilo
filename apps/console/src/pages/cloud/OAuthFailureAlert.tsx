import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { CircleAlert, Info } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import type { OAuthError } from './cloud.types';

// Why a GitHub or Google sign-in did not open a session. Cancelling is the developer's own choice:
// said plainly, not as an error.
export function OAuthFailureAlert({ code }: { code: OAuthError }) {
  const { t } = useI18n();
  const cancelled = code === 'cancelled';
  const Icon = cancelled ? Info : CircleAlert;
  return (
    <Alert variant={cancelled ? 'default' : 'destructive'} role={cancelled ? 'status' : 'alert'}>
      <Icon aria-hidden="true" />
      <AlertTitle className="line-clamp-none">{t(`cloud.oauth.errors.${code}.title`)}</AlertTitle>
      <AlertDescription>{t(`cloud.oauth.errors.${code}.hint`)}</AlertDescription>
    </Alert>
  );
}
