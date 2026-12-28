import { Badge } from '@pilo/ui/components/badge';
import { Button } from '@pilo/ui/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@pilo/ui/components/card';
import { NativeSelect, NativeSelectOption } from '@pilo/ui/components/native-select';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import type { PlatformMember, PlatformWorkspace } from '@/platform/platform.types';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { ASSIGNABLE_ROLES } from './workspace.constants';
import { useChangeMemberRole, useMembers, useRemoveMember } from './workspace.queries';
import { canManage, memberLabel } from './workspace.rules';

// The workspace's members, a page at a time. A member the developer may manage gets a role to
// pick and a button to remove them; the developer's own row, a button to leave.
export function MembersCard({ workspace }: { workspace: PlatformWorkspace }) {
  const { t } = useI18n();
  const members = useMembers(workspace.id);
  const change = useChangeMemberRole(workspace.id);
  const remove = useRemoveMember(workspace.id);
  const [removing, setRemoving] = useState<PlatformMember>();
  const list = members.data?.pages.flatMap((page) => page.items) ?? [];

  const close = (open: boolean) => {
    if (open) return;
    setRemoving(undefined);
    remove.reset();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('cloud.workspace.members.title')}</CardTitle>
        <CardDescription>{t('cloud.workspace.members.lead')}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <PlatformFailureAlert error={members.error ?? change.error} />
        {members.isPending ? (
          <p className="text-sm text-foreground-secondary">{t('patterns.loading')}</p>
        ) : (
          <ul
            className="flex flex-col divide-y divide-border"
            aria-label={t('cloud.workspace.members.title')}
          >
            {list.map((member) => (
              <MemberRow
                key={member.id}
                member={member}
                workspace={workspace}
                busy={change.isPending}
                onRole={(role) => change.mutate({ member: member.id, role })}
                onRemove={() => setRemoving(member)}
              />
            ))}
          </ul>
        )}
        {members.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={members.isFetchingNextPage}
            onClick={() => void members.fetchNextPage()}
          >
            {t('cloud.workspace.members.more')}
          </Button>
        )}
      </CardContent>
      {removing && (
        <ConfirmDialog
          open
          onOpenChange={close}
          destructive
          title={
            removing.self
              ? t('cloud.workspace.leave.title', { name: workspace.name })
              : t('cloud.workspace.remove.title', { name: memberLabel(removing) })
          }
          description={
            removing.self ? t('cloud.workspace.leave.lead') : t('cloud.workspace.remove.lead')
          }
          confirmLabel={
            removing.self ? t('cloud.workspace.leave.confirm') : t('cloud.workspace.remove.confirm')
          }
          pending={remove.isPending}
          onConfirm={() =>
            remove.mutate(
              { member: removing.id, self: removing.self },
              { onSuccess: () => close(false) },
            )
          }
        >
          <PlatformFailureAlert error={remove.error} />
        </ConfirmDialog>
      )}
    </Card>
  );
}

function MemberRow({
  member,
  workspace,
  busy,
  onRole,
  onRemove,
}: {
  member: PlatformMember;
  workspace: PlatformWorkspace;
  busy: boolean;
  onRole: (role: PlatformMember['role']) => void;
  onRemove: () => void;
}) {
  const { t, locale } = useI18n();
  const manage = canManage(workspace.role, member);
  const roles = ASSIGNABLE_ROLES[workspace.role];
  const field = `member-role-${member.id}`;
  return (
    <li className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{memberLabel(member)}</span>
          {member.self && <Badge variant="secondary">{t('cloud.workspace.members.you')}</Badge>}
        </span>
        <span className="truncate text-sm text-foreground-secondary">
          {member.name ? `${member.email} · ` : ''}
          {t('cloud.workspace.members.joined', { date: formatDate(locale, member.joinedAt) })}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {manage ? (
          <>
            <label htmlFor={field} className="sr-only">
              {t('cloud.workspace.members.roleOf', { name: memberLabel(member) })}
            </label>
            <NativeSelect
              id={field}
              size="sm"
              value={member.role}
              disabled={busy}
              onChange={(event) => onRole(event.target.value as PlatformMember['role'])}
            >
              {roles.map((role) => (
                <NativeSelectOption key={role} value={role}>
                  {t(`cloud.workspace.roles.${role}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <Button variant="outline" size="sm" onClick={onRemove}>
              {t('cloud.workspace.remove.action')}
            </Button>
          </>
        ) : (
          <>
            <Badge variant="outline">{t(`cloud.workspace.roles.${member.role}`)}</Badge>
            {member.self && (
              <Button variant="outline" size="sm" onClick={onRemove}>
                {t('cloud.workspace.leave.action')}
              </Button>
            )}
          </>
        )}
      </div>
    </li>
  );
}
