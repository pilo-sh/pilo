import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useI18n } from '@/i18n/i18n';
import { ADMIN_ROLES } from '@/lib/roles.constants';
import type { AdminRole } from '@/session/session.types';

// The three admin roles in a select; what each may do is said once beside it.
export function RoleSelect({
  id,
  value,
  onChange,
  className,
  describedby,
}: {
  id: string;
  value: AdminRole;
  onChange: (role: AdminRole) => void;
  className?: string;
  describedby?: string;
}) {
  const { t } = useI18n();
  return (
    <NativeSelect
      id={id}
      className={className}
      value={value}
      aria-describedby={describedby}
      onChange={(event) => onChange(event.target.value as AdminRole)}
    >
      {ADMIN_ROLES.map((role) => (
        <NativeSelectOption key={role} value={role}>
          {t(`roles.${role}`)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
