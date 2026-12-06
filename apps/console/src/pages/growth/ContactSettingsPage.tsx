import { useState } from 'react';
import { routePath } from '@/app/routes';
import { Page } from '@/components/patterns/Page';
import { QueryState } from '@/components/patterns/QueryState';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { CodeList } from './CodeList';
import { EmailsInput } from './EmailsInput';
import { MAX_NOTIFICATION_RECIPIENTS } from './growth.constants';
import { useContactSettings, useContactTopics, useSaveContactSettings } from './growth.queries';
import { flushEmails, sameList } from './growth.rules';
import type { ContactSettings } from './growth.types';

// The contact form's settings, read by every role: the topics a visitor writes about (added and
// removed at once), then the addresses told of each new message (saved with Save).
export function ContactSettingsPage() {
  const { t } = useI18n();
  const settings = useContactSettings();
  const { list, add, remove } = useContactTopics();
  return (
    <Page
      width="narrow"
      title={t('contact.settingsTitle')}
      description={t('contact.lead')}
      back={{ to: routePath('contactMessages'), label: t('contact.messages.title') }}
    >
      <div className="flex flex-col gap-5">
        <CodeList
          id="contact-topics"
          list={list}
          add={add}
          remove={remove}
          text={{
            title: t('contact.topics.title'),
            description: t('contact.topics.lead'),
            empty: t('contact.topics.empty'),
            hint: t('contact.topics.hint'),
            placeholder: 'NEW_TOPIC',
            add: t('growthLists.topic.add'),
            removeTitle: (code) => t('growthLists.topic.removeTitle', { code }),
            removeDescription: (_code, last) =>
              last
                ? `${t('growthLists.topic.removeDescription')} ${t('growthLists.topic.removeLast')}`
                : t('growthLists.topic.removeDescription'),
          }}
        />
        <QueryState query={settings}>{(stored) => <NotifyCard stored={stored} />}</QueryState>
      </div>
    </Page>
  );
}

// The addresses told of each new message, up to 10. Typed addresses join the list on Enter,
// space or comma, and at Save; what is not an address stays typed and is reported.
function NotifyCard({ stored }: { stored: ContactSettings }) {
  const { t } = useI18n();
  const can = useCan('write');
  const save = useSaveContactSettings();
  const [emails, setEmails] = useState<string[]>(stored.notificationRecipients);
  const [typed, setTyped] = useState('');
  const [refused, setRefused] = useState<string[]>([]);

  const flush = () => {
    const result = flushEmails(emails, typed);
    setEmails(result.emails);
    setTyped(result.kept.join(' '));
    setRefused(result.kept);
    return result;
  };
  const submit = () => {
    const result = flush();
    if (result.kept.length) return;
    if (sameList(result.emails, stored.notificationRecipients)) return;
    save.mutate(result.emails);
  };
  const refusedText = !refused.length
    ? undefined
    : emails.length >= MAX_NOTIFICATION_RECIPIENTS
      ? t('contact.notify.full', { max: MAX_NOTIFICATION_RECIPIENTS })
      : t('contact.notify.invalid', { emails: refused.join(', ') });

  return (
    <SettingsCard
      title={t('contact.notify.title')}
      description={t('contact.notify.lead', { max: MAX_NOTIFICATION_RECIPIENTS })}
      dirty={typed.trim() !== '' || !sameList(emails, stored.notificationRecipients)}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
      {...(can ? { onSubmit: submit } : {})}
    >
      <div className="flex flex-col gap-2">
        <EmailsInput
          id="contact-recipients"
          emails={emails}
          typed={typed}
          onEmails={setEmails}
          onTyped={(value) => {
            setTyped(value);
            setRefused([]);
          }}
          onFlush={flush}
          placeholder={t('contact.notify.placeholder')}
          label={t('contact.notify.title')}
          describedby="contact-recipients-hint"
          invalid={refused.length > 0}
          disabled={!can}
        />
        {refusedText && (
          <p className="text-sm text-destructive" role="alert">
            {refusedText}
          </p>
        )}
        {!emails.length && !can && (
          <p className="text-sm text-foreground-secondary">{t('contact.notify.none')}</p>
        )}
        <p id="contact-recipients-hint" className="text-[13px] text-foreground-secondary">
          {t('contact.notify.hint')}
        </p>
      </div>
    </SettingsCard>
  );
}
