import { EntityAvatar } from '@/components/patterns/EntityAvatar';
import { useI18n } from '@/i18n/i18n';
import { organizationSubtitle, organizationTitle } from './customers.helpers';
import { useOrganization } from './customers.queries';

// Who a sheet acts on, above its fields: the organization's tile, title and owner. Nothing until
// the organization is read.
export function OrganizationLine({ id }: { id: string }) {
  const { t } = useI18n();
  const organization = useOrganization(id).data;
  if (!organization) return null;
  const ref = { name: organization.name, ownerEmail: organization.owner?.email ?? null };
  return (
    <div className="flex items-center gap-3 rounded-card border border-border bg-muted/40 px-3 py-2.5">
      <EntityAvatar
        seed={id}
        label={organizationTitle(t, ref)}
        imageUrl={organization.logoUrl}
        shape="square"
        size="sm"
      />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{organizationTitle(t, ref)}</span>
        <span className="truncate text-sm text-foreground-secondary">
          {organizationSubtitle(t, ref)}
        </span>
      </div>
    </div>
  );
}
