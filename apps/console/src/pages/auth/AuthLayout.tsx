import type { ReactNode } from 'react';
import { AUTH_FIELD } from '@/components/brand/brand.constants';
import { PiloLockup } from '@/components/brand/PiloLogo';
import { StepField } from '@/components/brand/StepField';
import { useI18n } from '@/i18n/i18n';

// The pages without a session, as the brand book's Authentication screen: on the left the mark,
// then one column of action (title, sentence, form) and a mono line naming this instance; on the
// right, from large screens, a quiet field of step lines.
export function AuthLayout({
  title,
  lead,
  footer,
  children,
}: {
  title: string;
  lead: string;
  // Under the form: a hint that is not part of it.
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <main className="grid min-h-dvh bg-background lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-10 md:px-16 md:py-10">
        <div className="flex items-center gap-2.5 self-start">
          <PiloLockup className="h-5 w-auto text-foreground" />
          <span className="rounded border border-border px-1.5 font-mono text-[11px] leading-5 text-muted-foreground">
            {t('shell.name')}
          </span>
        </div>
        <section
          className="my-auto flex w-full max-w-90 flex-col gap-8 py-16"
          aria-labelledby="auth-title"
        >
          <div className="flex flex-col gap-3">
            <h1
              id="auth-title"
              className="font-display text-[34px] leading-none font-semibold tracking-[-0.035em] text-balance"
            >
              {title}
            </h1>
            <p className="text-[14.5px] text-pretty text-muted-foreground">{lead}</p>
          </div>
          {children}
          {footer && <p className="text-[13px] text-pretty text-muted-foreground">{footer}</p>}
        </section>
        <p className="font-mono text-[11px] text-muted-foreground">
          {t('auth.instance', { host: window.location.host })}
        </p>
      </div>
      <div className="relative hidden overflow-hidden border-l border-border bg-canvas text-muted-foreground lg:block">
        <StepField {...AUTH_FIELD} className="absolute inset-0 size-full" />
      </div>
    </main>
  );
}
