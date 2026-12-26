import { Button } from '@shadcnstack/react/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shadcnstack/react/components/dialog';
import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { ORGANIZATION_NAME_MAX_LENGTH } from './customers.constants';
import { useRenameOrganization } from './customers.queries';

// Renames a team organization: its members see the new name in the app (#521).
export function OrganizationRename({
  id,
  name,
  onClose,
}: {
  id: string;
  name: string;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const rename = useRenameOrganization(id);
  const [value, setValue] = useState(name);
  const typed = value.trim();
  const valid = typed.length > 0 && typed.length <= ORGANIZATION_NAME_MAX_LENGTH;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && typed !== name) rename.mutate(typed, { onSuccess: onClose });
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('customers.organization.rename.title')}</DialogTitle>
            <DialogDescription>{t('customers.organization.rename.lead')}</DialogDescription>
          </DialogHeader>
          <FormRow
            id="organization-name"
            label={t('customers.organization.rename.name')}
            error={
              value !== name && !valid
                ? t('customers.organization.rename.invalid', { max: ORGANIZATION_NAME_MAX_LENGTH })
                : undefined
            }
          >
            <Input
              id="organization-name"
              autoComplete="off"
              maxLength={ORGANIZATION_NAME_MAX_LENGTH}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              aria-invalid={(value !== name && !valid) || undefined}
            />
          </FormRow>
          {rename.error ? <ErrorAlert error={rename.error} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('patterns.cancel')}
            </Button>
            <Button type="submit" disabled={!valid || typed === name || rename.isPending}>
              {t('customers.organization.rename.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
