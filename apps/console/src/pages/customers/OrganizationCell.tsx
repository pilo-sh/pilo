import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { useI18n } from '@/i18n/i18n';
import { organizationSubtitle, organizationTitle } from './customers.helpers';
import type { OrganizationRef } from './customers.types';

// An organization in a list: its tile, its title linked to its page, and who owns it.
export function OrganizationCell({
  id,
  organization,
}: {
  id: string;
  organization: OrganizationRef;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <EntityAvatar
        seed={id}
        label={organization.name ?? organization.ownerEmail ?? '?'}
        imageUrl={organization.logoUrl}
        shape="square"
      />
      <div className="flex min-w-0 flex-col">
        <Link
          to={routePath('customerOrganization', { organization: id })}
          className="truncate font-medium hover:underline"
        >
          {organizationTitle(t, organization)}
        </Link>
        <span className="truncate text-sm text-foreground-secondary">
          {organizationSubtitle(t, organization)}
        </span>
      </div>
    </div>
  );
}
