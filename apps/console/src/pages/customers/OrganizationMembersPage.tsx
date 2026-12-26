import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Users } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Section } from '@/components/patterns/Page';
import { SKELETON_ROWS } from '@/components/patterns/patterns.constants';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useRoles } from '@/pages/settings/roles/roles.queries';
import { OrganizationFrame } from './OrganizationFrame';
import { SectionEmpty } from './SectionEmpty';
import { SectionTable } from './SectionTable';
import { isNotFound } from './customers.helpers';
import { useMembers, useOrganization } from './customers.queries';
import type { AccountsLocationState, OrganizationMember } from './customers.types';

// The people of a customer, oldest first: who they are, their role, since when. A person opens the
// users page searched on their email, where their account is.
export function OrganizationMembersPage() {
  const { t, locale } = useI18n();
  const id = useParams().organization ?? '';
  const members = useMembers(id);
  const roles = useRoles().data;
  const ownerId = useOrganization(id).data?.owner?.accountId;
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
    </OrganizationFrame>
  );
}
