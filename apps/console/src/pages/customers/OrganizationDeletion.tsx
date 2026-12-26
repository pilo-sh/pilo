import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { CUSTOMERS_KEYS } from './customers.constants';
import { useDeleteOrganization } from './customers.queries';
import { RowActions } from './RowActions';

// The organization's own actions, in the header on every tab: delete it, once asked. A running
// paid subscription refuses it (ORGANIZATION_HAS_ACTIVE_SUBSCRIPTIONS), said in the dialog.
export function OrganizationMenu({ id, label }: { id: string; label: string }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const client = useQueryClient();
  const deletion = useDeleteOrganization(id);
  const [asking, setAsking] = useState(false);

  return (
    <>
      <RowActions
        label={t('customers.organization.actions')}
        actions={[
          {
            id: 'delete',
            label: t('customers.organization.delete.action'),
            icon: Trash2,
            destructive: true,
            onSelect: () => {
              deletion.reset();
              setAsking(true);
            },
          },
        ]}
      />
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
      />
    </>
  );
}
