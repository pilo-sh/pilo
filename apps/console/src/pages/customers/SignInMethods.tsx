import { Tooltip, TooltipContent, TooltipTrigger } from '@shadcnstack/react/components/tooltip';
import { KeyRound } from 'lucide-react';
import { BrandMark } from '@/components/patterns/BrandMark';
import { MARK_SIZES } from '@/components/patterns/patterns.constants';
import type { MarkSize } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { PASSWORD_METHOD } from './customers.constants';
import { signInMethodLabel } from './customers.helpers';

// A sign-in method's mark: the provider's logo (Google, GitHub…), a key for a password.
export function MethodMark({ method, size = 'sm' }: { method: string; size?: MarkSize }) {
  const { t } = useI18n();
  const name = signInMethodLabel(t, method);
  if (method !== PASSWORD_METHOD) return <BrandMark id={method} name={name} size={size} />;
  const dims = MARK_SIZES[size];
  return (
    <span
      role="img"
      aria-label={name}
      className="inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground"
      style={{ width: dims.tile, height: dims.tile }}
    >
      <KeyRound style={{ width: dims.mark - 2, height: dims.mark - 2 }} aria-hidden="true" />
    </span>
  );
}

// An account's sign-in methods, as Clerk shows them: each mark beside its name in a details column
// or when there is one; in a table with several, the marks side by side, their name on hover.
export function SignInMethods({
  methods,
  labelled,
}: {
  methods: readonly string[];
  labelled?: boolean;
}) {
  const { t } = useI18n();
  if (!methods.length) {
    return <span className="text-foreground-secondary">{t('customers.accounts.noMethod')}</span>;
  }
  if (labelled || methods.length === 1) {
    return (
      <ul className={labelled ? 'flex flex-col gap-2' : 'flex'}>
        {methods.map((method) => (
          <li key={method} className="flex items-center gap-2">
            <MethodMark method={method} />
            <span className="whitespace-nowrap">{signInMethodLabel(t, method)}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="flex items-center gap-1">
      {methods.map((method) => (
        <li key={method} className="flex">
          <Tooltip>
            <TooltipTrigger asChild>
              <span tabIndex={0} className="focus-ring inline-flex rounded-md">
                <MethodMark method={method} />
              </span>
            </TooltipTrigger>
            <TooltipContent>{signInMethodLabel(t, method)}</TooltipContent>
          </Tooltip>
        </li>
      ))}
    </ul>
  );
}
