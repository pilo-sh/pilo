import { Avatar, AvatarFallback } from '@shadcnstack/react/components/avatar';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { organizationInitials, organizationSubtitle, organizationTitle } from './customers.helpers';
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
      <Avatar shape="square" className="size-8" aria-hidden="true">
        <AvatarFallback className="text-xs font-medium">
          {organizationInitials(organization)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col">
        <Link
          to={routePath('customerOrganization', { organization: id })}
          className="truncate font-medium hover:underline"
        >
          {organizationTitle(t, organization)}
        </Link>
        <span className="truncate text-xs text-muted-foreground">
          {organizationSubtitle(t, organization)}
        </span>
      </div>
    </div>
  );
}
