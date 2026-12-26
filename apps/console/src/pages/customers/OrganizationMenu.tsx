import { Input } from '@shadcnstack/react/components/input';
import { useQueryClient } from '@tanstack/react-query';
import { Coins, Copy, ExternalLink, Mail, PenLine, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { CUSTOMERS_KEYS, GRANT_CREDITS_PARAM } from './customers.constants';
import { useDeleteOrganization } from './customers.queries';
import { OrganizationPortalLink } from './OrganizationPortalLink';
import { OrganizationRename } from './OrganizationRename';
import type { RowAction } from './customers.types';
import { RowActions } from './RowActions';

// The organization's own actions, in the header on every tab: rename a team, offer credits, make a link to its
// customer portal, copy its id, write to its owner, and delete it. Deleting asks to type the organization's name first, as it cannot
// be undone; a running paid subscription refuses it (ORGANIZATION_HAS_ACTIVE_SUBSCRIPTIONS).
export function OrganizationMenu({
  id,
  label,
  name,
  ownerEmail,
}: {
  id: string;
  label: string;
  // A team's name, to rename it; null for a personal organization, titled by its owner.
  name: string | null;
  ownerEmail: string | null;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const client = useQueryClient();
  const canWrite = useCan('write');
  const deletion = useDeleteOrganization(id);
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const [portal, setPortal] = useState(false);
  const [renaming, setRenaming] = useState(false);

  const actions: RowAction[] = [];
  if (canWrite && name !== null) {
    actions.push({
      id: 'rename',
      label: t('customers.organization.menu.rename'),
      icon: PenLine,
      onSelect: () => setRenaming(true),
    });
  }
  if (canWrite) {
    actions.push({
      id: 'credits',
      label: t('customers.organization.menu.credits'),
      icon: Coins,
      onSelect: () =>
        void navigate(
          `${routePath('customerOrganizationCredits', { organization: id })}?${GRANT_CREDITS_PARAM}`,
        ),
    });
  }
  if (canWrite) {
    actions.push({
      id: 'portal',
      label: t('customers.organization.menu.portal'),
      icon: ExternalLink,
      onSelect: () => setPortal(true),
    });
  }
  actions.push({
    id: 'copy',
    label: t('customers.organization.menu.copyId'),
    icon: Copy,
    onSelect: () => void navigator.clipboard?.writeText(id),
  });
  if (ownerEmail) {
    actions.push({
      id: 'email',
      label: t('customers.organization.menu.email'),
      icon: Mail,
      onSelect: () => {
        window.location.href = `mailto:${ownerEmail}`;
      },
    });
  }
  if (canWrite) {
    actions.push({
      id: 'delete',
      label: t('customers.organization.delete.action'),
      icon: Trash2,
      destructive: true,
      onSelect: () => {
        deletion.reset();
        setTyped('');
        setAsking(true);
      },
    });
  }

  return (
    <>
      <RowActions label={t('customers.organization.actions')} actions={actions} />
      {renaming && name !== null && (
        <OrganizationRename id={id} name={name} onClose={() => setRenaming(false)} />
      )}
      <OrganizationPortalLink id={id} label={label} open={portal} onOpenChange={setPortal} />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('customers.organization.delete.title', { name: label })}
        description={
          <span className="flex flex-col gap-2">
            <span>{t('customers.organization.delete.lead')}</span>
            <span>{t('customers.organization.delete.kept')}</span>
          </span>
        }
        confirmLabel={t('customers.organization.delete.confirm')}
        destructive
        pending={deletion.isPending}
        confirmDisabled={typed.trim() !== label}
        error={deletion.error}
        onConfirm={() =>
          deletion.mutate(undefined, {
            onSuccess: () => {
              setAsking(false);
              void navigate(routePath('customerOrganizations'));
              client.removeQueries({ queryKey: CUSTOMERS_KEYS.organization(id) });
            },
          })
        }
      >
        <FormRow
          id="organization-delete-name"
          label={t('customers.organization.delete.type', { name: label })}
        >
          <Input
            id="organization-delete-name"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </FormRow>
      </ConfirmDialog>
    </>
  );
}
