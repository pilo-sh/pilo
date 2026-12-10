import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { CircleAlert, Clock } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import type { TwoFactorEnd } from './cloud.types';

// Why the sign-in starts over after its second factor: the attempt expired, or too many wrong
// codes ended it.
export function TwoFactorEndAlert({ end }: { end: TwoFactorEnd }) {
  const { t } = useI18n();
  const expired = end === 'expired';
  const Icon = expired ? Clock : CircleAlert;
  return (
    <Alert variant={expired ? 'default' : 'destructive'} role={expired ? 'status' : 'alert'}>
      <Icon aria-hidden="true" />
      <AlertTitle className="line-clamp-none">{t(`cloud.twoFactor.ends.${end}.title`)}</AlertTitle>
      <AlertDescription>{t(`cloud.twoFactor.ends.${end}.hint`)}</AlertDescription>
    </Alert>
  );
}
