import { Button } from '@pilo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@pilo/ui/components/dialog';
import { Input } from '@pilo/ui/components/input';
import { NativeSelect, NativeSelectOption } from '@pilo/ui/components/native-select';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { failureReason } from '@/platform/platform';
import type { PlatformWorkspace, PlatformWorkspaceRole } from '@/platform/platform.types';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { ASSIGNABLE_ROLES, DEFAULT_INVITED_ROLE } from './workspace.constants';
import { useInvite } from './workspace.queries';

// Inviting an address with a role the inviter may give: the platform emails the link.
export function InviteDialog({
  workspace,
  onClose,
  onInvited,
}: {
  workspace: PlatformWorkspace;
  onClose: () => void;
  onInvited: (email: string) => void;
}) {
  const { t } = useI18n();
  const send = useInvite(workspace.id);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<PlatformWorkspaceRole>(DEFAULT_INVITED_ROLE);
  const [tried, setTried] = useState(false);
  const reason = send.error ? failureReason(send.error) : undefined;
  const emailError =
    tried && !email.includes('@')
      ? t('cloud.workspace.invite.emailRequired')
      : reason === 'already_member' || reason === 'invitation_pending'
        ? t(`cloud.errors.${reason}.title`)
        : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (send.isPending || !email.includes('@')) return;
    send.mutate({ email: email.trim(), role }, { onSuccess: (sent) => onInvited(sent.email) });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('cloud.workspace.invite.title', { name: workspace.name })}</DialogTitle>
            <DialogDescription>{t('cloud.workspace.invite.lead')}</DialogDescription>
          </DialogHeader>
          <PlatformFailureAlert
            error={send.error}
            onField={['already_member', 'invitation_pending']}
          />
          <FormRow
            id="invite-email"
            label={t('cloud.workspace.invite.email')}
            {...(emailError ? { error: emailError } : {})}
          >
            <Input
              id="invite-email"
              type="email"
              autoComplete="off"
              required
              aria-invalid={emailError ? true : undefined}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </FormRow>
          <FormRow
            id="invite-role"
            label={t('cloud.workspace.invite.role')}
            description={t(`cloud.workspace.roleHints.${role}`)}
          >
            <NativeSelect
              id="invite-role"
              className="w-full"
              value={role}
              onChange={(event) => setRole(event.target.value as PlatformWorkspaceRole)}
            >
              {ASSIGNABLE_ROLES[workspace.role].map((one) => (
                <NativeSelectOption key={one} value={one}>
                  {t(`cloud.workspace.roles.${one}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('patterns.cancel')}
            </Button>
            <Button type="submit" disabled={send.isPending}>
              {send.isPending ? t('patterns.saving') : t('cloud.workspace.invite.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
