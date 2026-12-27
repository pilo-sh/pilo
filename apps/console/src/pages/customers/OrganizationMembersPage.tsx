import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Crown, PenLine, UserMinus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Section } from '@/components/patterns/Page';
import { SKELETON_ROWS } from '@/components/patterns/patterns.constants';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { isOwnerRole } from '@/pages/settings/roles/roles.form';
import { useRoles } from '@/pages/settings/roles/roles.queries';
import { OrganizationFrame } from './OrganizationFrame';
import { OrganizationMemberDialogs } from './OrganizationMemberDialogs';
import { RowActions } from './RowActions';
import { SectionEmpty } from './SectionEmpty';
import { SectionTable } from './SectionTable';
import { isNotFound } from './customers.helpers';
import { useMembers, useOrganization } from './customers.queries';
import type { AccountsLocationState, MemberAction, OrganizationMember } from './customers.types';

// The people of a customer, oldest first: who they are, their role, since when. A person opens the
// users page searched on their email, where their account is. Owners and admins change a member's
// role, make them the owner, or remove them (#531).
export function OrganizationMembersPage() {
  const { t, locale } = useI18n();
  const id = useParams().organization ?? '';
  const members = useMembers(id);
  const roles = useRoles().data?.filter((role) => role.scope === 'organization');
  const ownerId = useOrganization(id).data?.owner?.accountId;
  const canWrite = useCan('write');
  const [action, setAction] = useState<MemberAction>();
  // An owner is offered no ownership transfer: they hold it already.
  const ownerRoleIds = new Set(roles?.filter(isOwnerRole).map((role) => role.id));
  const roleName = (roleId: string) => roles?.find((role) => role.id === roleId)?.name ?? roleId;

  const columns: DataColumn<OrganizationMember>[] = [
    {
      id: 'person',
      header: t('organizationMembers.columns.person'),
      cell: (one) =>
        one.email ? (
          <span className="flex flex-wrap items-center gap-2">
            <Link
              to={routePath('accounts')}
              state={{ search: one.email } satisfies AccountsLocationState}
              className="font-medium text-brand-text hover:underline"
            >
              {one.email}
            </Link>
            {one.accountId === ownerId && (
              <StatusBadge tone="neutral">{t('organizationMembers.owner')}</StatusBadge>
            )}
          </span>
        ) : (
          <span className="font-mono text-xs text-foreground-secondary">{one.accountId}</span>
        ),
    },
    {
      id: 'role',
      header: t('organizationMembers.columns.role'),
      cell: (one) => roleName(one.roleId),
    },
    {
      id: 'joined',
      header: t('organizationMembers.columns.joined'),
      cell: (one) => (
        <span className="text-foreground-secondary">{formatDate(locale, one.joinedAt)}</span>
      ),
      className: 'whitespace-nowrap',
    },
  ];
  if (canWrite) {
    columns.push({
      id: 'actions',
      header: <span className="sr-only">{t('organizationMembers.columns.actions')}</span>,
      cell: (one) => (
        <RowActions
          label={t('organizationMembers.actions', { name: one.email ?? one.accountId })}
          actions={[
            {
              id: 'role',
              label: t('organizationMembers.role.action'),
              icon: PenLine,
              onSelect: () => setAction({ kind: 'role', member: one }),
            },
            ...(ownerRoleIds.has(one.roleId)
              ? []
              : [
                  {
                    id: 'owner',
                    label: t('organizationMembers.transfer.action'),
                    icon: Crown,
                    onSelect: () => setAction({ kind: 'owner', member: one }),
                  },
                ]),
            {
              id: 'remove',
              label: t('organizationMembers.remove.action'),
              icon: UserMinus,
              destructive: true,
              onSelect: () => setAction({ kind: 'remove', member: one }),
            },
          ]}
        />
      ),
      className: 'w-0 text-right',
    });
  }

  return (
    <OrganizationFrame id={id} error={isNotFound(members.error) ? members.error : undefined}>
      <Section title={t('organizationMembers.title')} description={t('organizationMembers.lead')}>
        {members.isError ? (
          <ErrorAlert error={members.error} onRetry={() => void members.refetch()} />
        ) : !members.data ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        ) : members.data.length ? (
          <SectionTable
            label={t('organizationMembers.title')}
            columns={columns}
            rows={members.data}
            rowKey={(one) => one.membershipId}
          />
        ) : (
          <SectionEmpty icon={Users} title={t('organizationMembers.empty')} />
        )}
      </Section>
      {canWrite && roles && (
        <OrganizationMemberDialogs
          organizationId={id}
          action={action}
          roles={roles}
          onClose={() => setAction(undefined)}
        />
      )}
    </OrganizationFrame>
  );
}
