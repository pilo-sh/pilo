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
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { routePath } from '@/app/routes';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { sessionEnded } from '@/session/session';
import { useRemoveAdmin } from './admins.queries';
import type { ApplicationAdmin } from './admins.types';

// The danger zone, confirmed in place: removing an admin ends their sessions and deletes their
// account, once their email is typed exactly and the box ticked. Removing oneself ends this
// session too. The only owner cannot be removed: the card says so and offers nothing.
export function AdminRemoveCard({
  admin,
  self,
  lastOwner,
}: {
  admin: ApplicationAdmin;
  self: boolean;
  lastOwner: boolean;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const remove = useRemoveAdmin();
  const [typed, setTyped] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [tried, setTried] = useState(false);
  const mismatch = tried && typed.trim() !== admin.email;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (typed.trim() !== admin.email || !understood || remove.isPending) return;
    remove.mutate(admin.id, {
      onSuccess: () => {
        if (self) sessionEnded();
        else void navigate(routePath('admins'));
      },
    });
  };

  return (
    <Card className={lastOwner ? undefined : 'border-destructive/40'}>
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
      {!lastOwner && (
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <ul className="flex list-inside list-disc flex-col gap-1 text-sm">
              <li>{t('admin.removeSessions')}</li>
              <li>{t('admin.removeAccount')}</li>
            </ul>
            {remove.isError && <ErrorAlert error={remove.error} />}
            <div className="max-w-md">
              <FormRow
                id="admin-remove-confirm"
                label={t('admin.removeConfirm', { email: admin.email })}
                error={mismatch ? t('admin.removeMismatch') : undefined}
              >
                <Input
                  id="admin-remove-confirm"
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  aria-invalid={mismatch || undefined}
                />
              </FormRow>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="admin-remove-understood"
                checked={understood}
                onCheckedChange={setUnderstood}
                aria-invalid={(tried && !understood) || undefined}
              />
              <Label htmlFor="admin-remove-understood">{t('admin.removeUnderstood')}</Label>
            </div>
            <Button
              type="submit"
              variant="destructive"
              className="w-fit"
              disabled={remove.isPending}
            >
              {remove.isPending ? t('admin.removing') : t('admin.removeSubmit')}
            </Button>
          </form>
        </CardContent>
      )}
    </Card>
  );
}
