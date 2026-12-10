import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CircleAlert } from 'lucide-react';
import { useI18n } from '@/i18n/i18n';
import { signOut } from '@/session/session';

// The platform's session ended while the instance's stays open.
export function ExpiredSession() {
  const { t } = useI18n();
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{t('cloud.account.expired.title')}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        {t('cloud.account.expired.hint')}
        <Button size="sm" variant="outline" onClick={() => void signOut()}>
          {t('cloud.account.expired.action')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
