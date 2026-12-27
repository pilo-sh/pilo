import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Switch } from '@shadcnstack/react/components/switch';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { useEmailSettings } from '@/pages/settings/emails/emails.queries';
import { OPERATOR_EVENTS } from './account.constants';
import { useNotifications, useSaveNotifications } from './account.queries';
import type { OperatorEvent, OperatorNotifications } from './account.types';

// The sales emails the signed-in admin gets at their own address: one switch per event, all off
// until they turn one on. Each admin chooses for themselves, whatever their role. A page of
// self-hosted mode only: an admin the operator manages has no verified email (#544).
export function NotificationsPage() {
  const { t } = useI18n();
  const query = useNotifications();
  return (
    <Page width="narrow" title={t('notifications.title')} description={t('notifications.lead')}>
      <QueryState query={query}>{(stored) => <NotificationsForm stored={stored} />}</QueryState>
    </Page>
  );
}

function NotificationsForm({ stored }: { stored: OperatorNotifications }) {
  const { t } = useI18n();
  const save = useSaveNotifications();
  const email = useEmailSettings();
  const [events, setEvents] = useState(stored.events);
  const dirty = OPERATOR_EVENTS.some((event) => events[event] !== stored.events[event]);
  const toggle = (event: OperatorEvent, on: boolean) => {
    save.reset();
    setEvents((current) => ({ ...current, [event]: on }));
  };
  return (
    <SettingsCard
      title={t('notifications.card')}
      description={t('notifications.cardLead')}
      onSubmit={() => save.mutate({ events }, { onSuccess: (next) => setEvents(next.events) })}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      {email.data && !email.data.configured && (
        <Alert variant="warning">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t('notifications.noSmtp')}
            <Button asChild size="sm" variant="outline">
              <Link to={routePath('emailSettings')}>{t('notifications.setUpEmails')}</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-col divide-y divide-border">
        {OPERATOR_EVENTS.map((event) => {
          const id = `notification-${event.replace('.', '-')}`;
          const key = event.replace('.', '_');
          return (
            <div
              key={event}
              className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span id={id} className="text-sm font-medium">
                  {t(`notifications.events.${key}.label`)}
                </span>
                <span id={`${id}-hint`} className="text-sm text-foreground-secondary">
                  {t(`notifications.events.${key}.lead`)}
                </span>
              </div>
              <Switch
                checked={events[event]}
                onCheckedChange={(on) => toggle(event, on)}
                aria-labelledby={id}
                aria-describedby={`${id}-hint`}
              />
            </div>
          );
        })}
      </div>
    </SettingsCard>
  );
}
