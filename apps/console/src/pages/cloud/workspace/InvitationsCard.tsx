import { Button } from '@pilo/ui/components/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@pilo/ui/components/card';
import { Badge } from '@pilo/ui/components/badge';
import { useState } from 'react';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import type { PlatformInvitation, PlatformWorkspace } from '@/platform/platform.types';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { InviteDialog } from './InviteDialog';
import { useInvitations, useResendInvitation, useRevokeInvitation } from './workspace.queries';
import { memberLabel } from './workspace.rules';

// The invitations waiting for an answer, an owner's or an admin's to send, send again or revoke.
// An admin never touches an owner's invitation.
export function InvitationsCard({ workspace }: { workspace: PlatformWorkspace }) {
  const { t } = useI18n();
  const invitations = useInvitations(workspace.id, true);
  const resend = useResendInvitation(workspace.id);
  const revoke = useRevokeInvitation(workspace.id);
  const [inviting, setInviting] = useState(false);
  const [notice, setNotice] = useState('');
  const list = invitations.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('cloud.workspace.invitations.title')}</CardTitle>
        <CardDescription>{t('cloud.workspace.invitations.lead')}</CardDescription>
        <CardAction>
          <Button size="sm" onClick={() => setInviting(true)}>
            {t('cloud.workspace.invite.action')}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <PlatformFailureAlert error={invitations.error ?? resend.error ?? revoke.error} />
        <p role="status" className="text-sm text-foreground-secondary empty:hidden">
          {notice}
        </p>
        {invitations.isPending ? (
          <p className="text-sm text-foreground-secondary">{t('patterns.loading')}</p>
        ) : list.length === 0 ? (
          <p className="text-sm text-foreground-secondary">
            {t('cloud.workspace.invitations.none')}
          </p>
        ) : (
          <ul
            className="flex flex-col divide-y divide-border"
            aria-label={t('cloud.workspace.invitations.title')}
          >
            {list.map((invitation) => (
              <InvitationRow
                key={invitation.id}
                invitation={invitation}
                manage={workspace.role === 'owner' || invitation.role !== 'owner'}
                busy={resend.isPending || revoke.isPending}
                onResend={() =>
                  resend.mutate(invitation.id, {
                    onSuccess: (sent) =>
                      setNotice(t('cloud.workspace.invitations.resent', { email: sent.email })),
                  })
                }
                onRevoke={() =>
                  revoke.mutate(invitation.id, {
                    onSuccess: () =>
                      setNotice(
                        t('cloud.workspace.invitations.revoked', { email: invitation.email }),
                      ),
                  })
                }
              />
            ))}
          </ul>
        )}
      </CardContent>
      {inviting && (
        <InviteDialog
          workspace={workspace}
          onClose={() => setInviting(false)}
          onInvited={(email) => {
            setInviting(false);
            setNotice(t('cloud.workspace.invite.sent', { email }));
          }}
        />
      )}
    </Card>
  );
}

function InvitationRow({
  invitation,
  manage,
  busy,
  onResend,
  onRevoke,
}: {
  invitation: PlatformInvitation;
  manage: boolean;
  busy: boolean;
  onResend: () => void;
  onRevoke: () => void;
}) {
  const { t, locale } = useI18n();
  const by = invitation.invitedBy
    ? t('cloud.workspace.invitations.by', { name: memberLabel(invitation.invitedBy) })
    : '';
  return (
    <li className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{invitation.email}</span>
          <Badge variant="outline">{t(`cloud.workspace.roles.${invitation.role}`)}</Badge>
        </span>
        <span className="text-sm text-foreground-secondary">
          {by}
          {t('cloud.workspace.invitations.expires', {
            date: formatDate(locale, invitation.expiresAt),
          })}
        </span>
      </div>
      {manage && (
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={onResend}>
            {t('cloud.workspace.invitations.resend')}
          </Button>
          <Button variant="outline" size="sm" disabled={busy} onClick={onRevoke}>
            {t('cloud.workspace.invitations.revoke')}
          </Button>
        </div>
      )}
    </li>
  );
}
