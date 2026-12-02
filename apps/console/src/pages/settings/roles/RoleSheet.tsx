import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Input } from '@shadcnstack/react/components/input';
import { ToggleGroup, ToggleGroupItem } from '@shadcnstack/react/components/toggle-group';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { CustomPermissionsInput } from './CustomPermissionsInput';
import { ROLE_NAME_MAX_LENGTH, ROLE_SCOPES } from './roles.constants';
import {
  commitPermission,
  permissionGroups,
  permissionLabelKey,
  roleForm,
  roleInput,
  roleProblems,
  scopePermissions,
} from './roles.form';
import { useCreateRole, useUpdateRole } from './roles.queries';
import type { PermissionCatalog, PlatformRole, RoleForm, RoleScope } from './roles.types';

// The sheet of a role, over its tab: its name, its kind (chosen once, when created), the Platform
// permissions of its kind (an organization role also holds project permissions, in every project)
// and the customer's own. A change applies at once to everyone holding the role. Closing tells
// which kind's tab to go back to.
export function RoleSheet({
  scope,
  catalog,
  stored,
  onClose,
}: {
  scope: RoleScope;
  catalog: PermissionCatalog;
  stored?: PlatformRole;
  onClose: (scope: RoleScope) => void;
}) {
  const { t, te } = useI18n();
  const create = useCreateRole();
  const update = useUpdateRole();
  const save = stored ? update : create;
  const [kind, setKind] = useState<RoleScope>(scope);
  const [form, setForm] = useState<RoleForm>(() => roleForm(scope, catalog, stored));
  const close = () => onClose(kind);
  // A project role holds project permissions only: switching keeps what the new kind allows.
  const changeKind = (next: RoleScope) => {
    const allowed = scopePermissions(next, catalog);
    setKind(next);
    setForm({ ...form, checked: form.checked.filter((one) => allowed.includes(one)) });
  };
  const [draft, setDraft] = useState('');
  const [wrong, setWrong] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const apiFields =
    save.error instanceof ApiError && save.error.code === 'ROLE_NAME_TAKEN'
      ? ['name']
      : invalidFields(save.error);
  const refused = new Set([...problems, ...apiFields]);
  const error = problems.length
    ? new ApiError({ status: 400, code: 'INVALID_REQUEST', fields: problems })
    : save.error;
  const label = (permission: string) =>
    te(permissionLabelKey(permission)) ? t(permissionLabelKey(permission)) : permission;
  const toggle = (permission: string, checked: boolean) => {
    const others = form.checked.filter((one) => one !== permission);
    setForm({ ...form, checked: checked ? [...others, permission] : others });
  };

  const submit = () => {
    const typed = commitPermission(draft, form.custom);
    const next = { ...form, custom: typed.permissions };
    if (typed.ok) {
      setDraft('');
      setForm(next);
    } else {
      setWrong(true);
    }
    const found = [...roleProblems(next), ...(typed.ok ? [] : ['permissions'])];
    setProblems(found);
    if (found.length) return;
    const input = roleInput(kind, next);
    const done = { onSuccess: close };
    if (stored) {
      update.mutate(
        { id: stored.id, input: { name: input.name, permissions: input.permissions } },
        done,
      );
    } else {
      create.mutate(input, done);
    }
  };

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && close()}
      title={t(stored ? 'memberRoles.sheet.editTitle' : 'memberRoles.sheet.newTitle')}
      description={t(stored ? `memberRoles.sheet.leads.${kind}` : 'memberRoles.sheet.leads.new')}
      submitLabel={t(stored ? 'memberRoles.sheet.save' : 'memberRoles.sheet.create')}
      pending={save.isPending}
      error={error}
      onSubmit={submit}
    >
      <FormRow
        id="role-name"
        label={t('memberRoles.sheet.name')}
        description={t('memberRoles.sheet.nameHint')}
      >
        <Input
          id="role-name"
          value={form.name}
          maxLength={ROLE_NAME_MAX_LENGTH}
          autoComplete="off"
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          aria-invalid={refused.has('name') || undefined}
        />
      </FormRow>

      {!stored && (
        <div className="flex flex-col gap-2">
          <span id="role-kind" className="text-sm font-medium">
            {t('memberRoles.sheet.kind')}
          </span>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={kind}
            aria-labelledby="role-kind"
            aria-describedby="role-kind-hint"
            className="w-full"
            onValueChange={(next) => {
              if (next) changeKind(next as RoleScope);
            }}
          >
            {ROLE_SCOPES.map((one) => (
              <ToggleGroupItem key={one} value={one} className="flex-1">
                {t(`memberRoles.sheet.kinds.${one}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p id="role-kind-hint" className="text-xs text-foreground-secondary">
            {t('memberRoles.sheet.kindHint')}
          </p>
        </div>
      )}

      {permissionGroups(kind, catalog).map((group) => (
        <fieldset key={group.id} className="flex flex-col gap-1">
          <legend className="mb-1 text-xs text-foreground-secondary">
            {t(`memberRoles.sheet.groups.${group.id}`)}
          </legend>
          {group.permissions.map((permission) => {
            const id = `role-permission-${group.id}-${permission}`;
            return (
              <div key={permission} className="flex items-center gap-2.5 py-1">
                <Checkbox
                  id={id}
                  checked={form.checked.includes(permission)}
                  onCheckedChange={(checked) => toggle(permission, checked)}
                />
                <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer text-sm">
                  {label(permission)}
                </label>
                <span className="hidden font-mono text-xs text-foreground-secondary sm:inline">
                  {permission}
                </span>
              </div>
            );
          })}
        </fieldset>
      ))}

      <FormRow
        id="role-custom"
        label={t('memberRoles.sheet.custom')}
        description={t('memberRoles.sheet.customHint')}
        error={wrong ? t('memberRoles.sheet.customInvalid') : undefined}
      >
        <CustomPermissionsInput
          id="role-custom"
          value={form.custom}
          onChange={(custom) => setForm({ ...form, custom })}
          draft={draft}
          onDraftChange={setDraft}
          wrong={wrong}
          onWrongChange={setWrong}
          invalid={refused.has('permissions')}
        />
      </FormRow>
    </FormSheet>
  );
}
