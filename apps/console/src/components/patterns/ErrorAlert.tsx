import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CircleAlert } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import { errorKey } from '@/lib/errors';

// A failed call, worded by its error code; with a way to try again when there is one.
export function ErrorAlert({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{t(errorKey(error))}</AlertTitle>
      {onRetry && (
        <AlertDescription>
          <Button size="sm" variant="outline" onClick={onRetry}>
            {t('patterns.retry')}
          </Button>
        </AlertDescription>
      )}
    </Alert>
  );
}
