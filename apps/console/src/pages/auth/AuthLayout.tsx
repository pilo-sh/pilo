import { Card, CardContent } from '@shadcnstack/react/components/card';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n/i18n';

// The pages without a session: on the grey canvas, the instance's mark, then one white card in
// the middle holding the title, a sentence and the form.
export function AuthLayout({
  title,
  lead,
  footer,
  children,
}: {
  title: string;
  lead: string;
  // Under the card, outside it: a hint that is not part of the form.
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-12">
      <section className="flex w-full max-w-100 flex-col gap-6" aria-labelledby="auth-title">
        <div className="flex items-center justify-center gap-2.5">
          <span
            className="flex size-8 items-center justify-center rounded-lg bg-foreground text-sm font-semibold text-background"
            aria-hidden="true"
          >
            {t('shell.name').charAt(0)}
          </span>
          <span className="text-base font-semibold">{t('shell.name')}</span>
        </div>
        <Card className="shadow-sm">
          <CardContent className="flex flex-col gap-6 px-6 sm:px-8">
            <div className="flex flex-col gap-1.5">
              <h1
                id="auth-title"
                className="text-xl leading-7 font-semibold tracking-[-0.01em] text-balance"
              >
                {title}
              </h1>
              <p className="text-sm text-pretty text-foreground-secondary">{lead}</p>
            </div>
            {children}
          </CardContent>
        </Card>
        {footer && (
          <p className="text-center text-[13px] text-pretty text-foreground-secondary">{footer}</p>
        )}
      </section>
    </main>
  );
}
