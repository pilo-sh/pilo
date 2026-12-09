import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { CircleAlert } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import { failureReason } from '@/platform/platform';
import type { PlatformFailureReason } from '@/platform/platform.types';
import { waitOf } from './cloud.rules';

// A failed call to the platform, worded by its reason: the platform's own message is never shown.
// A limit says how long to wait while the countdown runs. `onField` names the reasons the form
// already shows under a field.
export function PlatformFailureAlert({
  error,
  seconds = 0,
  onField = [],
}: {
  error: unknown;
  seconds?: number;
  onField?: readonly PlatformFailureReason[];
}) {
  const { t } = useI18n();
  if (!error) return null;
  const reason = failureReason(error);
  if (onField.includes(reason)) return null;
  const limited = reason === 'too_many_requests';
  const wait = waitOf(seconds);
  const hint = limited
    ? seconds > 0
      ? t(`signIn.limited.hint.${wait.unit}`, wait.count)
      : t('cloud.errors.too_many_requests.hint')
    : t(`cloud.errors.${reason}.hint`);
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      {/* An error is a sentence: it wraps (shadcnstack clamps a title to one line). */}
      <AlertTitle className="line-clamp-none">{t(`cloud.errors.${reason}.title`)}</AlertTitle>
      <AlertDescription>{hint}</AlertDescription>
    </Alert>
  );
}
