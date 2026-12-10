import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { usePlatformUrl } from '@/mode/mode';
import type { PlatformOwnedApplication } from '@/platform/platform.types';
import { useApplication } from '@/session/session';
import { PlatformFailureAlert } from '../PlatformFailureAlert';
import { leaveDeletedApplication, useDeleteApplication } from './application.queries';

// The platform compares the typed slug without case or surrounding spaces, and so does the button.
function confirms(typed: string, slug: string): boolean {
  return typed.trim().toLowerCase() === slug.toLowerCase();
}

// Deleting an application, its slug typed again (Polar, Vercel). Deleting the one the console is
// open on leaves it for another; any other is only gone from the lists (`onDeleted`).
export function DeleteApplicationDialog({
  application,
  open,
  onOpenChange,
  onDeleted,
}: {
  application: PlatformOwnedApplication;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: (slug: string) => void;
}) {
  const { t } = useI18n();
  const base = usePlatformUrl();
  const current = useApplication();
  const remove = useDeleteApplication();
  const [confirmation, setConfirmation] = useState('');
  const field = `application-delete-${application.slug}`;

  const change = (next: boolean) => {
    if (!next) {
      setConfirmation('');
      remove.reset();
    }
    onOpenChange(next);
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={change}
      destructive
      title={t('cloud.application.danger.dialogTitle', { name: application.name })}
      description={t('cloud.application.danger.dialogLead')}
      confirmLabel={t('cloud.application.danger.confirm')}
      pending={remove.isPending}
      confirmDisabled={!confirms(confirmation, application.slug)}
      onConfirm={() =>
        remove.mutate(
          { slug: application.slug, confirmation: confirmation.trim() },
          {
            onSuccess: (slug) => {
              if (slug === current.slug) {
                void leaveDeletedApplication(base, slug);
                return;
              }
              change(false);
              onDeleted?.(slug);
            },
          },
        )
      }
    >
      <div className="flex flex-col gap-4">
        <PlatformFailureAlert error={remove.error} />
        <FormRow
          id={field}
          label={t('cloud.application.danger.confirmation', { slug: application.slug })}
        >
          <Input
            id={field}
            autoComplete="off"
            spellCheck={false}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </FormRow>
      </div>
    </ConfirmDialog>
  );
}
