import { Button } from '@shadcnstack/react/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { Pencil } from 'lucide-react';
import { FactList } from '@/components/patterns/FormRow';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime } from '@/lib/format';
import { languageName } from './emails.rules';
import type { EmailSettings } from './emails.types';

// The SMTP settings once configured: the server on one line (host, encryption, sign-in), then who
// the emails come from and in which language when a user has none. Edit, for owners and admins,
// opens the form.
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
  const server = [
    `${settings.smtpHost ?? ''}:${settings.smtpPort ?? ''}`,
    t(`emails.summary.${settings.smtpSecure ? 'tls' : 'starttls'}`),
    ...(settings.smtpUsername
      ? [
          t('emails.summary.user', { name: settings.smtpUsername }),
          ...(settings.smtpPasswordSet ? [t('emails.summary.password')] : []),
        ]
      : [t('emails.summary.noUser')]),
  ].join(' · ');
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <CardTitle>{t('emails.smtp.title')}</CardTitle>
          <CardDescription className="break-all">{server}</CardDescription>
        </div>
        <StatusBadge tone="success">{t('emails.configured')}</StatusBadge>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FactList
          items={[
            { label: t('emails.sender.title'), value: from },
            {
              label: t('emails.sender.locale'),
              value: settings.defaultLocale ? languageName(settings.defaultLocale, locale) : '—',
            },
          ]}
        />
        {(onEdit || settings.updatedAt) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {onEdit && (
              <Button type="button" variant="outline" size="sm" onClick={onEdit}>
                <Pencil aria-hidden="true" />
                {t('emails.edit')}
              </Button>
            )}
            {settings.updatedAt && (
              <span className="text-xs text-muted-foreground">
                {t('emails.summary.updated', {
                  date: formatDateTime(locale, settings.updatedAt),
                })}
              </span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
