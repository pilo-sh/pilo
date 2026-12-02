import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { EmailSettingsCard } from './EmailSettingsCard';
import { EmailSmtpSummary } from './EmailSmtpSummary';
import { EmailTabs } from './EmailTabs';
import { EmailTestCard } from './EmailTestCard';
import { useEmailSettings } from './emails.queries';

// How the emails are sent: until the SMTP server is set, a warning and the form (owners and
// admins); then its summary, Edit to change it, and a test email. A read-only admin sees the
// state only.
export function EmailSettingsPage() {
  const { t } = useI18n();
  const editable = useCan('write');
  const query = useEmailSettings();
  const [editing, setEditing] = useState(false);
  return (
    <Page width="narrow" title={t('emails.title')} description={t('emails.lead')}>
      <EmailTabs />
      <QueryState query={query}>
        {(settings) => (
          <div className="flex flex-col gap-5">
            {!settings.configured && (
              <Alert variant="warning" role="status">
                <TriangleAlert aria-hidden="true" />
                <AlertTitle>{t('emails.notConfigured.title')}</AlertTitle>
                <AlertDescription>
                  {t(editable ? 'emails.notConfigured.lead' : 'emails.notConfigured.readOnly')}
                </AlertDescription>
              </Alert>
            )}
            {editable && (!settings.configured || editing) ? (
              <EmailSettingsCard settings={settings} onDone={() => setEditing(false)} />
            ) : (
              settings.configured && (
                <>
                  <EmailSmtpSummary
                    settings={settings}
                    onEdit={editable ? () => setEditing(true) : undefined}
                  />
                  {editable && <EmailTestCard />}
                </>
              )
            )}
          </div>
        )}
      </QueryState>
    </Page>
  );
}
