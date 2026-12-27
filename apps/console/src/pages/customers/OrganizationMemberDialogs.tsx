import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { isOwnerRole } from '@/pages/settings/roles/roles.form';
import type { PlatformRole } from '@/pages/settings/roles/roles.types';
import { useChangeMemberRole, useRemoveMember, useTransferOwnership } from './customers.queries';
import type { MemberAction } from './customers.types';

// The questions asked before acting on a member (#531): their new role, who the current owners
// become when ownership moves, or whether to remove them. The last owner cannot be demoted or
// removed (LAST_OWNER): the dialog says so.
export function OrganizationMemberDialogs({
  organizationId,
  action,
  roles,
  onClose,
}: {
  organizationId: string;
  action: MemberAction | undefined;
  // The organization roles, owner included.
  roles: readonly PlatformRole[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const change = useChangeMemberRole(organizationId);
  const removal = useRemoveMember(organizationId);
  const transfer = useTransferOwnership(organizationId);
  const others = roles.filter((role) => !isOwnerRole(role));
  const member = action?.member;
  const name = member?.email ?? member?.accountId ?? '';
  const [roleId, setRoleId] = useState('');
  const [previousRoleId, setPreviousRoleId] = useState('');
  const chosenRole = roleId || member?.roleId || '';
  const chosenPrevious = previousRoleId || others[0]?.id || '';
  const close = () => {
    change.reset();
    removal.reset();
    transfer.reset();
    setRoleId('');
    setPreviousRoleId('');
    onClose();
  };

  return (
    <>
      <ConfirmDialog
        open={action?.kind === 'role'}
        onOpenChange={(open) => !open && close()}
        title={t('organizationMembers.role.title', { name })}
        description={t('organizationMembers.role.lead')}
        confirmLabel={t('organizationMembers.role.submit')}
        pending={change.isPending}
        confirmDisabled={!member || chosenRole === member.roleId}
        error={change.error}
        onConfirm={() =>
          member &&
          change.mutate(
            { membershipId: member.membershipId, roleId: chosenRole },
            { onSuccess: close },
          )
        }
      >
        <FormRow id="member-role" label={t('organizationMembers.role.label')}>
          <NativeSelect
            id="member-role"
            value={chosenRole}
            onChange={(event) => setRoleId(event.target.value)}
          >
            {roles.map((role) => (
              <NativeSelectOption key={role.id} value={role.id}>
                {role.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      </ConfirmDialog>

      <ConfirmDialog
        open={action?.kind === 'owner'}
        onOpenChange={(open) => !open && close()}
        title={t('organizationMembers.transfer.title', { name })}
        description={t('organizationMembers.transfer.lead')}
        confirmLabel={t('organizationMembers.transfer.submit')}
        pending={transfer.isPending}
        confirmDisabled={!chosenPrevious}
        error={transfer.error}
        onConfirm={() =>
          member &&
          transfer.mutate(
            { membershipId: member.membershipId, previousOwnerRoleId: chosenPrevious },
            { onSuccess: close },
          )
        }
      >
        <FormRow id="previous-owner-role" label={t('organizationMembers.transfer.label')}>
          <NativeSelect
            id="previous-owner-role"
            value={chosenPrevious}
            onChange={(event) => setPreviousRoleId(event.target.value)}
          >
            {others.map((role) => (
              <NativeSelectOption key={role.id} value={role.id}>
                {role.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      </ConfirmDialog>

      <ConfirmDialog
        open={action?.kind === 'remove'}
        onOpenChange={(open) => !open && close()}
        title={t('organizationMembers.remove.title', { name })}
        description={t('organizationMembers.remove.lead')}
        confirmLabel={t('organizationMembers.remove.submit')}
        destructive
        pending={removal.isPending}
        error={removal.error}
        onConfirm={() => member && removal.mutate(member.membershipId, { onSuccess: close })}
      />
    </>
  );
}
