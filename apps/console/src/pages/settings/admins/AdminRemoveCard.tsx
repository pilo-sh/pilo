import { Button } from '@shadcnstack/react/components/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Input } from '@shadcnstack/react/components/input';
import { Label } from '@shadcnstack/react/components/label';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { sessionEnded } from '@/session/session';
import { useRemoveAdmin } from './admins.queries';
import type { InstanceAdmin } from './admins.types';

// The danger zone: removing an admin ends their sessions and deletes their account. The dialog
// waits for their email typed exactly and the box ticked. Removing oneself ends this session too.
// The last owner cannot be removed.
export function AdminRemoveCard({
  admin,
  self,
  lastOwner,
}: {
  admin: InstanceAdmin;
  self: boolean;
  lastOwner: boolean;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const remove = useRemoveAdmin();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [tried, setTried] = useState(false);
  const ready = typed.trim() === admin.email && understood;

  const openDialog = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setTyped('');
      setUnderstood(false);
      setTried(false);
      remove.reset();
    }
  };

  const confirm = () => {
    setTried(true);
    if (!ready) return;
    remove.mutate(admin.id, {
      onSuccess: () => {
        if (self) sessionEnded();
        else void navigate(routePath('admins'));
      },
    });
  };

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle>{self ? t('admin.removeSelf') : t('admin.remove')}</CardTitle>
        <CardDescription>
          {lastOwner
            ? t('admin.lastOwnerRemove')
            : self
              ? t('admin.removeSelfText')
              : t('admin.removeText')}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex list-inside list-disc flex-col gap-1 text-sm text-muted-foreground">
          <li>{t('admin.removeSessions')}</li>
          <li>{t('admin.removeAccount')}</li>
        </ul>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="w-fit"
          disabled={lastOwner}
          onClick={() => openDialog(true)}
        >
          {t('admin.removeSubmit')}
        </Button>
      </CardContent>
      <ConfirmDialog
        open={open}
        onOpenChange={openDialog}
        title={self ? t('admin.removeSelf') : t('admin.remove')}
        description={t('admin.removeDialog', { name: admin.name })}
        confirmLabel={t('admin.removeSubmit')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={confirm}
      >
        <div className="flex flex-col gap-4">
          <FormRow
            id="admin-remove-confirm"
            label={t('admin.removeConfirm', { email: admin.email })}
            error={tried && typed.trim() !== admin.email ? t('admin.removeMismatch') : undefined}
          >
            <Input
              id="admin-remove-confirm"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-invalid={(tried && typed.trim() !== admin.email) || undefined}
            />
          </FormRow>
          <div className="flex items-center gap-2">
            <Checkbox
              id="admin-remove-understood"
              checked={understood}
              onCheckedChange={setUnderstood}
              aria-invalid={(tried && !understood) || undefined}
            />
            <Label htmlFor="admin-remove-understood">{t('admin.removeUnderstood')}</Label>
          </div>
        </div>
      </ConfirmDialog>
    </Card>
  );
}
