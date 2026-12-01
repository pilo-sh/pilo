import { Input } from '@shadcnstack/react/components/input';
import { PasswordInput } from '@shadcnstack/react/components/password-input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import type { AdminRole } from '@/session/session.types';
import { ADMIN_PASSWORD_MIN_LENGTH, NEW_ADMIN_ROLE } from './admins.constants';
import { useCreateAdmin } from './admins.queries';
import { RoleChoices } from './RoleChoices';

// Adding an admin: name, email, role and the initial password the owner gives them (the console
// sends nothing). Read-only is chosen first, the least able role.
export function AdminAddSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const create = useCreateAdmin();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AdminRole>(NEW_ADMIN_ROLE);
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);

  const refused = new Set(
    create.error instanceof ApiError && create.error.code === 'ADMIN_EMAIL_TAKEN'
      ? ['email']
      : invalidFields(create.error),
  );
  const shortPassword = tried && password.length < ADMIN_PASSWORD_MIN_LENGTH;
  const invalid = (field: string, local = false) => local || refused.has(field) || undefined;

  const submit = () => {
    setTried(true);
    if (!name.trim() || !email.trim() || password.length < ADMIN_PASSWORD_MIN_LENGTH) return;
    create.mutate(
      { name: name.trim(), email: email.trim(), role, password },
      { onSuccess: onClose },
    );
  };

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('adminNew.title')}
      description={t('adminNew.lead')}
      submitLabel={t('adminNew.submit')}
      pending={create.isPending}
      error={create.error}
      onSubmit={submit}
    >
      <FormRow id="admin-name" label={t('adminNew.name')}>
        <Input
          id="admin-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
          autoFocus
          required
          aria-invalid={invalid('name', tried && !name.trim())}
        />
      </FormRow>
      <FormRow id="admin-email" label={t('adminNew.email')}>
        <Input
          id="admin-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="off"
          required
          aria-invalid={invalid('email', tried && !email.trim())}
        />
      </FormRow>
      <div className="flex flex-col gap-2">
        <span id="admin-role-label" className="text-sm font-medium">
          {t('adminNew.role')}
        </span>
        <RoleChoices value={role} onChange={setRole} labelledby="admin-role-label" />
      </div>
      <FormRow
        id="admin-password"
        label={t('adminNew.password')}
        description={t('adminNew.passwordHint')}
        error={shortPassword ? t('auth.rule') : undefined}
      >
        <PasswordInput
          id="admin-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          required
          invalid={Boolean(invalid('password', shortPassword))}
          showLabel={t('form.show')}
          hideLabel={t('form.hide')}
        />
      </FormRow>
    </FormSheet>
  );
}
