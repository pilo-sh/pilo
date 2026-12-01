import { Button } from '@shadcnstack/react/components/button';
import { FactList } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { languageName } from './emails.rules';
import type { EmailSettings } from './emails.types';

// The SMTP settings once configured: the server and how it is reached, then who the emails come
// from and in which language when a user has none. Edit, for owners and admins, opens the form.
export function EmailSmtpSummary({
  settings,
  onEdit,
}: {
  settings: EmailSettings;
  onEdit?: () => void;
}) {
  const { t, locale } = useI18n();
  const from = settings.fromName
    ? `${settings.fromName} <${settings.fromAddress ?? ''}>`
    : (settings.fromAddress ?? '—');
  return (
    <SettingsCard
      title={t('emails.smtp.title')}
      description={
        settings.updatedAt
          ? t('emails.summary.updated', { date: formatDateTime(locale, settings.updatedAt) })
          : undefined
      }
      actions={
        <div className="flex items-center gap-2">
          <StatusBadge tone="success">{t('emails.configured')}</StatusBadge>
          {onEdit && (
            <Button type="button" variant="outline" size="sm" onClick={onEdit}>
              {t('emails.edit')}
            </Button>
          )}
        </div>
      }
    >
      <FactList
        items={[
          {
            label: t('emails.summary.labels.server'),
            value: (
              <span className="font-mono">
                {settings.smtpHost}:{settings.smtpPort}
              </span>
            ),
          },
          {
            label: t('emails.smtp.encryption'),
            value: t(`emails.summary.${settings.smtpSecure ? 'tls' : 'starttls'}`),
          },
          {
            label: t('emails.summary.labels.signIn'),
            value: settings.smtpUsername
              ? [
                  t('emails.summary.user', { name: settings.smtpUsername }),
                  ...(settings.smtpPasswordSet ? [t('emails.summary.password')] : []),
                ].join(' · ')
              : t('emails.summary.noUser'),
          },
          { label: t('emails.sender.title'), value: from },
          {
            label: t('emails.sender.locale'),
            value: settings.defaultLocale ? languageName(settings.defaultLocale, locale) : '—',
          },
        ]}
      />
    </SettingsCard>
  );
}
