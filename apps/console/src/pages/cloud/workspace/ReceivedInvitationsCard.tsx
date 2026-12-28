import { Button } from '@pilo/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@pilo/ui/components/card';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { useAnswerReceivedInvitation, useReceivedInvitations } from './workspace.queries';
import { memberLabel } from './workspace.rules';

// The invitations for the developer's own address: joining a workspace opens its applications.
// Nothing shows without one.
export function ReceivedInvitationsCard() {
  const { t, locale } = useI18n();
  const received = useReceivedInvitations();
  const answer = useAnswerReceivedInvitation();
  const list = received.data ?? [];
  if (list.length === 0 && !answer.error) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('cloud.workspace.received.title')}</CardTitle>
        <CardDescription>{t('cloud.workspace.received.lead')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <PlatformFailureAlert error={answer.error} />
        <ul
          className="flex flex-col divide-y divide-border"
          aria-label={t('cloud.workspace.received.title')}
        >
          {list.map((invitation) => (
            <li
              key={invitation.id}
              className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm font-medium">
                  {t('cloud.workspace.received.join', {
                    name: invitation.workspaceName,
                    role: t(`cloud.workspace.roles.${invitation.role}`),
                  })}
                </span>
                <span className="text-sm text-foreground-secondary">
                  {invitation.invitedBy
                    ? t('cloud.workspace.invitations.by', {
                        name: memberLabel(invitation.invitedBy),
                      })
                    : ''}
                  {t('cloud.workspace.invitations.expires', {
                    date: formatDate(locale, invitation.expiresAt),
                  })}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {/* No decline here until the platform can decline by id: the link's
                    page (/invitations#token) declines. */}
                <Button
                  size="sm"
                  disabled={answer.isPending}
                  onClick={() => answer.mutate({ invitation: invitation.id, accept: true })}
                >
                  {t('cloud.workspace.received.accept')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
