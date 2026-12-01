import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { useI18n } from '@/i18n/i18n';
import { ADMIN_ROLES } from '@/lib/roles.constants';
import type { AdminRole } from '@/session/session.types';

// The three admin roles as cards, each saying what it may do. A role can be held back (the last
// owner may not stop being one).
export function RoleChoices({
  value,
  onChange,
  labelledby,
  disabled,
  locked,
}: {
  value: AdminRole;
  onChange: (role: AdminRole) => void;
  labelledby: string;
  disabled?: boolean;
  locked?: (role: AdminRole) => boolean;
}) {
  const { t } = useI18n();
  return (
    <ChoiceboxGroup
      labelledby={labelledby}
      value={value}
      onValueChange={(next) => onChange(next as AdminRole)}
      disabled={disabled}
      className="grid gap-2 sm:grid-cols-3"
    >
      {ADMIN_ROLES.map((role) => (
        <Choicebox
          key={role}
          value={role}
          indicator
          disabled={locked?.(role)}
          description={t(`admins.roleLeads.${role}`)}
        >
          {t(`roles.${role}`)}
        </Choicebox>
      ))}
    </ChoiceboxGroup>
  );
}
